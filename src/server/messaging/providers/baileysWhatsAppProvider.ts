import fs from "node:fs";
import path from "node:path";
import QRCode from "qrcode";
import pino from "pino";
import {
  makeWASocket,
  Browsers,
  DisconnectReason,
  useMultiFileAuthState,
  type WAMessage,
  type WASocket,
} from "@whiskeysockets/baileys";
import { WhatsAppConfigStatus, WhatsAppConnectionState, WhatsAppSettings } from "../../../types";
import { getWhatsAppDataDirectory } from "../appData";
import { IncomingMessageHandler, MessagingProvider, MessagingSendResult, IncomingCall, DeliveryUpdate } from "../types";
import { withDeadline } from "../../deadline";
import { normalizePhoneNumber } from "../whatsappSettings";
import { RecipientDirectory } from "../recipientDirectory";
import { getSignalDiagnostics, installSignalLogRedaction } from "../signalLogging";

const AUTH_DIRECTORY = path.join(getWhatsAppDataDirectory(), "auth");
const logger = pino({ level: "silent" });

export function hasRestorableWhatsAppSession(credentials: unknown): boolean {
  if (!credentials || typeof credentials !== "object") return false;
  const saved = credentials as Record<string, any>;
  // QR pairing populates `me`; `registered` can remain false. The installed
  // Baileys socket selects login vs pairing from creds.me, not that flag.
  return typeof saved.me?.id === "string" && Boolean(jidToPhone(saved.me.id))
    && Boolean(saved.noiseKey && saved.signedIdentityKey && saved.signedPreKey && saved.advSecretKey);
}

function hasRegisteredSession(): boolean {
  try {
    const credentialsFile = path.join(AUTH_DIRECTORY, "creds.json");
    if (!fs.existsSync(credentialsFile)) return false;
    const credentials = JSON.parse(fs.readFileSync(credentialsFile, "utf8"));
    return hasRestorableWhatsAppSession(credentials);
  } catch {
    return false;
  }
}

function disconnectStatusCode(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const candidate = error as { output?: { statusCode?: number }; statusCode?: number };
  return candidate.output?.statusCode || candidate.statusCode;
}

export function jidToPhone(jid?: string | null): string | undefined {
  // LIDs are opaque identifiers, never authorization phone numbers.
  if (!jid?.endsWith("@s.whatsapp.net")) return undefined;
  return normalizePhoneNumber(jid.split("@")[0].split(":")[0]) || undefined;
}

export function senderPhoneFromKey(remoteJid?: string | null, senderPn?: string | null): string | undefined {
  const direct = jidToPhone(remoteJid);
  if (direct) return direct;
  return remoteJid?.endsWith("@lid") ? jidToPhone(senderPn) : undefined;
}

function unwrapMessage(message: WAMessage["message"]): WAMessage["message"] {
  let current = message;
  for (let index = 0; index < 3 && current; index += 1) {
    const wrapped = current.ephemeralMessage?.message
      || current.viewOnceMessage?.message
      || current.viewOnceMessageV2?.message
      || current.viewOnceMessageV2Extension?.message;
    if (!wrapped) break;
    current = wrapped;
  }
  return current;
}

export function extractIncoming(message: WAMessage) {
  const content = unwrapMessage(message.message);
  const direct = content?.conversation?.trim();
  const extended = content?.extendedTextMessage?.text?.trim();
  const text = direct || extended || "";
  if (!text) {
    if (content?.imageMessage) return { text: content.imageMessage.caption?.trim() || "Image received.", type: "image" as const };
    if (content?.videoMessage) return { text: content.videoMessage.caption?.trim() || "Video received.", type: "video" as const };
    if (content?.audioMessage) return { text: "Voice/audio message received.", type: "audio" as const };
    if (content?.documentMessage) return { text: "Document received.", type: "document" as const };
    if (content?.stickerMessage) return { text: "Sticker received.", type: "sticker" as const };
    return null;
  }
  return {
    text,
    type: direct ? ("text" as const) : ("extendedText" as const),
  };
}

