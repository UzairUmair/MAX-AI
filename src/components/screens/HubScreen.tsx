import React, { useEffect, useState } from "react";
import { 
  Activity, 
  Cpu, 
  HardDrive, 
  Wifi, 
  CheckCircle2, 
  Clock, 
  ArrowUpRight, 
  Sparkles, 
  Users, 
  Radio, 
  RefreshCw, 
  Plus, 
  Check, 
  Layers, 
  Send,
  Zap,
  Shield,
  Search
} from "lucide-react";
import { ActivityLog, MemoryItem, SystemTask } from "../../types";
import { NeuralCoreCanvas } from "../NeuralCoreCanvas";
import { GeminiService, ServerHealth } from "../../services/geminiService";
import type { Contact } from "../../server/contacts";

interface SystemTelemetry {
  cpuPercent: number | null;
  memoryUsedPercent: number;
  processRssMb: number;
  uptimeSeconds: number;
}

interface HubScreenProps {
  tasks: SystemTask[];
  onAddTask: (task: SystemTask) => void;
  onUpdateTaskStatus: (id: string, status: SystemTask["status"]) => void;
  contacts: Contact[];
  serverHealth: ServerHealth | null;
  activityLogs: ActivityLog[];
  memories: MemoryItem[];
  onOpenVoiceModal: () => void;
  onExecuteCommand: (cmd: string) => void;
}

