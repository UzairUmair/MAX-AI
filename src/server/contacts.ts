import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { getMaxUserDataDirectory } from "./messaging/appData";
import { normalizePhoneNumber } from "./messaging/whatsappSettings";
import { encrypt, decrypt } from "./keyStore";

export interface Contact {
  id: string; name: string; phone: string; aliases: string[]; relationship: string;
  notes: string; favorite: boolean; whatsappEnabled: boolean; alerts: boolean; voiceAlerts: boolean | null;
  voiceAlertsExplicit?: boolean;
  createdAt: string; updatedAt: string;
}
export type ContactInput = Pick<Contact, "name" | "phone"> & Partial<Omit<Contact, "id" | "createdAt" | "updatedAt">>;
export const contactWords = (text: string) => text.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
export function normalizeContactPhone(input: string, country = ""): string | null {
  let phone = input.trim().replace(/[\s().-]/g, "").replace(/^00/, "+");
  if (country === "PK" && /^03\d{9}$/.test(phone)) phone = `+92${phone.slice(1)}`;
  return normalizePhoneNumber(phone);
}
const relationships: Record<string, string[]> = {
  brother: ["bhai", "brother"], sister: ["behen", "baji", "sister"], mother: ["mama", "ammi", "ami", "mom", "mother"],
  father: ["abbu", "abu", "papa", "father", "dad"], friend: ["dost", "friend"], office: ["office", "hr"],
};
const voiceContactConfusions: Record<string, string[]> = {
  // Observed Scribe V2 Urdu/English code-switch outputs for "Subhaan". These
  // are only considered after ordinary exact resolution fails, and only when
  // one saved Subhaan/Subhan contact exists, so a real saved alias wins.
  subhaan: ["khlana he", "khlana hai", "kholna he", "kholna hai", "suban", "suhan", "shubhan", "shubhaan"],
};
export class ContactService {
  private contacts: Contact[] = [];
  private available = true;
  constructor(private file = path.join(getMaxUserDataDirectory(), "contacts", "contacts.enc.json"), private codec = { encrypt, decrypt }) {
    try {
      if (fs.existsSync(file)) {
        const envelope = JSON.parse(fs.readFileSync(file, "utf8"));
        if (envelope.version !== 1) throw new Error("SCHEMA");
        const decoded = codec.decrypt(envelope.data);
        if (!decoded) throw new Error("DECRYPT");
        const saved = JSON.parse(decoded);
        if (!Array.isArray(saved) || saved.some(c => !c.id || !c.name || !normalizePhoneNumber(c.phone) || !Array.isArray(c.aliases))) throw new Error("SCHEMA");
        // Versions before tri-state voice alerts stored false as the creation
        // default. Only values carrying the explicit marker are user mutes.
        this.contacts = saved.map((contact: Contact) => ({ ...contact, voiceAlerts: contact.voiceAlerts === false && contact.voiceAlertsExplicit !== true ? null : contact.voiceAlerts ?? null }));
      }
    } catch { this.available = false; }
  }
  private check() { if (!this.available) throw new Error("CONTACT_STORAGE_UNAVAILABLE: original file preserved."); }
  private commit(next: Contact[]) {
    this.check();
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    const temp = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify({ version: 1, data: this.codec.encrypt(JSON.stringify(next)) }), { mode: 0o600 });
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, `${this.file}.bak`);
    fs.renameSync(temp, this.file); this.contacts = next;
  }
  list(query = "") { this.check(); const q = contactWords(query); return structuredClone(this.contacts.filter(c => !q || contactWords([c.name, ...c.aliases, c.relationship, c.phone].join(" ")).includes(q))); }
  byPhone(phone: string) { this.check(); return structuredClone(this.contacts.find(c => c.phone === normalizePhoneNumber(phone))); }
  resolve(query: string): Contact[] {
    this.check(); const q = contactWords(query).replace(/^(?:mere|meri|mera|my) /, "");
    if (!q) return [];
    const phone = normalizePhoneNumber(query);
    const exact = this.contacts.filter(c => c.phone === phone || [c.name, ...c.aliases].some(n => contactWords(n) === q));
    if (exact.length) return structuredClone(exact);
    const relation = Object.keys(relationships).find(r => relationships[r].includes(q));
    return structuredClone(this.contacts.filter(c => relation ? c.relationship === relation : (` ${contactWords(c.name)} `).includes(` ${q} `)));
  }
  resolveVoice(query: string): Contact[] {
    const ordinary = this.resolve(query);
    if (ordinary.length) return ordinary;
    const heard = contactWords(query).replace(/^(?:mere|meri|mera|my) /, "");
    const intended = Object.entries(voiceContactConfusions).find(([, variants]) => variants.includes(heard))?.[0];
    if (!intended) return [];
    const matches = this.contacts.filter(contact => [contact.name, ...contact.aliases].some(value => {
      const saved = contactWords(value);
      return saved === intended || (intended === "subhaan" && saved === "subhan");
    }));
    return matches.length === 1 ? structuredClone(matches) : [];
  }
  voiceKeyterms(limit = 60): string[] {
    this.check();
    return [...new Set(this.contacts.flatMap(contact => [contact.name, ...contact.aliases]).map(value => value.trim()).filter(value => value.length >= 2 && value.length <= 60))].slice(0, limit);
  }
  save(input: ContactInput, country = "", id?: string, expectedUpdatedAt?: string): Contact {
    this.check();
    if (typeof input.name !== "string" || !input.name.trim() || input.name.length > 100 || typeof input.phone !== "string") throw new Error("INVALID_CONTACT");
    const phone = normalizeContactPhone(input.phone, country); if (!phone) throw new Error("INVALID_PHONE: use an international number or select country PK for Pakistani local numbers.");
    const old = id ? this.contacts.find(c => c.id === id) : undefined;
    if (id && !old) throw new Error("CONTACT_NOT_FOUND");
    if (old && expectedUpdatedAt !== old.updatedAt) throw new Error("CONTACT_CONFLICT: refresh before editing.");
    if (this.contacts.some(c => c.phone === phone && c.id !== id)) throw new Error("DUPLICATE_PHONE: this number is already saved.");
    if (input.aliases && (!Array.isArray(input.aliases) || input.aliases.length > 20 || input.aliases.some(a => typeof a !== "string" || a.length > 100))) throw new Error("INVALID_ALIASES");
    const now = new Date(Math.max(Date.now(), old ? Date.parse(old.updatedAt) + 1 : 0)).toISOString();
    const contact: Contact = { id: id || crypto.randomUUID(), name: input.name.trim(), phone, aliases: [...new Set((input.aliases || []).map(a => a.trim()).filter(Boolean))],
      relationship: String(input.relationship || "other").slice(0, 40), notes: String(input.notes || "").slice(0, 2000), favorite: input.favorite === true,
      whatsappEnabled: input.whatsappEnabled !== false, alerts: input.alerts !== false,
      // Legacy booleans remain explicit overrides. Missing/new values inherit;
      // never silently turn an existing false privacy preference into true.
      voiceAlerts: input.voiceAlerts === null ? null : typeof input.voiceAlerts === "boolean" ? input.voiceAlerts : old?.voiceAlerts ?? null,
      voiceAlertsExplicit: input.voiceAlerts === null ? false : typeof input.voiceAlerts === "boolean" ? true : old?.voiceAlertsExplicit ?? false,
      createdAt: old?.createdAt || now, updatedAt: now };
    this.commit([...this.contacts.filter(c => c.id !== id), contact]); return structuredClone(contact);
  }
  remove(id: string, expectedUpdatedAt: string): boolean {
    this.check(); const old = this.contacts.find(c => c.id === id); if (!old) return false;
    if (old.updatedAt !== expectedUpdatedAt) throw new Error("CONTACT_CONFLICT");
    this.commit(this.contacts.filter(c => c.id !== id)); return true;
  }
}

