import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, Cpu, Eye, EyeOff, Key, Lock, Radio, RefreshCw, ShieldCheck, Trash2, Zap } from "lucide-react";
import { EngineModelItem, ModelEngineConfig, ProviderId, ProviderKeyStatus } from "../../types";
import { GeminiService, PublicApiDirectory } from "../../services/geminiService";

interface Props {
  config: ModelEngineConfig;
  onUpdateConfig: (updated: Partial<ModelEngineConfig>) => void;
  wakeWordStatus?: string;
}

const PROVIDERS: Record<ProviderId, { name: string; badge: string; color: string; helpUrl: string }> = {
  gemini: { name: "Google Gemini", badge: "GEMINI", color: "#4285F4", helpUrl: "https://aistudio.google.com/app/apikey" },
  openai: { name: "OpenAI / ChatGPT", badge: "OPENAI", color: "#10A37F", helpUrl: "https://platform.openai.com/api-keys" },
  anthropic: { name: "Anthropic Claude", badge: "CLAUDE", color: "#D97706", helpUrl: "https://console.anthropic.com/settings/keys" },
  groq: { name: "Groq LPU", badge: "GROQ", color: "#F55036", helpUrl: "https://console.groq.com/keys" },
  xai: { name: "xAI Grok", badge: "GROK", color: "#E8E6E3", helpUrl: "https://console.x.ai/" },
  elevenlabs: { name: "ElevenLabs Scribe STT", badge: "URDU VOICE INPUT", color: "#FFC24B", helpUrl: "https://elevenlabs.io/speech-to-text" },
};

