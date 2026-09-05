import fs from "node:fs";
import path from "node:path";
import { chromium, type BrowserContext, type Page } from "playwright-core";
import type { Contact } from "../contacts";
import type { WhatsAppCallResult } from "../../voice/whatsappCallIntent";
import { getMaxUserDataDirectory } from "./appData";
import type { IncomingCall } from "./types";

export type WebCallHealth = "DISABLED" | "NOT_STARTED" | "STARTING" | "AUTH_REQUIRED" | "READY" | "BUSY" | "ERROR";
export interface WebCallStatus {
  enabled: boolean;
  health: WebCallHealth;
  authenticated: boolean;
  browser: string;
  profilePersistent: boolean;
  reason?: string;
}
export interface WebCallRunResult {
  chatOpened: boolean;
  invoked: boolean;
  verified: boolean;
  reason: string;
  diagnostics?: unknown;
}

export interface WhatsAppWebAutomation {
  status(start?: boolean): Promise<WebCallStatus>;
  inspect(contact: Contact): Promise<WebCallRunResult>;
  initiate(contact: Contact): Promise<WebCallRunResult>;
  subscribeCallEnded?(listener: () => void): () => void;
  close?(): Promise<void>;
}

const SEARCH_NAMES = /^(?:Search or start a new chat|Search|New chat)$/i;
const VOICE_CALL_NAMES = /^(?:Voice call|Audio call|Start voice call|Call)$/i;
const CALL_STATE_NAMES = /^(?:End call|Hang up|Decline call)$/i;

/** Dedicated, headful WhatsApp Web context. It never attaches to the user's normal browser profile. */
export class PlaywrightWhatsAppWebAutomation implements WhatsAppWebAutomation {
  private context: BrowserContext | null = null;
  private health: WebCallHealth = "NOT_STARTED";
  private reason = "";
  private starting: Promise<Page> | null = null;
  private readonly profileDirectory: string;
  private readonly diagnosticFile: string;
  private callMonitor: ReturnType<typeof setInterval> | null = null;
  private callMonitorPage: Page | null = null;
  private inactiveCallChecks = 0;
  private monitorGeneration = 0;
  private readonly callEndedListeners = new Set<() => void>();

  constructor(
    private readonly enabled = process.env.MAX_WHATSAPP_WEB_CALLS !== "false",
    private readonly channel = process.env.MAX_WHATSAPP_BROWSER_CHANNEL || "chrome",
    dataDirectory = getMaxUserDataDirectory(),
  ) {
    this.profileDirectory = path.join(dataDirectory, "whatsapp-web", "profile");
    this.diagnosticFile = path.join(dataDirectory, "whatsapp-web", "call-diagnostic.json");
  }

  private snapshot(): WebCallStatus {
    return {
      enabled: this.enabled,
      health: this.enabled ? this.health : "DISABLED",
      authenticated: this.health === "READY" || this.health === "BUSY",
      browser: this.channel,
      profilePersistent: true,
      ...(this.reason ? { reason: this.reason } : {}),
    };
  }

  async status(start = false): Promise<WebCallStatus> {
    if (!this.enabled) return this.snapshot();
    if (start) {
      try { await this.page(); } catch { /* snapshot carries a safe reason */ }
    }
    if (this.context) await this.refreshHealth(this.context.pages()[0]).catch(() => undefined);
    return this.snapshot();
  }

