import assert from "node:assert/strict";
import test from "node:test";
import type { ProviderId } from "../src/types";
import { ProviderHealthRegistry } from "../src/server/providers/health";
import { ProviderRouter, ProviderRouterError } from "../src/server/providers/router";
import type { ChatProvider } from "../src/server/providers/types";

function fakeProvider(id: ProviderId, behavior: (params?: any) => Promise<any>): ChatProvider {
  return {
    id,
    listModels: () => [],
    testConnection: async () => ({ ok: true, latencyMs: 1 }),
    chat: behavior,
  };
}

function createRouter(providers: Partial<Record<ProviderId, ChatProvider>>, keys: ProviderId[], health = new ProviderHealthRegistry()) {
  return {
    health,
    router: new ProviderRouter({ providers, getKey: (id) => keys.includes(id) ? "test-key" : undefined, health }),
  };
}

const base = { system: "test", messages: [{ role: "user" as const, content: "hello" }], responseMode: "text" as const };

test("cancellation settles a provider which ignores AbortSignal", async () => {
  const controller = new AbortController();
  const {router}=createRouter({gemini:fakeProvider("gemini",()=>new Promise(()=>{}))},["gemini"]);
  const pending=router.execute({selectedProvider:"gemini",params:{...base,signal:controller.signal},requestId:"ignored-abort"});
  controller.abort(new DOMException("Cancelled","AbortError"));
  await assert.rejects(pending,ProviderRouterError);
});
test("selected provider success reports truthful provider and model metadata", async () => {
  const { router } = createRouter({ gemini: fakeProvider("gemini", async () => ({ text: "ok", modelUsed: "actual-gemini" })) }, ["gemini"]);
  const result = await router.execute({ selectedProvider: "gemini", selectedModel: "requested-gemini", params: base, requestId: "success" });
  assert.equal(result.providerUsed, "gemini");
  assert.equal(result.actualModel, "actual-gemini");
  assert.equal(result.requestedModel, "requested-gemini");
});

test("an internal provider model fallback is reported even without an explicit requested model", async () => {
  const { router } = createRouter({
    gemini: fakeProvider("gemini", async () => ({
      text: "ok",
      modelUsed: "gemini-fallback",
      modelFallbackUsed: true,
    })),
  }, ["gemini"]);
  const result = await router.execute({ selectedProvider: "gemini", params: base, requestId: "model-fallback" });
  assert.equal(result.providerUsed, "gemini");
  assert.equal(result.actualModel, "gemini-fallback");
  assert.equal(result.fallbackUsed, true);
});

test("auth failure falls through to another configured provider", async () => {
  const { router } = createRouter({
    gemini: fakeProvider("gemini", async () => { throw { status: 401, message: "invalid api key" }; }),
    openai: fakeProvider("openai", async () => ({ text: "fallback", modelUsed: "gpt-test" })),
  }, ["gemini", "openai"]);
  const result = await router.execute({ selectedProvider: "gemini", params: base, requestId: "auth-fallback" });
  assert.equal(result.providerUsed, "openai");
  assert.equal(result.fallbackUsed, true);
  assert.equal(result.attempts[0].errorCode, "AUTH_ERROR");
});

test("quota exhaustion opens a circuit and skips repeated paid attempts", async () => {
  let calls = 0;
  const health = new ProviderHealthRegistry();
  const { router } = createRouter({
    gemini: fakeProvider("gemini", async () => { calls++; throw { status: 429, message: "quota exhausted billing" }; }),
    openai: fakeProvider("openai", async () => ({ text: "ok", modelUsed: "gpt-test" })),
  }, ["gemini", "openai"], health);
  await router.execute({ selectedProvider: "gemini", params: base, requestId: "quota-1" });
  const second = await router.execute({ selectedProvider: "gemini", params: base, requestId: "quota-2" });
  assert.equal(calls, 1);
  assert.equal(second.attempts[0].skipped, true);
  assert.equal(health.snapshot("gemini").state, "QUOTA_EXHAUSTED");
});

test("invalid requests stop failover to prevent duplicate bad calls", async () => {
  let fallbackCalls = 0;
  const { router } = createRouter({
    gemini: fakeProvider("gemini", async () => { throw { status: 400, message: "invalid request" }; }),
    openai: fakeProvider("openai", async () => { fallbackCalls++; return { text: "wrong" }; }),
  }, ["gemini", "openai"]);
  await assert.rejects(router.execute({ selectedProvider: "gemini", params: base, requestId: "invalid" }), ProviderRouterError);
  assert.equal(fallbackCalls, 0);
});

test("duplicate request ids share one in-flight provider call", async () => {
  let calls = 0;
  const { router } = createRouter({ gemini: fakeProvider("gemini", async () => {
    calls++;
    await new Promise((resolve) => setTimeout(resolve, 20));
    return { text: "once", modelUsed: "gemini-test" };
  }) }, ["gemini"]);
  const input = { selectedProvider: "gemini" as const, params: base, requestId: "duplicate" };
  const [first, second] = await Promise.all([router.execute(input), router.execute(input)]);
  assert.equal(calls, 1);
  assert.equal(first, second);
});

test("an already-cancelled request does not call a provider", async () => {
  let calls = 0;
  const controller = new AbortController();
  controller.abort();
  const { router } = createRouter({ gemini: fakeProvider("gemini", async () => { calls++; return { text: "late" }; }) }, ["gemini"]);
  await assert.rejects(router.execute({ selectedProvider: "gemini", params: { ...base, signal: controller.signal }, requestId: "cancel" }), ProviderRouterError);
  assert.equal(calls, 0);
});

test("all unavailable providers return structured attempts rather than fake success", async () => {
  const { router } = createRouter({ gemini: fakeProvider("gemini", async () => { throw new Error("network unreachable"); }) }, ["gemini"]);
  await assert.rejects(
    router.execute({ selectedProvider: "gemini", params: base, requestId: "all-fail" }),
    (error: any) => error instanceof ProviderRouterError && error.attempts.length === 2 && error.attempts.every((attempt: any) => attempt.errorCode === "NETWORK_ERROR"),
  );
});

test("transient failures retry once, then recover without invoking fallback", async () => {
  let calls = 0;
  const { router } = createRouter({
    gemini: fakeProvider("gemini", async () => {
      calls++;
      if (calls === 1) throw { status: 503, message: "temporary server error" };
      return { text: "recovered", modelUsed: "gemini-test" };
    }),
    openai: fakeProvider("openai", async () => ({ text: "fallback", modelUsed: "gpt-test" })),
  }, ["gemini", "openai"]);
  const result = await router.execute({ selectedProvider: "gemini", params: base, requestId: "retry-recovery" });
  assert.equal(calls, 2);
  assert.equal(result.providerUsed, "gemini");
  assert.equal(result.text, "recovered");
});

test("conversation history reaches the selected provider unchanged", async () => {
  let received: any[] = [];
  const { router } = createRouter({ gemini: fakeProvider("gemini", async (params) => {
    received = params.messages;
    return { text: "Firebase usually takes a few weeks", modelUsed: "gemini-test" };
  }) }, ["gemini"]);
  const messages = [
    { role: "user" as const, content: "Firebase kya hota hai?" },
    { role: "assistant" as const, content: "Firebase ek backend platform hai." },
    { role: "user" as const, content: "Isko seekhne mein kitna time lagega?" },
  ];
  await router.execute({ selectedProvider: "gemini", params: { ...base, messages }, requestId: "history" });
  assert.deepEqual(received, messages);
});
