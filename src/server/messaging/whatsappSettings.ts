import fs from "node:fs";
import path from "node:path";
import { WhatsAppSettings } from "../../types";
import { getWhatsAppDataDirectory } from "./appData";

const SETTINGS_FILE = path.join(getWhatsAppDataDirectory(), "settings.json");

export function normalizePhoneNumber(value: string): string | null {
  const clean = String(value || "").trim().replace(/[\s().-]/g, "");
  if (!/^\+?[1-9]\d{6,14}$/.test(clean)) return null;
  return `+${clean.replace(/^\+/, "")}`;
}

export function isTrustedWhatsAppNumber(number: string, settings: Pick<WhatsAppSettings, "ownerNumber" | "allowedNumbers">): boolean {
  const normalized = normalizePhoneNumber(number);
  return Boolean(normalized && (normalized === settings.ownerNumber || settings.allowedNumbers.includes(normalized)));
}

function envNumbers(name: string): string[] {
  return String(process.env[name] || "")
    .split(",")
    .map(normalizePhoneNumber)
    .filter((value): value is string => Boolean(value));
}

const defaults = (): WhatsAppSettings => ({
  enabled: true,
  autoReconnect: true,
  aiAutoReply: true,
  allowOwnerCommands: true,
  allowUnknownContacts: false,
  ignoreGroupChats: true,
  showTypingIndicator: true,
  markMessagesRead: false,
  ownerNumber: normalizePhoneNumber(process.env.MAX_WHATSAPP_OWNER_NUMBER || "") || "",
  allowedNumbers: envNumbers("MAX_WHATSAPP_ALLOWED_NUMBERS"),
});

export class WhatsAppSettingsStore {
  private settings: WhatsAppSettings = defaults();

  constructor() {
    try {
      if (fs.existsSync(SETTINGS_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf8"));
        this.settings = this.sanitize({ ...this.settings, ...parsed });
      }
    } catch (error) {
      console.warn("[WhatsApp] Settings could not be loaded; safe defaults are active.");
    }
  }

  get(): WhatsAppSettings {
    return structuredClone(this.settings);
  }

  update(patch: Partial<WhatsAppSettings>): WhatsAppSettings {
    this.settings = this.sanitize({ ...this.settings, ...patch });
    fs.mkdirSync(path.dirname(SETTINGS_FILE), { recursive: true, mode: 0o700 });
    const temp = `${SETTINGS_FILE}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(this.settings, null, 2), { encoding: "utf8", mode: 0o600 });
    fs.renameSync(temp, SETTINGS_FILE);
    return this.get();
  }

  isTrusted(number: string): boolean {
    return isTrustedWhatsAppNumber(number, this.settings);
  }

  private sanitize(value: WhatsAppSettings): WhatsAppSettings {
    const ownerNumber = normalizePhoneNumber(value.ownerNumber || "") || "";
    const allowedNumbers = [...new Set((Array.isArray(value.allowedNumbers) ? value.allowedNumbers : [])
      .map(normalizePhoneNumber)
      .filter((item): item is string => Boolean(item)))].slice(0, 50);
    return {
      enabled: value.enabled !== false,
      autoReconnect: value.autoReconnect !== false,
      aiAutoReply: value.aiAutoReply !== false,
      allowOwnerCommands: value.allowOwnerCommands !== false,
      allowUnknownContacts: value.allowUnknownContacts === true,
      ignoreGroupChats: true, // Group authorization/replies are not supported by this release.
      showTypingIndicator: value.showTypingIndicator !== false,
      markMessagesRead: value.markMessagesRead === true,
      ownerNumber,
      allowedNumbers,
    };
  }
}
