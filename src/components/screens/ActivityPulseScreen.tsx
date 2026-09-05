import React, { useState } from "react";
import { 
  Activity, 
  Search, 
  Download, 
  Filter, 
  Clock, 
  ChevronRight, 
  ChevronDown, 
  CheckCircle2, 
  AlertTriangle, 
  Info, 
  Radio, 
  RefreshCw,
  Terminal,
  Code
} from "lucide-react";
import { ActivityLog } from "../../types";
import { GeminiService } from "../../services/geminiService";

interface ActivityPulseScreenProps {
  logs: ActivityLog[];
  onClearLogs?: () => void;
}

export const ActivityPulseScreen: React.FC<ActivityPulseScreenProps> = ({ logs, onClearLogs }) => {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [expandedLogId, setExpandedLogId] = useState<string | null>("log-1");

  const filteredLogs = logs.filter((log) => {
    const matchesSearch =
      log.action.toLowerCase().includes(search.toLowerCase()) ||
      log.id.toLowerCase().includes(search.toLowerCase());
    const matchesCat = categoryFilter === "ALL" || log.category === categoryFilter;
    const matchesStatus = statusFilter === "ALL" || log.status === statusFilter;
    return matchesSearch && matchesCat && matchesStatus;
  });

  const getStatusBadge = (status: ActivityLog["status"]) => {
    switch (status) {
      case "SUCCESS":
        return (
          <span className="text-[10px] font-mono bg-emerald-500/10 text-emerald-400 px-2 py-0.5 rounded border border-emerald-500/30 flex items-center gap-1">
            <CheckCircle2 className="w-3 h-3" />
            SUCCESS
          </span>
        );
      case "TIMEOUT":
        return (
          <span className="text-[10px] font-mono bg-amber-500/10 text-amber-400 px-2 py-0.5 rounded border border-amber-500/30 flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" />
            TIMEOUT 504
          </span>
        );
      case "ERROR":
        return (
          <span className="text-[10px] font-mono bg-red-500/10 text-red-400 px-2 py-0.5 rounded border border-red-500/30 flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" />
            ERROR
          </span>
        );
      default:
        return (
          <span className="text-[10px] font-mono bg-blue-500/10 text-blue-400 px-2 py-0.5 rounded border border-blue-500/30 flex items-center gap-1">
            <Info className="w-3 h-3" />
            INFO
          </span>
        );
    }
  };

  const handleExport = () => {
    GeminiService.playTone("transmit");
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(logs, null, 2));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `MAX_TELEMETRY_LOG_${Date.now()}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  return (
    <div className="space-y-6">
      {/* Top Banner Stats */}
      <div className="hud-panel p-5 rounded-xl flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Activity className="w-5 h-5 text-[#FFC24B]" />
            <h2 className="text-lg font-display font-bold text-neutral-100 tracking-wider">
              REAL-TIME ACTIVITY PULSE & TELEMETRY
            </h2>
          </div>
          <p className="text-xs font-mono text-neutral-400 mt-1">
            High-frequency execution stream, tool call latency inspections, and distributed node logs.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right font-mono text-xs hidden sm:block">
            <div className="text-neutral-400">CALLS 24H: <strong className="text-neutral-100">14,209</strong></div>
            <div className="text-neutral-400">ERR RATE: <strong className="text-emerald-400">0.04%</strong></div>
          </div>

          <button
            onClick={handleExport}
            className="hud-btn px-3 py-2 rounded text-xs font-mono flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>EXPORT LOG</span>
          </button>
        </div>
      </div>

      {/* Filter Controls */}
      <div className="hud-panel p-4 rounded-xl flex flex-wrap items-center justify-between gap-3">
        <div className="flex-1 min-w-[200px] relative">
          <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-neutral-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search action name, trace ID, payload..."
            className="w-full bg-[#12100C] border border-[#FFC24B]/20 focus:border-[#FFC24B] rounded pl-8 pr-3 py-1.5 text-xs text-neutral-100 placeholder-neutral-500 font-mono outline-none"
          />
        </div>

        <div className="flex items-center gap-2 text-xs font-mono">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="bg-[#14120E] border border-[#FFC24B]/20 rounded px-2.5 py-1.5 text-neutral-200 outline-none"
          >
            <option value="ALL">ALL CATEGORIES</option>
            <option value="TOOL_CALL">TOOL_CALL</option>
            <option value="CORE_SYS">CORE_SYS</option>
            <option value="MEMORY_SYNC">MEMORY_SYNC</option>
            <option value="DEVICE">DEVICE</option>
            <option value="ALERT">ALERT</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="bg-[#14120E] border border-[#FFC24B]/20 rounded px-2.5 py-1.5 text-neutral-200 outline-none"
          >
            <option value="ALL">ALL STATUSES</option>
            <option value="SUCCESS">SUCCESS</option>
            <option value="TIMEOUT">TIMEOUT</option>
            <option value="INFO">INFO</option>
            <option value="ERROR">ERROR</option>
          </select>
        </div>
      </div>

      {/* Log Table / List */}
      <div className="hud-panel rounded-xl overflow-hidden">
        <div className="p-3 bg-[#0A0907] border-b border-[#FFC24B]/15 text-[11px] font-mono text-neutral-400 grid grid-cols-12 gap-2">
          <div className="col-span-2">TIMESTAMP</div>
          <div className="col-span-4">ACTION / ENDPOINT</div>
          <div className="col-span-2">STATUS</div>
          <div className="col-span-2">CATEGORY</div>
          <div className="col-span-2 text-right">LATENCY</div>
        </div>

        <div className="divide-y divide-[#FFC24B]/10">
          {filteredLogs.map((log) => {
            const isExpanded = expandedLogId === log.id;
            return (
              <div key={log.id} className="transition-colors hover:bg-[#12100C]/70">
                <div
                  onClick={() => {
                    GeminiService.playTone("beep");
                    setExpandedLogId(isExpanded ? null : log.id);
                  }}
                  className="p-3.5 text-xs font-mono cursor-pointer grid grid-cols-12 gap-2 items-center"
                >
                  <div className="col-span-2 text-neutral-400 flex items-center gap-1.5">
                    {isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-[#FFC24B]" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-neutral-500" />
                    )}
                    <span>{log.timestamp}</span>
                  </div>

                  <div className="col-span-4 font-semibold text-neutral-100 truncate">
                    {log.action}
                  </div>

                  <div className="col-span-2">{getStatusBadge(log.status)}</div>

                  <div className="col-span-2 text-neutral-400 text-[11px]">{log.category}</div>

                  <div className="col-span-2 text-right text-neutral-300">
                    <span className={log.latencyMs > 300 ? "text-amber-400 font-bold" : "text-emerald-400"}>
                      {log.latencyMs}ms
                    </span>
                  </div>
                </div>

                {/* Expanded Payload Viewer */}
                {isExpanded && (
                  <div className="px-6 py-4 bg-[#080705] border-t border-[#FFC24B]/10 text-xs font-mono space-y-2">
                    <div className="flex items-center justify-between text-neutral-400">
                      <span className="flex items-center gap-1.5 text-[#FFC24B]">
                        <Code className="w-3.5 h-3.5" />
                        TRACE PAYLOAD INSPECTOR // {log.id}
                      </span>
                      <span>CLUSTER: SECURE-FACILITY-A</span>
                    </div>

                    <pre className="p-3 rounded bg-[#0D0C0A] border border-[#FFC24B]/20 text-neutral-200 overflow-x-auto text-[11px] leading-relaxed">
                      {JSON.stringify(
                        {
                          traceId: `trc-${log.id}`,
                          action: log.action,
                          status: log.status,
                          category: log.category,
                          duration_ms: log.latencyMs,
                          metadata: log.details || { execution: "nominal", cacheHit: true },
                        },
                        null,
                        2
                      )}
                    </pre>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
