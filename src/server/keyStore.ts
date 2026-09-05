import fs from "fs";
import path from "path";
import crypto from "crypto";
import { ProviderId, ProviderKeyStatus } from "../types";
import { getMasterSecretEnv, getProviderEnvKey } from "../../serverEnv";

const SECRETS_FILE = path.join(process.cwd(), "secrets.local.json");
const LOCAL_MASTER_SECRET_FILE = path.join(process.cwd(), "data", "master-secret");

function getMasterSecret(): string {
  const configured = getMasterSecretEnv();
  if (configured && !configured.startsWith("a-long-random-string")) return configured;
  fs.mkdirSync(path.dirname(LOCAL_MASTER_SECRET_FILE), { recursive: true });
  if (fs.existsSync(LOCAL_MASTER_SECRET_FILE)) return fs.readFileSync(LOCAL_MASTER_SECRET_FILE, "utf8").trim();
  const generated = crypto.randomBytes(48).toString("base64url");
  fs.writeFileSync(LOCAL_MASTER_SECRET_FILE, generated, { encoding: "utf8", mode: 0o600 });
  return generated;
}

// Derive 32-byte key from MASTER_SECRET
function getEncryptionKey(): Buffer {
  return crypto.createHash("sha256").update(getMasterSecret()).digest();
}

export function encrypt(text: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  let encrypted = cipher.update(text, "utf8", "hex");
  encrypted += cipher.final("hex");
  const tag = cipher.getAuthTag().toString("hex");
  return `${iv.toString("hex")}:${tag}:${encrypted}`;
}

export function decrypt(cipherText: string): string | null {
  try {
    const parts = cipherText.split(":");
    if (parts.length !== 3) return null;
    const iv = Buffer.from(parts[0], "hex");
    const tag = Buffer.from(parts[1], "hex");
    const encrypted = parts[2];
    const decipher = crypto.createDecipheriv("aes-256-gcm", getEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    let decrypted = decipher.update(encrypted, "hex", "utf8");
    decrypted += decipher.final("utf8");
    return decrypted;
  } catch (e) {
    return null;
  }
}

interface StoredSecretData {
  keys: Record<string, string>; // provider -> encrypted key
  testResults: Record<string, { lastTestedAt: string; lastTestOk: boolean }>;
}

/** Server-only credential abstraction. Raw values are never serialized to API responses. */
export interface SecureCredentialStore {
  getKey(provider: ProviderId | string): string | undefined;
  setKey(provider: ProviderId | string, rawKey: string): ProviderKeyStatus;
  deleteKey(provider: ProviderId | string): void;
  getStatus(provider: ProviderId): ProviderKeyStatus;
}

class KeyStore implements SecureCredentialStore {
  private data: StoredSecretData = {
    keys: {},
    testResults: {},
  };

  constructor() {
    this.load();
  }

  private load(): void {
    try {
      if (fs.existsSync(SECRETS_FILE)) {
        const raw = fs.readFileSync(SECRETS_FILE, "utf8");
        const parsed = JSON.parse(raw);
        this.data = {
          keys: parsed.keys || {},
          testResults: parsed.testResults || {},
        };
        if (parsed.ttsGateway || parsed.whatsApp) this.save();
      }
    } catch (e) {
      console.warn("[KeyStore] Could not read secrets file, initializing empty:", e);
      this.data = { keys: {}, testResults: {} };
    }
  }

  private save(): void {
    try {
      fs.writeFileSync(SECRETS_FILE, JSON.stringify(this.data, null, 2), "utf8");
    } catch (e) {
      console.error("[KeyStore] Error writing secrets file:", e);
    }
  }

  public getKey(provider: ProviderId | string): string | undefined {
    // An explicitly saved vault key must override a stale process environment
    // value. Environment configuration remains the zero-setup fallback.
    const encVal = this.data.keys[provider.toLowerCase()];
    if (encVal) {
      const dec = decrypt(encVal);
      if (dec && dec.trim()) {
        return dec.trim();
      }
    }

    const envVal = getProviderEnvKey(provider);
    if (envVal && envVal.trim() && !envVal.startsWith("MY_")) {
      return envVal.trim();
    }

    return undefined;
  }

  public setKey(provider: ProviderId | string, rawKey: string): ProviderKeyStatus {
    const key = rawKey.trim();
    if (!key) {
      this.deleteKey(provider);
      return this.getStatus(provider as ProviderId);
    }

    const encrypted = encrypt(key);
    this.data.keys[provider.toLowerCase()] = encrypted;
    this.save();

    return this.getStatus(provider as ProviderId);
  }

  public deleteKey(provider: ProviderId | string): void {
    delete this.data.keys[provider.toLowerCase()];
    delete this.data.testResults[provider.toLowerCase()];
    this.save();
  }

  public recordTestResult(provider: ProviderId | string, ok: boolean): void {
    this.data.testResults[provider.toLowerCase()] = {
      lastTestedAt: new Date().toISOString(),
      lastTestOk: ok,
    };
    this.save();
  }

  public getStatus(provider: ProviderId): ProviderKeyStatus {
    const key = this.getKey(provider);
    const test = this.data.testResults[provider.toLowerCase()];

    if (!key) {
      return {
        provider,
        configured: false,
        lastTestedAt: test?.lastTestedAt,
        lastTestOk: test?.lastTestOk,
      };
    }

    const lastFour = key.length > 4 ? key.slice(-4) : "••••";
    return {
      provider,
      configured: true,
      lastFour,
      lastTestedAt: test?.lastTestedAt,
      lastTestOk: test?.lastTestOk,
    };
  }

  public getAllStatuses(): ProviderKeyStatus[] {
    const providers: ProviderId[] = ["gemini", "openai", "anthropic", "groq", "xai", "elevenlabs"];
    return providers.map((p) => this.getStatus(p));
  }

}

export const keyStore = new KeyStore();
