import test from "node:test";
import assert from "node:assert/strict";
import { BoundedMessageDeduplicator, jidToPhone, senderPhoneFromKey, shouldAcceptWhatsAppEnvelope } from "../src/server/messaging/providers/baileysWhatsAppProvider";
import { isTrustedWhatsAppNumber, normalizePhoneNumber } from "../src/server/messaging/whatsappSettings";
import { isLocalMessagingRequest } from "../src/server/messaging/localAccess";

test("normalizes safe international WhatsApp recipient numbers", () => {
  assert.equal(normalizePhoneNumber("+92 300-1234567"), "+923001234567");
  assert.equal(normalizePhoneNumber("923001234567"), "+923001234567");
  assert.equal(normalizePhoneNumber("not-a-number"), null);
  assert.equal(normalizePhoneNumber("+123"), null);
  assert.equal(normalizePhoneNumber("03001234567"), null);
  assert.equal(normalizePhoneNumber("923001234567@s.whatsapp.net"), null);
});

test("self messages, status broadcasts, and groups are rejected by safe defaults", () => {
  assert.equal(shouldAcceptWhatsAppEnvelope({ id: "a", remoteJid: "923001234567@s.whatsapp.net", fromMe: true }, true), false);
  assert.equal(shouldAcceptWhatsAppEnvelope({ id: "b", remoteJid: "status@broadcast", fromMe: false }, true), false);
  assert.equal(shouldAcceptWhatsAppEnvelope({ id: "c", remoteJid: "123@g.us", fromMe: false }, true), false);
  assert.equal(shouldAcceptWhatsAppEnvelope({ id: "d", remoteJid: "923001234567@s.whatsapp.net", fromMe: false }, true), true);
  assert.equal(shouldAcceptWhatsAppEnvelope({ id: "e", remoteJid: "123@g.us", fromMe: false }, false), false);
  assert.equal(shouldAcceptWhatsAppEnvelope({ id: "f", remoteJid: "123@newsletter", fromMe: false }, false), false);
});

test("only explicit normalized phone numbers are trusted, never opaque LIDs", () => {
  const settings = { ownerNumber: "+923001234567", allowedNumbers: ["+923111234567"] };
  assert.equal(isTrustedWhatsAppNumber("+92 300 1234567", settings), true);
  assert.equal(isTrustedWhatsAppNumber("+923111234567", settings), true);
  assert.equal(isTrustedWhatsAppNumber("+923221234567", settings), false);
  assert.equal(isTrustedWhatsAppNumber("", settings), false);
  assert.equal(jidToPhone("923001234567:3@s.whatsapp.net"), settings.ownerNumber);
  assert.equal(jidToPhone("923001234567@lid"), undefined);
  assert.equal(senderPhoneFromKey("923001234567@s.whatsapp.net"), settings.ownerNumber);
  assert.equal(senderPhoneFromKey("123456789@lid", "923001234567:7@s.whatsapp.net"), settings.ownerNumber);
  assert.equal(senderPhoneFromKey("123456789@lid"), undefined);
});

test("WhatsApp endpoints reject remote clients, foreign origins and DNS rebinding hosts", () => {
  assert.equal(isLocalMessagingRequest("127.0.0.1", "localhost:3000", "http://localhost:3000", "same-origin"), true);
  assert.equal(isLocalMessagingRequest("::ffff:127.0.0.1", "127.0.0.1:3000"), true);
  assert.equal(isLocalMessagingRequest("192.168.1.2", "localhost:3000"), false);
  assert.equal(isLocalMessagingRequest("127.0.0.1", "attacker.example:3000"), false);
  assert.equal(isLocalMessagingRequest("127.0.0.1", "localhost:3000", "https://attacker.example"), false);
  assert.equal(isLocalMessagingRequest("127.0.0.1", "localhost:3000", "null"), false);
  assert.equal(isLocalMessagingRequest("127.0.0.1", "localhost:3000", undefined, "cross-site"), false);
});

test("message IDs are processed once and the dedupe cache remains bounded", () => {
  const dedupe = new BoundedMessageDeduplicator(2, 1_000);
  assert.equal(dedupe.claim("one", 100), true);
  assert.equal(dedupe.claim("one", 101), false);
  assert.equal(dedupe.claim("two", 102), true);
  assert.equal(dedupe.claim("three", 103), true);
  assert.equal(dedupe.size, 2);
  assert.equal(dedupe.claim("one", 104), true);
  assert.equal(dedupe.claim("expired", 2_000), true);
});
