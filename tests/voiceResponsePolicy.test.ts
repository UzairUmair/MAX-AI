import test from "node:test";
import assert from "node:assert/strict";
import { classifyVoiceAnswerDepth, voiceAnswerBudget } from "../src/server/voiceResponsePolicy";

test("casual and weather voice questions stay brief", () => {
  assert.equal(classifyVoiceAnswerDepth("Kya kar rahe ho?"), "brief");
  assert.equal(classifyVoiceAnswerDepth("Aaj Karachi ka weather kya hai?"), "brief");
  assert.equal(voiceAnswerBudget("brief"), 180);
});

test("code, tutorials, and troubleshooting receive a deep budget", () => {
  assert.equal(classifyVoiceAnswerDepth("Give me Firebase authentication code with a detailed explanation"), "deep");
  assert.equal(classifyVoiceAnswerDepth("Debug and fix this API architecture step by step"), "deep");
  assert.equal(voiceAnswerBudget("deep"), 8192);
});
