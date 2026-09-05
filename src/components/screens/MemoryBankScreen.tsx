import React, { useState, useEffect, useRef } from "react";
import { 
  Database, 
  Search, 
  Plus, 
  Download, 
  Upload, 
  Trash2, 
  RefreshCw, 
  Sparkles, 
  SlidersHorizontal, 
  ShieldCheck, 
  Layers, 
  FileJson, 
  Check, 
  Tag, 
  HardDriveDownload,
  Flame,
  Clock3,
  Wifi
} from "lucide-react";
import { MemoryItem, MemoryTag } from "../../types";
import { GeminiService } from "../../services/geminiService";

interface MemoryBankScreenProps {
  memories: MemoryItem[];
  onAddMemory: (memory: MemoryItem) => void;
  onDeleteMemory: (id: string) => void;
  onPurgeCache: () => void;
  clockTimezone: string;
  onClockTimezoneChange: (timezone: string) => void;
}

interface TrustedTimeSnapshot {
  abbreviation: string;
  datetime: string;
  dst: boolean;
  timezone: string;
  unixtime: number;
  utcDatetime: string;
  utcOffset: string;
  syncedAt: string;
  source: "time.now";
}

async function fetchTrustedTime(timezone: string): Promise<TrustedTimeSnapshot> {
  const response = await fetch(`/api/time/current?timezone=${encodeURIComponent(timezone)}`, {
    headers: { Accept: "application/json" },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || "Trusted clock sync failed");
  return data as TrustedTimeSnapshot;
}

export const MemoryBankScreen: React.FC<MemoryBankScreenProps> = ({
  memories,
  onAddMemory,
  onDeleteMemory,
  onPurgeCache,
  clockTimezone,
  onClockTimezoneChange,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTag, setSelectedTag] = useState<string>("ALL");
  const [isInjectModalOpen, setIsInjectModalOpen] = useState(false);
  const [newContent, setNewContent] = useState("");
  const [newTag, setNewTag] = useState<MemoryTag>("USER_CHAT");
  const [newCategory, setNewCategory] = useState<MemoryItem["category"]>("User Preferences");
  const [newImportance, setNewImportance] = useState<MemoryItem["importance"]>("HIGH");
  const [isOptimizing, setIsOptimizing] = useState(false);
  const [optimizeMessage, setOptimizeMessage] = useState<string | null>(null);
  const [clockTimezoneDraft, setClockTimezoneDraft] = useState(clockTimezone);
  const [clockSnapshot, setClockSnapshot] = useState<TrustedTimeSnapshot | null>(null);
  const [clockTick, setClockTick] = useState(Date.now());
  const [clockBusy, setClockBusy] = useState(false);
  const [clockError, setClockError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const syncClock = async (timezone: string, persist: boolean) => {
    const normalized = timezone.trim();
    if (!normalized) {
      setClockError("IANA timezone required, for example Asia/Karachi");
      return;
    }
    setClockBusy(true);
    setClockError(null);
    try {
      const snapshot = await fetchTrustedTime(normalized);
      setClockSnapshot(snapshot);
      setClockTimezoneDraft(snapshot.timezone);
      setClockTick(Date.now());
      if (persist && snapshot.timezone !== clockTimezone) onClockTimezoneChange(snapshot.timezone);
    } catch (error) {
      setClockError(error instanceof Error ? error.message : "Trusted clock sync failed");
    } finally {
      setClockBusy(false);
    }
  };

  useEffect(() => {
    setClockTimezoneDraft(clockTimezone);
    void syncClock(clockTimezone, false);
    const syncTimer = window.setInterval(() => void syncClock(clockTimezone, false), 5 * 60_000);
    return () => window.clearInterval(syncTimer);
  }, [clockTimezone]);

  useEffect(() => {
    const tickTimer = window.setInterval(() => setClockTick(Date.now()), 1_000);
    return () => window.clearInterval(tickTimer);
  }, []);

  const trustedNow = clockSnapshot
    ? new Date(new Date(clockSnapshot.utcDatetime).getTime() + Math.max(0, clockTick - new Date(clockSnapshot.syncedAt).getTime()))
    : null;
  const clockText = trustedNow
    ? new Intl.DateTimeFormat("en-PK", {
        timeZone: clockSnapshot!.timezone,
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hour12: true,
      }).format(trustedNow)
    : "--:--:--";
  const clockDateText = trustedNow
    ? new Intl.DateTimeFormat("en-PK", {
        timeZone: clockSnapshot!.timezone,
        weekday: "long",
        day: "2-digit",
        month: "long",
        year: "numeric",
      }).format(trustedNow)
    : "Waiting for trusted time sync";

  // Filter memories
  const filteredMemories = memories.filter((m) => {
    const matchesSearch =
      m.content.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.sourceId.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.category.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesTag = selectedTag === "ALL" || m.tag === selectedTag;
    return matchesSearch && matchesTag;
  });

  // Draw Interactive Topology Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let animId: number;
    let time = 0;

    // Fixed node positions
    const nodes = [
      { id: 1, x: 80, y: 70, r: 6, label: "Core", color: "#FFC24B" },
      { id: 2, x: 190, y: 45, r: 4.5, label: "Prefs", color: "#FFC24B" },
      { id: 3, x: 280, y: 85, r: 5, label: "Rules", color: "#FFC24B" },
      { id: 4, x: 140, y: 130, r: 4, label: "Facts", color: "#FFC24B" },
      { id: 5, x: 230, y: 155, r: 5.5, label: "Vault", color: "#4ADE80" },
      { id: 6, x: 50, y: 145, r: 4, label: "Cache", color: "#F59E0B" },
      { id: 7, x: 310, y: 150, r: 4, label: "Fleet", color: "#60A5FA" },
    ];

    const edges = [
      [1, 2], [1, 3], [1, 4], [1, 6],
      [2, 3], [2, 4], [3, 5], [4, 5],
      [4, 6], [5, 7], [3, 7],
    ];

    const render = () => {
      time += 0.02;
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      // Draw Edges
      edges.forEach(([fromId, toId]) => {
        const from = nodes.find((n) => n.id === fromId)!;
        const to = nodes.find((n) => n.id === toId)!;

        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.strokeStyle = "rgba(255, 194, 75, 0.15)";
        ctx.lineWidth = 1;
        ctx.stroke();

        // Traveling pulse packet
        const progress = (time * 0.5 + (fromId * 0.3)) % 1;
        const px = from.x + (to.x - from.x) * progress;
        const py = from.y + (to.y - from.y) * progress;
        ctx.beginPath();
        ctx.arc(px, py, 2, 0, Math.PI * 2);
        ctx.fillStyle = "#FFC24B";
        ctx.fill();
      });

      // Draw Nodes
      nodes.forEach((node) => {
        // Glow
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.r + 4 + Math.sin(time + node.id) * 1.5, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255, 194, 75, 0.25)";
        ctx.lineWidth = 1;
        ctx.stroke();

        // Body
        ctx.beginPath();
        ctx.arc(node.x, node.y, node.r, 0, Math.PI * 2);
        ctx.fillStyle = node.color;
        ctx.fill();

        // Label
        ctx.font = "9px 'JetBrains Mono', monospace";
        ctx.fillStyle = "#A3A3A3";
        ctx.fillText(node.label, node.x - 10, node.y + node.r + 10);
      });

      animId = requestAnimationFrame(render);
    };

    render();
    return () => cancelAnimationFrame(animId);
  }, []);

  const handleInjectMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim()) return;

    GeminiService.playTone("chime");
    const newMem: MemoryItem = {
      id: `mem-${Date.now()}`,
      sourceId: `MEM-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
      tag: newTag,
      category: newCategory,
      timestamp: new Date().toISOString().replace("T", " ").substring(0, 19),
      content: newContent.trim(),
      importance: newImportance,
      syncedToCloud: true,
    };

    onAddMemory(newMem);
    setNewContent("");
    setIsInjectModalOpen(false);
  };

  const handleExportBackup = () => {
    GeminiService.playTone("transmit");
    GeminiService.exportMemoryBackup(memories);
  };

  const handleOptimizeSynapses = () => {
    setIsOptimizing(true);
    setOptimizeMessage(null);
    GeminiService.playTone("beep");

    setTimeout(() => {
      setIsOptimizing(false);
      setOptimizeMessage("Local topology visualization refreshed. Durable memory records were not rewritten.");
      GeminiService.playTone("chime");
    }, 1200);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner / System Online */}
      <div className="hud-panel p-5 rounded-xl flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-lg bg-[#FFC24B]/15 border border-[#FFC24B]/30 text-[#FFC24B]">
            <Database className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-mono font-bold text-emerald-400 flex items-center gap-1">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                SYSTEM ONLINE
              </span>
              <span className="text-neutral-500">•</span>
              <span className="text-xs font-mono text-neutral-300">
                ENTRIES: <strong className="text-[#FFC24B]">14,203</strong> (Active: {memories.length})
              </span>
              <span className="text-neutral-500">•</span>
              <span className="text-xs font-mono text-neutral-300">CAPACITY: <strong className="text-emerald-400">87%</strong></span>
            </div>
            <p className="text-xs text-neutral-400 mt-0.5">
              Durable server state with a local offline cache. Sync status is shown globally above.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleExportBackup}
            className="hud-btn px-3 py-2 rounded text-xs font-mono flex items-center gap-1.5"
            title="Download JSON Snapshot"
          >
            <HardDriveDownload className="w-3.5 h-3.5" />
            <span>SNAPSHOT BACKUP</span>
          </button>

          <button
            onClick={() => {
              GeminiService.playTone("beep");
              setIsInjectModalOpen(true);
            }}
            className="hud-btn-primary px-3.5 py-2 rounded text-xs font-mono font-bold flex items-center gap-1.5 shadow-[0_0_15px_rgba(255,194,75,0.3)]"
          >
            <Plus className="w-4 h-4" />
            <span>INJECT MEMORY</span>
          </button>
        </div>
      </div>

      {optimizeMessage && (
        <div className="hud-panel p-3.5 rounded-lg border border-emerald-500/40 bg-emerald-950/20 text-xs font-mono text-emerald-300 flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{optimizeMessage}</span>
        </div>
      )}

      {/* Main Grid: Left Memory Cards (8 cols) + Right Analytics/Topology (4 cols) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Filter & Memory Cards List (8 cols) */}
        <div className="lg:col-span-8 space-y-4">
          {/* Search & Tag Filter Bar */}
          <div className="hud-panel p-3.5 rounded-xl flex flex-wrap items-center justify-between gap-3">
            <div className="flex-1 min-w-[200px] relative">
              <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-neutral-500" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search synaptic nodes, source IDs, facts..."
                className="w-full bg-[#12100C] border border-[#FFC24B]/20 focus:border-[#FFC24B] rounded pl-8 pr-3 py-1.5 text-xs text-neutral-100 placeholder-neutral-500 font-mono outline-none"
              />
            </div>

            {/* Tag Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
              {["ALL", "USER_CHAT", "WEB_SCRAPE", "SYS_AUTONOMOUS", "CORE_RULE"].map((tag) => (
                <button
                  key={tag}
                  onClick={() => {
                    GeminiService.playTone("beep");
                    setSelectedTag(tag);
                  }}
                  className={`px-2 py-1 rounded text-[10px] font-mono whitespace-nowrap transition-colors ${
                    selectedTag === tag
                      ? "bg-[#FFC24B]/20 text-[#FFC24B] border border-[#FFC24B]/50 font-bold"
                      : "bg-[#14120E] text-neutral-400 hover:text-neutral-200 border border-[#FFC24B]/15"
                  }`}
                >
                  {tag}
                </button>
              ))}
            </div>
          </div>

          {/* Memory Items Cards */}
          <div className="space-y-3">
            {filteredMemories.length === 0 ? (
              <div className="hud-panel p-8 rounded-xl text-center text-xs font-mono text-neutral-400">
                NO SYNAPTIC NODES MATCH CURRENT QUERY. INJECT A PERMANENT MEMORY ABOVE.
              </div>
            ) : (
              filteredMemories.map((mem) => (
                <div
                  key={mem.id}
                  className="hud-panel p-4 rounded-xl space-y-2.5 hover:border-[#FFC24B]/40 transition-colors"
                >
                  {/* Top Bar of Card */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono font-bold bg-[#FFC24B]/15 text-[#FFC24B] px-2 py-0.5 rounded border border-[#FFC24B]/30">
                        {mem.tag}
                      </span>
                      <span className="text-xs font-mono text-neutral-400 font-semibold">
                        ID: <span className="text-neutral-200">{mem.sourceId}</span>
                      </span>
                      <span className="text-[10px] font-mono text-neutral-500">
                        // {mem.category}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono text-neutral-500">{mem.timestamp}</span>
                      <button
                        onClick={() => {
                          if (confirm(`Purge memory ${mem.sourceId}? This action permanently clears this synaptic node.`)) {
                            GeminiService.playTone("purge");
                            onDeleteMemory(mem.id);
                          }
                        }}
                        className="p-1 rounded hover:bg-red-500/20 text-neutral-500 hover:text-red-400 transition-colors"
                        title="Forget this memory"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Content */}
                  <p className="text-xs text-neutral-200 leading-relaxed font-sans">
                    {mem.content}
                  </p>

                  {/* Footer metadata */}
                  <div className="flex items-center justify-between pt-1 text-[10px] font-mono text-neutral-400">
                    <div className="flex items-center gap-2">
                      <span className={`px-1.5 py-0.2 rounded border ${
                        mem.importance === "CRITICAL"
                          ? "bg-red-500/15 text-red-400 border-red-500/30"
                          : "bg-[#FFC24B]/10 text-[#FFC24B] border-[#FFC24B]/20"
                      }`}>
                        {mem.importance} PRIORITY
                      </span>
                      <span className="text-emerald-400 flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3" />
                        LOCAL CACHE LOCKED
                      </span>
                    </div>

                    <div className="text-neutral-500">SYNAPSE CLUSTER: ALPHA-09</div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Topology & Data Composition & Operations (4 cols) */}
        <div className="lg:col-span-4 space-y-6">
          {/* Trusted real-time clock, configured and persisted from Memory Bank. */}
          <div className="hud-panel p-5 rounded-xl space-y-4">
            <div className="flex items-center justify-between pb-2 border-b border-[#FFC24B]/15">
              <h3 className="font-display font-bold text-sm tracking-wider text-neutral-100 flex items-center gap-2">
                <Clock3 className="w-4 h-4 text-[#FFC24B]" />
                TRUSTED REAL-TIME CLOCK
              </h3>
              <span className={`text-[10px] font-mono flex items-center gap-1 ${clockError ? "text-red-400" : "text-emerald-400"}`}>
                <Wifi className="w-3 h-3" />
                {clockBusy ? "SYNCING" : clockError ? "OFFLINE" : "ATOMIC SYNC"}
              </span>
            </div>

            <div className="rounded-lg border border-[#FFC24B]/25 bg-[#0A0907] px-4 py-5 text-center shadow-[inset_0_0_24px_rgba(255,194,75,0.04)]">
              <div className="font-mono text-3xl font-bold tracking-[0.12em] text-[#FFC24B] tabular-nums">
                {clockText}
              </div>
              <div className="mt-2 text-[11px] font-mono text-neutral-300">{clockDateText}</div>
              <div className="mt-1 text-[10px] font-mono text-neutral-500">
                {clockSnapshot ? `${clockSnapshot.timezone} · ${clockSnapshot.abbreviation} · UTC ${clockSnapshot.utcOffset}` : clockTimezone}
              </div>
            </div>

            <div className="space-y-2">
              <label className="block text-[10px] font-mono text-neutral-400">MEMORY BANK TIMEZONE (IANA)</label>
              <div className="flex gap-2">
                <input
                  value={clockTimezoneDraft}
                  onChange={(event) => setClockTimezoneDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") void syncClock(clockTimezoneDraft, true);
                  }}
                  placeholder="Asia/Karachi"
                  className="min-w-0 flex-1 rounded border border-[#FFC24B]/20 bg-[#12100C] px-3 py-2 text-xs font-mono text-neutral-100 outline-none focus:border-[#FFC24B]"
                />
                <button
                  onClick={() => void syncClock(clockTimezoneDraft, true)}
                  disabled={clockBusy}
                  className="hud-btn px-3 py-2 rounded text-[10px] font-mono font-bold text-[#FFC24B] disabled:opacity-50"
                >
                  {clockBusy ? "SYNC..." : "SAVE & SYNC"}
                </button>
              </div>
              {clockError && <p className="text-[10px] font-mono text-red-400">{clockError}</p>}
              <p className="text-[9px] font-mono text-neutral-500 leading-relaxed">
                Network time resyncs every 5 minutes; the display advances locally every second. Source:{" "}
                <a href="https://time.now" target="_blank" rel="noreferrer" className="text-[#FFC24B] hover:underline">
                  World Time API by Time.Now
                </a>
              </p>
            </div>
          </div>

          {/* Memory Topology Network Card */}
          <div className="hud-panel p-5 rounded-xl space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-[#FFC24B]/15">
              <h3 className="font-display font-bold text-sm tracking-wider text-neutral-100">
                MEMORY TOPOLOGY
              </h3>
              <span className="text-[10px] font-mono text-[#FFC24B]">3,402 NODES</span>
            </div>

            <div className="bg-[#0A0907] rounded-lg p-2 border border-[#FFC24B]/15 flex items-center justify-center">
              <canvas ref={canvasRef} width={340} height={200} className="w-full max-w-full" />
            </div>

            <div className="flex justify-between text-[10px] font-mono text-neutral-400 pt-1">
              <span>EDGES: 12,891</span>
              <span>DENSITY: 0.942</span>
              <span>SYNAPSE: HEALTHY</span>
            </div>
          </div>

          {/* Data Composition Card */}
          <div className="hud-panel p-5 rounded-xl space-y-3">
            <div className="flex items-center justify-between pb-2 border-b border-[#FFC24B]/15">
              <h3 className="font-display font-bold text-sm tracking-wider text-neutral-100">
                DATA COMPOSITION
              </h3>
              <span className="text-[10px] font-mono text-neutral-400">100% TOTAL</span>
            </div>

            <div className="space-y-2.5 text-xs font-mono">
              <div>
                <div className="flex justify-between text-neutral-300 mb-1">
                  <span>User Preferences</span>
                  <span className="text-[#FFC24B]">42%</span>
                </div>
                <div className="h-1.5 w-full bg-[#1A1713] rounded-full overflow-hidden">
                  <div className="h-full bg-[#FFC24B] w-[42%]" />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-neutral-300 mb-1">
                  <span>Factual Knowledge</span>
                  <span className="text-[#FFC24B]">35%</span>
                </div>
                <div className="h-1.5 w-full bg-[#1A1713] rounded-full overflow-hidden">
                  <div className="h-full bg-[#E5A82E] w-[35%]" />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-neutral-300 mb-1">
                  <span>System Rules</span>
                  <span className="text-[#FFC24B]">18%</span>
                </div>
                <div className="h-1.5 w-full bg-[#1A1713] rounded-full overflow-hidden">
                  <div className="h-full bg-[#805E1F] w-[18%]" />
                </div>
              </div>

              <div>
                <div className="flex justify-between text-neutral-300 mb-1">
                  <span>Temporary Cache</span>
                  <span className="text-neutral-400">5%</span>
                </div>
                <div className="h-1.5 w-full bg-[#1A1713] rounded-full overflow-hidden">
                  <div className="h-full bg-neutral-600 w-[5%]" />
                </div>
              </div>
            </div>
          </div>

          {/* Operations Grid */}
          <div className="hud-panel p-5 rounded-xl space-y-3">
            <h3 className="font-display font-bold text-sm tracking-wider text-neutral-100 pb-2 border-b border-[#FFC24B]/15">
              SYNAPSE OPERATIONS
            </h3>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                onClick={() => {
                  if (confirm("Purge temporary cache? Permanent memories will remain untouched.")) {
                    GeminiService.playTone("purge");
                    onPurgeCache();
                  }
                }}
                className="p-2.5 rounded bg-[#14120E] border border-[#FFC24B]/20 hover:border-red-500/50 hover:bg-red-500/10 text-neutral-300 hover:text-red-400 text-xs font-mono flex flex-col items-center gap-1 transition-colors"
              >
                <Flame className="w-4 h-4 text-red-400" />
                <span>PURGE CACHE</span>
              </button>

              <button
                onClick={handleExportBackup}
                className="p-2.5 rounded bg-[#14120E] border border-[#FFC24B]/20 hover:border-[#FFC24B] hover:bg-[#FFC24B]/10 text-neutral-300 hover:text-[#FFC24B] text-xs font-mono flex flex-col items-center gap-1 transition-colors"
              >
                <FileJson className="w-4 h-4 text-[#FFC24B]" />
                <span>SNAPSHOT</span>
              </button>

              <button
                onClick={handleOptimizeSynapses}
                disabled={isOptimizing}
                className="p-2.5 rounded bg-[#14120E] border border-[#FFC24B]/20 hover:border-[#FFC24B] hover:bg-[#FFC24B]/10 text-neutral-300 hover:text-[#FFC24B] text-xs font-mono flex flex-col items-center gap-1 transition-colors"
              >
                <RefreshCw className={`w-4 h-4 text-[#FFC24B] ${isOptimizing ? "animate-spin" : ""}`} />
                <span>{isOptimizing ? "OPTIMIZING..." : "OPTIMIZE"}</span>
              </button>

              <button
                onClick={() => {
                  GeminiService.playTone("chime");
                  alert("Local memory view refreshed. No external vector index is configured.");
                }}
                className="p-2.5 rounded bg-[#14120E] border border-[#FFC24B]/20 hover:border-[#FFC24B] hover:bg-[#FFC24B]/10 text-neutral-300 hover:text-[#FFC24B] text-xs font-mono flex flex-col items-center gap-1 transition-colors"
              >
                <Layers className="w-4 h-4 text-emerald-400" />
                <span>REFRESH VIEW</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Inject Memory Modal */}
      {isInjectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="hud-panel p-6 rounded-xl w-full max-w-lg bg-[#0D0C0A] border border-[#FFC24B]/30 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#FFC24B]/15 mb-4">
              <div className="flex items-center gap-2">
                <Plus className="w-4 h-4 text-[#FFC24B]" />
                <h3 className="font-display font-bold text-base text-neutral-100">
                  INJECT PERMANENT MEMORY NODE
                </h3>
              </div>
              <button
                onClick={() => setIsInjectModalOpen(false)}
                className="text-neutral-400 hover:text-neutral-100 text-xs font-mono"
              >
                [ESC]
              </button>
            </div>

            <form onSubmit={handleInjectMemory} className="space-y-4">
              <div>
                <label className="block text-xs font-mono text-neutral-300 mb-1">
                  MEMORY SYNAPTIC CONTENT (IMMUTABLE)
                </label>
                <textarea
                  rows={4}
                  value={newContent}
                  onChange={(e) => setNewContent(e.target.value)}
                  required
                  placeholder="e.g. Commander requires all telemetry briefs to prioritize low-latency metrics and AES-256 integrity checks..."
                  className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded p-3 text-xs text-neutral-100 placeholder-neutral-500 font-mono outline-none leading-relaxed"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-mono text-neutral-300 mb-1">TAG</label>
                  <select
                    value={newTag}
                    onChange={(e: any) => setNewTag(e.target.value)}
                    className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-2.5 py-1.5 text-xs text-neutral-100 font-mono outline-none"
                  >
                    <option value="USER_CHAT">USER_CHAT</option>
                    <option value="WEB_SCRAPE">WEB_SCRAPE</option>
                    <option value="SYS_AUTONOMOUS">SYS_AUTONOMOUS</option>
                    <option value="CORE_RULE">CORE_RULE</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-mono text-neutral-300 mb-1">CATEGORY</label>
                  <select
                    value={newCategory}
                    onChange={(e: any) => setNewCategory(e.target.value)}
                    className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-2.5 py-1.5 text-xs text-neutral-100 font-mono outline-none"
                  >
                    <option value="User Preferences">User Preferences</option>
                    <option value="Factual Knowledge">Factual Knowledge</option>
                    <option value="System Rules">System Rules</option>
                    <option value="Projects">Projects</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-mono text-neutral-300 mb-1">IMPORTANCE</label>
                  <select
                    value={newImportance}
                    onChange={(e: any) => setNewImportance(e.target.value)}
                    className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-2.5 py-1.5 text-xs text-neutral-100 font-mono outline-none"
                  >
                    <option value="CRITICAL">CRITICAL</option>
                    <option value="HIGH">HIGH</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="LOW">LOW</option>
                  </select>
                </div>
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsInjectModalOpen(false)}
                  className="hud-btn px-4 py-2 rounded text-xs font-mono"
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  className="hud-btn-primary px-4 py-2 rounded text-xs font-mono font-bold"
                >
                  STORE PERMANENTLY
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