  private async page(): Promise<Page> {
    if (!this.enabled) throw new Error("WEB_CALLS_DISABLED");
    const existing = this.context?.pages()[0];
    if (existing && !existing.isClosed()) return existing;
    if (this.starting) return this.starting;
    this.health = "STARTING"; this.reason = "";
    this.starting = (async () => {
      fs.mkdirSync(this.profileDirectory, { recursive: true, mode: 0o700 });
      try {
        this.context = await chromium.launchPersistentContext(this.profileDirectory, {
          channel: this.channel,
          headless: false,
          viewport: null,
          args: ["--start-maximized"],
        });
        this.context.on("close", () => {
          const wasMonitoring = Boolean(this.callMonitor);
          this.stopCallEndMonitor();
          this.context = null; this.health = "NOT_STARTED";
          if (wasMonitoring) this.emitCallEnded();
        });
        const page = this.context.pages()[0] || await this.context.newPage();
        if (page.url() === "about:blank" || !/web\.whatsapp\.com$/i.test(new URL(page.url()).hostname)) {
          try {
            await page.goto("https://web.whatsapp.com", { waitUntil: "commit", timeout: 30_000 });
          } catch {
            // WhatsApp service workers can delay Playwright's navigation promise
            // even after the correct document is visible. Preserve the context
            // when the browser did reach the trusted origin.
            if (!/web\.whatsapp\.com$/i.test(new URL(page.url() === "about:blank" ? "https://invalid.local" : page.url()).hostname)) {
              this.health = "ERROR"; this.reason = "WHATSAPP_WEB_NAVIGATION_FAILED";
              throw new Error(this.reason);
            }
          }
        }
        await this.refreshHealth(page);
        return page;
      } catch (error) {
        if (this.health !== "ERROR") {
          this.health = "ERROR";
          this.reason = error instanceof Error && /executable|browser.*not found/i.test(error.message) ? "BROWSER_NOT_FOUND" : "BROWSER_START_FAILED";
        }
        const failedContext = this.context; this.context = null;
        await failedContext?.close().catch(() => undefined);
        throw error;
      }
    })();
    try { return await this.starting; } finally { this.starting = null; }
  }

  private async refreshHealth(page?: Page): Promise<void> {
    if (!page || page.isClosed()) { this.health = "NOT_STARTED"; return; }
    const ready = await page.getByRole("textbox", { name: SEARCH_NAMES }).first().isVisible().catch(() => false)
      || await page.getByRole("table", { name: /Chat list/i }).first().isVisible().catch(() => false);
    this.health = ready ? "READY" : "AUTH_REQUIRED";
    this.reason = ready ? "" : "LINK_WHATSAPP_WEB";
  }

  private async safeDiagnostics(page: Page) {
    return page.evaluate(() => {
      const all = Array.from(document.querySelectorAll('button,[role="button"]'));
      const voice = all.find(el => /^(voice call|audio call|start voice call|call)$/i.test((el.getAttribute("aria-label") || el.getAttribute("title") || "").trim()));
      let scope: Element | null = voice?.parentElement || null;
      while (scope && scope !== document.body) {
        const names = Array.from(scope.querySelectorAll('button,[role="button"]')).map(el => el.getAttribute("aria-label") || el.getAttribute("title") || "").filter(Boolean);
        if (names.some(name => /video call/i.test(name)) && names.some(name => /^search$/i.test(name))) break;
        scope = scope.parentElement;
      }
      return {
        voiceControlFound: Boolean(voice),
        controls: scope ? Array.from(scope.querySelectorAll('button,[role="button"]')).slice(0, 12).map(el => ({
          tag: el.tagName.toLowerCase(), role: el.getAttribute("role") || "button",
          ariaLabel: el.getAttribute("aria-label"), title: el.getAttribute("title"),
        })) : [],
      };
    });
  }

  private persistDiagnostics(reason: string, diagnostics: unknown) {
    try {
      fs.mkdirSync(path.dirname(this.diagnosticFile), { recursive: true, mode: 0o700 });
      const temp = `${this.diagnosticFile}.${process.pid}.tmp`;
      fs.writeFileSync(temp, JSON.stringify({ recordedAt: new Date().toISOString(), reason, diagnostics }, null, 2), { mode: 0o600 });
      fs.renameSync(temp, this.diagnosticFile);
    } catch { /* Diagnostics cannot affect call truth. */ }
  }

