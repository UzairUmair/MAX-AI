import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { WhatsAppService } from "../src/server/messaging/whatsappService";
import { isTrustedWhatsAppNumber } from "../src/server/messaging/whatsappSettings";
import type { IncomingMessageHandler, IncomingMessagingMessage, MessagingProvider } from "../src/server/messaging/types";
import type { WhatsAppSettings } from "../src/types";
import { screenControlService } from "../src/server/screenControl";

function fixture(t: { after: (fn: () => void) => void }) {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "max-wa-test-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  let settings: WhatsAppSettings = { enabled: true, autoReconnect: false, aiAutoReply: true, allowOwnerCommands: true,
    allowUnknownContacts: false, ignoreGroupChats: true, showTypingIndicator: true, markMessagesRead: false,
    ownerNumber: "+923001234567", allowedNumbers: [] };
  let incoming: IncomingMessageHandler = async () => undefined;
  const sent: { to: string; text: string }[] = [];
  let receipt: (update: import("../src/server/messaging/types").DeliveryUpdate)=>void=()=>{};
  const provider: MessagingProvider = {
    getStatus: () => ({ connected: true, configured: true, state: "CONNECTED", sessionStored: false,
      transport: "WHATSAPP WEB / BAILEYS", reconnectAttempt: 0, settings }),
    connect: async () => undefined, reconnect: async () => undefined, disconnect: async () => undefined, logout: async () => undefined,
    setIncomingHandler: (handler) => { incoming = handler; }, onStatusChange: () => undefined,
    setDeliveryHandler:handler=>{receipt=handler;},
    sendTyping: async () => undefined, markRead: async () => undefined,
    sendMessage: async (to, text) => { sent.push({ to, text }); return { success: true, messageId: `reply-${sent.length}` }; },
  };
  const service = new WhatsAppService({ provider, messageFile: path.join(directory, "messages.json"), settingsStore: {
    get: () => structuredClone(settings), update: (patch) => { settings = { ...settings, ...patch }; return settings; },
    isTrusted: (number) => isTrustedWhatsAppNumber(number, settings),
  } });
  const message = (id: string, patch: Partial<IncomingMessagingMessage> = {}): IncomingMessagingMessage => ({
    id, senderJid: "923001234567@s.whatsapp.net", senderNumber: settings.ownerNumber, timestamp: Date.now(),
    text: id, fromMe: false, isGroup: false, type: "text", ...patch,
  });
  return { service, provider, sent, message, receipt:(update: import("../src/server/messaging/types").DeliveryUpdate)=>receipt(update), receive: (item: IncomingMessagingMessage) => incoming(item) };
}

test("delivery receipts persist and never downgrade READ to SENT",async t=>{
  const f=fixture(t);const sent=await f.service.sendMessage("+923001234567","test");
  f.receipt({id:sent.messageId!,status:"DELIVERED"});assert.equal(f.service.getMessages()[0].status,"DELIVERED");
  f.receipt({id:sent.messageId!,status:"READ"});f.receipt({id:sent.messageId!,status:"SENT"});assert.equal(f.service.getMessages()[0].status,"READ");
});
test("receipt racing ahead of send response is retained",async t=>{
  const f=fixture(t);f.provider.sendMessage=async()=>{f.receipt({id:"fast",status:"DELIVERED"});return {success:true,messageId:"fast"};};
  await f.service.sendMessage("+923001234567","test");assert.equal(f.service.getMessages()[0].status,"DELIVERED");
});

test("unconfirmed manual delivery is recorded failed and never retried automatically", async t => {
  const f=fixture(t); let calls=0;
  f.provider.sendMessage=async()=>{ calls++; throw new Error("transport disconnected"); };
  const result=await f.service.sendMessage("+923001234567","test");
  assert.equal(calls,1); assert.equal(result.ok,false); assert.equal(result.code,"SEND_UNCONFIRMED");
  assert.equal(f.service.getMessages()[0].status,"FAILED");
});
test("failed inbound reply does not send a second generic error message", async t => {
  const f=fixture(t); let calls=0;
  f.provider.sendMessage=async()=>{ calls++; throw new Error("transport disconnected"); };
  f.service.setInboundProcessor(async()=>"A useful answer");
  await f.receive(f.message("failed-delivery"));
  assert.equal(calls,1);
});
test("unknown contacts, self messages, groups and duplicate messages cannot trigger replies", async (t) => {
  const f = fixture(t);
  let calls = 0;
  f.service.setInboundProcessor(async ({ trusted, allowCommands }) => {
    assert.equal(trusted, true); assert.equal(allowCommands, true); calls++; return "hello";
  });
  await f.receive(f.message("unknown", { senderNumber: "+923111234567" }));
  await f.receive(f.message("self", { fromMe: true }));
  await f.receive(f.message("group", { isGroup: true }));
  await f.receive(f.message("owner"));
  await f.receive(f.message("owner"));
  assert.equal(calls, 1);
  assert.equal(f.sent.length, 1);
});

