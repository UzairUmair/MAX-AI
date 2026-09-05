import React from "react";
import { Sparkles, AlertCircle, CheckCircle, Database, Smartphone, X, Volume2 } from "lucide-react";
import { ProactiveAlert } from "../types";
import { GeminiService } from "../services/geminiService";
import ReactMarkdown from "react-markdown";

interface ProactiveBannerProps {
  alert: ProactiveAlert | null;
  onDismiss: () => void;
  onSpeak?: (text: string) => void;
}

export const ProactiveBanner: React.FC<ProactiveBannerProps> = ({ alert, onDismiss, onSpeak }) => {
  if (!alert) return null;

  const getIcon = () => {
    switch (alert.type) {
      case "device":
        return <Smartphone className="w-4 h-4 text-amber-400" />;
      case "memory":
        return <Database className="w-4 h-4 text-amber-400" />;
      case "warning":
        return <AlertCircle className="w-4 h-4 text-red-400" />;
      default:
        return <Sparkles className="w-4 h-4 text-[#FFC24B]" />;
    }
  };

  return (
    <div className="fixed top-20 right-4 z-40 max-w-md w-full animate-in slide-in-from-top-4 fade-in duration-300">
      <div className="hud-panel p-3.5 rounded-lg border border-[#FFC24B]/40 shadow-[0_0_25px_rgba(255,194,75,0.2)] bg-[#0E0C09]/95 flex items-start gap-3">
        <div className="p-2 rounded bg-[#FFC24B]/15 border border-[#FFC24B]/30 shrink-0 mt-0.5">
          {getIcon()}
        </div>

        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-0.5">
            <span className="text-[11px] font-mono font-bold text-[#FFC24B] tracking-wider uppercase">
              MAX PROACTIVE DISPATCH
            </span>
            <span className="text-[9px] font-mono bg-[#FFC24B]/10 text-[#FFC24B] px-1 py-0.2 rounded border border-[#FFC24B]/20">
              AUTONOMOUS
            </span>
          </div>
          <div className="text-xs text-neutral-200 leading-snug break-words max-markdown">
            <ReactMarkdown>{alert.text}</ReactMarkdown>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => {
              GeminiService.playTone("beep");
              onSpeak?.(alert.text);
            }}
            className="p-1 rounded hover:bg-[#FFC24B]/15 text-neutral-400 hover:text-[#FFC24B]"
            title="Read out loud"
          >
            <Volume2 className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              GeminiService.playTone("beep");
              onDismiss();
            }}
            className="p-1 rounded hover:bg-[#FFC24B]/15 text-neutral-400 hover:text-red-400"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
