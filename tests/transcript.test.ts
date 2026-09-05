import assert from "node:assert/strict";
import test from "node:test";
import { cleanVoiceTranscript, isStaleRealtimeCommit, preferCompleteVoiceTranscript } from "../src/voice/transcript";
import { romanizeUrduScript } from "../src/utils/romanUrdu";

test("removes an adjacent repeated Urdu command", () => {
  assert.equal(
    cleanVoiceTranscript("kya kar rahe ho? kya kar rahe ho? sun raha hoon"),
    "kya kar rahe ho? sun raha hoon",
  );
});

test("removes repeated single words without changing normal speech", () => {
  assert.equal(cleanVoiceTranscript("Hello, hello. MAX meri baat suno"), "Hello, MAX meri baat suno");
  assert.equal(cleanVoiceTranscript("VS Code khol do please"), "VS Code khol do please");
});

test("collapses a phrase repeated more than twice", () => {
  assert.equal(cleanVoiceTranscript("hey max hey max hey max open chrome"), "hey max open chrome");
});

test("converts Scribe Hindi-script output into WhatsApp-style Roman Urdu", () => {
  assert.equal(romanizeUrduScript("क्या कर रहे हो"), "kya kar rahe ho");
  assert.equal(romanizeUrduScript("यूट्यूब खोलो"), "youtube kholo");
  assert.equal(romanizeUrduScript("वी एस कोड खोलो"), "V S code kholo");
});

test("keeps the fuller realtime partial when a fast Urdu commit is clipped", () => {
  assert.equal(
    preferCompleteVoiceTranscript("suno", "suno meri baat zara"),
    "suno meri baat zara",
  );
  assert.equal(
    preferCompleteVoiceTranscript("VS Code khol do", "VS Code khol do"),
    "VS Code khol do",
  );
});

test("ignores a delayed previous realtime commit only when no fresh speech preceded it", () => {
  assert.equal(isStaleRealtimeCommit("kya kar rahe ho", "Kya kar rahe ho?", false), true);
  assert.equal(isStaleRealtimeCommit("kya kar rahe ho", "kya kar rahe ho", true), false);
  assert.equal(isStaleRealtimeCommit("weather batao", "kya kar rahe ho", false), false);
});