export const KeysModelsScreen: React.FC<Props> = ({ config, onUpdateConfig, wakeWordStatus }) => {
  const [statuses, setStatuses] = useState<ProviderKeyStatus[]>([]);
  const [models, setModels] = useState<EngineModelItem[]>([]);
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const [testing, setTesting] = useState<Record<string, boolean>>({});
  const [results, setResults] = useState<Record<string, { ok: boolean; latencyMs?: number; error?: string }>>({});
  const [loading, setLoading] = useState(false);
  const [testingEngine, setTestingEngine] = useState(false);
  const [engineResult, setEngineResult] = useState<string | null>(null);
  const [publicApis, setPublicApis] = useState<PublicApiDirectory | null>(null);

  const refresh = async () => {
    setLoading(true);
    try {
      const [keys, availableModels, directory] = await Promise.all([
        GeminiService.getKeyStatuses(), GeminiService.getModels(), GeminiService.getPublicApis().catch(() => null),
      ]);
      setStatuses(keys);
      setModels(availableModels);
      setPublicApis(directory);
    } finally { setLoading(false); }
  };

  useEffect(() => { void refresh(); }, []);

  const selectedModel = typeof config.activeEngine === "object" ? config.activeEngine.model : String(config.activeEngine || "");
  const groupedModels = useMemo(() => models.filter((model) => model.provider !== "elevenlabs"), [models]);

  const testKey = async (provider: ProviderId) => {
    setTesting((current) => ({ ...current, [provider]: true }));
    try {
      const result = await GeminiService.testKey(provider, inputs[provider]);
      setResults((current) => ({ ...current, [provider]: result }));
      if (result.ok && inputs[provider]?.trim()) setInputs((current) => ({ ...current, [provider]: "" }));
      GeminiService.playTone(result.ok ? "chime" : "alert");
    } finally { setTesting((current) => ({ ...current, [provider]: false })); await refresh(); }
  };

  const saveKey = async (provider: ProviderId) => {
    const value = inputs[provider]?.trim();
    if (!value) return;
    await GeminiService.saveKey(provider, value);
    setInputs((current) => ({ ...current, [provider]: "" }));
    await refresh();
  };

  const deleteKey = async (provider: ProviderId) => {
    if (!confirm(`Delete the encrypted ${PROVIDERS[provider].name} key?`)) return;
    await GeminiService.deleteKey(provider);
    setResults((current) => { const next = { ...current }; delete next[provider]; return next; });
    await refresh();
  };

  const testEngine = async () => {
    setTestingEngine(true); setEngineResult(null);
    try {
      const result = await GeminiService.sendChatMessage({
        message: "Return a short live provider diagnostic heartbeat.", history: [], memories: [], modelOverride: config.activeEngine,
        useSearchGrounding: false, useMapsGrounding: false, reasoningLevel: "MINIMAL", preferredLanguage: "english", responseMode: "text",
      });
      setEngineResult(result.text);
    } catch (error: any) { setEngineResult(error?.message || "Live engine test failed."); }
    finally { setTestingEngine(false); }
  };


  return <div className="space-y-6">
    <div className="hud-panel p-5 rounded-xl flex flex-wrap items-center justify-between gap-4 bg-[#0D0C0A]/90">
      <div><div className="flex items-center gap-2"><Key className="w-5 h-5 text-[#FFC24B]"/><h2 className="text-lg font-display font-bold text-neutral-100 tracking-wider uppercase">Multi-Provider Keys & Model Architecture</h2></div>
      <p className="text-xs font-mono text-neutral-400 mt-1">Encrypted server vault for AI providers and ElevenLabs Scribe speech recognition.</p></div>
      <button onClick={() => void refresh()} className="hud-btn px-3 py-2 rounded flex items-center gap-2 text-xs font-mono"><RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`}/>REFRESH</button>
    </div>

    <section className="hud-panel p-5 rounded-xl">
      <div className="flex items-center justify-between pb-3 border-b border-[#FFC24B]/15"><div className="flex items-center gap-2"><Lock className="w-4 h-4 text-[#FFC24B]"/><h3 className="font-display font-bold text-sm tracking-wider text-neutral-100">ENCRYPTED API KEYS VAULT</h3></div><span className="text-[10px] font-mono text-emerald-400 flex items-center gap-1"><ShieldCheck className="w-3 h-3"/>SERVER ENCRYPTED</span></div>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mt-4">
        {(Object.keys(PROVIDERS) as ProviderId[]).map((provider) => {
          const metadata = PROVIDERS[provider]; const status = statuses.find((item) => item.provider === provider); const result = results[provider];
          return <div key={provider} className="rounded-xl border border-[#FFC24B]/20 bg-[#12100C] p-4 space-y-3">
            <div className="flex items-center justify-between"><div><div className="text-xs font-semibold text-neutral-100">{metadata.name}</div><span className="text-[8px] font-mono" style={{color:metadata.color}}>{metadata.badge}</span></div><span className={`text-[9px] font-mono ${status?.configured ? "text-emerald-400" : "text-neutral-500"}`}>{status?.configured ? `CONFIGURED (••••${status.lastFour})` : "KEY REQUIRED"}</span></div>
            <div className="relative"><input type={visible[provider] ? "text" : "password"} value={inputs[provider] || ""} onChange={(event) => setInputs((current) => ({...current,[provider]:event.target.value}))} placeholder={status?.configured ? "Enter new key to update" : "Paste API key"} className="w-full bg-[#090807] border border-[#FFC24B]/25 rounded px-3 py-2 pr-9 text-xs font-mono text-neutral-100 outline-none"/><button onClick={() => setVisible((current)=>({...current,[provider]:!current[provider]}))} className="absolute right-2 top-2 text-neutral-500">{visible[provider]?<EyeOff className="w-4 h-4"/>:<Eye className="w-4 h-4"/>}</button></div>
            {result && <div className={`rounded border p-2 text-[9px] font-mono ${result.ok?"border-emerald-500/30 text-emerald-300":"border-red-500/30 text-red-300"}`}>{result.ok ? `AUTH OK (${result.latencyMs || 0}ms)` : result.error}</div>}
            <div className="flex gap-2"><button disabled={testing[provider] || (!status?.configured && !inputs[provider]?.trim())} onClick={()=>void testKey(provider)} className="hud-btn px-2 py-1 rounded text-[10px] font-mono"><Zap className="inline w-3 h-3 mr-1"/>{testing[provider]?"TESTING...":"TEST"}</button>{inputs[provider]?.trim() && <button onClick={()=>void saveKey(provider)} className="hud-btn px-2 py-1 rounded text-[10px] font-mono">SAVE</button>}{status?.configured && <button onClick={()=>void deleteKey(provider)} className="ml-auto text-neutral-500 hover:text-red-400"><Trash2 className="w-4 h-4"/></button>}</div>
            <a href={metadata.helpUrl} target="_blank" rel="noreferrer" className="text-[9px] font-mono text-neutral-500 hover:text-[#FFC24B]">Get provider key ↗</a>
          </div>;
        })}
      </div>
    </section>

    <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
      <section className="hud-panel p-5 rounded-xl space-y-4"><div className="flex items-center justify-between pb-3 border-b border-[#FFC24B]/15"><div className="flex items-center gap-2"><Cpu className="w-4 h-4 text-[#FFC24B]"/><h3 className="text-sm font-bold text-neutral-100">CONVERSATIONAL CORE ENGINE</h3></div><button disabled={testingEngine} onClick={()=>void testEngine()} className="hud-btn px-2 py-1 rounded text-[10px] font-mono">{testingEngine?"TESTING...":"TEST ACTIVE"}</button></div>
        <div className="max-h-[420px] overflow-y-auto space-y-2">{groupedModels.map((model)=><button key={`${model.provider}:${model.id}`} onClick={()=>onUpdateConfig({activeEngine:{provider:model.provider,model:model.id}})} className={`w-full text-left rounded-lg border p-3 ${selectedModel===model.id?"border-[#FFC24B] bg-[#FFC24B]/10":"border-neutral-800 bg-[#12100C]"}`}><div className="flex items-center justify-between"><span className="text-xs font-semibold text-neutral-100">{model.name}</span><span className="text-[8px] font-mono text-[#FFC24B]">{model.provider.toUpperCase()}</span></div><p className="text-[9px] text-neutral-500 mt-1">{model.description || model.tier}</p></button>)}</div>
        <div className="grid grid-cols-3 gap-2">{(["MINIMAL","LOW","HIGH"] as const).map((level)=><button key={level} onClick={()=>onUpdateConfig({reasoningLevel:level})} className={`rounded border py-2 text-[10px] font-mono ${config.reasoningLevel===level?"border-[#FFC24B] text-[#FFC24B]":"border-neutral-700 text-neutral-400"}`}>{level}</button>)}</div>
        {engineResult && <div className="rounded border border-[#FFC24B]/20 p-3 text-xs text-neutral-300">{engineResult}</div>}
      </section>

      <section className="hud-panel p-5 rounded-xl space-y-4"><div className="flex items-center gap-2 pb-3 border-b border-[#FFC24B]/15"><Radio className="w-4 h-4 text-[#FFC24B]"/><h3 className="text-sm font-bold text-neutral-100">VOICE & PUBLIC SERVICES</h3></div>
        <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/15 p-3"><div className="flex items-center gap-2 text-xs text-emerald-300"><CheckCircle2 className="w-4 h-4"/>VOICE INPUT: ELEVENLABS SCRIBE V2</div><p className="mt-1 text-[9px] font-mono text-neutral-500">Urdu / Roman Urdu microphone recognition remains unchanged. Speech output settings are now centralized under System Config → Voice & Speech.</p></div>
        <div className="rounded-lg border border-[#FFC24B]/20 bg-[#12100C] p-3"><div className="flex items-center justify-between"><div><div className="text-xs text-neutral-200">Wake Word: “Hey Max”</div><div className="text-[9px] font-mono text-neutral-500">{wakeWordStatus || "Browser acoustic trigger detection loop"}</div></div><button onClick={()=>onUpdateConfig({wakeWordEnabled:!config.wakeWordEnabled})} className={`w-11 h-6 rounded-full p-1 ${config.wakeWordEnabled?"bg-[#FFC24B]":"bg-neutral-800"}`}><span className={`block w-4 h-4 rounded-full bg-[#0B0A08] transition-transform ${config.wakeWordEnabled?"translate-x-5":""}`}/></button></div></div>
        <div className="rounded-lg border border-[#FFC24B]/20 p-3"><div className="flex items-center justify-between"><span className="text-xs text-neutral-200">Public API Engine</span><span className={`text-[9px] font-mono ${publicApis?.enabled?"text-emerald-400":"text-neutral-500"}`}>{publicApis?.enabled?"ONLINE":"STANDBY"}</span></div><p className="mt-1 text-[9px] font-mono text-neutral-500">{publicApis?.providers?.length || 0} safe public information providers registered.</p></div>
        {!statuses.some((item)=>item.configured && item.provider!=="elevenlabs") && <div className="rounded border border-amber-500/30 bg-amber-950/10 p-3 flex gap-2 text-xs text-amber-300"><AlertCircle className="w-4 h-4 shrink-0"/>Add and test at least one conversational AI provider key.</div>}
      </section>
    </div>

  </div>;
};
