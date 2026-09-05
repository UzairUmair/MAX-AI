import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_CLOCK_TIMEZONE, normalizeTimeZone } from "../src/server/timeNow";

test("clock defaults to Karachi when no timezone is supplied", () => {
  assert.equal(normalizeTimeZone(undefined), DEFAULT_CLOCK_TIMEZONE);
  assert.equal(normalizeTimeZone("   "), DEFAULT_CLOCK_TIMEZONE);
});

test("clock accepts valid IANA timezone identifiers", () => {
  assert.equal(normalizeTimeZone("Asia/Karachi"), "Asia/Karachi");
  assert.equal(normalizeTimeZone("America/New_York"), "America/New_York");
});

test("clock rejects malformed or unknown timezone identifiers", () => {
  assert.throws(() => normalizeTimeZone("not-a-zone"), /IANA timezone/);
  assert.throws(() => normalizeTimeZone("Asia/Definitely_Not_Real"), /Unknown IANA timezone/);
});
