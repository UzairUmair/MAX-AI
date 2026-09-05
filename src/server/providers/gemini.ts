import { GoogleGenAI } from "@google/genai";
import { ChatProvider, ChatParams, ChatResponse, ModelListing, requireProviderText } from "./types";
import { classifyProviderError } from "./errors";
import {
  canFallbackGeminiModel,
  GEMINI_DEFAULT_MODEL,
  GEMINI_FALLBACK_MODEL,
  GEMINI_VOICE_MODEL,
  filterAvailableGeminiModels,
  getGeminiModelCandidates,
} from "./geminiModels";

export class GeminiProvider implements ChatProvider {
  public id = "gemini" as const;
  public handlesModelFallback = true;
  private readonly modelCooldowns = new Map<string, number>();
  private availableModels: Set<string> | null = null;
  private availableModelsExpiresAt = 0;

  private rememberAvailableModels(names: Iterable<string>): Set<string> {
    this.availableModels = new Set(Array.from(names, (name) => String(name).replace(/^models\//, "")));
    this.availableModelsExpiresAt = Date.now() + 10 * 60_000;
    return this.availableModels;
  }

  private async discoverAvailableModels(ai: GoogleGenAI): Promise<Set<string> | null> {
    if (this.availableModels && this.availableModelsExpiresAt > Date.now()) return this.availableModels;
    try {
      const pager = await ai.models.list({ config: { pageSize: 100 } });
      return this.rememberAvailableModels(pager.page.map((model) => String(model.name || "")));
    } catch {
      // Model discovery improves routing but must never prevent a valid chat
      // request when Google's list endpoint has a transient problem.
      return null;
    }
  }

  public listModels(): ModelListing[] {
    return [
      {
        id: GEMINI_DEFAULT_MODEL,
        name: "Google Gemini 3.7 Flash",
        provider: "gemini",
        tier: "PRIMARY / FRONTIER FLASH",
        description: "Primary MAX conversation model with low-thinking voice turns for fast, natural replies.",
      },
      {
        id: "gemini-3.6-flash",
        name: "Google Gemini 3.6 Flash",
        provider: "gemini",
        tier: "HIGH SPEED & ACCURACY",
        description: "Fast frontier model for multimodal and voice conversations.",
      },
      {
        id: "gemini-3.5-flash-lite",
        name: "Google Gemini 3.5 Flash Lite",
        provider: "gemini",
        tier: "LOWEST LATENCY (<50ms)",
        description: "Ultra-compact neural network for edge responsiveness and instant reactive commands.",
      },
      {
        id: "gemini-3-flash-preview",
        name: "Google Gemini 3 Flash Preview",
        provider: "gemini",
        tier: "DEEP REASONING & STEM CORE",
        description: "Fast fallback when the primary Gemini model is temporarily unavailable.",
      },
    ];
  }

  public async testConnection(key: string): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
    const startedAt = Date.now();
    try {
      const ai = new GoogleGenAI({ apiKey: key, httpOptions: { timeout: 8_000 } });
      // Key validation must not depend on generation latency or token quota.
      // Google's official models.list endpoint verifies authentication and also
      // confirms which models are actually exposed to this key/API version.
      const pager = await ai.models.list({ config: { pageSize: 100 } });
      const availableNames = pager.page.map((model) => String(model.name || ""));
      this.rememberAvailableModels(availableNames);
      const hasSupportedChatModel = [
        GEMINI_DEFAULT_MODEL,
        "gemini-3.6-flash",
        "gemini-3.5-flash-lite",
        GEMINI_FALLBACK_MODEL,
        "gemini-3-flash-preview",
        "gemini-3.1-flash-lite",
      ].some((modelId) => availableNames.some((name) => name === modelId || name === `models/${modelId}`));
      return {
        ok: hasSupportedChatModel,
        latencyMs: Date.now() - startedAt,
        error: hasSupportedChatModel ? undefined : "Gemini key is valid, but no supported MAX chat model is available for it",
      };
    } catch (error: any) {
      const message = String(error?.message || "Gemini connection failed");
      const status = Number(error?.status || error?.statusCode || error?.response?.status || 0);
      const safeError = /401|403|API_KEY_INVALID|invalid api key/i.test(message)
        ? "Gemini API key was rejected"
        : /429|quota|RESOURCE_EXHAUSTED/i.test(message)
          ? "Gemini key is valid but its quota or rate limit is exhausted"
          : /abort|timeout/i.test(message)
            ? "Gemini validation timed out while contacting Google"
            : /fetch|network|ENOTFOUND|ECONNRESET|ECONNREFUSED/i.test(message)
              ? "Gemini key could not be checked because Google is unreachable from this computer"
              : status > 0
                ? `Gemini validation failed (HTTP ${status})`
                : "Gemini validation failed for an unknown provider or network reason";
      return { ok: false, latencyMs: Date.now() - startedAt, error: safeError };
    }
  }

  public async chat(params: ChatParams, apiKey: string): Promise<ChatResponse> {
    const startedAt = Date.now();
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        // A live conversation must not wait twelve seconds for a slow model
        // before MAX can use its verified fast fallback.
        timeout: params.responseMode === "voice" ? (params.useSearchGrounding ? 6_000 : 3_000) : 35_000,
        headers: { "User-Agent": "aistudio-build" },
      },
    });