test("incoming alerts remain independent of AI reply authorization", async t => {
  const f = fixture(t); const events: string[] = [];
  f.service.setIncomingObserver(m => events.push(m.id));
  f.service.setInboundProcessor(async () => { throw new Error("AI must not run"); });
  await f.service.updateSettings({aiAutoReply:false});
  await f.receive(f.message("alert",{senderNumber:"+12025550101"}));
  await f.receive(f.message("alert",{senderNumber:"+12025550101"}));
  await f.receive(f.message("group",{isGroup:true}));
  assert.deepEqual(events,["alert"]); assert.equal(f.sent.length,0);
});

test("explicitly allowed unknown conversation never receives command permission", async (t) => {
  const f = fixture(t);
  await f.service.updateSettings({ allowUnknownContacts: true });
  f.service.setInboundProcessor(async ({ trusted, allowCommands }) => {
    assert.equal(trusted, false); assert.equal(allowCommands, false); return "chat only";
  });
  await f.receive(f.message("unknown", { senderNumber: "+923111234567" }));
  assert.equal(f.sent[0].text, "chat only");
});

test("same-sender messages remain ordered and excessive replies are bounded", async (t) => {
  const f = fixture(t);
  const order: string[] = [];
  f.service.setInboundProcessor(async ({ message }) => { order.push(message.id); await Promise.resolve(); return message.text; });
  await Promise.all(Array.from({ length: 10 }, (_, i) => f.receive(f.message(`message-${i}`))));
  assert.deepEqual(order, Array.from({ length: 8 }, (_, i) => `message-${i}`));
  assert.equal(f.sent.length, 8);
});

test("disconnect invalidates an in-flight AI reply", async (t) => {
  const f = fixture(t);
  let complete!: (text: string) => void;
  let entered!: () => void;
  const started = new Promise<void>((resolve) => { entered = resolve; });
  f.service.setInboundProcessor(() => { entered(); return new Promise<string>((resolve) => { complete = resolve; }); });
  const pending = f.receive(f.message("pending"));
  await started;
  await f.service.disconnect();
  complete("stale reply");
  await pending;
  assert.equal(f.sent.length, 0);
});

test("invalid manual recipients never reach transport or transmission history", async (t) => {
  const f = fixture(t);
  assert.equal((await f.service.sendMessage("raw@jid", "hello")).code, "INVALID_RECIPIENT");
  assert.equal((await f.service.sendMessage("+923001234567", "")).code, "INVALID_MESSAGE");
  assert.equal(f.sent.length, 0);
  assert.equal(f.service.getMessages().length, 0);
});

test("slow read receipts and typing do not block AI or message sending", async (t) => {
  const f = fixture(t);
  f.provider.markRead = () => new Promise<void>(() => undefined);
  f.provider.sendTyping = () => new Promise<void>(() => undefined);
  await f.service.updateSettings({ markMessagesRead: true, showTypingIndicator: true });
  f.service.setInboundProcessor(async () => "fast reply");
  let timer: ReturnType<typeof setTimeout>;
  try {
    await Promise.race([f.receive(f.message("fast")), new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error("Optional metadata blocked reply")), 1000); })]);
    assert.equal(f.sent[0].text, "fast reply");
  } finally { clearTimeout(timer!); }
});

test("WhatsApp confirmations cannot approve actions from another conversation", async () => {
  const scope = "whatsapp:test-owner";
  const pending = await screenControlService.route("close browser", { dryRun: true, scope });
  assert.equal(pending.requiresConfirmation, true);
  assert.equal((await screenControlService.confirm(pending.confirmationId!)).ok, false);
  const other = await screenControlService.route("confirm", { dryRun: true, scope: "whatsapp:other" });
  assert.notEqual(other.ok, true);
  const same = await screenControlService.route("confirm", { dryRun: true, scope });
  assert.equal(same.ok, true);
});
