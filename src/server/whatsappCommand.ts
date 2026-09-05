import { MemoryItem } from "../types";
import { normalizePhoneNumber } from "./messaging/whatsappSettings";
import { parseWhatsAppCall, type WhatsAppCallResult } from "../voice/whatsappCallIntent";

export interface WhatsAppCommandResult {
  matched: boolean;
  ok: boolean;
  action?: "call" | "capability" | "unsupported_call" | "prepare" | "confirm" | "cancel" | "confirmation_help" | "no_pending" | "status" | "missing_contact" | "ambiguous_contact" | "not_configured";
  callResult?: WhatsAppCallResult;
  reply?: string;
  requiresConfirmation?: boolean;
  confirmationId?: string;
  recipient?: string;
  message?: string;
  messageId?: string;
}

interface PendingMessage {
  id: string;
  to: string;
  recipient: string;
  text: string;
  createdAt: number;
}

interface WhatsAppCommandDependencies {
  initiateCall?: (query: string) => Promise<WhatsAppCallResult>;
  resolveContacts?: (recipient: string) => string[] | undefined;
  isConfigured: () => boolean;
  sendMessage: (to: string, text: string) => Promise<{ ok: boolean; messageId?: string; error?: string }>;
  getMessageStatus?: (id: string) => string | undefined;
  now?: () => number;
}

// Deliberately use complete phrases, not fuzzy/substring matching: "haan, mat
// bhejna" and quoted instructions must never authorize an external send.
function normalizeConfirmation(input: string): string {
  // Remove Arabic optional vocalization, but preserve Hindi vowel marks.
  return input.toLowerCase().normalize("NFKC").replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
}

export function whatsappConfirmation(input: string): "confirm" | "cancel" | "unclear" | null {
  const text = normalizeConfirmation(input);
  const yes = "(?:haan|han|ha|yes|confirm|ji|jee|theek hai|thik hai|okay|ok)";
  const send = "(?:(?:bhej|bhij|bej|bheij)\\s*(?:do|doh|dena)|bhejo|bhijo|send(?: it)?(?: (?:now|please|kar do|ker do|karo|kero))?|kar do|ker do)";
  if (new RegExp(`^(?:${yes}(?: ${send})?|${send})$`).test(text)
    || /^(?:(?:ہاں|ہان|جی|ٹھیک ہے)(?: (?:بھیج دو|بھیج دیں|بھیج دینا))?|بھیج دو|بھیج دیں|بھیج دینا)$/.test(text)
    || /^(?:(?:हाँ|हां|जी|ठीक है)(?: भेज दो)?|भेज दो)$/.test(text)) return "confirm";
  if (/^(?:(?:nahi|nahin|nai|no|cancel)(?: (?:mat bhejo|mat bhejna|dont send|do not send))?|rehne do|mat (?:bhejo|bhejna|bhijna)|dont send|do not send|نہیں|نہیں بھیجنا|مت بھیجو|رہنے دو|نہیں بھیجو|नहीं|मत भेजो)$/.test(text)) return "cancel";
  if (text.split(" ").length <= 12 && /(?:\b(?:haan|han|yes|confirm|bhej\w*|bhij\w*|send)\b|بھیج|भेज)/.test(text)) return "unclear";
  return null;
}

function normalize(value: string): string {
  return value.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}+\s]/gu, " ").replace(/\s+/g, " ").trim();
}

function cleanRecipient(value: string): string {
  return value
    .replace(/^(?:meri|mere|mera|my)\s+/i, "")
    .replace(/\s+(?:ka|ki|ke)\s+(?:number|contact)$/i, "")
    .trim();
}

function extractPhone(value: string): string | null {
  const match = value.match(/(?:\+|00)?\d(?:[\s()-]*\d){8,14}/);
  if (!match) return null;
  let digits = match[0].replace(/[^\d+]/g, "");
  if (digits.startsWith("00")) digits = `+${digits.slice(2)}`;
  const digitCount = digits.replace(/\D/g, "").length;
  return digitCount >= 10 && digitCount <= 15 ? digits : null;
}

