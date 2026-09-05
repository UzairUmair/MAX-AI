import assert from "node:assert/strict";
import test from "node:test";
import { batchCaptureDecision, canArmVoiceIdle, voiceIdleTimeoutSeconds, shouldSubmitSpeechRecognitionResult, VoiceSessionCoordinator, VoiceIdleDeadline, fatalMicError, classifyMicFailure, micRecoveryDelayMs, realtimeFallbackCooldownMs, realtimeMicNeedsRecovery } from "../src/voice/voiceSession";

test("idle timeout defaults to 18 seconds and only runs in ready states", () => {
  assert.equal(voiceIdleTimeoutSeconds(undefined), 18);
  assert.equal(voiceIdleTimeoutSeconds(NaN), 18);
  assert.equal(voiceIdleTimeoutSeconds(30), 20);
  assert.equal(voiceIdleTimeoutSeconds(1000), 20);
  assert.equal(voiceIdleTimeoutSeconds(-1), 15);
  for (const phase of ["initializing-mic", "speech-detected", "transcribing", "thinking", "speaking", "stopped", "error"] as const) {
    assert.equal(canArmVoiceIdle(phase, false), false, phase);
  }
  assert.equal(canArmVoiceIdle("listening", false), true);
  assert.equal(canArmVoiceIdle("idle", false), true);
  assert.equal(canArmVoiceIdle("idle", true), false);
});

test("one inactivity deadline survives silent recovery and expires at 18 seconds", t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  let expired = 0;
  const clock = new VoiceIdleDeadline(() => expired++, Date.now, setTimeout, clearTimeout);
  clock.update("listening", false, 18000);
  t.mock.timers.tick(10000);
  clock.update("recovering", false, 18000);
  t.mock.timers.tick(250);
  clock.update("listening", false, 18000);
  t.mock.timers.tick(6750); assert.equal(expired, 0);
  // Background render/poll calls cannot keep extending the deadline.
  clock.update("listening", false, 18000);
  t.mock.timers.tick(1000); assert.equal(expired, 1);
  t.mock.timers.tick(60000); assert.equal(expired, 1);
});

test("browser timer callbacks are invoked without binding VoiceIdleDeadline as this", () => {
  let timer: (() => void) | undefined;
  const schedule = function (this: unknown, callback: () => void) {
    assert.equal(this, undefined);
    timer = callback;
    return 7 as any;
  };
  const unschedule = function (this: unknown, id: any) {
    assert.equal(this, undefined);
    assert.equal(id, 7);
  };
  const clock = new VoiceIdleDeadline(() => undefined, () => 0, schedule, unschedule);
  clock.update("listening", false, 18000);
  assert.ok(timer);
  clock.suspend();
});

test("provisional speech pauses the existing deadline instead of letting noise renew it", t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  let expired = 0;
  const clock = new VoiceIdleDeadline(() => expired++, Date.now, setTimeout, clearTimeout);
  clock.update("listening", false, 18000);
  t.mock.timers.tick(17000);
  clock.update("speech-detected", false, 18000);
  t.mock.timers.tick(5000);
  assert.equal(clock.remainingSeconds(), 0);
  assert.equal(expired, 0);
  clock.update("listening", false, 18000);
  t.mock.timers.tick(0);
  assert.equal(expired, 1);
});

test("meaningful speech and busy TTS/tools reset deadline only on return to listening", t => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 0 });
  let expired = 0;
  const clock = new VoiceIdleDeadline(() => expired++, Date.now, setTimeout, clearTimeout);
  for (const phase of ["speech-detected", "transcribing", "thinking", "speaking", "external-call"] as const) {
    clock.update("listening", false, 18000); t.mock.timers.tick(10000);
    clock.update(phase, true, 18000); t.mock.timers.tick(60000); assert.equal(expired, 0);
    clock.update("listening", false, 18000); t.mock.timers.tick(17000); assert.equal(expired, 0);
    clock.clear();
  }
  clock.update("listening", false, 18000); t.mock.timers.tick(18000); assert.equal(expired, 1);
});

test("permission/device failures stop retries while transport failures may recover", () => {
  for (const name of ["NotAllowedError", "NotFoundError", "not-allowed", "audio-capture"]) assert.equal(fatalMicError(name), true);
  for (const name of ["AbortError", "NotReadableError", "network", "no-speech"]) assert.equal(fatalMicError(name), false);
});

test("timeouts remain recoverable with bounded exponential backoff", () => {
  for (const error of ["timeout", "ERROR: TIMEOUT", { name: "AbortError" }, { error: "network" }, new Error("Realtime Scribe connection timed out")]) {
    assert.equal(classifyMicFailure(error), "recoverable-transport");
  }
  assert.equal(classifyMicFailure({ name: "NotAllowedError" }), "fatal-device");
  assert.deepEqual([1, 2, 3, 4, 20].map(micRecoveryDelayMs), [250, 500, 1000, 2000, 8000]);
});

test("realtime disconnects use recorder fallback instead of a reconnect loop", () => {
  assert.deepEqual([1, 2, 3, 10].map(realtimeFallbackCooldownMs), [30_000, 60_000, 90_000, 120_000]);
});

test("stale callbacks cannot mutate a newer voice session", () => {
  const coordinator = new VoiceSessionCoordinator();
  const first = coordinator.begin();
  const second = coordinator.begin();
  assert.equal(coordinator.transition(first.id, "transcribing"), null);
  assert.deepEqual(coordinator.transition(second.id, "listening"), { id: second.id, phase: "listening" });
});

test("the same transcript is claimed only once per session", () => {
  const coordinator = new VoiceSessionCoordinator();
  const session = coordinator.begin("listening");
  assert.equal(coordinator.claimTranscript(session.id, "  VS Code khol do "), true);
  assert.equal(coordinator.claimTranscript(session.id, "vs   code KHOL do"), false);
});

test("stopping invalidates every pending callback", () => {
  const coordinator = new VoiceSessionCoordinator();
  const session = coordinator.begin("thinking");
  coordinator.stop();
  assert.equal(coordinator.isCurrent(session.id), false);
  assert.equal(coordinator.transition(session.id, "speaking"), null);
});

test("interim speech is display-only and final speech is submitted once", () => {
  assert.equal(shouldSubmitSpeechRecognitionResult(false, "kya haal hai"), false);
  assert.equal(shouldSubmitSpeechRecognitionResult(true, "   "), false);
  assert.equal(shouldSubmitSpeechRecognitionResult(true, "kya haal hai"), true);
});

test("normal silence does not cycle the microphone and dead realtime tracks self-identify", () => {
  assert.equal(batchCaptureDecision(false, 19_999, 19_999), "continue");
  assert.equal(batchCaptureDecision(false, 20_000, 20_000), "discard");
  assert.equal(batchCaptureDecision(true, 3_000, 950), "submit");
  assert.equal(batchCaptureDecision(true, 12_000, 0), "submit");
  assert.equal(realtimeMicNeedsRecovery({ isMuted: false, _mediaStreamTrack: { enabled: true, readyState: "live" } }), false);
  assert.equal(realtimeMicNeedsRecovery({ isMuted: false }), true);
  assert.equal(realtimeMicNeedsRecovery({ isMuted: true }), true);
  assert.equal(realtimeMicNeedsRecovery({ _mediaStreamTrack: { enabled: false, readyState: "live" } }), true);
  assert.equal(realtimeMicNeedsRecovery({ _mediaStreamTrack: { enabled: true, readyState: "ended" } }), true);
});