export function shouldAcceptWhatsAppEnvelope(
  key: Pick<WAMessage["key"], "id" | "remoteJid" | "fromMe">,
  _ignoreGroupChats: boolean,
): boolean {
  const id = key.id || "";
  const senderJid = key.remoteJid || "";
  if (!id || !senderJid || key.fromMe || senderJid === "status@broadcast" || senderJid.endsWith("@broadcast")) return false;
  return senderJid.endsWith("@s.whatsapp.net") || senderJid.endsWith("@lid");
}

export class BoundedMessageDeduplicator {
  private readonly processed = new Map<string, number>();

  constructor(private readonly limit = 1_000, private readonly ttlMs = 60 * 60_000) {}

  claim(id: string, now = Date.now()): boolean {
    for (const [key, seenAt] of this.processed) if (now - seenAt > this.ttlMs) this.processed.delete(key);
    if (this.processed.has(id)) return false;
    this.processed.set(id, now);
    while (this.processed.size > this.limit) this.processed.delete(this.processed.keys().next().value as string);
    return true;
  }

  get size(): number {
    return this.processed.size;
  }
}

export class BaileysWhatsAppProvider implements MessagingProvider {
  private socket: WASocket | null = null;
  private state: WhatsAppConnectionState = "DISCONNECTED";
  private qrDataUrl: string | undefined;
  private phone: string | undefined;
  private displayName: string | undefined;
  private lastError: string | undefined;
  private reconnectAttempt = 0;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private connectPromise: Promise<void> | null = null;
  private credentialsWrite: Promise<void> = Promise.resolve();
  private generation = 0;
  private incomingHandler: IncomingMessageHandler = async () => undefined;
  private callHandler: (call: IncomingCall) => void = () => undefined;
  private deliveryHandler: (update: DeliveryUpdate) => void = () => undefined;
  setCallHandler(handler: (call: IncomingCall) => void) { this.callHandler = handler; }
  setDeliveryHandler(handler: (update: DeliveryUpdate) => void) { this.deliveryHandler = handler; }
  private statusHandler: (state: WhatsAppConnectionState) => void = () => undefined;
  private readonly deduplicator = new BoundedMessageDeduplicator();
  private readonly recipients = new RecipientDirectory();
  private listenerAttached = false;
  private upsertEvents = 0;
  private acceptedIncoming = 0;
  private lastIncomingAt: number | undefined;

  constructor(private readonly getSettings: () => WhatsAppSettings) { installSignalLogRedaction(); }

  getStatus(): WhatsAppConfigStatus {
    const sessionStored = hasRegisteredSession();
    return {
      configured: this.state === "CONNECTED",
      connected: this.state === "CONNECTED",
      state: this.state,
      qrDataUrl: this.qrDataUrl,
      phone: this.phone,
      displayName: this.displayName,
      transport: "WHATSAPP WEB / BAILEYS",
      sessionStored,
      lastError: this.lastError,
      reconnectAttempt: this.reconnectAttempt,
      diagnostics: { listenerAttached: this.listenerAttached, upsertEvents: this.upsertEvents, acceptedIncoming: this.acceptedIncoming, lastIncomingAt: this.lastIncomingAt, ...getSignalDiagnostics() },
      settings: this.getSettings(),
    };
  }

  setIncomingHandler(handler: IncomingMessageHandler): void {
    this.incomingHandler = handler;
  }

  onStatusChange(handler: (state: WhatsAppConnectionState) => void): void {
    this.statusHandler = handler;
  }

  async connect(): Promise<void> {
    if (!this.getSettings().enabled || this.socket) return;
    if (this.connectPromise) return this.connectPromise;
    this.clearReconnectTimer();
    this.connectPromise = this.createSocket().catch(() => {
      this.lastError = "WhatsApp connection could not be initialized. Please reconnect.";
      this.setState("ERROR");
      throw new Error(this.lastError);
    }).finally(() => {
      this.connectPromise = null;
    });
    return this.connectPromise;
  }

  async reconnect(): Promise<void> {
    this.clearReconnectTimer();
    this.reconnectAttempt = 0;
    await this.closeSocket();
    await this.connectPromise?.catch(() => undefined);
    this.setState("RECONNECTING");
    await this.connect();
  }

