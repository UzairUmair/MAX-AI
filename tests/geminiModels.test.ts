import assert from "node:assert/strict";
import test from "node:test";
import {
  canFallbackGeminiModel,
  filterAvailableGeminiModels,
  GEMINI_DEFAULT_MODEL,
  GEMINI_FALLBACK_MODELS,
  GEMINI_FALLBACK_MODEL,
  getGeminiModelCandidates,
} from "../src/server/providers/geminiModels";

test("Gemini routing skips configured model labels that the current API key does not expose", () => {
  const candidates = ["gemini-3.7-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"];
  assert.deepEqual(filterAvailableGeminiModels(candidates, ["models/gemini-3.5-flash-lite"]), ["gemini-3.5-flash-lite"]);
});

test("voice requests keep Gemini 3.7 Flash selected and use centralized fallbacks", () => {
  assert.deepEqual(getGeminiModelCandidates(GEMINI_DEFAULT_MODEL, "voice"), [
    GEMINI_DEFAULT_MODEL,
    GEMINI_FALLBACK_MODEL,
    ...GEMINI_FALLBACK_MODELS.slice(1),
  ]);
});

test("Gemini model fallback only handles model-specific or temporary provider failures", () => {
  assert.equal(canFallbackGeminiModel({ status: 429, message: "RESOURCE_EXHAUSTED" }), true);
  assert.equal(canFallbackGeminiModel({ status: 503, message: "high demand" }), true);
  assert.equal(canFallbackGeminiModel({ status: 429 }), true);
  assert.equal(canFallbackGeminiModel({ response: { status: 503 } }), true);
  assert.equal(canFallbackGeminiModel({ statusCode: 404 }), true);
  assert.equal(canFallbackGeminiModel({ status: 401, message: "invalid api key" }), false);
  assert.equal(canFallbackGeminiModel({ status: 429, message: "requests per day quota exceeded" }), false);
  assert.equal(canFallbackGeminiModel({ status: 429, message: "RESOURCE_EXHAUSTED" }, true), false);
});

test("blank model selections use the configured Gemini default", () => {
  assert.equal(getGeminiModelCandidates("   ")[0], GEMINI_DEFAULT_MODEL);
});
