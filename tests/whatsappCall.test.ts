import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { WhatsAppCallService, WhatsAppWebCallProvider, callPrivacyStore, type WhatsAppWebAutomation, type WebCallRunResult } from "../src/server/messaging/whatsappWebCall";
import { parseWhatsAppCall } from "../src/voice/whatsappCallIntent";
import { WhatsAppCommandRouter } from "../src/server/whatsappCommand";
import { extractIncoming } from "../src/server/messaging/providers/baileysWhatsAppProvider";

const contact = { id: "test-contact", name: "Test Contact", phone: "+12025550101", aliases: [], relationship: "other", notes: "", favorite: false, whatsappEnabled: true, alerts: true, voiceAlerts: null } as any;
const readyStatus = { enabled: true, health: "READY" as const, authenticated: true, browser: "chrome", profilePersistent: true };
function automation(result: WebCallRunResult): WhatsAppWebAutomation {
  return { status: async () => readyStatus, inspect: async () => ({ ...result, invoked: false, verified: false }), initiate: async () => result };
}

test("verified outgoing call automatically releases mic when Web call surface ends", async () => {
  let ended: (() => void) | undefined;
  const mock: WhatsAppWebAutomation = {
    ...automation({ chatOpened: true, invoked: true, verified: true, reason: "CALL_STATE_VERIFIED" }),
    subscribeCallEnded: listener => { ended = listener; return () => { ended = undefined; }; },
  };
  const service = new WhatsAppCallService(new WhatsAppWebCallProvider(mock));
  assert.equal((await service.initiateVoiceCall(contact)).state, "CALL_INITIATED");
  assert.equal(service.snapshot().microphoneBlocked, true);
  ended?.();
  assert.equal(service.snapshot().microphoneBlocked, false);
  assert.equal(service.snapshot().result?.state, "CALL_ENDED");
  assert.equal(service.snapshot().result?.reason, "CALL_END_DETECTED");
});

test("call intent handles Roman Urdu variants without executing questions/negations", () => {
  for (const command of ["Hey MAX, Mama ko call lagao.", "Bhai ko call lagaao.", "Mama ko WhatsApp call karo", "Mama ko phone karo WhatsApp pe", "WhatsApp pe Mama ko call mila do", "call Mama"]) assert.equal(parseWhatsAppCall(command)?.query, command.toLowerCase().includes("bhai") ? "bhai" : "mama", command);
  for (const command of ["Mama ko call mat karo", "can you call Mama", "how to call Mama", "call API code", "Mama ko message karo ke call karo"]) assert.equal(parseWhatsAppCall(command), null, command);
});

test("chat opened alone is not success; only a verified Web call blocks mic", async () => {
  for (const response of [
    { chatOpened: true, invoked: false, verified: false, reason: "VOICE_CALL_CONTROL_NOT_FOUND" },
    { chatOpened: true, invoked: true, verified: false, reason: "CALL_TRANSITION_UNVERIFIED" },
    { chatOpened: true, invoked: true, verified: true, reason: "CALL_STATE_VERIFIED" },
  ]) {
    let micReleased = false;
    const provider = new WhatsAppCallService(new WhatsAppWebCallProvider(automation(response)), async () => { micReleased = true; });
    const result = await provider.initiateVoiceCall(contact);
    assert.equal(micReleased, true);
    assert.equal(result.provider, "whatsapp_web");
    assert.equal(result.ok, response.verified);
    assert.equal(result.state, response.verified ? "CALL_INITIATED" : response.invoked ? "CALL_UNVERIFIED" : "CALL_NOT_STARTED");
    assert.equal(provider.snapshot().microphoneBlocked, response.invoked);
    if (response.invoked) provider.acknowledgeEnded();
  }
});

test("an unverified invocation is never retried", async () => {
  let invocations = 0;
  const web = new WhatsAppWebCallProvider({ ...automation({ chatOpened: true, invoked: true, verified: false, reason: "CALL_TRANSITION_UNVERIFIED" }), initiate: async () => { invocations++; return { chatOpened: true, invoked: true, verified: false, reason: "CALL_TRANSITION_UNVERIFIED" }; } });
  const provider = new WhatsAppCallService(web);
  assert.equal((await provider.initiateVoiceCall(contact)).state, "CALL_UNVERIFIED");
  assert.equal((await provider.initiateVoiceCall(contact)).reason, "CALL_ALREADY_ACTIVE_OR_UNVERIFIED");
  assert.equal(invocations, 1);
});

