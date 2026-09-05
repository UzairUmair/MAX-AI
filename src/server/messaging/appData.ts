import os from "node:os";
import path from "node:path";

export function getMaxUserDataDirectory(): string {
  const base = process.env.APPDATA?.trim()
    || process.env.LOCALAPPDATA?.trim()
    || path.join(os.homedir(), "AppData", "Roaming");
  return path.resolve(base, "MAX-AI");
}

export function getWhatsAppDataDirectory(): string {
  return path.join(getMaxUserDataDirectory(), "whatsapp");
}

