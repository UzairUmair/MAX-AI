export type ProviderErrorCode =
  | "AUTH_ERROR"
  | "PERMISSION_DENIED"
  | "QUOTA_EXHAUSTED"
  | "RATE_LIMITED"
  | "MODEL_UNAVAILABLE"
  | "TIMEOUT"
  | "NETWORK_ERROR"
  | "MALFORMED_RESPONSE"
  | "CONTEXT_LENGTH_EXCEEDED"
  | "SAFETY_REJECTION"
  | "INVALID_REQUEST"
  | "SERVER_ERROR"
  | "CANCELLED"
  | "UNKNOWN";

export interface ClassifiedProviderError {
  code: ProviderErrorCode;
  status?: number;
  retryAfterMs?: number;
  retryable: boolean;
  failoverAllowed: boolean;
  publicMessage: string;
  providerStatus?: string;
  requestId?: string;
  quota?: {
    kind: "RPM" | "TPM" | "RPD" | "ALLOCATION" | "UNKNOWN";
    metric?: string;
    id?: string;
    limitValue?: string;
    dimensions?: Record<string, string>;
  };
}

function parsedPayload(error: any): any {
  const message = String(error?.message || "");
  const jsonStart = message.indexOf("{");
  if (jsonStart >= 0) {
    try { return JSON.parse(message.slice(jsonStart)); } catch { /* plain text error */ }
  }
  return error?.response?.data || error?.body || error?.error || {};
}

function payloadError(payload: any): any {
  return payload?.error && typeof payload.error === "object" ? payload.error : payload || {};
}

function numericStatus(error: any, payload: any): number | undefined {
  const candidates = [error?.status, error?.statusCode, error?.response?.status, error?.error?.code, payloadError(payload)?.code];
  const value = candidates.find((candidate) => Number.isInteger(Number(candidate)));
  return value === undefined ? undefined : Number(value);
}

function retryAfter(error: any, payload: any): number | undefined {
  const raw = error?.headers?.get?.("retry-after") ?? error?.response?.headers?.get?.("retry-after") ?? error?.headers?.["retry-after"];
  if (raw != null) {
    const seconds = Number(raw);
    if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;
    const date = Date.parse(String(raw));
    if (Number.isFinite(date)) return Math.max(0, date - Date.now());
  }
  const details = Array.isArray(payloadError(payload)?.details) ? payloadError(payload).details : [];
  const retryInfo = details.find((detail: any) => /RetryInfo/i.test(String(detail?.["@type"] || "")));
  const duration = String(retryInfo?.retryDelay || "");
  const match = duration.match(/^([0-9]+(?:\.[0-9]+)?)s$/);
  return match ? Math.ceil(Number(match[1]) * 1_000) : undefined;
}

function quotaMetadata(payload: any): ClassifiedProviderError["quota"] | undefined {
  const details = Array.isArray(payloadError(payload)?.details) ? payloadError(payload).details : [];
  const quotaFailure = details.find((detail: any) => /QuotaFailure/i.test(String(detail?.["@type"] || "")));
  const violation = quotaFailure?.violations?.[0];
  if (!violation) return undefined;
  const metric = String(violation.quotaMetric || "");
  const id = String(violation.quotaId || "");
  const combined = `${metric} ${id}`.toLowerCase();
  const kind = /per_day|perday|requests_per_day|requestsperday|\brpd\b|daily/.test(combined) ? "RPD"
    : /input_tokens_per_minute|inputtokensperminute|tokens_per_minute|tokensperminute|\btpm\b/.test(combined) ? "TPM"
      : /requests_per_minute|requestsperminute|\brpm\b/.test(combined) ? "RPM"
        : String(violation.quotaValue ?? violation.quotaLimitValue ?? "") === "0" ? "ALLOCATION"
          : "UNKNOWN";
  return {
    kind,
    metric: metric || undefined,
    id: id || undefined,
    limitValue: violation.quotaValue == null ? undefined : String(violation.quotaValue),
    dimensions: violation.quotaDimensions && typeof violation.quotaDimensions === "object" ? violation.quotaDimensions : undefined,
  };
}

function structuredErrorText(error: any): string {
  const candidates = [error?.error, error?.response?.data, error?.body];
  const message = String(error?.message || "");
  // GoogleGenAI serializes API errors into the Error message. Parse only the
  // JSON-shaped part so quota metadata can be classified without logging it.
  const jsonStart = message.indexOf("{");
  if (jsonStart >= 0) {
    try { candidates.push(JSON.parse(message.slice(jsonStart))); } catch { /* plain text error */ }
  }
  return [message, ...candidates.map((candidate) => {
    try { return candidate ? JSON.stringify(candidate) : ""; } catch { return ""; }
  })].join(" ").toLowerCase();
}