test("call command uses verified provider result, not an LLM promise", async () => {
  for (const reason of ["CONTACT_NOT_FOUND", "CONTACT_AMBIGUOUS", "WHATSAPP_WEB_AUTH_REQUIRED", undefined]) {
    const router = new WhatsAppCommandRouter({ isConfigured: () => true, sendMessage: async () => { throw Error("must not send"); }, initiateCall: async () => ({ ok: !reason, verified: !reason, action: "WHATSAPP_VOICE_CALL", state: reason ? "CALL_NOT_STARTED" : "CALL_INITIATED", provider: "whatsapp_web", displayName: "Test Contact", reason }) });
    const result = await router.route("Test Contact ko call lagao", []);
    assert.equal(result.ok, !reason);
    assert.equal(/call laga di hai/.test(result.reply || ""), !reason);
  }
});

test("incoming call gates mic independently of alerts; ending returns to dormant eligibility", () => {
  const provider = new WhatsAppCallService(new WhatsAppWebCallProvider(automation({ chatOpened: false, invoked: false, verified: false, reason: "NOOP" })));
  let updates = 0; const unsubscribe = provider.subscribe(() => updates++);
  const call = { id: "call1", timestamp: Date.now(), video: false, offline: false, isGroup: false, status: "offer" };
  provider.incoming(call); assert.equal(provider.snapshot().microphoneBlocked, true); assert.equal(provider.snapshot().ringing, true);
  provider.incoming({ ...call, status: "accept" }); assert.equal(provider.snapshot().ringing, false);
  provider.acknowledgeEnded(); assert.equal(provider.snapshot().microphoneBlocked, false); assert.equal(updates, 3); unsubscribe();
});

test("media alerts use labels/captions without inventing contents; protocol is ignored", () => {
  assert.equal(extractIncoming({ message: { imageMessage: {} } } as any)?.text, "Image received.");
  assert.equal(extractIncoming({ message: { videoMessage: { caption: "Hello" } } } as any)?.text, "Hello");
  assert.equal(extractIncoming({ message: { protocolMessage: {} } } as any), null);
});

test("call privacy survives restart and corrupt storage fails closed", async t => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "max-call-privacy-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const file = path.join(directory, "call-privacy.json");
  const make = () => new WhatsAppCallService(new WhatsAppWebCallProvider(automation({ chatOpened: true, invoked: true, verified: true, reason: "CALL_STATE_VERIFIED" })), async () => undefined, callPrivacyStore(file));
  const first = make(); assert.equal((await first.initiateVoiceCall(contact)).ok, true); assert.equal(make().snapshot().microphoneBlocked, true);
  first.acknowledgeEnded(); assert.equal(make().snapshot().microphoneBlocked, false);
  fs.writeFileSync(file, "not-json"); assert.equal(make().snapshot().microphoneBlocked, true);
});

test("privacy-store write failure prevents a call and remains fail closed", async () => {
  let invocations = 0;
  const web = new WhatsAppWebCallProvider({ ...automation({ chatOpened: true, invoked: true, verified: true, reason: "CALL_STATE_VERIFIED" }), initiate: async () => { invocations++; return { chatOpened: true, invoked: true, verified: true, reason: "CALL_STATE_VERIFIED" }; } });
  const provider = new WhatsAppCallService(web, async () => undefined, { read: () => false, write: () => { throw new Error("disk unavailable"); } });
  assert.equal((await provider.initiateVoiceCall(contact)).reason, "CALL_PRIVACY_STORAGE_UNAVAILABLE");
  assert.equal(invocations, 0); assert.equal(provider.snapshot().microphoneBlocked, true);
});

test("Web implementation uses dedicated profile, semantic selectors and no Desktop automation", () => {
  const source = fs.readFileSync(path.join(process.cwd(), "src", "server", "messaging", "whatsappWebCall.ts"), "utf8");
  assert.match(source, /launchPersistentContext/);
  assert.match(source, /whatsapp-web["],\s*["']profile/);
  assert.match(source, /getByRole\("button", \{ name: VOICE_CALL_NAMES/);
  assert.match(source, /getByRole\("textbox", \{ name: SEARCH_NAMES/);
  assert.match(source, /CALL_TRANSITION_UNVERIFIED/);
  assert.match(source, /hasActiveCallSurface/);
  assert.doesNotMatch(source, /powershell|WhatsApp\.Root|windows_whatsapp_desktop|mouse\.(?:click|move)|screenX|screenY/i);
  assert.equal(fs.existsSync(path.join(process.cwd(), "scripts", "windows-whatsapp-call.ps1")), false);
});