export const HubScreen: React.FC<HubScreenProps> = ({
  tasks,
  onAddTask,
  onUpdateTaskStatus,
  contacts,
  serverHealth,
  activityLogs,
  memories,
  onOpenVoiceModal,
  onExecuteCommand,
}) => {
  const [quickInput, setQuickInput] = useState("");
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskPriority, setNewTaskPriority] = useState<"P1" | "P2" | "P3" | "P4">("P2");
  const [newTaskCategory, setNewTaskCategory] = useState("System Ops");
  const [isSyncing, setIsSyncing] = useState(false);
  const [selectedInsight, setSelectedInsight] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<SystemTelemetry | null>(null);
  const [healthLatencyMs, setHealthLatencyMs] = useState<number | null>(null);

  const refreshTelemetry = async () => {
    const started = performance.now();
    try {
      const response = await fetch("/api/system-telemetry", { cache: "no-store" });
      if (!response.ok) throw new Error("Telemetry unavailable");
      setTelemetry(await response.json());
      setHealthLatencyMs(Math.max(1, Math.round(performance.now() - started)));
    } catch {
      setTelemetry(null);
      setHealthLatencyMs(null);
    }
  };

  useEffect(() => {
    void refreshTelemetry();
    const refresh = () => void refreshTelemetry();
    window.addEventListener("max-health-changed", refresh);
    const timer = window.setInterval(refresh, 15000);
    return () => {
      window.removeEventListener("max-health-changed", refresh);
      window.clearInterval(timer);
    };
  }, []);

  const handleQuickSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickInput.trim()) return;
    GeminiService.playTone("transmit");
    onExecuteCommand(quickInput.trim());
    setQuickInput("");
  };

  const handleCreateTask = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    GeminiService.playTone("chime");
    onAddTask({
      id: `task-${Date.now()}`,
      title: newTaskTitle.trim(),
      priority: newTaskPriority,
      progress: 10,
      status: "IN_PROGRESS",
      category: newTaskCategory,
      eta: "30m",
    });
    setNewTaskTitle("");
    setIsTaskModalOpen(false);
  };

  const handleSyncAll = () => {
    setIsSyncing(true);
    GeminiService.playTone("beep");
    window.dispatchEvent(new Event("max-health-changed"));
    setTimeout(() => {
      setIsSyncing(false);
      GeminiService.playTone("chime");
    }, 1000);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / System Readiness */}
      <div className="hud-panel p-4 rounded-xl flex flex-wrap items-center justify-between gap-4 bg-[#0D0C0A]/90">
        <div className="flex items-center gap-3">
          <div className="w-3 h-3 rounded-full bg-emerald-400 animate-ping" />
          <div>
            <div className="text-xs font-mono font-bold tracking-widest text-[#FFC24B] uppercase">
              MAX COMMAND WORKSPACE
            </div>
            <div className="text-xs text-neutral-300">
              Background automation runs only when explicitly ACTIVE. Permanent memory indexed: <span className="text-[#FFC24B] font-mono font-semibold">{memories.length} synaptic nodes</span>.
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleSyncAll}
            disabled={isSyncing}
            className="hud-btn px-3 py-1.5 rounded text-xs font-mono flex items-center gap-2"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? "animate-spin text-[#FFC24B]" : ""}`} />
            <span>{isSyncing ? "CHECKING SERVER..." : "REFRESH SERVER LINK"}</span>
          </button>
        </div>
      </div>

      {/* Main 3-Column Command Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: System Health & Active Tasks (4 Cols) */}
        <div className="lg:col-span-4 space-y-6">
          {/* System Health Card */}
          <div className="hud-panel p-5 rounded-xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#FFC24B]/15 mb-4">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#FFC24B]" />
                <h3 className="font-display font-bold text-sm tracking-wider text-neutral-100">
                  SYSTEM HEALTH
                </h3>
              </div>
              <span className="text-[10px] font-mono bg-emerald-500/10 text-emerald-400 px-2 py-0.5 rounded border border-emerald-500/30">
                {serverHealth?.readiness || (telemetry ? "READY" : "UNAVAILABLE")}
              </span>
            </div>

            {/* Health Gauge & Telemetry */}
            <div className="grid grid-cols-3 gap-3 mb-4">
              <div className="bg-[#12100C] p-3 rounded-lg border border-[#FFC24B]/15 text-center">
                <div className="flex items-center justify-center text-neutral-400 mb-1">
                  <Cpu className="w-3.5 h-3.5 text-[#FFC24B]" />
                </div>
                <div className="text-base font-mono font-bold text-neutral-100">{telemetry?.cpuPercent == null ? "—" : `${Math.round(telemetry.cpuPercent)}%`}</div>
                <div className="text-[9px] font-mono text-neutral-400">CPU LOAD</div>
              </div>

              <div className="bg-[#12100C] p-3 rounded-lg border border-[#FFC24B]/15 text-center">
                <div className="flex items-center justify-center text-neutral-400 mb-1">
                  <HardDrive className="w-3.5 h-3.5 text-[#FFC24B]" />
                </div>
                <div className="text-base font-mono font-bold text-neutral-100">{telemetry ? `${Math.round(telemetry.memoryUsedPercent)}%` : "—"}</div>
                <div className="text-[9px] font-mono text-neutral-400">RAM USAGE</div>
              </div>

              <div className="bg-[#12100C] p-3 rounded-lg border border-[#FFC24B]/15 text-center">
                <div className="flex items-center justify-center text-neutral-400 mb-1">
                  <Wifi className="w-3.5 h-3.5 text-emerald-400" />
                </div>
                <div className="text-base font-mono font-bold text-neutral-100">{healthLatencyMs == null ? "—" : `${healthLatencyMs}ms`}</div>
                <div className="text-[9px] font-mono text-neutral-400">LATENCY</div>
              </div>
            </div>

            {/* Progress Bar of Global Allocation */}
            <div className="space-y-1.5">
              <div className="flex justify-between text-[10px] font-mono text-neutral-400">
                <span>HARDWARE TELEMETRY</span>
                <span className={telemetry ? "text-emerald-400" : "text-[#FFC24B]"}>{telemetry ? "LIVE" : "UNAVAILABLE"}</span>
              </div>
              <p className="text-xs text-neutral-500">{telemetry ? `MAX process memory ${Math.round(telemetry.processRssMb)} MB · uptime ${Math.floor(telemetry.uptimeSeconds / 60)} min. Latency is measured to the local MAX server.` : "System telemetry is temporarily unavailable. Other MAX services remain isolated."}</p>
            </div>
          </div>

          {/* Active Tasks Card */}
          <div className="hud-panel p-5 rounded-xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#FFC24B]/15 mb-4">
              <div className="flex items-center gap-2">
                <Zap className="w-4 h-4 text-[#FFC24B]" />
                <h3 className="font-display font-bold text-sm tracking-wider text-neutral-100">
                  ACTIVE TASKS ({tasks.filter((t) => t.status === "IN_PROGRESS").length})
                </h3>
              </div>
              <button
                onClick={() => {
                  GeminiService.playTone("beep");
                  setIsTaskModalOpen(true);
                }}
                className="p-1 rounded hover:bg-[#FFC24B]/15 text-[#FFC24B] border border-[#FFC24B]/20"
                title="Create new system task"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="space-y-3">
              {tasks.map((task) => {
                const isDone = task.status === "COMPLETED";
                return (
                  <div
                    key={task.id}
                    className={`p-3 rounded-lg border transition-all ${
                      isDone
                        ? "bg-[#100E0B]/50 border-neutral-800 opacity-60"
                        : "bg-[#14120E] border-[#FFC24B]/20 hover:border-[#FFC24B]/50"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-[9px] font-mono font-bold px-1.5 py-0.2 rounded border ${
                            task.priority === "P1"
                              ? "bg-red-500/15 text-red-400 border-red-500/30"
                              : task.priority === "P2"
                              ? "bg-amber-500/15 text-amber-400 border-amber-500/30"
                              : "bg-blue-500/15 text-blue-400 border-blue-500/30"
                          }`}
                        >
                          {task.priority}
                        </span>
                        <span
                          className={`text-xs font-semibold ${
                            isDone ? "line-through text-neutral-500" : "text-neutral-200"
                          }`}
                        >
                          {task.title}
                        </span>
                      </div>

                      <button
                        onClick={() => {
                          GeminiService.playTone("beep");
                          onUpdateTaskStatus(task.id, isDone ? "IN_PROGRESS" : "COMPLETED");
                        }}
                        className={`p-1 rounded text-xs transition-colors ${
                          isDone
                            ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                            : "hover:bg-[#FFC24B]/15 text-neutral-400 hover:text-[#FFC24B]"
                        }`}
                        title={isDone ? "Mark in progress" : "Mark completed"}
                      >
                        <Check className="w-3 h-3" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between text-[10px] font-mono text-neutral-400 mb-1">
                      <span>{task.category}</span>
                      <span>ETA: {task.eta}</span>
                    </div>

                    <div className="h-1 w-full bg-[#0D0C0A] rounded-full overflow-hidden">
                      <div
                        style={{ width: `${task.progress}%` }}
                        className={`h-full rounded-full ${
                          isDone ? "bg-emerald-500" : "bg-[#FFC24B]"
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* CENTER COLUMN: 3D Holographic Core Orb & Orbiting Nodes (4 Cols) */}
        <div className="lg:col-span-4 flex flex-col items-center justify-center space-y-4">
          <div className="w-full flex flex-col items-center">
            <NeuralCoreCanvas
              skillsCount={36}
              projectsCount={12}
              rulesCount={84}
              memoryPct={99}
              onOrbClick={onOpenVoiceModal}
            />
          </div>

          {/* Core Command Trigger pill */}
          <div className="w-full bg-[#0E0C0A] p-4 rounded-xl border border-[#FFC24B]/20 text-center space-y-2">
            <div className="text-xs font-mono text-[#FFC24B]">
              [ TOUCH CORE OR CLICK BELOW TO ENGAGE VOICE ]
            </div>
            <p className="text-[11px] text-neutral-400">
              Direct voice conversation, permanent memory queries, tactical fleet commands.
            </p>
          </div>
        </div>

        {/* RIGHT COLUMN: Contacts & Live Pulse Feed (4 Cols) */}
        <div className="lg:col-span-4 space-y-6">
          {/* Contacts / Edge Nodes Card */}
          <div className="hud-panel p-5 rounded-xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#FFC24B]/15 mb-4">
              <div className="flex items-center gap-2">
                <Users className="w-4 h-4 text-[#FFC24B]" />
                <h3 className="font-display font-bold text-sm tracking-wider text-neutral-100">
                  CONTACT DIRECTORY
                </h3>
              </div>
              <span className="text-[10px] font-mono text-[#FFC24B]">{contacts.length} SAVED ENTRIES</span>
            </div>

            <p className="text-xs text-neutral-500 mb-3">Saved directory labels, not live presence. WhatsApp contacts and aliases are managed in Comms → Contacts.</p>
            <div className="space-y-2.5">
              {contacts.map((contact) => (
                <div
                  key={contact.id}
                  className="p-2.5 rounded-lg bg-[#14120E] border border-[#FFC24B]/15 flex items-center justify-between hover:border-[#FFC24B]/40 transition-colors"
                >
                  <div className="flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded bg-[#FFC24B]/15 border border-[#FFC24B]/30 flex items-center justify-center text-[10px] font-mono font-bold text-[#FFC24B]">
                      {contact.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "?"}
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-neutral-200">
                        {contact.name}
                      </div>
                      <div className="text-[10px] font-mono text-neutral-400">
                        {contact.relationship || "other"}{contact.aliases.length ? ` · ${contact.aliases.slice(0, 2).join(" / ")}` : ""}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <div className={`text-[10px] font-mono ${contact.whatsappEnabled ? "text-emerald-400" : "text-neutral-500"}`}>
                      {contact.whatsappEnabled ? "WHATSAPP" : "SAVED"}
                    </div>
                    <div className="text-[9px] font-mono text-neutral-500">{contact.favorite ? "FAVORITE" : "CONTACT"}</div>
                  </div>
                </div>
              ))}
              {!contacts.length && <div className="rounded-lg border border-dashed border-[#FFC24B]/20 bg-[#12100C] p-5 text-center text-xs text-neutral-500">No contact available.</div>}
            </div>
          </div>

          {/* Live Pulse Activity Feed */}
          <div className="hud-panel p-5 rounded-xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#FFC24B]/15 mb-4">
              <div className="flex items-center gap-2">
                <Radio className="w-4 h-4 text-[#FFC24B] animate-pulse" />
                <h3 className="font-display font-bold text-sm tracking-wider text-neutral-100">
                  LIVE PULSE FEED
                </h3>
              </div>
              <span className="text-[9px] font-mono text-neutral-400">REALTIME LOGS</span>
            </div>

            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
              {activityLogs.slice(0, 5).map((log) => (
                <div
                  key={log.id}
                  className="p-2 rounded bg-[#12100C] border border-[#FFC24B]/10 text-xs font-mono flex items-start justify-between gap-2 hover:bg-[#16140F] transition-colors"
                >
                  <div className="space-y-0.5 overflow-hidden">
                    <div className="flex items-center gap-2">
                      <span className="text-[#FFC24B] font-bold">{log.action}</span>
                      <span
                        className={`text-[9px] px-1 py-0.2 rounded border ${
                          log.status === "SUCCESS"
                            ? "bg-emerald-500/10 text-emerald-400 border-emerald-500/20"
                            : log.status === "TIMEOUT"
                            ? "bg-amber-500/10 text-amber-400 border-amber-500/20"
                            : "bg-blue-500/10 text-blue-400 border-blue-500/20"
                        }`}
                      >
                        {log.status}
                      </span>
                    </div>
                    <div className="text-[10px] text-neutral-400 truncate">
                      {typeof log.details === "object"
                        ? JSON.stringify(log.details)
                        : String(log.details || log.category)}
                    </div>
                  </div>

                  <div className="text-[9px] text-neutral-500 shrink-0 text-right">
                    <div>{log.timestamp}</div>
                    <div className="text-neutral-400">{log.latencyMs}ms</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Command Dock */}
      <div className="hud-panel p-4 rounded-xl bg-[#0C0B09]/95 border border-[#FFC24B]/30 shadow-[0_0_30px_rgba(255,194,75,0.12)]">
        <form onSubmit={handleQuickSubmit} className="flex flex-wrap items-center gap-3">
          {/* Quick Action buttons */}
          <div className="flex items-center gap-2">
            {[
              { label: "Insights", action: () => onExecuteCommand("Generate tactical insights for today's mission") },
              { label: "Build Plan", action: () => onExecuteCommand("Formulate step-by-step build execution plan") },
              { label: "Compare", action: () => onExecuteCommand("Compare telemetry logs between nodes") },
              { label: "Sync", action: handleSyncAll },
            ].map((btn, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  GeminiService.playTone("beep");
                  btn.action();
                }}
                className="hud-btn px-3 py-2 rounded text-xs font-mono font-semibold"
              >
                {btn.label}
              </button>
            ))}
          </div>

          {/* Quick manual prompt input */}
          <div className="flex-1 min-w-[240px] relative">
            <input
              type="text"
              value={quickInput}
              onChange={(e) => setQuickInput(e.target.value)}
              placeholder="Enter direct command, task instruction, or memory query..."
              className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded-lg px-4 py-2 text-sm text-neutral-100 placeholder-neutral-500 font-mono outline-none"
            />
          </div>

          {/* Trigger mic or send */}
          <button
            type="button"
            onClick={() => {
              GeminiService.playTone("transmit");
              onOpenVoiceModal();
            }}
            className="hud-btn-primary p-2.5 rounded-lg flex items-center gap-1 text-xs font-mono font-bold"
            title="Open Voice HUD"
          >
            <Radio className="w-4 h-4" />
            <span className="hidden sm:inline">VOICE HUD</span>
          </button>

          <button
            type="submit"
            disabled={!quickInput.trim()}
            className="hud-btn px-4 py-2 rounded-lg flex items-center gap-1.5 text-xs font-mono font-bold disabled:opacity-30"
          >
            <Send className="w-3.5 h-3.5" />
            <span>EXECUTE</span>
          </button>
        </form>
      </div>

      {/* Create Task Modal */}
      {isTaskModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="hud-panel p-6 rounded-xl w-full max-w-md bg-[#0D0C0A] border border-[#FFC24B]/30 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#FFC24B]/15 mb-4">
              <h3 className="font-display font-bold text-base text-neutral-100">
                PROVISION SYSTEM TASK
              </h3>
              <button
                onClick={() => setIsTaskModalOpen(false)}
                className="text-neutral-400 hover:text-neutral-100 text-xs font-mono"
              >
                [ESC]
              </button>
            </div>

            <form onSubmit={handleCreateTask} className="space-y-4">
              <div>
                <label className="block text-xs font-mono text-neutral-300 mb-1">TASK DIRECTIVE</label>
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  required
                  placeholder="e.g. Calibrate Neural Quantization Matrix"
                  className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-3 py-2 text-sm text-neutral-100 font-mono outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-mono text-neutral-300 mb-1">PRIORITY</label>
                  <select
                    value={newTaskPriority}
                    onChange={(e: any) => setNewTaskPriority(e.target.value)}
                    className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-3 py-2 text-xs text-neutral-100 font-mono outline-none"
                  >
                    <option value="P1">P1 - CRITICAL</option>
                    <option value="P2">P2 - HIGH</option>
                    <option value="P3">P3 - STANDARD</option>
                    <option value="P4">P4 - LOW</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-mono text-neutral-300 mb-1">CATEGORY</label>
                  <input
                    type="text"
                    value={newTaskCategory}
                    onChange={(e) => setNewTaskCategory(e.target.value)}
                    className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-3 py-2 text-xs text-neutral-100 font-mono outline-none"
                  />
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsTaskModalOpen(false)}
                  className="hud-btn px-4 py-2 rounded text-xs font-mono"
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  className="hud-btn-primary px-4 py-2 rounded text-xs font-mono font-bold"
                >
                  DISPATCH TASK
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
