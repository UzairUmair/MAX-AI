import assert from "node:assert/strict";
import test from "node:test";
import { PublicApiRouter } from "../src/server/publicApis/router";
import { PublicApiError, type PublicApiAdapter, type PublicApiRequestContext } from "../src/server/publicApis/types";

const context: PublicApiRequestContext = { query: "status now", normalizedQuery: "status now", preferredLanguage: "english", responseMode: "text" };
const adapter = (id: string, priority: number, execute: PublicApiAdapter["execute"]): PublicApiAdapter => ({
  definition: { id, name: id, category: "test", description: "test", homepage: `https://${id}.example`, auth: "none", https: true, cors: "yes", enabledByDefault: true, requiresSecret: false, capabilities: ["status"], priority, timeoutMs: 100, cacheTtlMs: 1_000 },
  match: () => ({ score: 90, capability: "status", params: { target: "same" } }),
  execute,
  test: async (fetcher) => execute({ score: 100, capability: "status", params: { target: "test" } }, context, fetcher),
});

test("router falls through to the next adapter with the same capability", async () => {
  const first = adapter("first", 100, async () => { throw new PublicApiError("HTTP_ERROR", "failed", 500); });
  const second = adapter("second", 90, async () => ({ ok: true, provider: "second", category: "test", capability: "status", summary: "working", sources: [], fetchedAt: new Date().toISOString() }));
  const result = await new PublicApiRouter({ adapters: [first, second] }).route(context);
  assert.equal(result.handled, true);
  assert.equal(result.result?.provider, "second");
  assert.equal(result.attempts?.[0].errorCode, "HTTP_ERROR");
});

test("router caches repeated structured requests", async () => {
  let calls = 0;
  const single = adapter("cached", 100, async () => { calls++; return { ok: true, provider: "cached", category: "test", capability: "status", summary: "working", sources: [], fetchedAt: new Date().toISOString() }; });
  const router = new PublicApiRouter({ adapters: [single] });
  await router.route(context);
  const second = await router.route(context);
  assert.equal(calls, 1);
  assert.equal(second.result?.cached, true);
});

test("global and per-provider disable switches prevent execution", async () => {
  let calls = 0;
  const single = adapter("toggle", 100, async () => { calls++; return { ok: true, provider: "toggle", category: "test", capability: "status", summary: "working", sources: [], fetchedAt: new Date().toISOString() }; });
  const router = new PublicApiRouter({ adapters: [single] });
  assert.equal((await router.route(context, { enabled: false })).matched, false);
  assert.equal((await router.route(context, { providers: { toggle: false } })).matched, false);
  assert.equal(calls, 0);
});

