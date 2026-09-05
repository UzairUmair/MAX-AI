import assert from "node:assert/strict";
import test from "node:test";
import { detectClockIntent, formatClockReply } from "../src/server/clockIntent";
import type { TrustedTimeSnapshot } from "../src/server/timeNow";

const snapshot: TrustedTimeSnapshot = {
  abbreviation: "PKT",
  datetime: "2026-08-24T23:04:30+05:00",
  dayOfWeek: 1,
  dayOfYear: 236,
  dst: false,
  timezone: "Asia/Karachi",
  unixtime: 1787594670,
  utcDatetime: "2026-08-24T18:04:30Z",
  utcOffset: "+05:00",
  weekNumber: 35,
  syncedAt: "2026-08-24T18:04:30Z",
  source: "time.now",
};

test("detects English and Roman Urdu current-time questions", () => {
  assert.equal(detectClockIntent("what time is it?"), "time_now");
  assert.equal(detectClockIntent("achha mujhe batao abhi time kya ho raha hai"), "time_now");
  assert.equal(detectClockIntent("kitne baje hain"), "time_now");
});

test("detects date questions without hijacking unrelated schedule text", () => {
  assert.equal(detectClockIntent("aaj ki tareekh kya hai"), "date_today");
  assert.equal(detectClockIntent("my meeting time is 7 pm"), null);
});

test("formats a trusted Roman Urdu clock response", () => {
  const reply = formatClockReply(snapshot, "time_now", "roman-urdu", "abhi time kya hai");
  assert.match(reply, /11:04:30 PM/);
  assert.match(reply, /Asia\/Karachi/);
  assert.match(reply, /Monday, 24 August 2026/);
});
