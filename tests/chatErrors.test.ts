import assert from "node:assert/strict";
import test from "node:test";
import { ChatRequestError, formatChatFailureForUser } from "../src/services/chatErrors";

test("chat request failures retain backend details and produce a visible recovery message", () => {
  const error = new ChatRequestError("The provider could not complete the request.", {
    status: 503,
    errorCode: "QUOTA_EXHAUSTED",
    quotaLimited: true,
    providerAttempts: [{ provider: "gemini" }],
  });
  assert.equal(error.status, 503);
  assert.match(formatChatFailureForUser(error), /quota/i);
  assert.match(formatChatFailureForUser(error), /Keys & Models/i);
});
