import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  Link2,
  Loader2,
  LogOut,
  MessageSquare,
  Power,
  QrCode,
  RefreshCw,
  RotateCw,
  Send,
  ShieldCheck,
  Smartphone,
  Wifi,
  WifiOff,
} from "lucide-react";
import ReactMarkdown from "react-markdown";
import { WhatsAppConfigStatus, WhatsAppMessage, WhatsAppSettings } from "../../types";
import { GeminiService } from "../../services/geminiService";
import { WhatsAppCallConsole } from "../WhatsAppCallConsole";

const transitionStates = new Set(["INITIALIZING", "WAITING_FOR_QR", "CONNECTING", "RECONNECTING"]);

function Toggle({ checked, label, detail, onChange }: { checked: boolean; label: string; detail: string; onChange: (checked: boolean) => void }) {
  return (
    <label className="flex items-start justify-between gap-4 rounded-lg border border-[#FFC24B]/15 bg-[#11100D] p-3 cursor-pointer">
      <span>
        <span className="block text-xs font-mono text-neutral-100">{label}</span>
        <span className="block text-[10px] text-neutral-500 mt-0.5">{detail}</span>
      </span>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} className="mt-1 accent-[#FFC24B]" />
    </label>
  );
}

export const CommsScreen: React.FC = () => {
  const [status, setStatus] = useState<WhatsAppConfigStatus | null>(null);
  const [messages, setMessages] = useState<WhatsAppMessage[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string>("");
  const [targetPhone, setTargetPhone] = useState("+92");
  const [messageBody, setMessageBody] = useState("");
  const [settingsDraft, setSettingsDraft] = useState<WhatsAppSettings | null>(null);
  const [allowedNumbersText, setAllowedNumbersText] = useState("");
  const settingsLoaded = useRef(false);

  const refresh = async () => {
    const [nextStatus, nextMessages] = await Promise.all([
      GeminiService.getWhatsAppStatus(),
      GeminiService.getWhatsAppMessages(),
    ]);
    setStatus(nextStatus);
    setMessages(nextMessages);
    setSettingsDraft((current) => current || nextStatus.settings);
    if (!settingsLoaded.current) {
      settingsLoaded.current = true;
      setAllowedNumbersText(nextStatus.settings.allowedNumbers.join(", "));
    }
  };

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 2_500);
    return () => window.clearInterval(timer);
  }, []);

  const runAction = async (name: string, action: () => Promise<WhatsAppConfigStatus>) => {
    setBusy(name);
    setNotice("");
    try {
      const next = await action();
      setStatus(next);
      setNotice(name === "logout" ? "Local WhatsApp session removed." : `WhatsApp ${name} request accepted.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : `WhatsApp ${name} failed.`);
    } finally {
      setBusy(null);
      void refresh();
    }
  };

  const saveSettings = async () => {
    if (!settingsDraft) return;
    setBusy("settings");
    try {
      const allowedNumbers = allowedNumbersText.split(",").map((value) => value.trim()).filter(Boolean);
      const next = await GeminiService.updateWhatsAppSettings({ ...settingsDraft, allowedNumbers });
      setStatus(next);
      setSettingsDraft(next.settings);
      setAllowedNumbersText(next.settings.allowedNumbers.join(", "));
      setNotice("Local WhatsApp security settings saved.");
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Settings could not be saved.");
    } finally {
      setBusy(null);
    }
  };

  const sendMessage = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!messageBody.trim() || busy) return;
    setBusy("send");
    try {
    const result = await GeminiService.sendWhatsAppMessage(targetPhone, messageBody.trim());
    if (result.ok) {
      setMessageBody("");
      setNotice(result.timings ? `WhatsApp send accepted in ${(result.timings.totalMs / 1000).toFixed(2)}s (recipient lookup ${result.timings.lookupMs}ms${result.timings.recipientCached ? ", cached" : ""}). Delivery/read not yet verified.` : "WhatsApp send accepted. Delivery/read not yet verified.");
      GeminiService.playTone("chime");
    } else {
      setNotice(result.error || "WhatsApp message failed.");
      GeminiService.playTone("alert");
    }
    } catch {
      setNotice("Could not confirm the send. Check the WhatsApp chat before retrying to avoid duplicates.");
    } finally {
      setBusy(null);
      void refresh();
    }
  };

  const statusTone = useMemo(() => status?.connected
    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
    : transitionStates.has(status?.state || "")
      ? "bg-amber-500/10 border-amber-500/30 text-[#FFC24B]"
      : "bg-red-500/10 border-red-500/30 text-red-400", [status]);

  const patchSetting = <K extends keyof WhatsAppSettings>(key: K, value: WhatsAppSettings[K]) => {
    setSettingsDraft((current) => current ? { ...current, [key]: value } : current);
  };

  return (
    <div className="space-y-6">
      <WhatsAppCallConsole />
      {status?.diagnostics && <div className="hud-panel rounded-lg p-3 grid grid-cols-2 md:grid-cols-4 gap-2 text-[10px] font-mono text-neutral-400">
        <span>MESSAGE LISTENER <b className={status.diagnostics.listenerAttached ? "text-emerald-400" : "text-red-300"}>{status.diagnostics.listenerAttached ? "ATTACHED" : "MISSING"}</b></span>
        <span>FRESH EVENTS <b className="text-neutral-200">{status.diagnostics.upsertEvents}</b></span>
        <span>ACCEPTED <b className="text-neutral-200">{status.diagnostics.acceptedIncoming}</b></span>
        <span>DECRYPT FAILURES <b className={status.diagnostics.decryptionFailures ? "text-amber-300" : "text-emerald-400"}>{status.diagnostics.decryptionFailures}</b></span>
      </div>}
      {status?.connected && status.diagnostics && status.diagnostics.decryptionFailures > 0 && status.diagnostics.acceptedIncoming === 0 && (
        <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-200">
          <div className="font-mono font-bold">INCOMING ALERT SESSION NEEDS RE-LINK</div>
          <div className="mt-1 text-amber-100/80">WhatsApp is connected, but encrypted incoming messages are not decoding. Use LOGOUT once, then CONNECT WHATSAPP and scan the new QR. MAX will preserve contacts, alert settings, calls, and history.</div>
        </div>
      )}
      <div className="hud-panel p-5 rounded-xl flex flex-wrap items-center justify-between gap-4 bg-[#0D0C0A]/90">
        <div>
          <div className="flex items-center gap-2 text-[#FFC24B]">
            <MessageSquare className="w-4 h-4" />
            <span className="text-xs font-mono font-bold tracking-widest">TACTICAL COMMUNICATIONS // LOCAL WHATSAPP</span>
          </div>
          <h1 className="text-xl font-display font-bold text-neutral-100 mt-1">WhatsApp Linked Device</h1>
          <p className="text-xs text-neutral-400 mt-0.5">Local Baileys transport. No Meta app, token, webhook, VPS, or cloud relay.</p>
        </div>
        <div className="flex items-center gap-2">
          <div className={`px-3 py-2 rounded border text-xs font-mono flex items-center gap-2 ${statusTone}`}>
            {status?.connected ? <Wifi className="w-4 h-4" /> : transitionStates.has(status?.state || "") ? <Loader2 className="w-4 h-4 animate-spin" /> : <WifiOff className="w-4 h-4" />}
            {status?.state || "LOADING"}
          </div>
          <button onClick={() => void refresh()} className="p-2 rounded border border-[#FFC24B]/30 text-[#FFC24B] hover:bg-[#FFC24B]/10" title="Refresh status">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>

      {notice && <div className="hud-panel rounded-lg px-4 py-3 text-xs font-mono text-[#FFC24B]">{notice}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-6">
          <div className="hud-panel p-5 rounded-xl space-y-4">
            <div className="flex items-center gap-2">
              <QrCode className="w-4 h-4 text-[#FFC24B]" />
              <h3 className="text-sm font-mono font-bold text-neutral-100">WHATSAPP DEVICE LINK</h3>
            </div>

            {status?.qrDataUrl ? (
              <div className="space-y-3 text-center">
                <p className="text-xs text-neutral-300">Scan this real WhatsApp Linked Devices QR code</p>
                <div className="inline-block bg-white p-3 rounded-xl">
                  <img src={status.qrDataUrl} alt="WhatsApp Linked Devices QR code" className="w-64 h-64" />
                </div>
                <div className="text-[11px] font-mono text-neutral-400 space-y-1 text-left max-w-xs mx-auto">
                  <div>1. Open WhatsApp on your phone</div>
                  <div>2. Open Linked Devices</div>
                  <div>3. Tap Link a Device</div>
                  <div>4. Scan the QR code</div>
                </div>
                <div className="text-xs text-[#FFC24B] animate-pulse">Waiting for device authorization…</div>
              </div>
            ) : status?.connected ? (
              <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-4 space-y-3">
                <div className="flex items-center gap-2 text-emerald-400"><CheckCircle2 className="w-5 h-5" /><span className="font-mono font-bold">CONNECTED</span></div>
                <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                  <div><div className="text-neutral-500">LINKED ACCOUNT</div><div className="text-neutral-100 mt-1">{status.phone || "Linked device"}</div></div>
                  <div><div className="text-neutral-500">DISPLAY NAME</div><div className="text-neutral-100 mt-1">{status.displayName || "WhatsApp user"}</div></div>
                  <div><div className="text-neutral-500">TRANSPORT</div><div className="text-neutral-100 mt-1">{status.transport}</div></div>
                  <div><div className="text-neutral-500">SESSION</div><div className="text-neutral-100 mt-1">LOCAL SECURE SESSION</div></div>
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-[#FFC24B]/20 bg-[#11100D] p-6 text-center space-y-3">
                <Smartphone className="w-10 h-10 text-[#FFC24B] mx-auto" />
                <p className="text-xs text-neutral-400">Connect your own WhatsApp account through Linked Devices. The session remains on this Windows user profile.</p>
              </div>
            )}

            {status?.lastError && <div className="rounded border border-red-500/30 bg-red-500/10 p-2.5 text-xs text-red-300">{status.lastError}</div>}

            <div className="grid grid-cols-2 gap-2">
              {!status?.connected && !transitionStates.has(status?.state || "") && (
                <button onClick={() => void runAction("connect", GeminiService.connectWhatsApp)} disabled={Boolean(busy)} className="hud-btn-primary py-2.5 rounded text-xs font-mono font-bold flex items-center justify-center gap-2">
                  <Link2 className="w-4 h-4" /> CONNECT WHATSAPP
                </button>
              )}
              {status?.sessionStored && (
                <button onClick={() => void runAction("reconnect", GeminiService.reconnectWhatsApp)} disabled={Boolean(busy)} className="py-2.5 rounded border border-[#FFC24B]/30 text-[#FFC24B] text-xs font-mono flex items-center justify-center gap-2">
                  <RotateCw className="w-4 h-4" /> RECONNECT
                </button>
              )}
              {(status?.connected || transitionStates.has(status?.state || "")) && (
                <button onClick={() => void runAction("disconnect", GeminiService.disconnectWhatsApp)} disabled={Boolean(busy)} className="py-2.5 rounded border border-neutral-700 text-neutral-300 text-xs font-mono flex items-center justify-center gap-2">
                  <Power className="w-4 h-4" /> DISCONNECT
                </button>
              )}
              {status?.sessionStored && (
                <button onClick={() => confirm("Logout WhatsApp and permanently remove the local linked-device session?") && void runAction("logout", GeminiService.logoutWhatsApp)} disabled={Boolean(busy)} className="py-2.5 rounded border border-red-500/30 text-red-400 text-xs font-mono flex items-center justify-center gap-2">
                  <LogOut className="w-4 h-4" /> LOGOUT
                </button>
              )}
            </div>
          </div>

          {settingsDraft && (
            <div className="hud-panel p-5 rounded-xl space-y-3">
              <div className="flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-[#FFC24B]" /><h3 className="text-sm font-mono font-bold">LOCAL SECURITY & AUTOMATION</h3></div>
              <Toggle checked={settingsDraft.enabled} label="Enable WhatsApp integration" detail="Keep the local provider available while MAX runs." onChange={(value) => patchSetting("enabled", value)} />
              <Toggle checked={settingsDraft.autoReconnect} label="Auto reconnect" detail="Restore a saved session after network or app restart." onChange={(value) => patchSetting("autoReconnect", value)} />
              <Toggle checked={settingsDraft.aiAutoReply} label="MAX AI auto reply" detail="Use the existing MAX model, memory, and persona pipeline." onChange={(value) => patchSetting("aiAutoReply", value)} />
              <Toggle checked={settingsDraft.allowOwnerCommands} label="Allow trusted owner commands" detail="Only trusted numbers may reach Windows device controls." onChange={(value) => patchSetting("allowOwnerCommands", value)} />
              <Toggle checked={settingsDraft.allowUnknownContacts} label="Allow unknown contacts" detail="Off by default. Unknown contacts can never control this PC." onChange={(value) => patchSetting("allowUnknownContacts", value)} />
              <p className="text-xs text-neutral-400">Group chats are always ignored in this release. Only direct messages are supported.</p>
              <Toggle checked={settingsDraft.showTypingIndicator} label="Show typing indicator" detail="Shows composing while MAX generates a reply." onChange={(value) => patchSetting("showTypingIndicator", value)} />
              <Toggle checked={settingsDraft.markMessagesRead} label="Mark messages read" detail="Optional; disabled by default for privacy." onChange={(value) => patchSetting("markMessagesRead", value)} />
              <div>
                <label className="text-[10px] font-mono text-neutral-500">TRUSTED OWNER NUMBER</label>
                <input value={settingsDraft.ownerNumber} onChange={(event) => patchSetting("ownerNumber", event.target.value)} placeholder="+923001234567" className="mt-1 w-full bg-[#14120E] border border-[#FFC24B]/25 rounded px-3 py-2 text-xs font-mono outline-none" />
              </div>
              <div>
                <label className="text-[10px] font-mono text-neutral-500">ADDITIONAL ALLOWED NUMBERS (COMMA SEPARATED)</label>
                <input value={allowedNumbersText} onChange={(event) => setAllowedNumbersText(event.target.value)} placeholder="+923001234567, +923111234567" className="mt-1 w-full bg-[#14120E] border border-[#FFC24B]/25 rounded px-3 py-2 text-xs font-mono outline-none" />
              </div>
              <button onClick={() => void saveSettings()} disabled={Boolean(busy)} className="hud-btn-primary w-full py-2.5 rounded text-xs font-mono font-bold">{busy === "settings" ? "SAVING…" : "SAVE LOCAL SETTINGS"}</button>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 space-y-6">
          <div className="hud-panel p-5 rounded-xl space-y-4">
            <div className="flex items-center gap-2"><Send className="w-4 h-4 text-[#FFC24B]" /><h3 className="text-sm font-mono font-bold">OUTBOUND TRANSMISSION</h3></div>
            <form onSubmit={sendMessage} className="space-y-3">
              <input value={targetPhone} onChange={(event) => setTargetPhone(event.target.value)} placeholder="+923001234567" className="w-full bg-[#14120E] border border-[#FFC24B]/25 rounded px-3 py-2 text-xs font-mono outline-none" />
              <textarea rows={3} value={messageBody} onChange={(event) => setMessageBody(event.target.value)} placeholder="Hello from MAX" className="w-full bg-[#14120E] border border-[#FFC24B]/25 rounded p-3 text-xs font-mono outline-none resize-none" />
              <button type="submit" disabled={!status?.connected || Boolean(busy)} className="hud-btn-primary w-full py-2.5 rounded text-xs font-mono font-bold flex items-center justify-center gap-2 disabled:opacity-40">
                {busy === "send" ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} SEND VIA WHATSAPP
              </button>
            </form>
          </div>

          <div className="hud-panel p-5 rounded-xl space-y-4">
            <div className="flex items-center justify-between border-b border-[#FFC24B]/15 pb-3">
              <h3 className="text-sm font-mono font-bold">LOCAL TRANSMISSION LOG</h3>
              <span className="text-[10px] text-[#FFC24B] font-mono">{messages.length} ENTRIES</span>
            </div>
            <div className="space-y-3 max-h-[660px] overflow-y-auto pr-1">
              {!messages.length && <div className="text-center py-12 text-xs font-mono text-neutral-500">NO LOCAL WHATSAPP TRANSMISSIONS YET.</div>}
              {messages.map((message) => {
                const outbound = message.direction === "outbound";
                const time = Number.isNaN(Date.parse(message.timestamp)) ? message.timestamp : new Date(message.timestamp).toLocaleString();
                return (
                  <div key={message.id} className={`p-3.5 rounded-lg border ${outbound ? "bg-[#16130D] border-[#FFC24B]/30 ml-6" : "bg-[#101314] border-cyan-500/30 mr-6"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono mb-1.5">
                      <div className="flex items-center gap-1.5">
                        {outbound ? <ArrowUpRight className="w-3.5 h-3.5 text-[#FFC24B]" /> : <ArrowDownLeft className="w-3.5 h-3.5 text-cyan-400" />}
                        <span className={outbound ? "text-[#FFC24B]" : "text-cyan-300"}>{outbound ? `OUTBOUND → ${message.to}` : `INBOUND ← ${message.senderName || message.from}`}</span>
                      </div>
                      <div className="flex items-center gap-2 text-neutral-500"><Clock className="w-3 h-3" />{time}<span>{message.status === "SENT" ? "ACCEPTED · awaiting delivery receipt" : message.status}</span></div>
                    </div>
                    <div className="text-xs text-neutral-200 font-mono whitespace-pre-wrap leading-relaxed max-markdown"><ReactMarkdown>{message.body}</ReactMarkdown></div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
