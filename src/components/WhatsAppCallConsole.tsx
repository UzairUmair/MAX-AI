import React, { useEffect, useState } from "react";
import { refreshExternalCall, type CallStatus } from "../services/whatsappCallState";
import type { AlertDiagnostic, MessageAlert } from "../server/messaging/messageAlerts";

export function WhatsAppCallConsole() {
  const [status, setStatus] = useState<CallStatus | null>(null);
  const [alerts, setAlerts] = useState<MessageAlert[]>([]);
  const [alertDiagnostic, setAlertDiagnostic] = useState<AlertDiagnostic | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true, pending = false;
    const refresh = async () => {
      if (pending) return; pending = true;
      try {
        const [call, response] = await Promise.all([refreshExternalCall(), fetch("/api/message-alerts", { signal: AbortSignal.timeout(4000) })]);
        if (!response.ok) throw new Error(); const data = await response.json();
        if (active) { setStatus(call); setAlerts(data.alerts.slice(-8).reverse()); setAlertDiagnostic(data.lastEvent || null); setError(""); }
      } catch { if (active) setError("Call/alert status unavailable. No action has been assumed successful."); }
      finally { pending = false; }
    };
    void refresh(); const timer = window.setInterval(() => void refresh(), 3000);
    return () => { active = false; clearInterval(timer); };
  }, []);
  const ended = async () => {
    if (!confirm("Has your WhatsApp call ended? This only releases MAX's microphone privacy pause; it does NOT hang up WhatsApp.")) return;
    try {
      const response = await fetch("/api/whatsapp/call-ended", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: true }), signal: AbortSignal.timeout(4000) });
      if (!response.ok) throw new Error(); setStatus(await refreshExternalCall());
    } catch { setError("Could not release call privacy pause. Check MAX's connection."); }
  };
  const connectWeb = async () => {
    setError("");
    try {
      const response = await fetch("/api/whatsapp/web-call/connect", { method: "POST", signal: AbortSignal.timeout(35_000) });
      if (!response.ok) throw new Error();
      setStatus(await response.json());
    } catch { setError("WhatsApp Web calling browser start nahi hua. Chrome installation aur MAX server log check karein."); }
  };
  return <section className="hud-panel p-5 rounded-xl space-y-4">
    <h2 className="text-[#FFC24B] font-mono text-sm">WHATSAPP CALLS & SAVED-CONTACT ALERTS</h2>
    {error && <p role="alert" className="text-amber-300 text-xs">{error}</p>}
    <p className="text-xs text-neutral-300">Call engine: {status?.capability || "CHECKING"}. Messaging uses the separate Baileys connection.</p>
    <div className="flex flex-wrap items-center gap-3 rounded border border-[#FFC24B]/20 p-3">
      <div className="min-w-0 flex-1"><p className="text-xs text-neutral-200">WhatsApp Web · {status?.web?.health || "CHECKING"}</p><p className="text-[11px] text-neutral-500">Dedicated persistent {status?.web?.browser || "Chrome"} profile. Desktop automation is disabled.</p></div>
      {status?.web?.health !== "READY" && <button disabled={status?.busy || status?.web?.health === "STARTING"} onClick={() => void connectWeb()} className="hud-btn p-2">Enable Web Calling</button>}
    </div>
    <p className="text-xs text-neutral-400">Call by saying “contact name ko call lagao” in Command Centre. Only an exact verified conversation and real calling controls can start a call. MAX does not carry the call audio.</p>
    {status?.result && <div className="border border-[#FFC24B]/25 rounded p-3 text-sm"><p>{status.result.displayName}</p><p>{status.result.state === "CALL_INITIATED" ? "Call initiation verified · manage the call in WhatsApp" : status.result.state === "CALL_ENDED" ? "Call ended · MAX microphone automatically released" : status.result.state}</p>{status.result.reason && !["CALL_INITIATED", "CALL_ENDED"].includes(status.result.state) && <p className="text-xs text-amber-300">{status.result.reason}</p>}</div>}
    {status?.microphoneBlocked && <div className="space-y-2"><p className="text-amber-300 text-sm">MAX microphone paused for call privacy. {status.incoming ? "Incoming WhatsApp call event received." : "Call state must be cleared before listening again."}</p><button disabled={status.busy} onClick={() => void ended()} className="hud-btn p-2">Call has ended — release MAX mic</button></div>}
    <h3 className="font-mono text-xs text-[#FFC24B]">RECENT SAVED-CONTACT ALERTS</h3>
    {alertDiagnostic && <p className="text-[11px] text-neutral-400">Last event: {alertDiagnostic.outcome} · contact {alertDiagnostic.contactLookup} · {alertDiagnostic.reason} · {alertDiagnostic.senderMask}</p>}
    {!alerts.length && <p className="text-xs text-neutral-400">No saved-contact alerts yet. Unknown contacts and groups are suppressed.</p>}
    <div className="grid sm:grid-cols-2 gap-3">{alerts.map(alert => <article key={alert.id} className="border border-[#FFC24B]/15 rounded p-3 min-w-0"><div className="flex flex-wrap justify-between gap-2"><strong className="text-sm text-emerald-300 break-words">{alert.sender}</strong><time className="text-xs text-neutral-500">{new Date(alert.at).toLocaleTimeString()}</time></div><p className="text-xs text-neutral-300 break-words mt-2">{alert.text}</p><p className="text-[10px] text-neutral-500 mt-2">UI {alert.uiDeliveredAt ? "DELIVERED" : "PENDING"} · TTS {alert.ttsPlayedAt ? "PLAYED" : alert.ttsQueuedAt ? "QUEUED" : alert.voice ? "PENDING" : "MUTED"}</p></article>)}</div>
  </section>;
}
