import assert from "node:assert/strict";
import test from "node:test";
import { classifyProviderError } from "../src/server/providers/errors";

test("provider errors distinguish auth, quota, rate limit, timeout, and malformed output", () => {
  assert.equal(classifyProviderError({ status: 400, message: "bad request" }).code, "INVALID_REQUEST");
  assert.equal(classifyProviderError({ status: 401, message: "invalid api key" }).code, "AUTH_ERROR");
  assert.equal(classifyProviderError({ status: 429, message: "insufficient_quota billing" }).code, "QUOTA_EXHAUSTED");
  assert.equal(classifyProviderError({ status: 429, message: "requests per minute rate limit" }).code, "RATE_LIMITED");
  assert.equal(classifyProviderError({ status: 429, message: "RESOURCE_EXHAUSTED" }).code, "RATE_LIMITED");
  assert.equal(classifyProviderError({ status: 403, message: "permission denied" }).code, "PERMISSION_DENIED");
  assert.equal(classifyProviderError({ status: 404, message: "model not found" }).code, "MODEL_UNAVAILABLE");
  assert.equal(classifyProviderError({ status: 408, message: "request expired" }).code, "TIMEOUT");
  assert.equal(classifyProviderError({ status: 500, message: "server failure" }).code, "SERVER_ERROR");
  assert.equal(classifyProviderError({ status: 503, message: "high demand" }).code, "SERVER_ERROR");
  assert.equal(classifyProviderError(new Error("fetch failed: ECONNRESET")).code, "NETWORK_ERROR");
  assert.equal(classifyProviderError(new DOMException("timed out", "TimeoutError")).code, "TIMEOUT");
  assert.equal(classifyProviderError(new Error("Provider returned an empty response")).code, "MALFORMED_RESPONSE");
});

test("structured Gemini quota metadata distinguishes minute and daily limits", () => {
  const error = (quotaId: string, retryDelay = "2.5s") => ({
    status: 429,
    message: JSON.stringify({ error: { code: 429, status: "RESOURCE_EXHAUSTED", details: [
      { "@type": "type.googleapis.com/google.rpc.QuotaFailure", violations: [{ quotaId, quotaMetric: quotaId }] },
      { "@type": "type.googleapis.com/google.rpc.RetryInfo", retryDelay },
    ] } }),
  });
  const rpm = classifyProviderError(error("GenerateRequestsPerMinutePerProjectPerModel-FreeTier"));
  assert.equal(rpm.code, "RATE_LIMITED");
  assert.equal(rpm.quota?.kind, "RPM");
  assert.equal(rpm.retryAfterMs, 2500);
  const tpm = classifyProviderError(error("GenerateContentInputTokensPerMinutePerProjectPerModel-FreeTier"));
  assert.equal(tpm.quota?.kind, "TPM");
  const rpd = classifyProviderError(error("GenerateRequestsPerDayPerProjectPerModel-FreeTier"));
  assert.equal(rpd.code, "QUOTA_EXHAUSTED");
  assert.equal(rpd.quota?.kind, "RPD");
});

test("context and safety errors do not fan out to unrelated providers", () => {
  assert.equal(classifyProviderError(new Error("maximum context length exceeded")).failoverAllowed, false);
  assert.equal(classifyProviderError(new Error("blocked by content safety policy")).failoverAllowed, false);
});

test("public provider errors never contain raw secret-bearing messages", () => {
  const result = classifyProviderError({ status: 401, message: "token sk-secret-value rejected" });
  assert.equal(result.publicMessage.includes("sk-secret-value"), false);
});
