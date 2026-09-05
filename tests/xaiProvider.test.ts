import assert from "node:assert/strict";
import test from "node:test";
import { assessXaiApiKeyAcls, xAIProvider } from "../src/server/providers/xai";

test("xAI ACL validation accepts wildcard or explicit chat/model permissions", () => {
  assert.equal(assessXaiApiKeyAcls(["api-key:endpoint:*", "api-key:model:*"]), undefined);
  assert.equal(assessXaiApiKeyAcls(["api-key:endpoint:chat", "api-key:model:grok-4.6"]), undefined);
});

test("xAI ACL validation explains missing permissions precisely", () => {
  assert.match(assessXaiApiKeyAcls([]) || "", /no Chat endpoint or Grok model permission/i);
  assert.match(assessXaiApiKeyAcls(["api-key:model:grok-4.6"]) || "", /lacks Chat endpoint permission/i);
  assert.match(assessXaiApiKeyAcls(["api-key:endpoint:chat"]) || "", /lacks Grok model permission/i);
});

test("xAI provider exposes the current flagship as its default model", () => {
  assert.equal(xAIProvider.listModels()[0]?.id, "grok-4.6");
});
