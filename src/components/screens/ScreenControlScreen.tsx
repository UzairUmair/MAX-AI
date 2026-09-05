import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Eye, MonitorCog, Play, RefreshCw, Shield, Square } from "lucide-react";
import { GeminiService } from "../../services/geminiService";
import { ProjectSettings } from "../settings/ProjectSettings";

export const ScreenControlScreen: React.FC = () => {
  const [status, setStatus] = useState<any>(null);
  const [actions, setActions] = useState<any[]>([]);
  const [command, setCommand] = useState("open youtube");
  const [result, setResult] = useState<any>(null);
  const [running, setRunning] = useState(false);

  const refresh = async () => {
    const [nextStatus, nextActions] = await Promise.all([
      GeminiService.getScreenControlStatus().catch(() => null),
      GeminiService.getScreenActions().catch(() => []),
    ]);
    setStatus(nextStatus);
    setActions(nextActions);
  };

  useEffect(() => { void refresh(); }, []);

  const execute = async (dryRun: boolean) => {
    if (!command.trim()) return;
    setRunning(true);
    setResult(null);
    try {
      setResult(await GeminiService.executeScreenCommand(command.trim(), dryRun));
    } catch (error: any) {
      setResult({ ok: false, error: error?.message || "Action failed" });
    } finally {
      setRunning(false);
      await refresh();
    }
  };

  const confirm = async () => {
    if (!result?.confirmationId || running) return;
    setRunning(true);
    try { setResult(await GeminiService.confirmScreenAction(result.confirmationId)); }
    catch { setResult({ ok: false, error: "Confirmation result unavailable. Check the target before trying again; MAX has not retried the action." }); }
    finally { setRunning(false); await refresh(); }
  };

  const emergencyStop = async () => {
    try { setResult(await GeminiService.emergencyStopScreenControl()); await refresh(); }
    catch { setResult({ ok: false, error: "Stop request could not reach MAX. Check the server connection." }); }
  };

  return (
    <div className="space-y-6">
      <div className="hud-panel p-5 rounded-xl flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <MonitorCog className="w-5 h-5 text-[#FFC24B]" />
            <h2 className="text-lg font-display font-bold tracking-wider">SCREEN CONTROL &amp; AUTOMATION</h2>
          </div>
          <p className="text-xs font-mono text-neutral-400 mt-1">Fast local actions first; bounded Gemini vision only for dynamic screen targets.</p>
        </div>
        <button onClick={emergencyStop} className="px-4 py-2 rounded border border-red-500/50 bg-red-950/40 text-red-300 text-xs font-mono font-bold flex items-center gap-2">
          <Square className="w-4 h-4" /> EMERGENCY STOP
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="hud-panel p-4 rounded-xl">
          <div className="flex items-center gap-2 text-sm font-bold"><CheckCircle2 className="w-4 h-4 text-emerald-400" /> Fast path</div>
          <p className="text-[11px] font-mono text-neutral-400 mt-2">{status?.fastPathReady ? `READY — ${status?.installedAppsIndexed || 0} installed apps indexed` : "Unavailable"}</p>
        </div>
        <div className="hud-panel p-4 rounded-xl">
          <div className="flex items-center gap-2 text-sm font-bold"><Eye className="w-4 h-4 text-blue-400" /> Vision fallback</div>
          <p className="text-[11px] font-mono text-neutral-400 mt-2">{status?.visionReady ? "READY — 1280×720 bounded planning" : "Unavailable"}</p>
        </div>
        <div className="hud-panel p-4 rounded-xl">
          <div className="flex items-center gap-2 text-sm font-bold"><Shield className="w-4 h-4 text-[#FFC24B]" /> Safety gate</div>
          <p className="text-[11px] font-mono text-neutral-400 mt-2">{status?.pendingConfirmations || 0} confirmation(s) pending</p>
        </div>
      </div>

      <div className="hud-panel p-5 rounded-xl space-y-3">
        <label className="text-[11px] font-mono text-neutral-400">COMMAND TEST / MANUAL ACTION</label>
        <div className="flex flex-col sm:flex-row gap-2">
          <input value={command} onChange={(event) => setCommand(event.target.value)} onKeyDown={(event) => event.key === "Enter" && void execute(false)} className="flex-1 bg-[#12100C] border border-[#FFC24B]/25 rounded px-3 py-2.5 text-sm outline-none focus:border-[#FFC24B]" />
          <button disabled={running} onClick={() => void execute(true)} className="hud-btn px-4 py-2 rounded text-xs font-mono flex items-center gap-2"><Eye className="w-4 h-4" /> DRY RUN</button>
          <button disabled={running} onClick={() => void execute(false)} className="hud-btn-primary px-4 py-2 rounded text-xs font-mono flex items-center gap-2"><Play className="w-4 h-4" /> EXECUTE</button>
        </div>
        <div className="text-[10px] text-neutral-500">Try: “youtube khol do”, “VS Code chalao”, “screenshot lo”, or “close this popup”. Ctrl+Alt+Escape stops pending automation while MAX is focused.</div>
        {result && (
          <div className={`rounded border p-3 text-xs font-mono ${result.ok ? "border-emerald-500/35 bg-emerald-950/20 text-emerald-300" : result.requiresConfirmation ? "border-amber-500/35 bg-amber-950/20 text-amber-300" : "border-red-500/35 bg-red-950/20 text-red-300"}`}>
            <div>{result.dryRun ? "DRY RUN — no desktop action performed. " : ""}{result.reply || result.error || "No result"}</div>
            {result.requiresConfirmation && result.confirmationId && <button disabled={running} onClick={confirm} className="mt-2 px-3 py-1.5 rounded bg-amber-500 text-black font-bold">CONFIRM ACTION</button>}
          </div>
        )}
      </div>

      <ProjectSettings />
      <div className="hud-panel p-5 rounded-xl">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-display font-bold text-sm">RECENT SCREEN ACTIONS</h3>
          <button aria-label="Refresh screen actions" onClick={refresh} className="p-2 text-neutral-400 hover:text-[#FFC24B]"><RefreshCw className="w-4 h-4" /></button>
        </div>
        <div className="space-y-2 max-h-80 overflow-y-auto">
          {actions.length === 0 && <div className="text-xs font-mono text-neutral-500">No screen actions recorded yet.</div>}
          {actions.map((entry, index) => (
            <div key={`${entry.timestamp}-${index}`} className="p-2.5 rounded bg-[#12100C] border border-[#FFC24B]/10 text-[10px] font-mono flex flex-wrap gap-x-4 gap-y-1">
              <span className="text-neutral-500">{entry.timestamp}</span><span className="text-[#FFC24B]">{entry.path}</span><span className="text-neutral-200">{entry.action}</span><span className={entry.ok ? "text-emerald-400" : "text-amber-400"}>{entry.dryRun ? "DRY RUN" : entry.ok ? "OK" : entry.status || "BLOCKED"}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-lg border border-amber-500/25 bg-amber-950/15 p-3 text-[10px] font-mono text-amber-200 flex gap-2">
        <AlertTriangle className="w-4 h-4 shrink-0" /> Dynamic coordinate actions can affect the active desktop. Typing and sensitive actions require confirmation; arbitrary shell commands and file deletion are not available.
      </div>
    </div>
  );
};
