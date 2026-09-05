import OpenAI from "openai";
import { ChatProvider, ChatParams, ChatResponse, ModelListing, requireProviderText } from "./types";

export function assessXaiApiKeyAcls(acls: unknown): string | undefined {
  const granted = Array.isArray(acls) ? acls.map((acl) => String(acl).toLowerCase()) : [];
  const endpointAllowed = granted.includes("api-key:endpoint:*") || granted.includes("api-key:endpoint:chat");
  const modelAllowed = granted.includes("api-key:model:*") || granted.some((acl) => acl.startsWith("api-key:model:grok-"));
  if (!endpointAllowed && !modelAllowed) {
    return "xAI key is valid but has no Chat endpoint or Grok model permission. In xAI Console enable api-key:endpoint:chat and api-key:model:* (or both wildcard permissions).";
  }
  if (!endpointAllowed) {
    return "xAI key is valid but lacks Chat endpoint permission. Enable api-key:endpoint:chat or api-key:endpoint:* in xAI Console.";
  }
  if (!modelAllowed) {
    return "xAI key is valid but lacks Grok model permission. Enable api-key:model:* or grant the selected Grok model in xAI Console.";
  }
  return undefined;
}

export class XAIProvider implements ChatProvider {
  public id = "xai" as const;

  public listModels(): ModelListing[] {
    return [
      {
        id: "grok-4.6",
        name: "xAI Grok 4.6",
        provider: "xai",
        tier: "FRONTIER X-STREAM CORE",
        description: "Current xAI flagship for chat, reasoning, and coding.",
      },
      {
        id: "grok-4.3",
        name: "xAI Grok 4.3",
        provider: "xai",
        tier: "COMPATIBILITY CHAT",
        description: "Stable Grok chat model retained as an alternate option.",
      },
    ];
  }

  public async testConnection(key: string): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
    const startedAt = Date.now();
    try {
      // /v1/api-key validates the credential itself and exposes its ACLs. A
      // models-list-only check reports an opaque 403 when a newly-created key
      // has not been granted the models endpoint, which made valid keys look
      // malformed in MAX.
      const response = await fetch("https://api.x.ai/v1/api-key", {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(12_000),
      });
      const latencyMs = Date.now() - startedAt;
      if (!response.ok) {
        const error = response.status === 401
          ? "xAI API key was rejected (HTTP 401)."
          : response.status === 403
            ? "xAI API key is recognized but blocked or lacks permission (HTTP 403)."
            : response.status === 429
              ? "xAI rate limit was reached while validating the key (HTTP 429)."
              : `xAI key validation failed (HTTP ${response.status}).`;
        return { ok: false, latencyMs, error };
      }
      const data: any = await response.json().catch(() => ({}));
      const aclIssue = assessXaiApiKeyAcls(data?.acls || data?.acl_strings || data?.aclStrings);
      return { ok: !aclIssue, latencyMs, error: aclIssue };
    } catch (error: any) {
      const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
      return {
        ok: false,
        latencyMs: Date.now() - startedAt,
        error: timedOut ? "xAI key validation timed out after 12 seconds." : "MAX could not reach the xAI API.",
      };
    }
  }

  public async chat(params: ChatParams, apiKey: string): Promise<ChatResponse> {
    const client = new OpenAI({
      apiKey,
      baseURL: "https://api.x.ai/v1",
      timeout: params.responseMode === "voice" ? 18_000 : 30_000,
      maxRetries: 0,
    });
    const targetModel = params.model || "grok-4.6";

    const messages: OpenAI.ChatCompletionMessageParam[] = [
      { role: "system", content: params.system },
      ...params.messages.map((m) => ({
        role: (m.role === "assistant" ? "assistant" : "user") as "assistant" | "user",
        content: m.content,
      })),
    ];

    const completion = await client.chat.completions.create({
      model: targetModel,
      messages,
      temperature: 0.7,
      max_tokens: params.maxOutputTokens,
    }, { signal: params.signal });

    const text = requireProviderText(completion.choices[0]?.message?.content, "xAI");
    return { text, modelUsed: targetModel };
  }
}

export const xAIProvider = new XAIProvider();
