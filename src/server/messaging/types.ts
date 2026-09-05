import { WhatsAppConfigStatus, WhatsAppConnectionState } from "../../types";

export interface IncomingMessagingMessage {
  id: string;
  senderJid: string;
  senderNumber: string;
  senderName?: string;
  timestamp: number;
  text: string;
  fromMe: boolean;
  isGroup: boolean;
  type: "text" | "extendedText" | "image" | "video" | "audio" | "document" | "sticker";
}

export interface MessagingSendResult {
  success: boolean;
  messageId?: string;
  timestamp?: number;
  code?: string;
  error?: string;
  timings?: { lookupMs: number; sendMs: number; totalMs: number; recipientCached: boolean };
}

export type IncomingMessageHandler = (message: IncomingMessagingMessage) => Promise<void>;
export interface IncomingCall { id: string; senderNumber?: string; timestamp: number; video: boolean; status: string; offline: boolean; isGroup: boolean }
export interface DeliveryUpdate { id: string; status: "SENT" | "DELIVERED" | "READ" | "FAILED" }

export interface MessagingProvider {
  connect(): Promise<void>;
  reconnect(): Promise<void>;
  disconnect(): Promise<void>;
  logout(): Promise<void>;
  getStatus(): WhatsAppConfigStatus;
  sendMessage(to: string, message: string): Promise<MessagingSendResult>;
  sendTyping(toJid: string, active: boolean): Promise<void>;
  markRead(senderJid: string, messageId: string): Promise<void>;
  setIncomingHandler(handler: IncomingMessageHandler): void;
  setCallHandler?(handler: (call: IncomingCall) => void): void;
  setDeliveryHandler?(handler: (update: DeliveryUpdate) => void): void;
  onStatusChange(handler: (state: WhatsAppConnectionState) => void): void;
}
