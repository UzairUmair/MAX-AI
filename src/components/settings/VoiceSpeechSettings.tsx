import React, { useEffect, useState } from "react";
import { Activity, Eye, EyeOff, Key, Mic, Play, RefreshCw, Square, Trash2, Volume2 } from "lucide-react";
import { ModelEngineConfig, TtsLanguage } from "../../types";
import { DEFAULT_GEMINI_TTS_VOICE, GEMINI_TTS_MODEL, GEMINI_TTS_VOICES } from "../../config/ttsDefaults";
import { MaxSpeechResult, stopMaxSpeech, testMaxVoice } from "../../services/maxSpeech";
import { voiceIdleTimeoutSeconds } from "../../voice/voiceSession";
import { getPreferredMicrophoneId, setPreferredMicrophoneId } from "../../voice/microphoneDevices";

interface Props { config: ModelEngineConfig; onUpdateConfig: (update: Partial<ModelEngineConfig>) => void; }
const QUICK_TESTS: Array<{ label: string; language: TtsLanguage; text: string }> = [
  { label: "ENGLISH", language: "english", text: "I've opened YouTube for you." },
  { label: "HINDI", language: "hindi", text: "सर, आपका सिस्टम तैयार है।" },
  { label: "URDU", language: "urdu", text: "سر، آپ کا سسٹم تیار ہے۔" },
  { label: "ROMAN URDU", language: "roman-urdu", text: "Main YouTube open kar raha hoon." },
  { label: "MIXED", language: "mixed", text: "Your Wi-Fi connect ho gaya hai, ab YouTube open kar raha hoon." },
];