function recipientAliases(recipient: string): string[] {
  const clean = normalize(cleanRecipient(recipient));
  if (/^(?:ammi|ami|amma|mama|mom|mother)$/.test(clean)) return ["ammi", "ami", "amma", "mama", "mom", "mother"];
  if (/^(?:abu|abbu|abba|papa|dad|father)$/.test(clean)) return ["abu", "abbu", "abba", "papa", "dad", "father"];
  return clean ? [clean] : [];
}

export function findWhatsAppContacts(recipient: string, memories: MemoryItem[]): string[] {
  const directPhone = extractPhone(recipient);
  if (directPhone) return normalizePhoneNumber(directPhone) ? [normalizePhoneNumber(directPhone)!] : [];
  const aliases = recipientAliases(recipient);
  const matches = new Set<string>();
  for (const memory of memories) {
    const content = normalize(String(memory?.content || ""));
    // "Ali" must never match "Khalid" or "Alina" and select a wrong recipient.
    if (!aliases.some((alias) => ` ${content} `.includes(` ${alias} `))) continue;
    if (!/(?:whatsapp|number|phone|contact|mobile)/.test(content)) continue;
    const phone = extractPhone(String(memory.content));
    const normalized = phone && normalizePhoneNumber(phone);
    if (normalized) matches.add(normalized);
  }
  return [...matches];
}

export function resolveWhatsAppContact(recipient: string, memories: MemoryItem[]): string | null {
  const matches = findWhatsAppContacts(recipient, memories);
  return matches.length === 1 ? matches[0] : null;
}

export function parseWhatsAppSendCommand(input: string): { recipient: string; text: string } | null {
  const normalized = normalize(input);
  if (!/\b(?:whatsapp|what s app|watsapp|whats app)\b/.test(normalized)) {
    const direct = input.trim().replace(/^hey\s+max[\s,:]*/i, "").match(/^(.+?)\s+ko\s+(?:message|msg|massage)\s+(?:(?:bhej|bhij)(?:o)?(?:\s*do)?|(?:kar|ker)(?:o|\s*do))\s+(?:ke|kh|keh)\s+(.+)$/is);
    if (direct && !/\b(?:not|dont|nahi|nahin|mat|can|sakte)\b/i.test(direct[1])) return { recipient: cleanRecipient(direct[1]), text: direct[2].trim() };
    const conversational = input.trim().replace(/^hey\s+max[\s,:]*/i, "").match(/^(?:mujhe\s+)?(.+?)\s+(?:pe|par|ph|per)\s+(?:message|msg|massage)\s+(?:(?:kar|ker)na|(?:bhej|bhij|bej)na)\s+(?:hai\s+)?(?:ke|kh|keh|k)\s+(.+)$/is);
    if (conversational && !/\b(?:not|dont|nahi|nahin|mat|can|sakte)\b/i.test(conversational[1])) return { recipient: cleanRecipient(conversational[1]), text: conversational[2].trim() };
    return null;
  }
  if (!/\b(?:message|msg|massage|paigham|text)\b/.test(normalized)) return null;

  const command = input.trim().replace(/^(?:hey\s+max[\s,:]*)/i, "").replace(/^please\s+/i, "");
  const english = command.match(/^(?:send\s+(?:a\s+)?(?:whats?\s*app\s+)?(?:message|text)|(?:message|text)\s+on\s+whats?\s*app)\s+to\s+(.+?)\s+(?:saying|that\s+says|with\s+text|:)\s*(.+)$/is);
  if (english) return { recipient: cleanRecipient(english[1]), text: english[2].trim() };

  const recipientMatch = command.match(/^(?:whats?\s*app|watsapp|what\s+s\s+app)\s+(?:(?:pe|par|ph|per|mein|main)\s+)?(.+?)\s+ko\s+(.+)$/is)
    || command.match(/^(.+?)\s+ko\s+(?:whats?\s*app|watsapp|what\s+s\s+app)\s+(?:(?:pe|par|ph|per|mein|main)\s+)?(.+)$/is);
  if (!recipientMatch) return null;

  // Match only the command after the recipient, never rewrite the dictated body.
  // In particular "bhijo kh" is a common transcript of "bhejo ke".
  const textMatch = recipientMatch[2].match(/^(?:message|msg|massage|paigham|text)\s+(?:(?:bhej|bhij|bej|bheij)(?:o|na)?(?:\s*(?:do|dena))?|send(?:\s+(?:kar|ker)(?:o|\s+do))?|(?:kar|ker)(?:o|\s+do))(?=\s|:|-|$)\s*([\s\S]*)$/i);
  if (!textMatch) return { recipient: cleanRecipient(recipientMatch[1]), text: "" };
  const text = textMatch[1].trim().replace(/^(?:(?:keh|ke|ki|kh|k)(?=\s|:|-|$)\s*[:\-]?|[:\-])\s*/i, "").trim();
  return { recipient: cleanRecipient(recipientMatch[1]), text };
}