  async disconnect(): Promise<void> {
    this.clearReconnectTimer();
    await this.closeSocket();
    await this.connectPromise?.catch(() => undefined);
    this.qrDataUrl = undefined;
    this.setState("DISCONNECTED");
  }

  async logout(): Promise<void> {
    this.recipients.clear();
    this.clearReconnectTimer();
    const socket = this.socket;
    this.socket = null;
    this.generation += 1;
    await this.connectPromise?.catch(() => undefined);
    socket?.ev.removeAllListeners("connection.update");
    socket?.ev.removeAllListeners("messages.upsert");
    socket?.ev.removeAllListeners("messages.update");
    socket?.ev.removeAllListeners("message-receipt.update");
    socket?.ev.removeAllListeners("call");
    socket?.ev.removeAllListeners("creds.update");
    try {
      await socket?.logout("MAX local user requested logout");
    } catch {
      socket?.end(undefined);
    }
    await this.credentialsWrite;
    this.removeAuthDirectory();
    this.phone = undefined;
    this.displayName = undefined;
    this.qrDataUrl = undefined;
    this.reconnectAttempt = 0;
    this.setState("LOGGED_OUT");
    console.info("[WhatsApp] Logged out; local session removed.");
  }

  async sendMessage(to: string, message: string): Promise<MessagingSendResult> {
    const phone = normalizePhoneNumber(to);
    const text = String(message || "").trim();
    if (!phone) return { success: false, code: "INVALID_RECIPIENT", error: "Use an international phone number such as +923001234567." };
    if (!text || text.length > 4_096) return { success: false, code: "INVALID_MESSAGE", error: "Message must contain 1 to 4,096 characters." };
    if (!this.socket || this.state !== "CONNECTED") return { success: false, code: "WHATSAPP_NOT_CONNECTED", error: "WhatsApp is not connected." };
    const socket = this.socket;
    const generation = this.generation;
    const startedAt = Date.now();
    let lookupMs = 0;
    let recipientCached = false;
    try {
      const recipient = await this.recipients.resolve(phone, async () => {
        const results = await socket.onWhatsApp(phone.slice(1));
        const result = results?.find((entry) => entry.exists);
        return result?.jid || null;
      });
      lookupMs = Date.now() - startedAt;
      recipientCached = recipient.cached;
      if (!recipient.jid) return { success: false, code: "RECIPIENT_NOT_ON_WHATSAPP", error: "That number is not registered on WhatsApp." };
      if (generation !== this.generation || socket !== this.socket || this.state !== "CONNECTED") {
        return { success: false, code: "CONNECTION_CHANGED", error: "WhatsApp connection changed before sending. No message was sent." };
      }
      const sent = await withDeadline(socket.sendMessage(recipient.jid, { text }), 20000, "SEND_UNCONFIRMED");
      if (!sent?.key?.id) return { success: false, code: "SEND_UNCONFIRMED", error: "WhatsApp did not return a message ID. Check the chat before trying again." };
      const timings = { lookupMs, sendMs: Date.now() - startedAt - lookupMs, totalMs: Date.now() - startedAt, recipientCached };
      // Never log recipient numbers, message bodies, or authentication data.
      console.info("[WhatsApp] Send accepted", timings);
      return { success: true, messageId: sent?.key?.id || undefined, timestamp: Date.now(), timings };
    } catch (error) {
      if (error instanceof Error && error.message === "RECIPIENT_LOOKUP_TIMEOUT") {
        return { success: false, code: "RECIPIENT_LOOKUP_TIMEOUT", error: "WhatsApp recipient verification timed out. No message was sent. Check the connection and try again." };
      }
      console.warn("[WhatsApp] Message send failed.");
      return { success: false, code: "SEND_FAILED", error: "WhatsApp could not confirm sending. Check the chat before retrying to avoid a duplicate." };
    }
  }

  async sendTyping(toJid: string, active: boolean): Promise<void> {
    if (!this.socket || this.state !== "CONNECTED") return;
    try {
      await this.socket.sendPresenceUpdate(active ? "composing" : "paused", toJid);
    } catch {
      // Presence is best-effort and must never break message processing.
    }
  }

