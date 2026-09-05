import assert from "node:assert/strict";
import test from "node:test";
import { evaluateWakeDetection, isWakePhraseMatch } from "../src/voice/wakeDetection";

test("a retained wake timestamp is only a startup baseline", () => {
  const first = evaluateWakeDetection({ initialized: false, lastDetectedAt: null }, "old-event");
  assert.equal(first.shouldOpen, false);
  assert.deepEqual(first.next, { initialized: true, lastDetectedAt: "old-event" });
});

test("a genuinely new wake event opens once", () => {
  const state = { initialized: true, lastDetectedAt: "old-event" };
  const fresh = evaluateWakeDetection(state, "new-event");
  assert.equal(fresh.shouldOpen, true);
  assert.equal(evaluateWakeDetection(fresh.next, "new-event").shouldOpen, false);
});

test("normal command-center conversation is not a wake phrase", () => {
  assert.equal(isWakePhraseMatch("open command center settings", 0.75), false);
  assert.equal(isWakePhraseMatch("hey max", 0.75), true);
  assert.equal(isWakePhraseMatch("hey mac", 0.75), true);
});