  private async openContact(contact: Contact): Promise<{ page: Page; voice: ReturnType<Page["getByRole"]>; result?: WebCallRunResult }> {
    const page = await this.page();
    await this.refreshHealth(page);
    if (this.health !== "READY") return { page, voice: page.getByRole("button", { name: VOICE_CALL_NAMES }).first(), result: { chatOpened: false, invoked: false, verified: false, reason: "WHATSAPP_WEB_AUTH_REQUIRED" } };
    this.health = "BUSY";
    const digits = contact.phone.replace(/\D/g, "");
    await page.bringToFront();
    await page.goto(`https://web.whatsapp.com/send?phone=${digits}`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    const voice = page.getByRole("button", { name: VOICE_CALL_NAMES }).first();
    const composer = page.getByRole("textbox", { name: /^Type a message to /i }).first();
    const chatOpened = await voice.or(composer).first().waitFor({ state: "visible", timeout: 20_000 }).then(() => true).catch(() => false);
    if (!chatOpened || !await voice.isVisible().catch(() => false)) {
      const diagnostics = await this.safeDiagnostics(page).catch(() => ({ voiceControlFound: false, controls: [] }));
      this.persistDiagnostics("VOICE_CALL_CONTROL_NOT_FOUND", diagnostics);
      return { page, voice, result: { chatOpened, invoked: false, verified: false, reason: "VOICE_CALL_CONTROL_NOT_FOUND", diagnostics } };
    }
    return { page, voice };
  }

  async inspect(contact: Contact): Promise<WebCallRunResult> {
    try {
      const opened = await this.openContact(contact);
      return opened.result || { chatOpened: true, invoked: false, verified: false, reason: "VOICE_CALL_CONTROL_READY" };
    } catch {
      return { chatOpened: false, invoked: false, verified: false, reason: "WEB_AUTOMATION_FAILED" };
    } finally {
      const page = this.context?.pages()[0];
      await this.refreshHealth(page).catch(() => { this.health = "ERROR"; this.reason = "WEB_SESSION_LOST"; });
    }
  }

  async initiate(contact: Contact): Promise<WebCallRunResult> {
    let page: Page | null = null;
    try {
      const opened = await this.openContact(contact); page = opened.page;
      if (opened.result) return opened.result;
      const voice = opened.voice;
      const beforeUrl = page.url();
      await voice.click({ timeout: 5_000 });
      const verified = await this.verifyCallTransition(page, beforeUrl);
      const diagnostics = verified ? undefined : await this.safeDiagnostics(page).catch(() => undefined);
      if (!verified) this.persistDiagnostics("CALL_TRANSITION_UNVERIFIED", diagnostics);
      if (verified) this.startCallEndMonitor(page);
      return { chatOpened: true, invoked: true, verified, reason: verified ? "CALL_STATE_VERIFIED" : "CALL_TRANSITION_UNVERIFIED", diagnostics };
    } catch (error) {
      const diagnostics = page ? await this.safeDiagnostics(page).catch(() => undefined) : undefined;
      this.persistDiagnostics("WEB_AUTOMATION_FAILED", diagnostics);
      return { chatOpened: false, invoked: false, verified: false, reason: "WEB_AUTOMATION_FAILED", diagnostics };
    } finally {
      await this.refreshHealth(page || undefined).catch(() => { this.health = "ERROR"; this.reason = "WEB_SESSION_LOST"; });
    }
  }

  private async verifyCallTransition(page: Page, beforeUrl: string): Promise<boolean> {
    const deadline = Date.now() + 10_000;
    while (Date.now() < deadline) {
      for (const surface of page.context().pages()) {
        const callControl = surface.getByRole("button", { name: CALL_STATE_NAMES }).first();
        const dialog = surface.getByRole("dialog").filter({ has: surface.getByRole("button", { name: CALL_STATE_NAMES }) }).first();
        if (await callControl.isVisible().catch(() => false) || await dialog.isVisible().catch(() => false)) return true;
        if (surface !== page && /call/i.test(surface.url()) && surface.url() !== "about:blank") return true;
      }
      if (page.url() !== beforeUrl && /call/i.test(page.url())) return true;
      await page.waitForTimeout(200);
    }
    return false;
  }

  private async hasActiveCallSurface(page: Page): Promise<boolean> {
    const pages = page.context().pages().filter(surface => !surface.isClosed());
    for (const surface of pages) {
      const endControl = surface.getByRole("button", { name: CALL_STATE_NAMES }).first();
      if (await endControl.isVisible()) return true;
      const dialog = surface.getByRole("dialog").filter({ has: surface.getByRole("button", { name: CALL_STATE_NAMES }) }).first();
      if (await dialog.isVisible()) return true;
      // A call popup can retain its URL after hang-up; its URL is not active media.
    }
    return false;
  }

  private startCallEndMonitor(page: Page) {
    this.stopCallEndMonitor();
    const generation = this.monitorGeneration;
    let checking = false;
    this.callMonitorPage = page;
    this.inactiveCallChecks = 0;
    // A verified Hang-up/End-call surface must disappear repeatedly before MAX
    // releases its mic. This avoids treating a transient WhatsApp render as end.
    this.callMonitor = setInterval(() => void (async () => {
      if (checking || generation !== this.monitorGeneration) return;
      checking = true;
      try {
      const anchor = this.callMonitorPage;
      if (!anchor || anchor.isClosed()) {
        this.inactiveCallChecks += 1;
      } else {
        const active = await this.hasActiveCallSurface(anchor).catch(() => true);
        if (generation !== this.monitorGeneration) return;
        this.inactiveCallChecks = active ? 0 : this.inactiveCallChecks + 1;
      }
      if (this.inactiveCallChecks < 4) return;
      this.stopCallEndMonitor();
      this.emitCallEnded();
      } finally { checking = false; }
    })(), 750);
    this.callMonitor.unref?.();
  }

  private stopCallEndMonitor() {
    this.monitorGeneration += 1;
    if (this.callMonitor) clearInterval(this.callMonitor);
    this.callMonitor = null; this.callMonitorPage = null; this.inactiveCallChecks = 0;
  }

  private emitCallEnded() {
    for (const listener of this.callEndedListeners) {
      try { listener(); } catch { /* Call lifecycle listeners cannot affect detection. */ }
    }
  }

  subscribeCallEnded(listener: () => void) {
    this.callEndedListeners.add(listener);
    return () => { this.callEndedListeners.delete(listener); };
  }

  async close() { this.stopCallEndMonitor(); await this.context?.close(); this.context = null; this.health = "NOT_STARTED"; }
}

export class WhatsAppWebCallProvider {
  constructor(private readonly automation: WhatsAppWebAutomation = new PlaywrightWhatsAppWebAutomation()) {}
  status(start = false) { return this.automation.status(start); }
  inspect(contact: Contact) { return this.automation.inspect(contact); }
  subscribeCallEnded(listener: () => void) { return this.automation.subscribeCallEnded?.(listener) ?? (() => undefined); }
  close() { return this.automation.close?.() ?? Promise.resolve(); }
  async initiateVoiceCall(contact: Contact): Promise<WhatsAppCallResult> {
    const response = await this.automation.initiate(contact);
    const verified = response.invoked && response.verified;
    return {
      ok: verified, verified, action: "WHATSAPP_VOICE_CALL", provider: "whatsapp_web",
      state: verified ? "CALL_INITIATED" : response.invoked ? "CALL_UNVERIFIED" : "CALL_NOT_STARTED",
      contactId: contact.id, displayName: contact.name, chatOpened: response.chatOpened, reason: response.reason,
    };
  }
}

export interface CallPrivacyStore { read(): boolean; write(blocked: boolean): void }
export function callPrivacyStore(file: string): CallPrivacyStore {
  return {
    read() { try { return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")).blocked !== false : false; } catch { return true; } },
    write(blocked) {
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      const temp = `${file}.${process.pid}.tmp`;
      fs.writeFileSync(temp, JSON.stringify({ blocked }), { mode: 0o600 });
      fs.renameSync(temp, file);
    },
  };
}

/** Web-only call authority. Baileys still owns messages and incoming-call events. */
export class WhatsAppCallService {
  private result: WhatsAppCallResult | null = null;
  private blocked: boolean;
  private busy = false;
  private incomingId: string | null = null;
  private ringing = false;
  private revision = Date.now();
  private listeners = new Set<() => void>();
  private webStatusSnapshot: WebCallStatus = { enabled: true, health: "NOT_STARTED", authenticated: false, browser: "chrome", profilePersistent: true };
  private unsubscribeWebEnded: () => void;

  constructor(private web = new WhatsAppWebCallProvider(), private beforeCall: () => Promise<unknown> = async () => undefined, private storage?: CallPrivacyStore) {
    this.blocked = storage?.read() ?? false;
    this.unsubscribeWebEnded = this.web.subscribeCallEnded(() => this.automaticallyEnded());
  }
  subscribe(listener: () => void) { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; }
  private changed() {
    this.revision = Math.max(Date.now(), this.revision + 1);
    let persisted = true;
    try { this.storage?.write(this.blocked); } catch { this.blocked = true; persisted = false; }
    for (const listener of this.listeners) { try { listener(); } catch { /* UI listeners cannot affect call truth. */ } }
    return persisted;
  }
  snapshot() {
    const capability = this.webStatusSnapshot.health === "READY" ? "WHATSAPP_WEB_READY"
      : this.webStatusSnapshot.health === "AUTH_REQUIRED" ? "WHATSAPP_WEB_AUTH_REQUIRED"
        : this.webStatusSnapshot.health === "ERROR" ? "WHATSAPP_WEB_ERROR" : "WHATSAPP_WEB_START_REQUIRED";
    return { revision: this.revision, microphoneBlocked: this.blocked, busy: this.busy, result: this.result, incoming: this.incomingId !== null, ringing: this.ringing, installed: this.webStatusSnapshot.authenticated, web: this.webStatusSnapshot, capability, mute: false, endCall: false };
  }
  async status() {
    try { this.webStatusSnapshot = await this.web.status(false); }
    catch { this.webStatusSnapshot = { ...this.webStatusSnapshot, health: "ERROR", authenticated: false, reason: "WEB_STATUS_FAILED" }; }
    return this.snapshot();
  }
  async webStatus(start = false) { this.webStatusSnapshot = await this.web.status(start); this.changed(); return this.snapshot(); }
  async inspectVoiceCall(contact: Contact) { return this.web.inspect(contact); }
  async initiateVoiceCall(contact: Contact): Promise<WhatsAppCallResult> {
    const failure = (reason: string): WhatsAppCallResult => ({ ok: false, verified: false, action: "WHATSAPP_VOICE_CALL", state: "CALL_NOT_STARTED", provider: "whatsapp_web", contactId: contact.id, displayName: contact.name, reason });
    if (this.busy || this.blocked) return failure("CALL_ALREADY_ACTIVE_OR_UNVERIFIED");
    this.busy = true; this.blocked = true; this.result = failure("STARTING");
    if (!this.changed()) { this.busy = false; return this.result = failure("CALL_PRIVACY_STORAGE_UNAVAILABLE"); }
    try {
      await this.beforeCall();
      const result = await this.web.initiateVoiceCall(contact);
      this.webStatusSnapshot = await this.web.status(false);
      this.blocked = result.state === "CALL_UNVERIFIED" || result.verified;
      return this.result = result;
    } catch {
      this.blocked = false;
      return this.result = failure("WEB_AUTOMATION_FAILED");
    } finally { this.busy = false; this.changed(); }
  }
  incoming(call: IncomingCall) {
    if (call.offline || call.isGroup) return;
    if (Date.now() - call.timestamp > 120_000 || call.timestamp > Date.now() + 60_000) return;
    if (["offer", "ringing", "accept"].includes(call.status)) { this.incomingId = call.id; this.ringing = call.status !== "accept"; this.blocked = true; void this.beforeCall().catch(() => undefined); }
    if (["reject", "timeout", "terminate", "ended", "end", "hangup"].includes(call.status) && this.incomingId === call.id) { this.incomingId = null; this.ringing = false; if (!this.result || this.result.state === "CALL_NOT_STARTED" || this.result.state === "CALL_ENDED") this.blocked = false; }
    this.changed();
  }
  private automaticallyEnded() {
    if (!this.blocked || this.result?.state !== "CALL_INITIATED") return;
    this.blocked = false;
    this.result = { ...this.result, state: "CALL_ENDED", reason: "CALL_END_DETECTED" };
    this.changed();
  }
  acknowledgeEnded() {
    if (this.busy) throw new Error("CALL_ACTION_RUNNING");
    this.blocked = false; this.incomingId = null; this.result = null; this.ringing = false;
    if (!this.changed()) throw new Error("CALL_PRIVACY_STORAGE_UNAVAILABLE");
    return this.snapshot();
  }
  close() { this.unsubscribeWebEnded(); return this.web.close(); }
}
