import { useEffect, useState } from "react";
import type { WhatsAppCallResult } from "../voice/whatsappCallIntent";
import { stopMaxSpeech } from "./maxSpeech";
export interface CallStatus { revision: number; microphoneBlocked: boolean; busy: boolean; installed: boolean; capability: string; incoming: boolean; ringing?: boolean; result: WhatsAppCallResult | null; web?: { enabled: boolean; health: string; authenticated: boolean; browser: string; profilePersistent: boolean; reason?: string } }
let blocked = true; // Verify server call state before allowing a fresh microphone.
let preparing = false;
let ringing = false;
let lastRevision = -1;
function accept(status: CallStatus) {
  if (typeof status.revision !== "number" || status.revision < lastRevision) return false;
  lastRevision = status.revision; ringing = status.ringing === true; publish(status.microphoneBlocked); return true;
}
export const canSpeakIncomingCallAlert = () => ringing && !preparing;
export const isExternalCallBlocked = () => blocked || preparing;
function publish(value: boolean) {
  const changed = blocked !== value;
  blocked = value;
  if (typeof window !== "undefined") {
    if (value && !ringing) stopMaxSpeech();
    // Stable polling must not repeatedly cancel a session already yielded.
    if (changed || preparing) window.dispatchEvent(new Event("max-call-state"));
  }
}
export function prepareExternalCall() { preparing = true; publish(true); }
export async function refreshExternalCall() {
  const response = await fetch("/api/whatsapp/call-status", { signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error("Call status unavailable");
  const status: CallStatus = await response.json();
  accept(status);
  return status;
}
export async function finishExternalCallRequest() {
  preparing = false;
  try { return await refreshExternalCall(); } catch { publish(true); return null; }
}
export function useWhatsAppCallState() {
  const [status, setStatus] = useState<CallStatus | null>(null);
  const [micBlocked, setMicBlocked] = useState(isExternalCallBlocked);
  useEffect(() => {
    let active = true, polling = false;
    const sync = () => setMicBlocked(isExternalCallBlocked());
    const poll = async () => {
      if (polling) return; polling = true;
      try { const next = await refreshExternalCall(); if (active) setStatus(next); } catch { /* Retain last safe state. */ }
      finally { polling = false; }
    };
    window.addEventListener("max-call-state", sync);
    const events = typeof EventSource !== "undefined" ? new EventSource("/api/whatsapp/call-events") : null;
    if (events) events.onmessage = event => {
      try { const next: CallStatus = JSON.parse(event.data); if (accept(next) && active) setStatus(next); } catch { /* Retain the last safe state. */ }
    };
    void poll(); const timer = window.setInterval(() => void poll(), 2500);
    return () => { active = false; events?.close(); clearInterval(timer); window.removeEventListener("max-call-state", sync); };
  }, []);
  return { status, micBlocked };
}
