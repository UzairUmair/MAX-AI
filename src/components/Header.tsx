import React from "react";
import { 
  Terminal, 
  Key, 
  Database, 
  Activity, 
  Smartphone, 
  Zap, 
  Settings, 
  Mic, 
  Radio, 
  ShieldCheck,
  UserCheck,
  MessageSquare,
  MonitorCog,
  Sigma
} from "lucide-react";
import { NavScreen, OperatorProfile } from "../types";
import { GeminiService } from "../services/geminiService";
import { NAV_GROUPS, navigationGroup } from "../config/navigation";

interface HeaderProps {
  currentScreen: NavScreen;
  onNavigate: (screen: NavScreen) => void;
  onOpenVoiceModal: () => void;
  onOpenAuthModal: () => void;
  operator: OperatorProfile;
  wakeWordActive: boolean;
  onToggleWakeWord: () => void;
  wakeWordStatus: string;
  proactiveActive: boolean;
  serverSynced: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  currentScreen,
  onNavigate,
  onOpenVoiceModal,
  onOpenAuthModal,
  operator,
  wakeWordActive,
  onToggleWakeWord,
  wakeWordStatus,
  proactiveActive,
  serverSynced,
}) => {
  const screenItems: { id: NavScreen; label: string; icon: React.ReactNode }[] = [
    { id: "hub", label: "Core Hub", icon: <Terminal className="w-4 h-4" /> },
    { id: "keys", label: "Keys & Models", icon: <Key className="w-4 h-4" /> },
    { id: "comms", label: "Comms", icon: <MessageSquare className="w-4 h-4" /> },
    { id: "memory", label: "Memory Bank", icon: <Database className="w-4 h-4" /> },
    { id: "activity", label: "Activity Pulse", icon: <Activity className="w-4 h-4" /> },
    { id: "devices", label: "Device Fleet", icon: <Smartphone className="w-4 h-4" /> },
    { id: "screen", label: "Screen Control", icon: <MonitorCog className="w-4 h-4" /> },
    { id: "media", label: "Math & Media", icon: <Sigma className="w-4 h-4" /> },
    { id: "rules", label: "Automation Rules", icon: <Zap className="w-4 h-4" /> },
    { id: "settings", label: "System Config", icon: <Settings className="w-4 h-4" /> },
  ];
  const activeGroup = navigationGroup(currentScreen);
  const navItems = NAV_GROUPS.map((group) => ({ ...group, icon: screenItems.find((item) => item.id === group.id)?.icon }));

  return (
    <header className="sticky top-0 z-30 w-full bg-[#090807]/95 border-b border-[#FFC24B]/20 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 py-2.5 flex flex-wrap items-center justify-between gap-4">
        {/* Brand Identity */}
        <button type="button" aria-label="MAX home"
          onClick={() => {
            GeminiService.playTone("beep");
            onNavigate("hub");
          }}
          className="flex items-center gap-3 cursor-pointer group shrink-0 text-left"
        >
          <div className="relative w-9 h-9 rounded-lg bg-[#FFC24B]/10 border border-[#FFC24B]/50 flex items-center justify-center text-[#FFC24B] shadow-[0_0_15px_rgba(255,194,75,0.25)] group-hover:scale-105 transition-transform">
            <span className="font-display font-black text-base tracking-tighter">MAX</span>
            <div className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-[#FFC24B] animate-ping" />
          </div>

          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-display font-bold text-sm tracking-wider text-neutral-100">
                PERSONAL AI SYSTEM
              </span>
              <span className="text-[9px] font-mono bg-[#FFC24B]/15 text-[#FFC24B] px-1 py-0.2 rounded border border-[#FFC24B]/30">
                v9.4.2
              </span>
            </div>
            <div className="text-[10px] font-mono text-neutral-400 flex items-center gap-2">
              <span className="text-emerald-400 flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                ALPHA-7 NODE
              </span>
              <span className="text-neutral-500">•</span>
              <span className={serverSynced ? "text-neutral-400" : "text-amber-400"}>{serverSynced ? "SERVER MEMORY SYNCED" : "LOCAL MEMORY CACHE"}</span>
            </div>
          </div>
        </button>

        {/* Right Section Telemetry & Actions */}
        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
          {/* Wake Word Status Pill */}
          <button
            onClick={() => {
              GeminiService.playTone("beep");
              onToggleWakeWord();
            }}
            className={`flex min-h-9 items-center gap-1.5 px-2.5 py-1 rounded border text-[11px] font-mono transition-colors ${
              wakeWordActive
                ? "bg-[#FFC24B]/10 border-[#FFC24B]/40 text-[#FFC24B]"
                : "bg-neutral-900 border-neutral-800 text-neutral-500"
            }`}
            title={wakeWordStatus}
          >
            <Radio className={`w-3.5 h-3.5 ${wakeWordActive ? "animate-pulse text-[#FFC24B]" : "text-neutral-500"}`} />
            <span>&quot;HEY MAX&quot; {wakeWordActive ? "ON" : "OFF"}</span>
          </button>

          {/* Glowing Voice Mic Button */}
          <button
            onClick={() => {
              GeminiService.playTone("transmit");
              onOpenVoiceModal();
            }}
            className="hud-btn-primary p-2 sm:px-3 sm:py-1.5 rounded-lg flex items-center gap-2 text-xs font-mono font-bold shadow-[0_0_18px_rgba(255,194,75,0.4)]"
            title="Open Live Voice Command HUD"
          >
            <Mic className="w-4 h-4 animate-bounce" />
            <span>TALK TO MAX</span>
          </button>

          {/* Operator Badge / Switch */}
          <button
            onClick={() => {
              GeminiService.playTone("beep");
              onOpenAuthModal();
            }}
            className="flex items-center gap-2 bg-[#14120E] border border-[#FFC24B]/25 hover:border-[#FFC24B] px-2.5 py-1 rounded-lg cursor-pointer transition-colors"
            title="Local operator profile"
          >
            <div className="w-6 h-6 rounded bg-[#FFC24B]/20 border border-[#FFC24B]/40 flex items-center justify-center text-[10px] font-mono font-bold text-[#FFC24B]">
              {operator.avatar || "OP"}
            </div>
            <div className="block text-left">
              <div className="text-xs font-mono font-medium text-neutral-200 leading-none">
                {operator.name}
              </div>
              <div className="text-[9px] font-mono text-[#FFC24B] leading-none mt-1">
                {operator.clearance}
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Six primary sections; child page IDs remain backward-compatible. */}
      <nav aria-label="Main sections" className="max-w-7xl mx-auto flex flex-wrap items-center gap-1 px-4 py-1.5 border-t border-[#FFC24B]/10 bg-[#070707]">
        {navItems.map((item) => {
          const isActive = activeGroup.id === item.id;
          return (
            <button
              key={item.id}
              onClick={() => {
                GeminiService.playTone("beep");
                onNavigate(item.id);
              }}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-mono whitespace-nowrap ${
                isActive
                  ? "bg-[#FFC24B]/15 text-[#FFC24B] border border-[#FFC24B]/40 font-semibold"
                  : "border border-transparent text-neutral-400 hover:text-neutral-200"
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
      {activeGroup.screens.length > 1 && <nav aria-label={`${activeGroup.label} pages`} className="max-w-7xl mx-auto flex flex-wrap gap-2 px-4 py-2 border-t border-[#FFC24B]/10">
        {activeGroup.screens.map((screen) => <button key={screen.id} aria-current={currentScreen === screen.id ? "page" : undefined} onClick={() => onNavigate(screen.id)} className={`rounded px-3 py-1 text-xs font-mono whitespace-nowrap ${currentScreen === screen.id ? "bg-[#FFC24B]/15 text-[#FFC24B]" : "text-neutral-400 hover:text-neutral-100"}`}>{screen.label}</button>)}
      </nav>}
    </header>
  );
};