export function classifyProviderError(error: unknown): ClassifiedProviderError {
  const value: any = error || {};
  const payload = parsedPayload(value);
  const providerError = payloadError(payload);
  const status = numericStatus(value, payload);
  const name = String(value?.name || "");
  const message = `${structuredErrorText(value)} ${value?.code || ""} ${value?.type || ""}`.toLowerCase();
  const quota = quotaMetadata(payload);
  const requestId = value?.response?.headers?.get?.("x-request-id")
    || value?.response?.headers?.get?.("x-goog-request-id")
    || providerError?.requestId;
  const result = (code: ProviderErrorCode, publicMessage: string, retryable: boolean, failoverAllowed = true): ClassifiedProviderError => ({
    code,
    status,
    retryAfterMs: retryAfter(value, payload),
    retryable,
    failoverAllowed,
    publicMessage,
    providerStatus: providerError?.status ? String(providerError.status) : undefined,
    requestId: requestId ? String(requestId).slice(0, 160) : undefined,
    quota,
  });

  // A caller-provided AbortSignal is a true cancellation. SDK HTTP timeouts
  // can also surface as AbortError, but must stay retryable/failover-safe.
  if ((name === "AbortError" || message.includes("aborted") || message.includes("cancelled"))
    && !/timeout|timed out|deadline|time limit/.test(message)) {
    return result("CANCELLED", "The request was cancelled.", false, false);
  }
  if (status === 408 || name === "TimeoutError" || message.includes("timed out") || message.includes("timeout")) {
    return result("TIMEOUT", "The provider took too long to respond.", true);
  }
  if (status === 401 || /invalid[_ ]api[_ ]key|api key.*(invalid|rejected)|authentication|unauthorized/.test(message)) {
    return result("AUTH_ERROR", "The provider rejected its API key.", false);
  }
  if (status === 403 || /permission[_ ]denied|forbidden|lacks access/.test(message)) {
    return result("PERMISSION_DENIED", "The API key does not have permission to use this provider or model.", false);
  }
  if (/context[_ ]length|maximum context|too many tokens|prompt is too long/.test(message)) {
    return result("CONTEXT_LENGTH_EXCEEDED", "The conversation is too long for the selected model.", false, false);
  }
  if (/safety|blocked|content policy|moderation/.test(message)) {
    return result("SAFETY_REJECTION", "The provider declined this request under its safety policy.", false, false);
  }
  if (/model.*(not found|unavailable|does not exist|unsupported)|unknown model|model_not_found/.test(message) || status === 404) {
    return result("MODEL_UNAVAILABLE", "The selected model is not available for this API key.", false);
  }
  if (status === 429 || /resource_exhausted|rate.?limit|quota|insufficient_quota|limit:\s*0/.test(message)) {
    const dailyLimit = quota?.kind === "RPD" || /requests per day|requests_per_day|\brpd\b|daily (?:request )?quota/.test(message);
    const perMinuteLimit = quota?.kind === "RPM" || /requests per minute|requests_per_minute|\brpm\b/.test(message);
    const tokenLimit = quota?.kind === "TPM" || /tokens per minute|tokens_per_minute|\btpm\b/.test(message);
    const explicitNoAllocation = quota?.kind === "ALLOCATION" || /limit:\s*0|quota limit[^\d]*0|quota(?:value|limitvalue)[^\d]*["']?0|billing (?:is )?required|insufficient_quota/.test(message);
    const explicitQuotaExhaustion = /daily.*(?:exhausted|exceeded)|quota (?:is )?(?:exhausted|finished)|billing.*(?:required|disabled)/.test(message);

    // RESOURCE_EXHAUSTED alone is ambiguous in Gemini. It may represent a
    // temporary RPM/TPM gate, capacity shedding, or project quota. Do not
    // misreport it as a daily-quota failure when Google omitted metric data.
    if (explicitNoAllocation || dailyLimit || explicitQuotaExhaustion) {
      const detail = dailyLimit ? "daily request limit" : explicitNoAllocation ? "project quota allocation" : "provider quota";
      return result("QUOTA_EXHAUSTED", `The provider rejected this request because its ${detail} is exhausted or unavailable.`, false);
    }
    if (perMinuteLimit) return result("RATE_LIMITED", "The provider requests-per-minute limit was reached. Try again shortly.", true);
    if (tokenLimit) return result("RATE_LIMITED", "The provider token-per-minute limit was reached. Try a shorter request shortly.", true);
    return result("RATE_LIMITED", "The provider returned HTTP 429 without a quota metric. It may be a temporary rate or capacity limit.", true);
  }
  if (status === 400 || status === 422 || /invalid request|bad request|validation/.test(message)) {
    return result("INVALID_REQUEST", "The provider rejected the request format.", false, false);
  }
  if (/empty response|no usable response|malformed|unexpected response/.test(message)) {
    return result("MALFORMED_RESPONSE", "The provider returned an unusable response.", true);
  }
  if (status != null && status >= 500) {
    return result("SERVER_ERROR", "The provider is temporarily unavailable.", true);
  }
  if (/econn|enotfound|fetch failed|network|socket|dns|connection reset|unreachable/.test(message)) {
    return result("NETWORK_ERROR", "The provider could not be reached.", true);
  }
  return result("UNKNOWN", "The provider could not complete the request.", false);
}

export function safeErrorLog(error: unknown): string {
  const classified = classifyProviderError(error);
  return `${classified.code}${classified.status ? ` (HTTP ${classified.status})` : ""}`;
}
