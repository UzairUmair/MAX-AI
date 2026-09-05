import assert from "node:assert/strict";
import test from "node:test";
import { requireProviderText } from "../src/server/providers/types";

test("provider responses are trimmed before reaching MAX", () => {
  assert.equal(requireProviderText("  jawab tayyar hai  ", "Test Provider"), "jawab tayyar hai");
});

test("empty provider output is treated as a failure, not a fake success", () => {
  assert.throws(() => requireProviderText("   ", "Test Provider"), /empty response/i);
  assert.throws(() => requireProviderText(undefined, "Test Provider"), /empty response/i);
});