  async markRead(senderJid: string, messageId: string): Promise<void> {
    if (!this.socket || this.state !== "CONNECTED") return;
    try {
      await this.socket.readMessages([{ remoteJid: senderJid, id: messageId, fromMe: false }]);
    } catch {
      // Read receipts are optional and best-effort.
    }
  }

  private async createSocket(): Promise<void> {
    const generation = ++this.generation;
    this.setState(this.reconnectAttempt ? "RECONNECTING" : "INITIALIZING");
    this.lastError = undefined;
    fs.mkdirSync(AUTH_DIRECTORY, { recursive: true, mode: 0o700 });
    const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIRECTORY);
    if (generation !== this.generation) return;
    const socket = makeWASocket({
      auth: state,
      logger,
      browser: Browsers.windows("MAX AI Desktop"),
      markOnlineOnConnect: false,
      syncFullHistory: false,
      shouldSyncHistoryMessage: () => false,
      generateHighQualityLinkPreview: false,
    });
    if (generation !== this.generation) {
      socket.end(undefined);
      return;
    }
    await this.closeSocket(false);
    if (generation !== this.generation) { socket.end(undefined); return; }
    this.socket = socket;
    console.info("[WhatsApp] Initializing local Baileys connection.");

    socket.ev.on("creds.update", () => {
      if (generation !== this.generation) return;
      this.credentialsWrite = this.credentialsWrite.then(() => {
        if (generation !== this.generation) return;
        return saveCreds();
      }).catch(() => {
        this.lastError = "WhatsApp session could not be saved. Check local disk access.";
        console.warn("[WhatsApp] Session persistence failed.");
      });
    });
    socket.ev.on("connection.update", async (update) => {
      try {
      if (generation !== this.generation) return;
      if (update.qr) {
        const qr = await QRCode.toDataURL(update.qr, { width: 320, margin: 1, errorCorrectionLevel: "M" });
        if (generation !== this.generation || this.state === "CONNECTED") return;
        this.qrDataUrl = qr;
        this.setState("WAITING_FOR_QR");
        console.info("[WhatsApp] Waiting for QR scan.");
      }
      if (update.connection === "connecting" && !update.qr) this.setState("CONNECTING");
      if (update.connection === "open") {
        this.lastError = undefined;
        this.qrDataUrl = undefined;
        this.phone = jidToPhone(socket.user?.id);
        this.displayName = socket.user?.name || undefined;
        this.reconnectAttempt = 0;
        this.setState("CONNECTED");
        console.info("[WhatsApp] Connected.");
      }
      if (update.connection === "close") await this.handleClose(generation, update.lastDisconnect?.error);
      } catch {
        if (generation !== this.generation) return;
        this.lastError = "WhatsApp connection update failed. Please reconnect.";
        this.setState("ERROR");
        console.warn("[WhatsApp] Connection update failed.");
      }
    });
    socket.ev.on("messages.upsert", async (event) => {
      if (generation !== this.generation || event.type !== "notify") return;
      this.upsertEvents += 1;
      // Dispatch independently; the service maintains ordering for each sender.
      for (const message of event.messages) {
        void this.handleIncoming(message).catch(() => console.warn("[WhatsApp] Incoming message processing failed."));
      }
    });
    this.listenerAttached = true;
    socket.ev.on("messages.update", updates => {
      if (generation !== this.generation) return;
      for (const {key, update} of updates) {
        if (!key.fromMe || !key.id || update.status == null) continue;
        const status = update.status >= 4 ? "READ" : update.status === 3 ? "DELIVERED" : update.status === 2 ? "SENT" : update.status === 0 ? "FAILED" : undefined;
        if (status) { try { this.deliveryHandler({id:key.id,status}); } catch { console.warn("[WhatsApp] Receipt persistence failed."); } }
      }
    });
    socket.ev.on("message-receipt.update", updates => {
      if (generation !== this.generation) return;
      for (const {key,receipt} of updates) {
        if (!key.fromMe || !key.id) continue;
        const status = receipt.readTimestamp || receipt.playedTimestamp ? "READ" : receipt.receiptTimestamp ? "DELIVERED" : undefined;
        if (status) { try { this.deliveryHandler({id:key.id,status}); } catch { console.warn("[WhatsApp] Receipt persistence failed."); } }
      }
    });
    socket.ev.on("call", calls => {
      if (generation !== this.generation) return;
      for (const call of calls) {
        try { this.callHandler({id:call.id,senderNumber:jidToPhone(call.from),timestamp:call.date.getTime(),video:!!call.isVideo,status:call.status,offline:call.offline,isGroup:!!call.isGroup}); }
        catch { console.warn("[WhatsApp] Incoming call alert unavailable."); }
      }
    });
  }

  private async handleIncoming(message: WAMessage): Promise<void> {
    if (!shouldAcceptWhatsAppEnvelope(message.key, this.getSettings().ignoreGroupChats)) return;
    const id = message.key.id || "";
    const senderJid = message.key.remoteJid || "";
    const isGroup = senderJid.endsWith("@g.us");
    const extracted = extractIncoming(message);
    if (!extracted || !this.deduplicator.claim(`${senderJid}:${id}`)) return;
    const senderNumber = senderPhoneFromKey(senderJid, message.key.senderPn);
    if (!senderNumber) return;
    // An authenticated incoming envelope already proves this recipient exists.
    this.recipients.remember(senderNumber, senderJid);
    console.info(`[WhatsApp] Incoming ${extracted.type} message (${id.slice(-12)}).`);
    this.acceptedIncoming += 1; this.lastIncomingAt = Date.now();
    await this.incomingHandler({
      id,
      senderJid,
      senderNumber,
      senderName: message.pushName || undefined,
      timestamp: Number(message.messageTimestamp || Math.floor(Date.now() / 1_000)) * 1_000,
      text: extracted.text,
      fromMe: false,
      isGroup,
      type: extracted.type,
    });
  }

  private async handleClose(generation: number, error: unknown): Promise<void> {
    if (generation !== this.generation) return;
    const code = disconnectStatusCode(error);
    this.socket = null;
    this.qrDataUrl = undefined;
    if (code === DisconnectReason.loggedOut) {
      this.recipients.clear();
      this.generation += 1;
      await this.credentialsWrite;
      this.removeAuthDirectory();
      this.qrDataUrl = undefined;
      this.setState("LOGGED_OUT");
      console.info("[WhatsApp] Session was logged out or revoked.");
      return;
    }
    this.lastError = "WhatsApp connection closed. MAX will retry locally.";
    if (!this.getSettings().enabled || !this.getSettings().autoReconnect) {
      this.setState("DISCONNECTED");
      return;
    }
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer) return;
    this.reconnectAttempt += 1;
    this.setState("RECONNECTING");
    const delay = Math.min(30_000, 1_000 * 2 ** Math.min(this.reconnectAttempt - 1, 5));
    console.info(`[WhatsApp] Reconnecting in ${delay}ms (attempt ${this.reconnectAttempt}).`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.connect().catch(() => {
        this.lastError = "WhatsApp reconnect failed.";
        this.scheduleReconnect();
      });
    }, delay);
    this.reconnectTimer.unref?.();
  }

  private async closeSocket(incrementGeneration = true): Promise<void> {
    if (incrementGeneration) this.generation += 1;
    this.recipients.clear();
    const socket = this.socket;
    this.socket = null;
    if (!socket) return;
    socket.ev.removeAllListeners("connection.update");
    socket.ev.removeAllListeners("messages.upsert");
    this.listenerAttached = false;
    socket.ev.removeAllListeners("messages.update");
    socket.ev.removeAllListeners("message-receipt.update");
    socket.ev.removeAllListeners("call");
    socket.ev.removeAllListeners("creds.update");
    socket.end(undefined);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private removeAuthDirectory(): void {
    const resolved = path.resolve(AUTH_DIRECTORY);
    const root = path.resolve(getWhatsAppDataDirectory());
    if (resolved.startsWith(`${root}${path.sep}`)) fs.rmSync(resolved, { recursive: true, force: true });
  }

  private setState(state: WhatsAppConnectionState): void {
    if (this.state === state) return;
    this.state = state;
    this.statusHandler(state);
  }
}