    const formattedContents: any[] = [];
    for (const msg of params.messages) {
      formattedContents.push({
        role: msg.role === "assistant" ? "model" : "user",
        parts: [{ text: msg.content }],
      });
    }

    const toolsConfig: any[] = [];
    if (params.useSearchGrounding) {
      toolsConfig.push({ googleSearch: {} });
    }
    if (params.useMapsGrounding) {
      toolsConfig.push({ googleMaps: {} });
    }

    // These candidates are centralized and were both exposed by models.list
    // and verified with the configured project. One logical turn may advance
    // to the fallback only after a model-specific/transient failure.
    const configuredCandidates = getGeminiModelCandidates(params.model, params.responseMode);
    const discoveredModels = await this.discoverAvailableModels(ai);
    const availableCandidates = discoveredModels
      ? filterAvailableGeminiModels(configuredCandidates, discoveredModels)
      : configuredCandidates;
    if (discoveredModels && !availableCandidates.length) {
      throw { status: 404, message: "None of the configured MAX Gemini models are exposed to this API key." };
    }
    const now = Date.now();
    const modelCandidates = availableCandidates.filter((model) => (this.modelCooldowns.get(model) || 0) <= now);
    if (!modelCandidates.length) {
      throw { status: 429, message: "All configured Gemini models are in a temporary cooldown without a confirmed daily quota failure." };
    }
    let lastError: unknown;

    for (let index = 0; index < modelCandidates.length; index += 1) {
      const model = modelCandidates[index];
      const modelStartedAt = Date.now();
      try {
        const response = await ai.models.generateContent({
          model,
          contents: formattedContents,
          config: {
            systemInstruction: params.system,
            tools: toolsConfig.length > 0 ? toolsConfig : undefined,
            // Gemini 3.7/3.6 accept LOW, MEDIUM, or HIGH. NONE is invalid and
            // previously caused the complete provider chain to stop on HTTP 400.
            thinkingConfig: params.responseMode === "voice"
              ? { thinkingLevel: "LOW" as any }
              : { thinkingLevel: (params.reasoningLevel === "HIGH" ? "HIGH" : "LOW") as any },
            // With thinking disabled, the full token budget goes to the visible
            // response. 1024 tokens (~250 words) allows natural, complete answers
            // without cutting off mid-sentence.
            maxOutputTokens: params.maxOutputTokens || 1024,
            abortSignal: params.signal,
          },
        });

        const text = requireProviderText(response.text, "Gemini");
        this.modelCooldowns.delete(model);
        console.info(`[MAX Gemini] ${model} responded in ${Date.now() - modelStartedAt}ms (${params.responseMode || "text"}).`);
        const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
        const sources = groundingChunks
          .map((chunk: any) => ({
            title: chunk.web?.title || "Web Reference",
            uri: chunk.web?.uri || "",
          }))
          .filter((source: any) => source.uri);

        return { text, sources, modelUsed: model, modelFallbackUsed: model !== configuredCandidates[0] };
      } catch (error: any) {
        lastError = error;
        const classified = classifyProviderError(error);
        const rawFailure = `${String(error?.name || "")} ${String(error?.message || "")}`;
        const providerTimedOut = /abort|timeout|deadline/i.test(rawFailure);
        const cooldownMs = classified.code === "QUOTA_EXHAUSTED" ? 15 * 60_000
          : classified.code === "MODEL_UNAVAILABLE" ? 5 * 60_000
            : classified.code === "RATE_LIMITED" ? Math.max(15_000, classified.retryAfterMs || 60_000)
              : (classified.code === "TIMEOUT" || providerTimedOut) && params.responseMode === "voice" ? 5 * 60_000
                : ["SERVER_ERROR", "TIMEOUT", "NETWORK_ERROR"].includes(classified.code) ? 30_000
                : 0;
        if (cooldownMs) this.modelCooldowns.set(model, Date.now() + cooldownMs);
        const canTryAlternateModel = index < modelCandidates.length - 1
          && canFallbackGeminiModel(error, Boolean(params.signal?.aborted));
        console.warn(`[MAX Gemini] ${model} failed after ${Date.now() - modelStartedAt}ms (${params.responseMode || "text"}); alternate=${canTryAlternateModel}.`);
        if (!canTryAlternateModel) {
          if (error?.name === "AbortError" && !params.signal?.aborted) throw new DOMException("Gemini provider request timed out", "TimeoutError");
          throw error;
        }
      }
    }

    console.warn(`[MAX Gemini] all model candidates failed after ${Date.now() - startedAt}ms.`);
    throw lastError || new Error("Gemini model candidates are unavailable");
  }
}

export const geminiProvider = new GeminiProvider();
