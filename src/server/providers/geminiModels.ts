// Stable free-tier models exposed by the configured Google AI Studio project.
// Keep this order centralized so chat, voice, media, and diagnostics agree.
// Gemini 3.7 Flash is MAX's primary conversational model.  Keeping this in
// one place prevents the voice HUD from silently routing to a smaller model.
export const GEMINI_DEFAULT_MODEL = "gemini-3.7-flash";
export const GEMINI_VOICE_MODEL = GEMINI_DEFAULT_MODEL;
// Prefer the closest current-generation Flash model when 3.7 is slow, then
// retain older models as last-resort compatibility options.
export const GEMINI_FALLBACK_MODELS = ["gemini-3.6-flash", "gemini-3.5-flash-lite", "gemini-3-flash-preview"] as const;
export const GEMINI_FALLBACK_MODEL = GEMINI_FALLBACK_MODELS[0];

export function normalizeGeminiModel(requestedModel?: string): string {
  const requested = String(requestedModel || "").trim() || GEMINI_DEFAULT_MODEL;
  // Google exposes 3.6 as gemini-3.6-flash; keep the shorthand usable
  // without ever sending the invalid bare model ID to the API.
  if (requested === "gemini-3.6") return "gemini-3.6-flash";
  if (requested.startsWith("gemini-2.0") || requested.startsWith("gemini-1.5") || requested.startsWith("gemini-2.5")) {
    return GEMINI_DEFAULT_MODEL;
  }
  return requested;
}

export function getGeminiModelCandidates(requestedModel: string | undefined, responseMode?: "voice" | "text"): string[] {
  const primary = normalizeGeminiModel(requestedModel);
  // Voice should use the selected model too.  Do not substitute Flash-Lite
  // just because a request came from the microphone.
  const fallbacks = responseMode === "voice" ? [...GEMINI_FALLBACK_MODELS] : [...GEMINI_FALLBACK_MODELS];
  return Array.from(new Set([primary, ...fallbacks]));
}

export function filterAvailableGeminiModels(candidates: string[], availableNames: Iterable<string>): string[] {
  const available = new Set(Array.from(availableNames, (name) => String(name).replace(/^models\//, "")));
  return candidates.filter((model) => available.has(model));
}

export function canFallbackGeminiModel(error: unknown, callerAborted = false): boolean {
  if (callerAborted) return false;
  const value: any = error || {};
  const status = Number(value?.status || value?.statusCode || value?.response?.status || 0);
  const message = String(value?.message || "");
  const sdkTimedOut = value?.name === "AbortError";
  const confirmedProjectQuota = /requests per day|requests_per_day|\brpd\b|daily.*(?:quota|limit)|quota[^\n]*(?:limit|value)[^\n]*[": ]0|billing (?:is )?required|insufficient_quota/i.test(message);
  if (confirmedProjectQuota || status === 401 || status === 403 || status === 400) return false;
  return [404, 429, 503, 504].includes(status)
    || sdkTimedOut
    || /429|RESOURCE_EXHAUSTED|quota|503|UNAVAILABLE|high demand|504|DEADLINE_EXCEEDED|model.*not found|abort|timeout/i.test(message);
}
