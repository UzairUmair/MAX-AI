import { ModelEngineConfig, TtsLanguage, TtsProviderId } from "../types";
import { DEFAULT_GEMINI_TTS_VOICE, GEMINI_TTS_MODEL } from "../config/ttsDefaults";

export interface MaxSpeechDiagnostics {
  language: TtsLanguage; provider: string; model?: string; voiceId?: string;
  requestLatencyMs: number; playbackStartMs?: number; totalMs: number; fallbackUsed: boolean; error?: string;
}
export interface MaxSpeechResult {
  ok: boolean; engineUsed: string; voiceId?: string; modelId?: string; fallback?: boolean; error?: string; diagnostics?: MaxSpeechDiagnostics;
}
export interface MaxSpeechOptions {
  config?: ModelEngineConfig; language?: TtsLanguage; provider?: TtsProviderId; model?: string; voiceId?: string;
  style?: string; priority?: "interrupt" | "normal" | "background"; onPlaybackStart?: (engine: string) => void;
}
type QueueItem = { text: string; options: MaxSpeechOptions; resolve: (result: MaxSpeechResult) => void };

const SAMPLE_RATE = 24_000;
const START_BUFFER_SECONDS = 0.055;
let audioContext: AudioContext | null = null;
let activeSources = new Set<AudioBufferSourceNode>();
let activeGain: GainNode | null = null;
let currentController: AbortController | null = null;
let currentTask: Promise<MaxSpeechResult> | null = null;
export const isMaxSpeechBusy = () => currentTask !== null;
let activeText = "";
let playbackGeneration = 0;
let nextPlaybackTime = 0;
let currentUtterance: SpeechSynthesisUtterance | null = null;
let cancelBrowserPlayback: (() => void) | null = null;
const queue: QueueItem[] = [];

function notifySpeechState(): void { window.dispatchEvent(new Event("max-speech-state")); }
async function pauseWakeListener(): Promise<void> {
  try {
    await fetch("/api/wake-word/disarm", { method: "POST", signal: AbortSignal.timeout(1500) });
  } catch { /* The app also coordinates wake ownership; this must not hang TTS. */ }
}
function stopSources(): void {
  for (const source of activeSources) { try { source.stop(); } catch { /* ended */ } source.disconnect(); }
  activeSources.clear(); activeGain?.disconnect(); activeGain = null; nextPlaybackTime = 0;
}
async function getAudioContext(): Promise<AudioContext> {
  if (!audioContext || audioContext.state === "closed") audioContext = new AudioContext({ sampleRate: SAMPLE_RATE });
  if (audioContext.state === "suspended") await audioContext.resume();
  return audioContext;
}