export const VoiceSpeechSettings: React.FC<Props> = ({ config, onUpdateConfig }) => {
  const [apiKey, setApiKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [status, setStatus] = useState<any>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [testText, setTestText] = useState(QUICK_TESTS[3].text);
  const [testLanguage, setTestLanguage] = useState<TtsLanguage>("roman-urdu");
  const [lastResult, setLastResult] = useState<MaxSpeechResult | null>(null);
  const [microphones, setMicrophones] = useState<MediaDeviceInfo[]>([]);
  const [microphoneId, setMicrophoneId] = useState(getPreferredMicrophoneId);
  const [microphoneMessage, setMicrophoneMessage] = useState("");
  const voice = config.ttsEnglishVoiceId || DEFAULT_GEMINI_TTS_VOICE;

  const refreshStatus = async () => {
    const response = await fetch("/api/tts/status", { cache: "no-store" });
    if (response.ok) setStatus(await response.json());
  };
  useEffect(() => { void refreshStatus(); }, []);

  const refreshMicrophones = async () => {
    if (!navigator.mediaDevices?.enumerateDevices) {
      setMicrophoneMessage("Microphone selection is unavailable in this browser.");
      return;
    }
    const inputs = (await navigator.mediaDevices.enumerateDevices()).filter((device) => device.kind === "audioinput");
    setMicrophones(inputs);
    if (microphoneId && !inputs.some((device) => device.deviceId === microphoneId)) {
      setMicrophoneId("");
      setPreferredMicrophoneId("");
      setMicrophoneMessage("Saved microphone is no longer available. Automatic selection restored.");
    } else {
      setMicrophoneMessage(inputs.length ? `${inputs.length} microphone input${inputs.length === 1 ? "" : "s"} detected.` : "No microphone input detected.");
    }
  };
  useEffect(() => {
    void refreshMicrophones().catch(() => setMicrophoneMessage("Microphone list could not be read."));
    const changed = () => void refreshMicrophones().catch(() => undefined);
    navigator.mediaDevices?.addEventListener?.("devicechange", changed);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", changed);
  }, []);

  const connect = async () => {
    if (!apiKey.trim()) return;
    setBusy(true); setMessage(null);
    try {
      const response = await fetch("/api/keys/gemini/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key: apiKey.trim() }) });
      const body = await response.json().catch(() => ({}));
      setMessage({ ok: response.ok && body.ok, text: response.ok && body.ok ? `Gemini connected securely (${body.latencyMs || 0}ms).` : body.error || "Gemini key could not be verified." });
      if (response.ok && body.ok) setApiKey("");
      await refreshStatus();
    } catch { setMessage({ ok: false, text: "Connection test failed. Check the server and try again." }); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!confirm("Remove the encrypted Gemini API key? This also disconnects Gemini chat.")) return;
    await fetch("/api/keys/gemini", { method: "DELETE" }); setStatus(null); setMessage({ ok: true, text: "Gemini key removed." }); await refreshStatus();
  };
  const updateVoice = (nextVoice: string) => onUpdateConfig({
    ttsPrimaryProvider: "gemini", ttsEnglishProvider: "gemini", ttsHindiProvider: "gemini", ttsUrduProvider: "gemini", ttsRomanUrduProvider: "gemini",
    ttsEnglishModel: GEMINI_TTS_MODEL, ttsHindiModel: GEMINI_TTS_MODEL, ttsUrduModel: GEMINI_TTS_MODEL, ttsRomanUrduModel: GEMINI_TTS_MODEL,
    ttsEnglishVoiceId: nextVoice, ttsHindiVoiceId: nextVoice, ttsUrduVoiceId: nextVoice, ttsRomanUrduVoiceId: nextVoice,
  });
  const runTest = async (text = testText, language = testLanguage) => {
    setBusy(true); setLastResult(null);
    try { setLastResult(await testMaxVoice(text, { config, language, provider: "gemini", voiceId: voice })); }
    finally { setBusy(false); }
  };

  return <section className="hud-panel p-5 rounded-xl space-y-4">
    <label className="block text-[10px] font-mono text-neutral-400">VOICE IDLE TIMEOUT (SECONDS)
      <input aria-label="Voice idle timeout seconds" type="number" min="15" max="20" value={voiceIdleTimeoutSeconds(config.voiceIdleTimeoutSeconds)} onChange={(event) => onUpdateConfig({ voiceIdleTimeoutSeconds: voiceIdleTimeoutSeconds(event.target.valueAsNumber) })} className="ml-3 w-20 bg-[#090807] border border-[#FFC24B]/25 rounded px-2 py-1 text-neutral-100"/>
      <span className="block mt-1 text-neutral-500">Default 18 seconds. Paused while preparing the mic, transcribing, processing, or speaking.</span>
    </label>
    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#FFC24B]/15">
      <div className="flex items-center gap-2"><Volume2 className="w-4 h-4 text-[#FFC24B]"/><div><h3 className="font-display font-bold text-sm tracking-wider text-neutral-100">GEMINI VOICE OUTPUT</h3><p className="text-[9px] font-mono text-neutral-500">{GEMINI_TTS_MODEL} · true streaming PCM · one playback owner</p></div></div>
      <button aria-label="Toggle voice output" aria-pressed={config.ttsEnabled} onClick={()=>onUpdateConfig({ttsEnabled:!config.ttsEnabled})} className={`w-12 h-6 rounded-full p-1 ${config.ttsEnabled?"bg-[#FFC24B]":"bg-neutral-800"}`}><span className={`block h-4 w-4 rounded-full bg-[#0B0A08] transition-transform ${config.ttsEnabled?"translate-x-6":""}`}/></button>
    </div>
    <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/10 p-3 flex gap-3"><Mic className="w-4 h-4 text-emerald-400 shrink-0"/><div><div className="text-[10px] font-mono text-emerald-300">VOICE INPUT: ELEVENLABS SCRIBE V2 (UNCHANGED)</div><p className="text-[9px] font-mono text-neutral-500 mt-1">ElevenLabs is used only for microphone transcription. It never speaks MAX output.</p></div></div>
    <div className="rounded-lg border border-[#FFC24B]/20 bg-[#12100C] p-4 space-y-2">
      <div className="flex items-center justify-between gap-3">
        <label className="min-w-0 flex-1 text-[10px] font-mono text-neutral-400">MICROPHONE INPUT
          <select aria-label="Preferred microphone input" value={microphoneId} onChange={(event) => { const next = event.target.value; setMicrophoneId(next); setPreferredMicrophoneId(next); setMicrophoneMessage(next ? "Preferred microphone saved. It will be used on the next listening cycle." : "Automatic physical-microphone selection enabled."); }} className="mt-1 w-full bg-[#090807] border border-[#FFC24B]/25 rounded px-3 py-2 text-xs text-neutral-100">
            <option value="">Automatic (prefer physical microphone)</option>
            {microphones.map((device, index) => <option key={device.deviceId} value={device.deviceId}>{device.label || `Microphone ${index + 1}`}</option>)}
          </select>
        </label>
        <button type="button" aria-label="Refresh microphone inputs" onClick={() => void refreshMicrophones()} className="hud-btn mt-4 p-2 rounded"><RefreshCw className="w-4 h-4"/></button>
      </div>
      <p className="text-[9px] font-mono text-neutral-500">{microphoneMessage || "Device names appear after browser microphone permission is granted."}</p>
    </div>
    <div className="rounded-lg border border-[#FFC24B]/20 bg-[#12100C] p-4 space-y-3">
      <div className="flex items-center justify-between"><div className="flex items-center gap-2 text-xs text-neutral-200"><Key className="w-4 h-4 text-[#FFC24B]"/>Gemini BYOK</div><span className={`text-[9px] font-mono ${status?.configured?"text-emerald-400":"text-amber-300"}`}>{status?.configured?`CONNECTED (••••${status.lastFour})`:"KEY REQUIRED"}</span></div>
      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_auto_auto] gap-2"><div className="relative"><input aria-label="Gemini API key" type={showKey?"text":"password"} value={apiKey} onChange={(event)=>setApiKey(event.target.value)} autoComplete="new-password" placeholder={status?.configured?"Enter a new key to replace it":"Paste Gemini API key"} className="w-full bg-[#090807] border border-[#FFC24B]/25 rounded px-3 py-2 pr-9 text-xs font-mono text-neutral-100"/><button aria-label={showKey ? "Hide API key" : "Show API key"} onClick={()=>setShowKey(!showKey)} className="absolute right-2 top-2 text-neutral-500">{showKey?<EyeOff className="w-4 h-4"/>:<Eye className="w-4 h-4"/>}</button></div><button disabled={busy||!apiKey.trim()} onClick={()=>void connect()} className="hud-btn-primary px-3 py-2 rounded text-[10px] font-mono">CONNECT & TEST</button>{status?.configured&&<button onClick={()=>void remove()} className="hud-btn px-3 py-2 rounded text-[10px] font-mono text-red-300"><Trash2 className="inline w-3 h-3 mr-1"/>REMOVE</button>}</div>
      <div className="flex items-center justify-between gap-2"><p className="text-[9px] font-mono text-neutral-500">Stored only in MAX's AES-256-GCM encrypted server vault; never returned to the browser.</p><a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noreferrer" className="text-[9px] font-mono text-[#FFC24B] whitespace-nowrap">Google AI Studio ↗</a></div>
      {message&&<div className={`rounded border p-2 text-[10px] font-mono ${message.ok?"border-emerald-500/30 text-emerald-300":"border-red-500/30 text-red-300"}`}>{message.text}</div>}
    </div>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3"><label className="text-[10px] font-mono text-neutral-400">GEMINI VOICE<select value={voice} onChange={(event)=>updateVoice(event.target.value)} className="mt-1 w-full bg-[#090807] border border-[#FFC24B]/25 rounded px-3 py-2 text-xs text-neutral-100">{GEMINI_TTS_VOICES.map((item)=><option key={item} value={item}>{item}{item===DEFAULT_GEMINI_TTS_VOICE?" (recommended)":""}</option>)}</select></label><label className="text-[10px] font-mono text-neutral-400">EMERGENCY ACCESSIBILITY FALLBACK<select value={config.ttsEmergencyFallback} onChange={(event)=>onUpdateConfig({ttsEmergencyFallback:event.target.value as "browser"|"none"})} className="mt-1 w-full bg-[#090807] border border-[#FFC24B]/25 rounded px-3 py-2 text-xs text-neutral-100"><option value="none">Disabled (recommended)</option><option value="browser">OS / Web Speech</option></select></label></div>
    <label className="block text-[10px] font-mono text-neutral-400">VOLUME: {Math.round(config.ttsVolume*100)}%<input type="range" min="0" max="1" step="0.05" value={config.ttsVolume} onChange={(event)=>onUpdateConfig({ttsVolume:Number(event.target.value)})} className="mt-1 w-full accent-[#FFC24B]"/></label>
    <div className="flex flex-wrap gap-3 text-[10px] font-mono text-neutral-300"><label className="flex items-center gap-2"><input type="checkbox" checked={config.ttsAutoLanguageDetection} onChange={(event)=>onUpdateConfig({ttsAutoLanguageDetection:event.target.checked})}/>Auto language detection</label><label className="flex items-center gap-2"><input type="checkbox" checked={config.ttsRomanUrduOptimization} onChange={(event)=>onUpdateConfig({ttsRomanUrduOptimization:event.target.checked})}/>Roman Urdu → Urdu speech text</label></div>
    <div className="space-y-3 rounded-lg border border-[#FFC24B]/20 bg-[#12100C] p-4"><textarea dir="auto" aria-label="Voice test text" value={testText} onChange={(event)=>setTestText(event.target.value)} rows={3} className="w-full bg-[#090807] border border-[#FFC24B]/25 rounded p-3 text-xs text-neutral-100"/><div className="flex flex-wrap gap-2"><button disabled={busy||!status?.configured} onClick={()=>void runTest()} className="hud-btn-primary px-3 py-2 rounded text-[10px] font-mono"><Play className="inline w-3 h-3 mr-1"/>{busy?"STREAMING...":"PLAY TEST"}</button><button onClick={()=>{stopMaxSpeech();setBusy(false)}} className="hud-btn px-3 py-2 rounded text-[10px] font-mono"><Square className="inline w-3 h-3 mr-1"/>STOP</button></div><div aria-label="Voice test languages" className="flex flex-wrap gap-2 pt-2 border-t border-[#FFC24B]/15">{QUICK_TESTS.map((test)=><button key={test.language} disabled={busy} onClick={()=>{setTestText(test.text);setTestLanguage(test.language);void runTest(test.text,test.language)}} className="hud-btn px-2 py-1 rounded text-[9px] font-mono">{test.label}</button>)}</div>{lastResult&&<div className={`rounded border p-3 text-[10px] font-mono ${lastResult.ok?"border-emerald-500/30 text-emerald-300":"border-red-500/30 text-red-300"}`}><div className="flex items-center gap-2 font-bold"><Activity className="w-3 h-3"/>{lastResult.ok?"PLAYBACK COMPLETE":"PLAYBACK FAILED"}</div><pre className="mt-2 break-words whitespace-pre-wrap text-[9px] text-neutral-400">{JSON.stringify(lastResult.diagnostics||{provider:lastResult.engineUsed,error:lastResult.error},null,2)}</pre></div>}</div>
  </section>;
};