export class WhatsAppCommandRouter {
  private pending?: PendingMessage;
  private inFlight = false;
  private lastAttempt?: { at: number; result: WhatsAppCommandResult };

  constructor(private readonly deps: WhatsAppCommandDependencies) {}
  cancelPending() { this.pending = undefined; this.lastAttempt = undefined; }

  private latestPending(): PendingMessage | undefined {
    const cutoff = this.now() - 2 * 60_000;
    if (this.pending && this.pending.createdAt < cutoff) this.pending = undefined;
    if (this.lastAttempt && this.lastAttempt.at < cutoff) this.lastAttempt = undefined;
    return this.pending;
  }

  private now(): number { return this.deps.now?.() ?? Date.now(); }
  private lastDeliveryReply(): WhatsAppCommandResult {
    const result=this.lastAttempt!.result;
    const status=result.messageId ? this.deps.getMessageStatus?.(result.messageId) : undefined;
    const reply=status==="READ" ? `${result.recipient} ne WhatsApp message read kar liya (read receipt mila).` : status==="DELIVERED" ? `${result.recipient} ko WhatsApp message deliver ho gaya (delivery receipt mila).` : result.reply;
    return {...result,action:"status",reply:`${reply} Dobara send nahi kiya.`};
  }

  async route(input: string, memories: MemoryItem[]): Promise<WhatsAppCommandResult> {
    const normalized = normalize(input);
    const call = parseWhatsAppCall(input);
    if (call && this.deps.initiateCall) {
      this.cancelPending();
      if (call.video) return { matched: true, ok: false, action: "unsupported_call", reply: "Video call automation supported nahi hai. Koi call start nahi ki." };
      const result = await this.deps.initiateCall(call.query);
      const verified = result.ok && result.verified && result.state === "CALL_INITIATED";
      const name = result.displayName || call.query;
      const reply = verified ? `Okay Sir, ${name} ko call laga di hai.`
        : result.reason === "CONTACT_AMBIGUOUS" ? `Sir, ${name} ke multiple saved contacts hain. Exact naam ya alias bolo; call start nahi ki.`
        : result.reason === "CONTACT_NOT_FOUND" ? `Sir, ${name} ka WhatsApp number MAX Contacts mein nahi mila.`
        : result.reason === "WHATSAPP_WEB_AUTH_REQUIRED" ? "Sir, Comms mein Enable Web Calling khol kar dedicated WhatsApp Web session link karein. Koi call start nahi ki."
        : result.reason === "VOICE_CALL_CONTROL_NOT_FOUND" ? `Sir, ${name} ki chat khul gayi lekin real voice-call control nahi mila. Koi call start nahi ki.`
        : result.state === "CALL_UNVERIFIED" ? "Sir, call control invoke hua lekin call start verify nahi hua. WhatsApp check karein; duplicate call nahi karunga. MAX mic privacy ke liye paused hai."
        : result.chatOpened ? `Sir, ${name} ki WhatsApp chat khol di hai, lekin call automatically start nahi ho saki.`
        : "Sir, WhatsApp call start nahi ho saki. Comms mein call status check karein.";
      return { matched: true, ok: verified, action: "call", callResult: result, recipient: name, reply };
    }
    if (/\b(?:call|calling)\b/.test(normalized) && !/\b(?:message|text|msg|code|function|api)\b/.test(normalized) && (/\bwhatsapp\b/.test(normalized) || /\bko (?:video |voice )?call\b|^(?:hey max )?call\b/.test(normalized))) {
      this.cancelPending();
      const target=normalized.replace(/^hey max\s+/,"").match(/^(?:whatsapp\s+(?:pe\s+|par\s+)?)?(.+?)\s+ko\s+(?:video |voice )?call(?:\s+(?:karo|kero|kar do|ker do))?$/)?.[1]
        || normalized.replace(/^hey max\s+/,"").match(/^call\s+(.+?)(?:\s+on whatsapp)?$/)?.[1];
      const matches=target ? this.deps.resolveContacts?.(target) ?? findWhatsAppContacts(target,memories) : [];
      const phone=matches.length===1 ? normalizePhoneNumber(matches[0]) : null;
      return {matched:true,ok:false,action:"unsupported_call",recipient:target,reply:phone ? `MAX ki linked-device connection se audio/video call supported nahi hai. [${target} ka WhatsApp chat kholo](https://wa.me/${phone.slice(1)}), phir WhatsApp phone/desktop mein call button dabao. Abhi koi call nahi ki.` : "MAX ki linked-device connection se audio/video call supported nahi hai. Comms → Contacts mein exact contact ka ‘Open WhatsApp to call’ option use karo, phir WhatsApp mein call button dabao. Abhi koi call nahi ki."};
    }
    const pending = this.latestPending();
    if(!pending && this.lastAttempt && /^(?:(?:mera|wo|woh|whatsapp) )?message (?:status|deliver hua|delivered|pohanch gaya|read hua)(?: hai| kya)?$/.test(normalized)) return this.lastDeliveryReply();
    const confirmation = whatsappConfirmation(input);
    const explicitConfirmation = !/^(?:haan|han|ha|yes|ji|jee|theek hai|thik hai|okay|ok|kar do|ker do|ہاں|ہان|جی|ٹھیک ہے|हाँ|हां|जी|ठीक है)$/.test(normalizeConfirmation(input));
    if (confirmation === "confirm" && (pending || (explicitConfirmation && (this.inFlight || this.lastAttempt)))) {
      if (this.inFlight) return { matched: true, ok: false, action: "status", reply: "Pehla message abhi send ho raha hai. Dobara nahi bhej raha." };
      if (!pending) return this.lastDeliveryReply();
      // Consume before awaiting the network; duplicate transcripts cannot send twice.
      this.pending = undefined;
      this.inFlight = true;
      let outcome: WhatsAppCommandResult;
      try {
        const result = await this.deps.sendMessage(pending.to, pending.text);
        outcome = result.ok
          ? { matched: true, ok: true, action: "confirm", recipient: pending.recipient, message: pending.text, messageId: result.messageId, reply: `${pending.recipient} ka message WhatsApp ne send ke liye accept kar liya. Delivery abhi verify nahi hui; receipt aane par status Comms mein dikhega.` }
          : { matched: true, ok: false, action: "confirm", reply: "WhatsApp send confirm nahi ho saka. Dobara bhejne se pehle chat check karo; main automatic retry nahi karunga." };
      } catch {
        outcome = { matched: true, ok: false, action: "confirm", reply: "WhatsApp send ka result clear nahi mila. Dobara bhejne se pehle chat check karo; main automatic retry nahi karunga." };
      } finally {
        this.inFlight = false;
      }
      this.lastAttempt = { at: this.now(), result: outcome };
      return outcome;
    }
    if (pending && confirmation === "cancel") {
      this.pending = undefined;
      return { matched: true, ok: true, action: "cancel", reply: "Theek hai, WhatsApp message cancel kar diya." };
    }

    if (confirmation === "confirm" && explicitConfirmation) {
      return { matched: true, ok: false, action: "no_pending", reply: "Abhi koi WhatsApp message confirmation ke liye pending nahi hai; purani confirmation expire bhi ho sakti hai. Recipient aur message dobara bolo." };
    }

    const parsed = parseWhatsAppSendCommand(input);
    if (!parsed && !/\b(?:whatsapp|what s app|watsapp|whats app)\b/.test(normalized)) {
      if (pending && confirmation === "unclear") return {
        matched: true, ok: false, action: "confirmation_help", requiresConfirmation: true,
        confirmationId: pending.id, recipient: pending.recipient, message: pending.text,
        reply: `Confirmation clear nahi hui. ${pending.recipient} ko “${pending.text}” bhejna hai to bolo “haan bhej do”; warna “cancel”. Abhi send nahi kiya.`,
      };
      return { matched: false, ok: false };
    }
    const asksCapability = /\b(?:sakte|sakta|kar do ge|kar doge|can you|capable)\b/.test(normalized);
    if (asksCapability && (!parsed || !parsed.text)) {
      const setup = this.deps.isConfigured()
        ? "Haan. Recipient ka number Memory Bank mein save ho to main message read-back karke confirmation ke baad bhej sakta hoon."
        : "Haan, capability maujood hai. Pehle Comms mein Connect WhatsApp dabao aur Linked Devices ka QR scan karo; phir contact number Memory Bank mein save karke message bolo.";
      return { matched: true, ok: true, action: "capability", reply: setup };
    }
    if (!parsed) return { matched: false, ok: false };
    if (this.inFlight) return { matched: true, ok: false, action: "status", reply: "Pehla WhatsApp message abhi send ho raha hai. Uska result aane ke baad naya message bolo." };
    // A new request supersedes the old draft, even if its contact is unresolved.
    this.pending = undefined;
    this.lastAttempt = undefined;
    if (!parsed.text) {
      return { matched: true, ok: false, action: "prepare", reply: `Message ka exact text bhi bolo, misaal: “WhatsApp pe ${parsed.recipient} ko message bhejo ke main late aaunga.”` };
    }
    if (!this.deps.isConfigured()) {
      return { matched: true, ok: false, action: "not_configured", reply: "WhatsApp abhi connected nahi hai. Comms screen mein Connect WhatsApp dabao aur phone se Linked Devices QR scan karo." };
    }
    const saved = this.deps.resolveContacts?.(parsed.recipient);
    const matches = saved !== undefined ? saved : findWhatsAppContacts(parsed.recipient, memories);
    if (matches.length > 1) return { matched: true, ok: false, action: "ambiguous_contact", recipient: parsed.recipient,
      reply: `${parsed.recipient} ke liye ${matches.length} alag numbers mile. Exact naam ya international number ke saath dobara bolo; abhi koi message nahi bheja.` };
    const phone = matches[0];
    if (!phone) {
      return {
        matched: true,
        ok: false,
        action: "missing_contact",
        recipient: parsed.recipient,
        message: parsed.text,
        reply: `Message samajh aa gaya: “${parsed.text}”. Lekin “${parsed.recipient}” ka exact saved WhatsApp contact nahi mila. Naam ki spelling check karo ya international number ke saath poori command dobara bolo. Abhi koi message nahi bheja.`,
      };
    }

    const id = `wa-confirm-${this.now()}-${Math.random().toString(36).slice(2, 7)}`;
    this.pending = { id, to: phone, recipient: parsed.recipient, text: parsed.text, createdAt: this.now() };
    return {
      matched: true,
      ok: false,
      action: "prepare",
      requiresConfirmation: true,
      confirmationId: id,
      recipient: parsed.recipient,
      message: parsed.text,
      reply: `${parsed.recipient} ko yeh WhatsApp message bhejun: “${parsed.text}”? Confirm karne ke liye bolo “haan bhej do”.`,
    };
  }
}
