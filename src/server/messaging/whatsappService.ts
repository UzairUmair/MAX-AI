import fs from "node:fs";
import path from "node:path";
import { WhatsAppMessage, WhatsAppSettings } from "../../types";
import { getWhatsAppDataDirectory } from "./appData";
import { BaileysWhatsAppProvider } from "./providers/baileysWhatsAppProvider";
import { IncomingMessagingMessage, MessagingProvider, MessagingSendResult, DeliveryUpdate, IncomingCall } from "./types";
import { normalizePhoneNumber, WhatsAppSettingsStore } from "./whatsappSettings";

const MESSAGE_FILE = path.join(getWhatsAppDataDirectory(), "messages.json");

export interface WhatsAppInboundContext {
  message: IncomingMessagingMessage;
  trusted: boolean;
  allowCommands: boolean;
}

export type WhatsAppInboundProcessor = (context: WhatsAppInboundContext) => Promise<string>;

export class WhatsAppService {
  private readonly settingsStore: Pick<WhatsAppSettingsStore, "get" | "update" | "isTrusted">;
  private readonly provider: MessagingProvider;
  private readonly messageFile: string;
  private messages: WhatsAppMessage[] = [];
  private inboundProcessor: WhatsAppInboundProcessor = async () => "MAX is temporarily unable to process that request.";
  private incomingObserver?: (message: IncomingMessagingMessage) => void;
  private callObserver?: (call: IncomingCall) => void;
  private receipts = new Map<string, DeliveryUpdate["status"]>();
  setCallObserver(observer: (call: IncomingCall) => void) { this.callObserver = observer; }
  private deliveryUpdate(update: DeliveryUpdate) {
    const rank = { FAILED: 1, SENT: 1, DELIVERED: 2, READ: 3 };
    const previous = this.receipts.get(update.id);
    if (previous && rank[previous] > rank[update.status]) return;
    this.receipts.set(update.id,update.status);
    while(this.receipts.size>500)this.receipts.delete(this.receipts.keys().next().value!);
    const message = this.messages.find(m=>m.id===update.id && m.direction==="outbound");
    if(message && (rank[message.status as keyof typeof rank] ?? -1)<=rank[update.status])this.updateMessage(update.id,{status:update.status});
  }
  setIncomingObserver(observer: (message: IncomingMessagingMessage) => void) { this.incomingObserver = observer; }
  private readonly senderQueues = new Map<string, Promise<void>>();
  private readonly replyWindows = new Map<string, number[]>();
  private generation = 0;

  constructor(options: {
    settingsStore?: Pick<WhatsAppSettingsStore, "get" | "update" | "isTrusted">;
    provider?: MessagingProvider;
    messageFile?: string;
  } = {}) {
    this.settingsStore = options.settingsStore || new WhatsAppSettingsStore();
    this.provider = options.provider || new BaileysWhatsAppProvider(() => this.settingsStore.get());
    this.messageFile = options.messageFile || MESSAGE_FILE;
    this.loadMessages();
    this.provider.setIncomingHandler((message) => this.enqueueIncoming(message));
    this.provider.setDeliveryHandler?.(update=>this.deliveryUpdate(update));
    this.provider.setCallHandler?.(call=>{if(this.settingsStore.get().enabled)this.callObserver?.(call);});
    this.provider.onStatusChange((state) => console.info(`[WhatsApp] State: ${state}`));
    const status = this.provider.getStatus();
    if (status.settings.enabled && status.settings.autoReconnect && status.sessionStored) {
      setImmediate(() => void this.provider.connect().catch(() => console.warn("[WhatsApp] Saved session restore failed.")));
    }
  }

  setInboundProcessor(processor: WhatsAppInboundProcessor): void {
    this.inboundProcessor = processor;
  }

  getStatus() {
    return this.provider.getStatus();
  }

  getMessages(): WhatsAppMessage[] {
    return structuredClone(this.messages);
  }

  getSessionDirectory(): string {
    return path.join(getWhatsAppDataDirectory(), "auth");
  }

  async connect(): Promise<void> {
    await this.provider.connect();
  }

  async reconnect(): Promise<void> {
    await this.provider.reconnect();
  }

  async disconnect(): Promise<void> {
    this.generation += 1;
    await this.provider.disconnect();
  }

  async logout(): Promise<void> {
    this.generation += 1;
    await this.provider.logout();
  }

  async updateSettings(patch: Partial<WhatsAppSettings>) {
    const settings = this.settingsStore.update(patch);
    this.generation += 1; // In-flight work must not outlive changed authorization.
    if (!settings.enabled) await this.provider.disconnect();
    else if (settings.autoReconnect && this.provider.getStatus().sessionStored && !this.provider.getStatus().connected) {
      await this.provider.connect();
    }
    return this.provider.getStatus();
  }

