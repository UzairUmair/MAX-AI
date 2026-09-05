import assert from "node:assert/strict";
import test from "node:test";
import { hasRestorableWhatsAppSession } from "../src/server/messaging/providers/baileysWhatsAppProvider";

test("QR-linked session restores even when Baileys registered flag stays false", () => {
  const creds = { registered: false, me: { id: "923001234567:1@s.whatsapp.net" }, noiseKey: {}, signedIdentityKey: {}, signedPreKey: {}, advSecretKey: "test-fixture" };
  assert.equal(hasRestorableWhatsAppSession(creds), true);
  assert.equal(hasRestorableWhatsAppSession({ ...creds, me: undefined }), false);
  assert.equal(hasRestorableWhatsAppSession({ ...creds, noiseKey: undefined }), false);
  assert.equal(hasRestorableWhatsAppSession({ registered: true }), false);
  assert.equal(hasRestorableWhatsAppSession(null), false);
});
