import React, { useState } from "react";
import { 
  Settings, 
  ShieldAlert, 
  User, 
  Bell, 
  Sliders, 
  Download, 
  Trash2, 
  Lock, 
  Check, 
  Radio, 
  Flame, 
  AlertTriangle,
  LogOut,
  RefreshCw,
  HardDrive
} from "lucide-react";
import { ModelEngineConfig, OperatorProfile } from "../../types";
import { GeminiService } from "../../services/geminiService";
import { VoiceSpeechSettings } from "../settings/VoiceSpeechSettings";

interface SettingsScreenProps {
  operator: OperatorProfile;
  onUpdateOperator: (updated: Partial<OperatorProfile>) => void;
  config: ModelEngineConfig;
  onUpdateConfig: (updated: Partial<ModelEngineConfig>) => void;
  onOpenAuthModal: () => void;
  onResetAllData: () => Promise<void>;
  onSaveSettings: () => Promise<boolean>;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  operator,
  onUpdateOperator,
  config,
  onUpdateConfig,
  onOpenAuthModal,
  onResetAllData,
  onSaveSettings,
}) => {
  const [isOmegaDialogOpen, setIsOmegaDialogOpen] = useState(false);
  const [omegaConfirmCode, setOmegaConfirmCode] = useState("");
  const [saveToast, setSaveToast] = useState(false);

  const handleSaveSettings = async () => {
    if (!await onSaveSettings()) { alert("Settings could not be saved to the MAX server. Please check the server and try again."); return; }
    GeminiService.playTone("chime");
    setSaveToast(true);
    setTimeout(() => setSaveToast(false), 2500);
  };

  const handleExecuteProtocolOmega = async () => {
    if (omegaConfirmCode.trim().toUpperCase() !== "OMEGA-PURGE") {
      alert("Invalid verification code. Enter 'OMEGA-PURGE' to proceed.");
      return;
    }
    try {
      await onResetAllData();
      GeminiService.playTone("purge");
      setIsOmegaDialogOpen(false);
      alert("App settings and memory reset. API keys, contacts, chat history and WhatsApp pairing were preserved.");
    } catch (error) { alert(error instanceof Error ? error.message : "Reset failed. Please try again."); }
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="hud-panel p-5 rounded-xl flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-[#FFC24B]" />
            <h2 className="text-lg font-display font-bold text-neutral-100 tracking-wider">
              SYSTEM CONFIGURATION & OPERATOR DIRECTIVES
            </h2>
          </div>
          <p className="text-xs font-mono text-neutral-400 mt-1">
            Local operator profile, persisted notification preferences, autonomous cadence, and reset controls.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleSaveSettings}
            className="hud-btn-primary px-4 py-2 rounded-lg text-xs font-mono font-bold flex items-center gap-1.5 shadow-[0_0_15px_rgba(255,194,75,0.3)]"
          >
            <Check className="w-4 h-4" />
            <span>SAVE CONFIGURATION</span>
          </button>
        </div>
      </div>

      {saveToast && (
        <div className="hud-panel p-3.5 rounded-lg border border-emerald-500/40 bg-emerald-950/20 text-xs font-mono text-emerald-300 flex items-center gap-2 animate-in fade-in">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>CONFIGURATION SAVED TO DURABLE APPLICATION STATE.</span>
        </div>
      )}

      <VoiceSpeechSettings config={config} onUpdateConfig={onUpdateConfig} />

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Operator Identity Panel */}
        <div className="hud-panel p-5 rounded-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#FFC24B]/15">
            <div className="flex items-center gap-2">
              <User className="w-4 h-4 text-[#FFC24B]" />
              <h3 className="font-display font-bold text-sm tracking-wider text-neutral-100">
                OPERATOR IDENTITY PROFILE
              </h3>
            </div>
            <span className="text-[10px] font-mono text-[#FFC24B] bg-[#FFC24B]/15 px-2 py-0.5 rounded border border-[#FFC24B]/30">
              {operator.clearance}
            </span>
          </div>

          <div className="flex items-center gap-4 bg-[#12100C] p-4 rounded-lg border border-[#FFC24B]/15">
            <div className="w-12 h-12 rounded-xl bg-[#FFC24B]/20 border border-[#FFC24B]/50 flex items-center justify-center text-base font-mono font-bold text-[#FFC24B]">
              {operator.avatar || "OP"}
            </div>
            <div className="space-y-0.5">
              <h4 className="text-sm font-bold text-neutral-100">{operator.name}</h4>
              <p className="text-xs font-mono text-neutral-400">{operator.email}</p>
              <div className="text-[10px] font-mono text-emerald-400 flex items-center gap-1.5 pt-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                <span>LOCAL ROOT PROFILE FLAG: {operator.rootAccess ? "ENABLED" : "DISABLED"}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                GeminiService.playTone("beep");
                onOpenAuthModal();
              }}
              className="hud-btn flex-1 py-2 rounded text-xs font-mono text-center"
            >
              SWITCH OPERATOR
            </button>

            <button
              onClick={() => {
                GeminiService.playTone("beep");
                onOpenAuthModal();
              }}
              className="p-2 rounded bg-neutral-900 border border-neutral-800 text-neutral-400 hover:text-red-400 transition-colors"
              title="Terminate session"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Telemetry Alert Toggles Panel */}
        <div className="hud-panel p-5 rounded-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#FFC24B]/15">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#FFC24B]" />
              <h3 className="font-display font-bold text-sm tracking-wider text-neutral-100">
                NOTIFICATION PREFERENCES
              </h3>
            </div>
            <span className="text-[10px] font-mono text-amber-400">SAVED PREFERENCES</span>
          </div>

          <div className="space-y-3 text-xs font-mono">
            {[
              {
                title: "Critical System Faults",
                desc: "Real-time alerts on hardware latency > 400ms or node drop",
                key: "criticalFaults" as const,
                state: config.notifications?.criticalFaults ?? true,
              },
              {
                title: "Mission Updates & Task Completions",
                desc: "Push notification when background tasks achieve 100% execution",
                key: "missionUpdates" as const,
                state: config.notifications?.missionUpdates ?? true,
              },
              {
                title: "Security & Synapse Breaches",
                desc: "Immediate lockdown notification if unauthorized key triggers",
                key: "securityBreaches" as const,
                state: config.notifications?.securityBreaches ?? true,
              },
              {
                title: "Marketing & Peripheral Comms",
                desc: "Non-critical external promotions (Permanently disabled)",
                key: "marketingComms" as const,
                state: config.notifications?.marketingComms ?? false,
              },
            ].map((item, idx) => (
              <div
                key={idx}
                className="flex items-center justify-between p-2.5 rounded bg-[#12100C] border border-[#FFC24B]/10"
              >
                <div className="pr-4">
                  <div className="font-semibold text-neutral-200">{item.title}</div>
                  <div className="text-[10px] text-neutral-400">{item.desc}</div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    GeminiService.playTone("beep");
                    onUpdateConfig({
                      notifications: {
                        ...(config.notifications || { criticalFaults: true, missionUpdates: true, securityBreaches: true, marketingComms: false }),
                        [item.key]: !item.state,
                      },
                    });
                  }}
                  className={`w-10 h-5 rounded-full p-0.5 transition-colors shrink-0 ${
                    item.state ? "bg-[#FFC24B]" : "bg-neutral-800"
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-[#0B0A08] transition-transform ${
                      item.state ? "translate-x-5" : "translate-x-0"
                    }`}
                  />
                </button>
              </div>
            ))}
            <p className="text-[10px] text-neutral-500">
              These preferences are saved; hardware/security event sources are not connected. WhatsApp message, incoming-call and desktop notification controls are in Comms → Contacts. MAX must remain open.
            </p>
          </div>
        </div>
      </div>

      <div className="hud-panel p-5 rounded-xl space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-[#FFC24B]/15">
          <Sliders className="w-4 h-4 text-[#FFC24B]" />
          <h3 className="font-display font-bold text-sm tracking-wider text-neutral-100">
            ASSISTANT PERSONA &amp; LANGUAGE
          </h3>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="block text-[11px] font-mono text-neutral-400">PERSONA</label>
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-2">
              {([
                ["dost", "Pakistani Dost"],
                ["natural", "Natural"],
                ["tactical", "Tactical"],
                ["custom", "Custom"],
              ] as const).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onUpdateConfig({ personaMode: mode })}
                  className={`py-2 rounded text-xs font-mono border ${
                    (config.personaMode || "natural") === mode
                      ? "bg-[#FFC24B]/20 border-[#FFC24B] text-[#FFC24B] font-bold"
                      : "bg-[#12100C] border-[#FFC24B]/15 text-neutral-400"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <p className="text-[10px] text-neutral-500">
              Pakistani Dost is warm and relaxed in chat, but focused and precise during serious work.
            </p>
          </div>

          <div className="space-y-2">
            <label className="block text-[11px] font-mono text-neutral-400">DEFAULT RESPONSE LANGUAGE</label>
            <select
              value={config.preferredLanguage || "auto"}
              onChange={(event) => onUpdateConfig({ preferredLanguage: event.target.value as ModelEngineConfig["preferredLanguage"] })}
              className="w-full bg-[#12100C] border border-[#FFC24B]/20 focus:border-[#FFC24B] rounded px-3 py-2 text-xs font-mono text-neutral-100 outline-none"
            >
              <option value="auto">Follow the user’s latest language</option>
              <option value="english">English</option>
              <option value="roman-urdu">Roman Urdu — WhatsApp style (English letters)</option>
            </select>
            <p className="text-[10px] text-neutral-500">
              Roman Urdu Urdu zaban ko English/Latin letters mein likhta hai, bilkul WhatsApp chat ki tarah.
            </p>
          </div>
        </div>

        {(config.personaMode || "natural") === "custom" && (
          <div>
            <label className="block text-[11px] font-mono text-neutral-400 mb-1">CUSTOM PERSONA INSTRUCTION</label>
            <textarea
              value={config.customSystemPrompt || ""}
              onChange={(event) => onUpdateConfig({ customSystemPrompt: event.target.value })}
              placeholder="Describe how MAX should communicate and behave..."
              rows={4}
              className="w-full bg-[#12100C] border border-[#FFC24B]/20 focus:border-[#FFC24B] rounded p-3 text-xs text-neutral-100 outline-none"
            />
          </div>
        )}

        <div className="flex items-center justify-between rounded-lg border border-[#FFC24B]/15 bg-[#12100C] p-3">
          <div>
            <div className="text-xs font-semibold text-neutral-200">Roman Urdu intent debug log</div>
            <div className="text-[10px] text-neutral-500">
              When enabled, locally records raw/normalized input, detected intent, and final reply for troubleshooting.
            </div>
          </div>
          <button
            type="button"
            onClick={() => onUpdateConfig({ debugIntentLogging: !config.debugIntentLogging })}
            className={`w-11 h-6 rounded-full p-1 transition-colors ${config.debugIntentLogging ? "bg-[#FFC24B]" : "bg-neutral-800"}`}
            aria-label="Toggle Roman Urdu intent debug logging"
          >
            <div className={`w-4 h-4 rounded-full bg-[#0B0A08] transition-transform ${config.debugIntentLogging ? "translate-x-5" : "translate-x-0"}`} />
          </button>
        </div>
      </div>

      {/* Advanced Autonomous Loop & Security Reset */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Autonomous Proactive Loop Configuration */}
        <div className="hud-panel p-5 rounded-xl space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#FFC24B]/15">
            <div className="flex items-center gap-2">
              <Radio className="w-4 h-4 text-[#FFC24B]" />
              <h3 className="font-display font-bold text-sm tracking-wider text-neutral-100">
                PROACTIVE AUTONOMOUS CADENCE
              </h3>
            </div>
            <span className="text-[10px] font-mono text-[#FFC24B]">
              INTERVAL: {config.proactiveIntervalSeconds}s
            </span>
          </div>

          <div className="space-y-3 text-xs font-mono">
            <div>
              <div className="flex justify-between text-neutral-400 mb-1 text-[11px]">
                <span>PULSE INTERVAL (SECONDS)</span>
                <span className="text-[#FFC24B]">{config.proactiveIntervalSeconds}s</span>
              </div>
              <input
                type="range"
                min="15"
                max="120"
                step="5"
                value={config.proactiveIntervalSeconds}
                onChange={(e) => onUpdateConfig({ proactiveIntervalSeconds: parseInt(e.target.value) })}
                className="w-full accent-[#FFC24B] cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-[11px] text-neutral-400 mb-1">PROACTIVE ENGAGEMENT MODE</label>
              <div className="grid grid-cols-3 gap-2">
                {(["ACTIVE", "QUIET", "STANDBY"] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      GeminiService.playTone("beep");
                      onUpdateConfig({ proactiveMode: mode });
                    }}
                    className={`py-1.5 rounded text-xs font-mono border transition-colors ${
                      config.proactiveMode === mode
                        ? "bg-[#FFC24B]/20 border-[#FFC24B] text-[#FFC24B] font-bold"
                        : "bg-[#12100C] border-[#FFC24B]/15 text-neutral-400"
                    }`}
                  >
                    {mode}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Protocol Omega / Destructive Reset */}
        <div className="hud-panel p-5 rounded-xl border border-red-500/30 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-red-500/20">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-red-400" />
              <h3 className="font-display font-bold text-sm tracking-wider text-red-300">
                DESTRUCTIVE ACTIONS & PROTOCOL OMEGA
              </h3>
            </div>
            <span className="text-[10px] font-mono text-red-400 bg-red-950/40 px-2 py-0.5 rounded border border-red-500/30">
              TYPE CONFIRMATION REQUIRED
            </span>
          </div>

          <p className="text-xs text-neutral-300 leading-relaxed font-mono">
            Protocol Omega resets durable app state and browser caches to the bundled baseline. Stored API keys remain untouched.
          </p>

          <button
            onClick={() => {
              GeminiService.playTone("alert");
              setIsOmegaDialogOpen(true);
            }}
            className="w-full py-2.5 rounded bg-red-950/40 border border-red-500/40 hover:bg-red-900/60 text-red-300 hover:text-red-100 text-xs font-mono font-bold tracking-wider uppercase transition-colors flex items-center justify-center gap-2"
          >
            <Flame className="w-4 h-4 text-red-400" />
            <span>INITIATE PROTOCOL OMEGA</span>
          </button>
        </div>
      </div>

      {/* Protocol Omega Modal */}
      {isOmegaDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md">
          <div className="hud-panel p-6 rounded-xl w-full max-w-md bg-[#0D0C0A] border border-red-500/60 shadow-[0_0_50px_rgba(239,68,68,0.3)] space-y-4 animate-in zoom-in-95">
            <div className="flex items-center gap-3 pb-3 border-b border-red-500/30">
              <div className="p-2 rounded bg-red-500/20 text-red-400">
                <AlertTriangle className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-display font-bold text-base text-red-200">
                  PROTOCOL OMEGA CONFIRMATION
                </h3>
                <p className="text-[11px] font-mono text-neutral-400">DURABLE APP STATE BASELINE RESET</p>
              </div>
            </div>

            <p className="text-xs font-mono text-neutral-300">
              To confirm cold purge of local state cache, type <strong className="text-red-400">OMEGA-PURGE</strong> below:
            </p>

            <input
              type="text"
              value={omegaConfirmCode}
              onChange={(e) => setOmegaConfirmCode(e.target.value)}
              placeholder="Type OMEGA-PURGE"
              className="w-full bg-[#14120E] border border-red-500/40 focus:border-red-500 rounded p-2.5 text-xs text-neutral-100 font-mono outline-none uppercase"
            />

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsOmegaDialogOpen(false)}
                className="hud-btn px-4 py-2 rounded text-xs font-mono"
              >
                ABORT
              </button>
              <button
                type="button"
                onClick={handleExecuteProtocolOmega}
                className="px-4 py-2 rounded bg-red-600 hover:bg-red-500 text-black font-bold text-xs font-mono"
              >
                EXECUTE PURGE
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