/** Call from a click/tap handler so Chromium authorizes later hands-free audio. */
export function unlockMaxSpeech(): void {
  try {
    if (!audioContext || audioContext.state === "closed") audioContext = new AudioContext({ sampleRate: SAMPLE_RATE });
    if (audioContext.state === "suspended") void audioContext.resume().catch(() => undefined);
    // A silent one-sample source makes the user activation effective without
    // producing a tone or starting a second speech engine.
    const silent = audioContext.createBuffer(1, 1, SAMPLE_RATE);
    const source = audioContext.createBufferSource();
    const gain = audioContext.createGain(); gain.gain.value = 0;
    source.buffer = silent; source.connect(gain); gain.connect(audioContext.destination);
    source.onended = () => { source.disconnect(); gain.disconnect(); };
    source.start();
  } catch { /* Unsupported browsers surface the normal playback error later. */ }
}
function pcm16ToFloat32(bytes: Uint8Array): Float32Array {
  const samples = new Float32Array(Math.floor(bytes.byteLength / 2));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  for (let index = 0; index < samples.length; index += 1) samples[index] = view.getInt16(index * 2, true) / 32768;
  return samples;
}
async function schedulePcm(bytes: Uint8Array, generation: number, volume: number): Promise<void> {
  if (generation !== playbackGeneration) throw new DOMException("Interrupted", "AbortError");
  const context = await getAudioContext();
  if (generation !== playbackGeneration) throw new DOMException("Interrupted", "AbortError");
  if (!activeGain) { activeGain = context.createGain(); activeGain.gain.value = Math.max(0, Math.min(1, volume)); activeGain.connect(context.destination); }
  const samples = pcm16ToFloat32(bytes);
  if (!samples.length) return;
  const buffer = context.createBuffer(1, samples.length, SAMPLE_RATE); buffer.copyToChannel(samples, 0);
  const source = context.createBufferSource(); source.buffer = buffer; source.connect(activeGain); activeSources.add(source);
  source.onended = () => { activeSources.delete(source); source.disconnect(); };
  nextPlaybackTime = Math.max(nextPlaybackTime, context.currentTime + START_BUFFER_SECONDS);
  source.start(nextPlaybackTime); nextPlaybackTime += buffer.duration;
}
async function waitForAudio(generation: number): Promise<void> {
  let lastAudioTime = audioContext?.currentTime ?? 0;
  let lastProgress = performance.now();
  while (audioContext && generation === playbackGeneration && audioContext.currentTime + 0.015 < nextPlaybackTime) {
    if (audioContext.currentTime > lastAudioTime) {
      lastAudioTime = audioContext.currentTime;
      lastProgress = performance.now();
    } else if (performance.now() - lastProgress > 5000) {
      throw new Error("Audio playback stopped progressing. Please retry the microphone.");
    }
    await new Promise((resolve) => window.setTimeout(resolve, Math.min(80, Math.max(8, (nextPlaybackTime - audioContext!.currentTime) * 500))));
  }
}
async function browserFallback(text: string, generation: number, options: MaxSpeechOptions, reason: string): Promise<MaxSpeechResult> {
  if (generation !== playbackGeneration || options.config?.ttsEmergencyFallback !== "browser" || !("speechSynthesis" in window)) return { ok: false, engineUsed: "gemini", error: reason };
  const utterance = new SpeechSynthesisUtterance(text); currentUtterance = utterance;
  utterance.rate = Math.max(0.75, Math.min(1.5, options.config?.ttsSpeechSpeed || 1.08)); utterance.volume = Math.max(0, Math.min(1, options.config?.ttsVolume ?? 1));
  await new Promise<void>((resolve, reject) => {
    cancelBrowserPlayback = resolve;
    utterance.onend = () => resolve();
    utterance.onerror = (event) => event.error === "canceled" || event.error === "interrupted" ? resolve() : reject(new Error(event.error));
    utterance.onstart = () => options.onPlaybackStart?.("browser"); window.speechSynthesis.cancel(); window.speechSynthesis.speak(utterance);
  });
  if (currentUtterance === utterance) { currentUtterance = null; cancelBrowserPlayback = null; }
  if (generation !== playbackGeneration) return { ok: false, engineUsed: "browser", error: "Speech interrupted" };
  return { ok: true, engineUsed: "browser", fallback: true, error: reason };
}
async function executeSpeech(text: string, options: MaxSpeechOptions): Promise<MaxSpeechResult> {
  const generation = playbackGeneration; const startedAt = performance.now();
  const controller = new AbortController(); currentController = controller;
  let timeout: ReturnType<typeof setTimeout> | undefined;
  let timedOut = false;
  const armTimeout = () => { clearTimeout(timeout); timeout = setTimeout(() => { timedOut = true; controller.abort(); }, 20000); };
  let firstByteAt = 0; let playbackStarted = false;
  try {
    await pauseWakeListener();
    if (generation !== playbackGeneration) throw new DOMException("Interrupted", "AbortError");
    armTimeout();
    const response = await fetch("/api/tts/stream", {
      method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
      body: JSON.stringify({ displayText: text, language: options.language || "auto", voiceId: options.voiceId || options.config?.ttsEnglishVoiceId || DEFAULT_GEMINI_TTS_VOICE, style: options.style }),
    });
    if (!response.ok) { const body = await response.json().catch(() => ({})); throw new Error(body.error || `Gemini speech request failed (HTTP ${response.status}).`); }
    if (!response.body) throw new Error("Streaming audio is not supported by this browser.");
    const reader = response.body.getReader(); let leftover = new Uint8Array(0);
    while (generation === playbackGeneration) {
      const { value, done } = await reader.read(); if (done) break; if (!value?.length) continue;
      armTimeout();
      if (!firstByteAt) firstByteAt = performance.now();
      const merged = new Uint8Array(leftover.length + value.length); merged.set(leftover); merged.set(value, leftover.length);
      const evenLength = merged.length - (merged.length % 2); leftover = merged.slice(evenLength); if (!evenLength) continue;
      await schedulePcm(merged.slice(0, evenLength), generation, options.config?.ttsVolume ?? 1);
      if (!playbackStarted) { playbackStarted = true; options.onPlaybackStart?.("gemini"); }
    }
    if (generation !== playbackGeneration) throw new DOMException("Interrupted", "AbortError");
    clearTimeout(timeout);
    if (!playbackStarted) throw new Error("Speech provider returned no playable audio.");
    await waitForAudio(generation);
    if (generation !== playbackGeneration) throw new DOMException("Interrupted", "AbortError");
    return { ok: true, engineUsed: "gemini", voiceId: response.headers.get("X-Max-TTS-Voice") || DEFAULT_GEMINI_TTS_VOICE, modelId: GEMINI_TTS_MODEL, fallback: false,
      diagnostics: { language: (response.headers.get("X-Max-TTS-Language") as TtsLanguage) || options.language || "auto", provider: "gemini", model: GEMINI_TTS_MODEL,
        voiceId: response.headers.get("X-Max-TTS-Voice") || undefined, requestLatencyMs: firstByteAt ? firstByteAt - startedAt : performance.now() - startedAt,
        playbackStartMs: firstByteAt ? firstByteAt - startedAt + START_BUFFER_SECONDS * 1000 : undefined, totalMs: performance.now() - startedAt, fallbackUsed: false } };
  } catch (error: any) {
    if (generation !== playbackGeneration || (error?.name === "AbortError" && !timedOut)) return { ok: false, engineUsed: "gemini", error: "Speech interrupted" };
    const reason = timedOut ? "Speech provider stalled for 20 seconds." : error?.message || "Gemini TTS failed.";
    // A mid-stream failure must stop queued PCM before another engine speaks.
    stopSources();
    if (playbackStarted) return { ok: false, engineUsed: "gemini", error: `${reason} Partial audio stopped; it was not replayed by a second voice.` };
    try { return await browserFallback(text, generation, options, reason); }
    catch { return { ok: false, engineUsed: "browser", error: "Browser speech fallback also failed." }; }
  } finally {
    clearTimeout(timeout);
    if (generation === playbackGeneration) stopSources();
    if (currentController === controller) currentController = null;
    // App owns wake rearming, taking the current microphone/modal state into account.
  }
}
function drainQueue(): void {
  if (currentTask || !queue.length) return; const next = queue.shift()!; activeText = next.text; const task = executeSpeech(next.text, next.options); currentTask = task; notifySpeechState();
  void task.then(next.resolve).finally(() => { if (currentTask === task) { currentTask = null; activeText = ""; notifySpeechState(); drainQueue(); } });
}
export function stopMaxSpeech(): void {
  playbackGeneration += 1; currentController?.abort(); currentController = null; stopSources();
  cancelBrowserPlayback?.(); cancelBrowserPlayback = null;
  try { window.speechSynthesis?.cancel(); } catch { /* stopped */ } currentUtterance = null; currentTask = null; activeText = "";
  clearMaxSpeechQueue(); notifySpeechState();
}
export function pauseMaxSpeech(): void { void audioContext?.suspend(); window.speechSynthesis?.pause(); }
export function resumeMaxSpeech(): void { void audioContext?.resume(); window.speechSynthesis?.resume(); }
export function clearMaxSpeechQueue(): void { queue.splice(0).forEach((item) => item.resolve({ ok: false, engineUsed: "none", error: "Speech queue cleared." })); }
export function shouldUseBrowserSpeechFallback(generation: number, currentGeneration: number, error: unknown): boolean {
  return generation === currentGeneration && !/\b(interrupted|cancelled|canceled|abort)\b/i.test(String((error as any)?.message || error || ""));
}
export function speakAsMax(text: string, options: MaxSpeechOptions = {}): Promise<MaxSpeechResult> {
  unlockMaxSpeech();
  const cleanText = String(text || "").trim().slice(0, 12_000);
  if (!cleanText || options.config?.ttsEnabled === false) return Promise.resolve({ ok: false, engineUsed: "none", error: cleanText ? "Speech output is disabled." : "Nothing to speak." });
  if (currentTask && activeText === cleanText) return currentTask;
  if (options.priority === "background" && currentTask) return new Promise((resolve) => queue.push({ text: cleanText, options, resolve }));
  stopMaxSpeech(); activeText = cleanText; const task = executeSpeech(cleanText, options); currentTask = task;
  notifySpeechState();
  void task.finally(() => { if (currentTask === task) { currentTask = null; activeText = ""; notifySpeechState(); drainQueue(); } }); return task;
}
export function testMaxVoice(text: string, options: MaxSpeechOptions): Promise<MaxSpeechResult> { return speakAsMax(text, { ...options, priority: "interrupt" }); }