  async sendMessage(to: string, text: string): Promise<{ ok: boolean; messageId?: string; timestamp?: number; code?: string; error?: string; timings?: MessagingSendResult["timings"] }> {
    const phone = normalizePhoneNumber(to);
    if (!phone) return { ok: false, code: "INVALID_RECIPIENT", error: "Use an international phone number such as +923001234567." };
    if (!text.trim() || text.length > 4_096) return { ok: false, code: "INVALID_MESSAGE", error: "Message must contain 1 to 4,096 characters." };
    to = phone;
    text = text.trim();
    const queued: WhatsAppMessage = {
      id: `wa-out-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      direction: "outbound",
      from: "MAX",
      to,
      body: text,
      timestamp: new Date().toISOString(),
      status: "QUEUED",
      messageType: "text",
    };
    this.addMessage(queued);
    let result: MessagingSendResult;
    try { result = await this.provider.sendMessage(to, text); }
    catch {
      // A thrown transport call is not an indefinitely queued message. Its
      // delivery is unknown, so never automatically retry and risk duplicates.
      this.updateMessage(queued.id, { status: "FAILED" });
      return { ok: false, code: "SEND_UNCONFIRMED", error: "Transport result unavailable. Check WhatsApp before trying again; MAX has not retried." };
    }
    this.updateMessage(queued.id, {
      id: result.messageId || queued.id,
      status: result.messageId && this.receipts.get(result.messageId) || (result.success ? "SENT" : "FAILED"),
      to,
    });
    return { ok: result.success, messageId: result.messageId, timestamp: result.timestamp, code: result.code, error: result.error, timings: result.timings };
  }

  private enqueueIncoming(message: IncomingMessagingMessage): Promise<void> {
    const generation = this.generation;
    const previous = this.senderQueues.get(message.senderNumber) || Promise.resolve();
    const next = previous.catch(() => undefined).then(() => {
      if (generation !== this.generation) return;
      return this.processIncoming(message, generation);
    }).finally(() => {
      if (this.senderQueues.get(message.senderNumber) === next) this.senderQueues.delete(message.senderNumber);
    });
    this.senderQueues.set(message.senderNumber, next);
    return next;
  }

  private async processIncoming(message: IncomingMessagingMessage, generation: number): Promise<void> {
    if (message.fromMe || message.isGroup || !message.text.trim() || this.messages.some((item) => item.id === message.id && item.from === message.senderNumber)) return;
    const settings = this.settingsStore.get();
    const trusted = this.settingsStore.isTrusted(message.senderNumber);
    this.addMessage({
      id: message.id,
      direction: "inbound",
      from: message.senderNumber,
      to: "MAX",
      body: message.text,
      timestamp: new Date(message.timestamp).toISOString(),
      status: "RECEIVED",
      senderName: message.senderName,
      messageType: message.type,
    });
    // Optional receipts/presence must not put an extra network round trip in
    if (settings.enabled) {
      try { this.incomingObserver?.(message); } catch { console.warn("[WhatsApp] Local alert unavailable."); }
    }
    // front of AI processing. Providers handle their own presence failures.
    if (settings.markMessagesRead) void this.provider.markRead(message.senderJid, message.id).catch(() => undefined);
    if (!["text", "extendedText"].includes(message.type) || !settings.enabled || !settings.aiAutoReply || (!trusted && !settings.allowUnknownContacts)) {
      if (!trusted) console.info("[WhatsApp] Untrusted sender ignored by policy.");
      return;
    }
    if (!this.consumeReplyBudget(message.senderNumber)) {
      console.warn("[WhatsApp] Rapid reply guard suppressed an excessive reply.");
      return;
    }
    if (settings.showTypingIndicator) void this.provider.sendTyping(message.senderJid, true).catch(() => undefined);
    let reply = "";
    try {
      reply = (await this.inboundProcessor({
        message,
        trusted,
        allowCommands: trusted && settings.allowOwnerCommands,
      })).trim();
    } catch {
      console.warn("[WhatsApp] MAX AI processing failed.");
      reply = "MAX is temporarily unable to process that request.";
    } finally {
      if (settings.showTypingIndicator) void this.provider.sendTyping(message.senderJid, false).catch(() => undefined);
    }
    if (reply && generation === this.generation) {
      try { await this.sendAndRecordReply(message, reply); }
      catch { console.warn("[WhatsApp] Reply delivery unconfirmed; no duplicate error reply sent."); }
    }
  }

  private async sendAndRecordReply(message: IncomingMessagingMessage, text: string): Promise<MessagingSendResult> {
    const result = await this.provider.sendMessage(message.senderNumber, text);
    this.addMessage({
      id: result.messageId || `wa-reply-${Date.now()}`,
      direction: "outbound",
      from: "MAX",
      to: message.senderNumber,
      body: text,
      timestamp: new Date(result.timestamp || Date.now()).toISOString(),
      status: result.messageId && this.receipts.get(result.messageId) || (result.success ? "SENT" : "FAILED"),
      messageType: "text",
    });
    return result;
  }

  private consumeReplyBudget(sender: string): boolean {
    const now = Date.now();
    for (const [number, timestamps] of this.replyWindows) {
      if (!timestamps.some((timestamp) => now - timestamp < 60_000)) this.replyWindows.delete(number);
    }
    if (!this.replyWindows.has(sender) && this.replyWindows.size >= 1_000) return false;
    const active = (this.replyWindows.get(sender) || []).filter((timestamp) => now - timestamp < 60_000);
    if (active.length >= 8) return false;
    active.push(now);
    this.replyWindows.set(sender, active);
    return true;
  }

  private loadMessages(): void {
    try {
      if (fs.existsSync(this.messageFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.messageFile, "utf8"));
        if (Array.isArray(parsed)) this.messages = parsed.slice(0, 200);
      }
    } catch {
      console.warn("[WhatsApp] Local transmission history could not be loaded.");
    }
  }

  private addMessage(message: WhatsAppMessage): void {
    if (this.messages.some((existing) => existing.id === message.id)) return;
    this.messages = [message, ...this.messages].slice(0, 200);
    this.persistMessages();
  }

  private updateMessage(id: string, patch: Partial<WhatsAppMessage>): void {
    this.messages = this.messages.map((message) => message.id === id ? { ...message, ...patch } : message);
    this.persistMessages();
  }

  private persistMessages(): void {
    fs.mkdirSync(path.dirname(this.messageFile), { recursive: true, mode: 0o700 });
    const temp = `${this.messageFile}.${process.pid}.tmp`;
    fs.writeFileSync(temp, JSON.stringify(this.messages, null, 2), { encoding: "utf8", mode: 0o600 });
    fs.renameSync(temp, this.messageFile);
  }
}
