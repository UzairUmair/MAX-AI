import assert from "node:assert/strict";
import test from "node:test";
import { shouldUseBrowserSpeechFallback } from "../src/services/maxSpeech";

test("an interrupted Gemini turn never starts Web Speech for the cancelled text", () => {
  assert.equal(shouldUseBrowserSpeechFallback(4, 5, new Error("Speech interrupted")), false);
  assert.equal(shouldUseBrowserSpeechFallback(5, 5, new Error("Audio playback canceled")), false);
});

test("a genuine hosted speech failure can still use Web Speech", () => {
  assert.equal(shouldUseBrowserSpeechFallback(5, 5, new Error("Gemini HTTP 503")), true);
});