export function parseContactCreate(input: string): ContactInput | null {
  const text = input.replace(/^(?:hey\s+)?max[\s,:]*/i, "").trim();
  if (/\b(?:do not|don['’]?t|never|mat|nahi|nahin|not)\b|مت|نہیں/i.test(text)) return null;
  if (!/\b(?:save|yaad rakh(?:na|o)?|remember)\b/i.test(text)) return null;
  const number = text.match(/(?:\+|00)?\d[\d ()-]{7,}\d/)?.[0]; if (!number) return null;
  const rest = text.replace(number, " <phone> ").replace(/\s+/g, " ").trim();
  const name = rest.match(/<phone>\s+(?:ko\s+)?(.+?)\s+ke\s+naam\s+se/i)?.[1]
    || rest.match(/^(?:save|remember)\s+<phone>\s+as\s+(.+?)[.!]?$/i)?.[1]
    || rest.match(/<phone>\s+(?:mere|meri|mera|ye|yeh)?\s*(.+?)\s+ka\s+(?:whatsapp\s+)?number/i)?.[1]
    || rest.match(/^(?:ye|yeh)?\s*(?:mere|meri|mera)?\s*(.+?)\s+ka\s+(?:whatsapp\s+)?number\s+(?:hai\s+)?<phone>/i)?.[1];
  if (!name || name.length > 100) return null;
  const words = contactWords(name).split(" ");
  const relation = Object.keys(relationships).find(r => relationships[r].some(w => words.includes(w))) || "other";
  const display = name.trim();
  const alias = display.replace(/^(?:bhai|behen|baji)\s+/i, "").replace(/\s+(?:bhai|behen|baji)$/i, "");
  return { name: display, phone: number, relationship: relation, aliases: alias !== display ? [alias, `${alias} ${words[0]}`] : [] };
}
export const contactService = new ContactService();
