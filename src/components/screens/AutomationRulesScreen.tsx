import React, { useState } from "react";
import { 
  Zap, 
  Plus, 
  Clock, 
  Play, 
  Sliders, 
  CheckCircle2, 
  AlertCircle, 
  Code, 
  Activity, 
  Check,
  Power
} from "lucide-react";
import { AutomationRule } from "../../types";
import { GeminiService } from "../../services/geminiService";

interface AutomationRulesScreenProps {
  rules: AutomationRule[];
  onAddRule: (rule: AutomationRule) => void;
  onToggleRule: (id: string) => void;
  onExecuteRule: (id: string) => void;
}

export const AutomationRulesScreen: React.FC<AutomationRulesScreenProps> = ({
  rules,
  onAddRule,
  onToggleRule,
  onExecuteRule,
}) => {
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [newRuleName, setNewRuleName] = useState("");
  const [newTriggerType, setNewTriggerType] = useState<AutomationRule["triggerType"]>("SENSOR");
  const [newTriggerCondition, setNewTriggerCondition] = useState("");
  const [newActionExecution, setNewActionExecution] = useState("");
  const [executionMessage, setExecutionMessage] = useState<string | null>(null);

  const activeCount = rules.filter((r) => r.enabled).length;

  const handleCreateRule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRuleName.trim()) return;

    GeminiService.playTone("chime");
    onAddRule({
      id: `rule-${Date.now()}`,
      name: newRuleName.trim().toUpperCase(),
      enabled: true,
      triggerType: newTriggerType,
      triggerCondition: newTriggerCondition.trim() || "IF true",
      actionExecution: newActionExecution.trim() || "THEN log_telemetry()",
      lastExecuted: "Never",
      executionCount: 0,
      status: "ACTIVE",
    });

    setNewRuleName("");
    setNewTriggerCondition("");
    setNewActionExecution("");
    setIsAddModalOpen(false);
  };

  const handleManualRun = (rule: AutomationRule) => {
    GeminiService.playTone("transmit");
    onExecuteRule(rule.id);
    setExecutionMessage(`Rule [${rule.name}] manually triggered and executed across active cluster.`);
    setTimeout(() => setExecutionMessage(null), 3000);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner */}
      <div className="hud-panel p-5 rounded-xl flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Zap className="w-5 h-5 text-[#FFC24B]" />
            <h2 className="text-lg font-display font-bold text-neutral-100 tracking-wider">
              AUTONOMOUS LOGIC RULES ({activeCount} ACTIVE)
            </h2>
          </div>
          <p className="text-xs font-mono text-neutral-400 mt-1">
            Persisted rule definitions and dry-run controls. No scheduler or hardware action executor is connected.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => {
              GeminiService.playTone("beep");
              setIsAddModalOpen(true);
            }}
            className="hud-btn-primary px-3.5 py-2 rounded text-xs font-mono font-bold flex items-center gap-1.5 shadow-[0_0_15px_rgba(255,194,75,0.3)]"
          >
            <Plus className="w-4 h-4" />
            <span>NEW RULE</span>
          </button>
        </div>
      </div>

      {executionMessage && (
        <div className="hud-panel p-3.5 rounded-lg border border-emerald-500/40 bg-emerald-950/20 text-xs font-mono text-emerald-300 flex items-center gap-2 animate-in fade-in">
          <Check className="w-4 h-4 text-emerald-400" />
          <span>{executionMessage}</span>
        </div>
      )}

      {/* Rules Grid */}
      <div className="space-y-4">
        {rules.map((rule) => {
          return (
            <div
              key={rule.id}
              className={`hud-panel p-5 rounded-xl border transition-all space-y-3 ${
                rule.enabled ? "hover:border-[#FFC24B]/50" : "opacity-60 border-neutral-800"
              }`}
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded bg-[#FFC24B]/10 border border-[#FFC24B]/30 text-[#FFC24B]">
                    <Zap className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-display font-bold text-sm text-neutral-100">
                        {rule.name}
                      </h3>
                      <span className="text-[9px] font-mono bg-[#FFC24B]/15 text-[#FFC24B] px-1.5 py-0.2 rounded border border-[#FFC24B]/20">
                        {rule.triggerType}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-neutral-400">
                      EXECUTIONS: {rule.executionCount} // LAST: {rule.lastExecuted}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleManualRun(rule)}
                    className="hud-btn px-2.5 py-1 rounded text-xs font-mono flex items-center gap-1"
                    title="Dry-run locally; no external action is executed"
                  >
                    <Play className="w-3 h-3 text-[#FFC24B]" />
                    <span className="hidden sm:inline">DRY RUN</span>
                  </button>

                  <button
                    onClick={() => {
                      GeminiService.playTone("lock");
                      onToggleRule(rule.id);
                    }}
                    className={`w-10 h-5 rounded-full p-0.5 transition-colors ${
                      rule.enabled ? "bg-[#FFC24B]" : "bg-neutral-800"
                    }`}
                  >
                    <div
                      className={`w-4 h-4 rounded-full bg-[#0B0A08] transition-transform ${
                        rule.enabled ? "translate-x-5" : "translate-x-0"
                      }`}
                    />
                  </button>
                </div>
              </div>

              {/* IF / THEN Visual Logic Blocks */}
              <div className="space-y-1.5 text-xs font-mono">
                <div className="p-2.5 rounded bg-[#0A0907] border border-[#FFC24B]/15 text-neutral-300">
                  <span className="text-[#FFC24B] font-bold">TRIGGER: </span>
                  <code>{rule.triggerCondition}</code>
                </div>

                <div className="p-2.5 rounded bg-[#0A0907] border border-emerald-500/20 text-neutral-300">
                  <span className="text-emerald-400 font-bold">ACTION: </span>
                  <code>{rule.actionExecution}</code>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add Rule Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="hud-panel p-6 rounded-xl w-full max-w-lg bg-[#0D0C0A] border border-[#FFC24B]/30 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-[#FFC24B]/15 mb-4">
              <h3 className="font-display font-bold text-base text-neutral-100">
                CREATE AUTOMATION LOGIC RULE
              </h3>
              <button
                onClick={() => setIsAddModalOpen(false)}
                className="text-neutral-400 hover:text-neutral-100 text-xs font-mono"
              >
                [ESC]
              </button>
            </div>

            <form onSubmit={handleCreateRule} className="space-y-4">
              <div>
                <label className="block text-xs font-mono text-neutral-300 mb-1">RULE IDENTIFIER</label>
                <input
                  type="text"
                  value={newRuleName}
                  onChange={(e) => setNewRuleName(e.target.value)}
                  required
                  placeholder="e.g. SOLAR_ARRAY_OVERCHARGE_SAFEGUARD"
                  className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-3 py-2 text-sm text-neutral-100 font-mono outline-none uppercase"
                />
              </div>

              <div>
                <label className="block text-xs font-mono text-neutral-300 mb-1">TRIGGER TYPE</label>
                <select
                  value={newTriggerType}
                  onChange={(e: any) => setNewTriggerType(e.target.value)}
                  className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-3 py-2 text-xs text-neutral-100 font-mono outline-none"
                >
                  <option value="SENSOR">SENSOR (Hardware Event)</option>
                  <option value="SCHEDULE_CRON">SCHEDULE (Cron Pattern)</option>
                  <option value="THRESHOLD">THRESHOLD (Metric Limit)</option>
                  <option value="EVENT">EVENT (System State Change)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-mono text-neutral-300 mb-1">
                  IF TRIGGER CONDITION
                </label>
                <input
                  type="text"
                  value={newTriggerCondition}
                  onChange={(e) => setNewTriggerCondition(e.target.value)}
                  required
                  placeholder='e.g. IF sensor(temp_rack_1) > 28.5C'
                  className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-3 py-2 text-xs text-neutral-100 font-mono outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-mono text-neutral-300 mb-1">
                  THEN ACTION EXECUTION
                </label>
                <input
                  type="text"
                  value={newActionExecution}
                  onChange={(e) => setNewActionExecution(e.target.value)}
                  required
                  placeholder='e.g. THEN hvac(zone_1).set(18C), notify(admin, "Overheat Alert")'
                  className="w-full bg-[#14120E] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded px-3 py-2 text-xs text-neutral-100 font-mono outline-none"
                />
              </div>

              <div className="pt-2 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="hud-btn px-4 py-2 rounded text-xs font-mono"
                >
                  CANCEL
                </button>
                <button
                  type="submit"
                  className="hud-btn-primary px-4 py-2 rounded text-xs font-mono font-bold"
                >
                  DEPLOY RULE
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
