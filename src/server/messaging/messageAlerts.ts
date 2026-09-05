import fs from "node:fs";
import path from "node:path";
import { ContactService, contactService } from "../contacts";
import { getMaxUserDataDirectory } from "./appData";
import type { IncomingMessagingMessage, IncomingCall } from "./types";

export interface MessageAlert { id: string; kind?: "message" | "call"; sender: string; text: string; speech: string; voice: boolean; at: number; claimed?: boolean; claimedAt?: number; uiDeliveredAt?: number; ttsQueuedAt?: number; ttsPlayedAt?: number }
export interface AlertDiagnostic { at: number; type: string; contactLookup: "MATCHED" | "NO_MATCH" | "NOT_CHECKED"; outcome: "DELIVERED" | "SUPPRESSED"; reason: string; senderMask: string }
export function isSensitiveMessage(text: string): boolean {
  return /(?:\botp\b|one.time|verification|security code|password|passcode|\bpin\b|\biban\b|credit.card|debit.card|bank|account|cvv|پاس ورڈ|کوڈ|بینک|اکاؤنٹ|پِن|(?:[0-9٠-٩۰-۹][ -]*){4,})/iu.test(text);
}
export function safeMessagePreview(text: string): string {
  // Local-only filtering, before any text can reach cloud speech. Numeric codes
  // are suppressed even without an English keyword (including Urdu digits).
  if (isSensitiveMessage(text)) return "Sensitive message received. Open WhatsApp privately to read it.";
  return text.replace(/https?:\/\/\S+/gi, "[link]").replace(/[\u0000-\u001f]/g, " ").slice(0, 220);
}
export class MessageAlertService {
  private state: { enabled: boolean; dnd: boolean; speakSavedContacts: boolean; incomingCalls: boolean; alerts: MessageAlert[]; seen: string[]; lastEvent?: AlertDiagnostic } = { enabled: true, dnd: false, speakSavedContacts: true, incomingCalls: true, alerts: [], seen: [] };
  private available = true;
  constructor(private contacts: Pick<ContactService, "byPhone"> = contactService, private file = path.join(getMaxUserDataDirectory(), "whatsapp", "alerts.json"), private now = Date.now) {
    try { if (fs.existsSync(file)) { const data = JSON.parse(fs.readFileSync(file, "utf8")); if (!Array.isArray(data.alerts) || !Array.isArray(data.seen) || typeof data.enabled !== "boolean" || typeof data.dnd !== "boolean") throw new Error(); this.state = { ...this.state, ...data }; } }
    catch { this.available = false; }
  }
  private save(next: typeof this.state) {
    if (!this.available) throw new Error("ALERT_STORAGE_UNAVAILABLE");
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const temp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(next), { mode: 0o600 }); fs.renameSync(temp, this.file); this.state = next;
  }
  receive(message: IncomingMessagingMessage) {
    const key = `${message.senderNumber}:${message.id}`;
    if (!this.available || this.state.seen.includes(key)) return;
    const next = structuredClone(this.state); next.seen = [...next.seen, key].slice(-2000);
    const senderMask = `***${message.senderNumber.replace(/\D/g, "").slice(-4)}`;
    if (message.fromMe || message.isGroup) {
      next.lastEvent = { at: this.now(), type: message.type, contactLookup: "NOT_CHECKED", outcome: "SUPPRESSED", reason: message.fromMe ? "FROM_ME" : "GROUP", senderMask };
      this.save(next); return;
    }
    const contact = this.contacts.byPhone(message.senderNumber);
    // No replay of old messages on reconnect, no unknown-sender previews.
    if (message.text.trim() && contact?.whatsappEnabled && contact.alerts && next.enabled && !next.dnd && this.now() - message.timestamp < 120000 && message.timestamp <= this.now() + 60000) {
      const preview = safeMessagePreview(message.text);
      const sender = contact.name.slice(0, 100);
      const speech = isSensitiveMessage(message.text) ? `Sir, ${sender} ka ek sensitive message aya hai. Details WhatsApp mein privately check karein.` : `Sir, ${sender} ka message aya hai: ${preview}`;
      next.alerts = [...next.alerts, { id: key, kind: "message" as const, sender, text: preview, speech, voice: contact.voiceAlerts ?? next.speakSavedContacts, at: this.now() }].slice(-100);
      next.lastEvent = { at: this.now(), type: message.type, contactLookup: "MATCHED", outcome: "DELIVERED", reason: "SAVED_CONTACT_ALLOWED", senderMask };
    } else {
      const reason = !contact ? "UNKNOWN_CONTACT" : !contact.whatsappEnabled || !contact.alerts ? "CONTACT_ALERTS_DISABLED" : !next.enabled ? "GLOBAL_DISABLED" : next.dnd ? "DND" : "STALE_OR_EMPTY";
      next.lastEvent = { at: this.now(), type: message.type, contactLookup: contact ? "MATCHED" : "NO_MATCH", outcome: "SUPPRESSED", reason, senderMask };
    }
    console.info(`[MAX Alerts] ${next.lastEvent.outcome}; contact=${next.lastEvent.contactLookup}; reason=${next.lastEvent.reason}; sender=${senderMask}.`);
    this.save(next);
  }
  list() { if (!this.available) throw new Error("ALERT_STORAGE_UNAVAILABLE"); return structuredClone({ enabled: this.state.enabled, dnd: this.state.dnd, speakSavedContacts: this.state.speakSavedContacts, incomingCalls: this.state.incomingCalls, savedContactsOnly: true, lastEvent: this.state.lastEvent, alerts: this.state.alerts.filter(a => this.contacts.byPhone(a.id.split(":")[0])?.alerts) }); }
  receiveCall(call: IncomingCall) {
    if (!this.available || call.offline || call.isGroup || !["offer","ringing"].includes(call.status) || this.now()-call.timestamp>60000 || call.timestamp>this.now()+60000) return;
    const key = `${call.senderNumber || "unknown"}:call-${call.id}`;
    if (this.state.seen.includes(key)) return;
    const next=structuredClone(this.state); next.seen=[...next.seen,key].slice(-2000);
    const contact=call.senderNumber ? this.contacts.byPhone(call.senderNumber) : undefined;
    if(next.enabled&&!next.dnd&&next.incomingCalls&&contact?.whatsappEnabled&&contact.alerts) {
      const sender=contact.name.slice(0,100);
      const text=`Incoming WhatsApp ${call.video ? "video" : "voice"} call. Answer in WhatsApp on your phone or desktop.`;
      next.alerts=[...next.alerts,{id:key,kind:"call" as const,sender,text,speech:`Sir, ${sender} ki WhatsApp call aa rahi hai.`,voice:contact.voiceAlerts ?? next.speakSavedContacts,at:this.now()}].slice(-100);
    }
    this.save(next);
  }
  settings(enabled: boolean, dnd: boolean, speakSavedContacts = this.state.speakSavedContacts, incomingCalls = this.state.incomingCalls) { this.save({ ...this.state, enabled, dnd, speakSavedContacts, incomingCalls, alerts: this.state.alerts.map(a => ({ ...a, claimed: true })) }); }
  claim(id: string): MessageAlert | null {
    const alert = this.state.alerts.find(a => a.id === id);
    const contact = alert && this.contacts.byPhone(alert.id.split(":")[0]);
    if (!this.state.enabled || this.state.dnd || !contact?.whatsappEnabled || !contact.alerts || !alert || alert.claimed || this.now() - alert.at > 120000) return null;
    if (alert.kind === "call" && !this.state.incomingCalls) return null;
    this.save({ ...this.state, alerts: this.state.alerts.map(a => a.id === id ? { ...a, claimed: true, claimedAt: this.now() } : a) });
    return structuredClone({ ...alert, voice: contact.voiceAlerts ?? this.state.speakSavedContacts });
  }
  acknowledge(id: string, stage: "ui" | "tts-queued" | "tts-played"): boolean {
    const alert = this.state.alerts.find(item => item.id === id);
    if (!alert?.claimed) return false;
    const at = this.now();
    const field = stage === "ui" ? "uiDeliveredAt" : stage === "tts-queued" ? "ttsQueuedAt" : "ttsPlayedAt";
    this.save({ ...this.state, alerts: this.state.alerts.map(item => item.id === id ? { ...item, [field]: item[field] || at } : item) });
    console.info(`[MAX Alerts] ${stage.toUpperCase()} acknowledged; alert=${id.slice(-12)}.`);
    return true;
  }
  replyRecipient(): string | undefined {
    const recent = this.state.alerts.filter(a => a.kind !== "call" && a.claimedAt && this.now() - a.claimedAt < 120000);
    const senders = [...new Set(recent.map(a => a.id.split(":")[0]))];
    return senders.length === 1 ? senders[0] : undefined;
  }
}
export const messageAlerts = new MessageAlertService();
