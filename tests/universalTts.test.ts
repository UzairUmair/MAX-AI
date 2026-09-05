import test from "node:test";
import assert from "node:assert/strict";
import { detectSpeechLanguage, normalizeRomanUrdu, normalizeSpeechText } from "../src/server/tts/speechTextNormalizer";

const cases: Array<[string, string]> = [
  ["Main YouTube open kar raha hoon.", "میں YouTube اوپن کر رہا ہوں۔"],
  ["Aap ka Wi-Fi connect nahi ho raha.", "آپ کا Wi-Fi کنیکٹ نہیں ہو رہا۔"],
  ["Battery 20 percent reh gayi hai.", "Battery 20 percent رہ گئی ہے۔"],
  ["Chrome successfully open ho gaya hai.", "Chrome successfully اوپن ہو گیا ہے۔"],
  ["Uzair, aaj weather bohat acha hai.", "Uzair، آج weather بہت اچھا ہے۔"],
  ["Gemini API quota exceed ho gaya hai.", "Gemini API quota exceed ہو گیا ہے۔"],
  ["Bluetooth connect kar doon?", "Bluetooth کنیکٹ کر دوں؟"],
  ["Volume thora increase kar doon?", "Volume تھوڑا increase کر دوں؟"],
  ["File download complete ho gayi hai.", "File download complete ہو گئی ہے۔"],
  ["MAX settings open karo.", "MAX settings اوپن کرو۔"],
];

test("detects English, Urdu, Hindi, and Roman Urdu", () => {
  assert.equal(detectSpeechLanguage("The download is complete."), "english");
  assert.equal(detectSpeechLanguage("میں نے یوٹیوب کھول دیا ہے۔"), "urdu");
  assert.equal(detectSpeechLanguage("नमस्ते सर, आप कैसे हैं?"), "hindi");
  assert.equal(detectSpeechLanguage("Aap kya kar rahe hain?"), "roman-urdu");
});

test("converts required Roman Urdu cases while preserving protected terms", () => {
  for (const [input, expected] of cases) assert.equal(normalizeRomanUrdu(input), expected, input);
});

test("keeps display text separate from hidden speech text", () => {
  const normalized = normalizeSpeechText(cases[0][0]);
  assert.equal(normalized.displayText, cases[0][0]);
  assert.equal(normalized.speechText, cases[0][1]);
});

test("does not apply an Urdu accent transform to English", () => {
  const input = "I've opened YouTube for you.";
  assert.deepEqual(normalizeSpeechText(input), { displayText: input, speechText: input, language: "english", confidence: 1 });
});
