import assert from "node:assert/strict";
import test from "node:test";
import { RecipientDirectory } from "../src/server/messaging/recipientDirectory";

test("repeated and concurrent sends need just one recipient network lookup", async () => {
  const directory = new RecipientDirectory();
  let lookups = 0;
  const lookup = async () => { lookups++; return "123@s.whatsapp.net"; };
  const results = await Promise.all([directory.resolve("+123", lookup), directory.resolve("+123", lookup)]);
  assert.equal(lookups, 1);
  assert.ok(results.every((result) => result.jid === "123@s.whatsapp.net"));
  assert.equal((await directory.resolve("+123", lookup)).cached, true);
  assert.equal(lookups, 1);
});

test("verified incoming recipient skips lookup; logout clears verification", async () => {
  const directory = new RecipientDirectory();
  directory.remember("+123", "opaque@lid");
  let lookups = 0;
  const lookup = async () => { lookups++; return "123@s.whatsapp.net"; };
  assert.equal((await directory.resolve("+123", lookup)).jid, "opaque@lid");
  assert.equal(lookups, 0);
  directory.clear();
  await directory.resolve("+123", lookup);
  assert.equal(lookups, 1);
});

test("lookup timeout is bounded and a late completion does not populate the cache", async () => {
  const directory = new RecipientDirectory(60000, 10, 10);
  let finish!: (jid: string) => void;
  await assert.rejects(directory.resolve("+123", () => new Promise((resolve) => { finish = resolve; })), /RECIPIENT_LOOKUP_TIMEOUT/);
  finish("stale@s.whatsapp.net");
  await Promise.resolve();
  const result = await directory.resolve("+123", async () => "fresh@s.whatsapp.net");
  assert.equal(result.jid, "fresh@s.whatsapp.net");
  assert.equal(result.cached, false);
});

test("cache is bounded and invalid numbers are never cached as registered", async () => {
  const directory = new RecipientDirectory(60000, 1);
  directory.remember("a", "a@s.whatsapp.net");
  directory.remember("b", "b@s.whatsapp.net");
  let calls = 0;
  const missing = async () => { calls++; return null; };
  await directory.resolve("a", missing);
  await directory.resolve("a", missing);
  assert.equal(calls, 2);
});

test("clearing a session during lookup prevents reuse of its result", async () => {
  const directory = new RecipientDirectory();
  let finish!: (jid: string) => void;
  const pending = directory.resolve("a", () => new Promise((resolve) => { finish = resolve; }));
  await Promise.resolve();
  directory.clear();
  finish("old@s.whatsapp.net");
  await pending;
  assert.equal((await directory.resolve("a", async () => "new@s.whatsapp.net")).cached, false);
});
