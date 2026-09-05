import assert from "node:assert/strict";
import test from "node:test";
import { extractMemoryLocally } from "../src/server/memoryExtraction";
import { isDuplicateMemory } from "../src/utils/memoryDedup";
import type { MemoryItem } from "../src/types";

test("automatically captures a Roman Urdu education and admission fact", () => {
  const result = extractMemoryLocally("Main Ashreitech Academy mein DSTP Web Development admission entry test dene gaya tha");
  assert.equal(result.shouldStore, true);
  assert.equal(result.category, "Projects");
  assert.equal(result.importance, "HIGH");
  assert.match(result.summary || "", /Ashreitech Academy/i);
  assert.match(result.summary || "", /DSTP Web Development/i);
});

test("does not store an ordinary transient question", () => {
  assert.deepEqual(extractMemoryLocally("abhi kya time ho raha hai"), { shouldStore: false });
});

test("prevents the same automatic memory from being inserted twice", () => {
  const existing = [{ content: "Education update: Main Ashreitech Academy mein admission le raha hu" }] as MemoryItem[];
  assert.equal(isDuplicateMemory({ content: "Main Ashreitech Academy mein admission le raha hu" }, existing), true);
});
