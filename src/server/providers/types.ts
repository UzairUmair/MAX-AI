import { ProviderId } from "../../types";

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatParams {
  model?: string;
  system: string;
  messages: ChatMessage[];
  useSearchGrounding?: boolean;
  useMapsGrounding?: boolean;
  reasoningLevel?: "HIGH" | "LOW" | "MINIMAL";
  responseMode?: "voice" | "text";
  maxOutputTokens?: number;
  signal?: AbortSignal;
}

export interface ChatResponse {
  text: string;
  sources?: { title: string; uri: string }[];
  modelUsed?: string;
  modelFallbackUsed?: boolean;
}

export interface ModelListing {
  id: string;
  name: string;
  provider: ProviderId;
  tier: string;
  description?: string;
}

export interface ChatProvider {
  id: ProviderId;
  handlesModelFallback?: boolean;
  listModels(): ModelListing[];
  testConnection(key: string): Promise<{ ok: boolean; latencyMs: number; error?: string }>;
  chat(params: ChatParams, apiKey: string): Promise<ChatResponse>;
}

export function requireProviderText(value: unknown, providerName: string): string {
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) throw new Error(`${providerName} returned an empty response`);
  return text;
}

export async function validateProviderCredential(
  url: string,
  headers: Record<string, string>,
): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
  const start = Date.now();
  try {
    const response = await fetch(url, { method: "GET", headers, signal: AbortSignal.timeout(12_000) });
    const latencyMs = Date.now() - start;
    if (response.ok) return { ok: true, latencyMs };

    const reason = response.status === 400
      ? "API key or validation request was rejected (HTTP 400)"
      : response.status === 401
      ? "API key was rejected (HTTP 401)"
      : response.status === 403
        ? "API key is valid but lacks access (HTTP 403)"
        : response.status === 429
          ? "Provider rate limit or quota reached (HTTP 429)"
          : `Provider validation failed (HTTP ${response.status})`;
    return { ok: false, latencyMs, error: reason };
  } catch (err: any) {
    return {
      ok: false,
      latencyMs: Date.now() - start,
      error: err?.name === "TimeoutError" || err?.name === "AbortError"
        ? "Provider test timed out after 12 seconds"
        : err?.message ? `Network error: ${err.message}` : "Provider connection failed",
    };
  }
}
