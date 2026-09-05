import assert from "node:assert/strict";
import test from "node:test";
import { BoundedTtlCache } from "../src/server/publicApis/cache";

test("TTL cache expires values and refreshes LRU order", () => {
  let now = 100;
  const cache = new BoundedTtlCache<number>(2, () => now);
  cache.set("a", 1, 50);
  cache.set("b", 2, 50);
  assert.equal(cache.get("a"), 1);
  cache.set("c", 3, 50);
  assert.equal(cache.get("b"), undefined);
  assert.equal(cache.get("a"), 1);
  now = 151;
  assert.equal(cache.get("a"), undefined);
  assert.equal(cache.get("c"), undefined);
});

