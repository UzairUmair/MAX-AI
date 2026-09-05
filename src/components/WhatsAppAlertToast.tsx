import React, { useEffect } from "react";
import { MessageCircle, PhoneIncoming, X } from "lucide-react";
import type { MessageAlert } from "../server/messaging/messageAlerts";

interface WhatsAppAlertToastProps {
  alert: MessageAlert;
  onDismiss: () => void;
  onOpenComms: () => void;
}

export const WhatsAppAlertToast: React.FC<WhatsAppAlertToastProps> = ({ alert, onDismiss, onOpenComms }) => {
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, 12_000);
    return () => window.clearTimeout(timer);
  }, [alert.id, onDismiss]);

  const isCall = alert.kind === "call";
  const AlertIcon = isCall ? PhoneIncoming : MessageCircle;

  return (
    <aside
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className="max-message-alert"
    >
      <div className="flex items-start gap-3">
        <div className="mt-0.5 shrink-0 rounded-lg border border-emerald-400/30 bg-emerald-500/10 p-2 text-emerald-300">
          <AlertIcon className="h-4 w-4" aria-hidden="true" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-[10px] font-bold tracking-[0.14em] text-emerald-300">
                {isCall ? "WHATSAPP CALL" : "WHATSAPP MESSAGE"}
              </p>
              <h2 className="mt-0.5 truncate text-sm font-bold text-[#FFC24B]" title={alert.sender}>{alert.sender}</h2>
            </div>
            <button type="button" aria-label="Dismiss WhatsApp alert" onClick={onDismiss} className="-mr-1 -mt-1 shrink-0 rounded p-1.5 text-neutral-400 transition hover:bg-white/5 hover:text-white">
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <p className="mt-2 max-h-16 overflow-hidden break-words text-sm leading-5 text-neutral-200">{alert.text}</p>
          <div className="mt-3 flex items-center justify-between gap-3 border-t border-[#FFC24B]/10 pt-2.5">
            <time className="shrink-0 font-mono text-[10px] text-neutral-500" dateTime={new Date(alert.at).toISOString()}>
              {new Date(alert.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </time>
            <button type="button" className="hud-btn rounded px-3 py-1.5 text-[11px] font-semibold" onClick={onOpenComms}>Open Comms</button>
          </div>
        </div>
      </div>
    </aside>
  );
};
