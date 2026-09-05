import test from "node:test";
import assert from "node:assert/strict";
import React from "react";
import { create, act } from "react-test-renderer";
import { build } from "esbuild";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

// Mount the actual modal; substitute only browser/network/provider boundaries.
// No microphone, provider token, WhatsApp send, or real TTS is used by this test.
async function loadModal(harness: any) {
  (globalThis as any).__maxVoiceHarness = harness;
  const result = await build({ entryPoints: ["src/components/AudioVoiceModal.tsx"], bundle: true, platform: "node", format: "cjs", write: false, plugins: [{ name: "voice-test-boundaries", setup(b) {
    b.onResolve({ filter: /^(react|react\/jsx-runtime|react\/jsx-dev-runtime)$/ }, args => ({ path: require.resolve(args.path), external: true }));
    b.onResolve({ filter: /geminiService|maxSpeech|@elevenlabs\/react|whatsappCallState/ }, args => ({ path: args.path, namespace: "mock" }));
    b.onLoad({ filter: /.*/, namespace: "mock" }, args => ({ contents:
      args.path.includes("geminiService") ? "export const GeminiService=globalThis.__maxVoiceHarness.service;"
      : args.path.includes("maxSpeech") ? "export const speakAsMax=globalThis.__maxVoiceHarness.speak; export const stopMaxSpeech=()=>globalThis.__maxVoiceHarness.stopSpeech?.(); export const isMaxSpeechBusy=()=>!!globalThis.__maxVoiceHarness.speechBusy;"
      : args.path.includes("whatsappCallState") ? "export const isExternalCallBlocked=()=>globalThis.__maxVoiceHarness.callBlocked; export const prepareExternalCall=()=>{}; export const finishExternalCallRequest=async()=>{};"
      : "export const CommitStrategy={VAD:'vad'}; export function useScribe(options){globalThis.__maxVoiceHarness.scribeOptions=options;return globalThis.__maxVoiceHarness.scribe;}" }));
  } }] });
  const module = { exports: {} as any };
  new Function("require", "module", "exports", result.outputFiles[0].text)(require, module, module.exports);
  return module.exports.AudioVoiceModal;
}

test("real voice modal: final/onend race, three turns, TTS/tool resume, then exact dormancy", async t => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 0 });
  const originalNow = performance.now;
  const originalWindow = (globalThis as any).window, originalFetch = globalThis.fetch;
  Object.defineProperty(performance,"now",{configurable:true,value:()=>Date.now()});
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  const events = new EventTarget();
  const win: any = { setTimeout, clearTimeout, setInterval, clearInterval, addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events) };
  let recognizer: any, starts = 0, closed = 0, sends = 0, spoken = 0;
  class Recognition {
    onstart:any; onend:any; onerror:any; onresult:any;
    constructor(){recognizer=this;}
    start(){starts++;this.onstart?.();}
    stop(){this.onend?.();}
    abort(){this.onend?.();}
  }
  win.SpeechRecognition = Recognition; (globalThis as any).window=win;
  globalThis.fetch = async()=>new Response(JSON.stringify({turns:[]}),{status:200});
  const harness:any={callBlocked:false, service:{playTone(){},disarmWakeWord:async()=>{},sendChatMessage:async()=>{sends++;return{text:"Done",localCommand:true};},extractMemory:async()=>null},speak:async()=>{spoken++;return{ok:true};},scribe:{disconnect(){},mute(){},clearTranscripts(){},getConnection(){return null;}}};
  let root:any;
  t.after(async()=>{
    if(root)await act(async()=>root.unmount());
    globalThis.fetch=originalFetch;(globalThis as any).window=originalWindow;
    Object.defineProperty(performance,"now",{configurable:true,value:originalNow});
    delete (globalThis as any).__maxVoiceHarness;
  });
  const Modal=await loadModal(harness);
  await act(async()=>{root=create(React.createElement(Modal,{isOpen:true,onClose:()=>closed++,memories:[],modelConfig:{preferredLanguage:"english",activeEngine:"test",sttEngine:"browser",voiceIdleTimeoutSeconds:18},autoStartListening:true}));});
  await act(async()=>t.mock.timers.tick(80)); assert.equal(starts,1);
  for(let turn=0;turn<3;turn++){
    const before=starts;
    await act(async()=>{const result:any=[{transcript:turn ? "Status report" : "Hello MAX"}];result.isFinal=true;recognizer.onresult({results:[result]});recognizer.onend();});
    await act(async()=>t.mock.timers.tick(300));assert.equal(starts,before,"onend must not invalidate a pending final transcript");
    await act(async()=>t.mock.timers.tick(320));assert.equal(sends,turn+1);assert.equal(spoken,turn+1);
    await act(async()=>t.mock.timers.tick(180));assert.equal(starts,before+1,"listen again without another wake word");
  }
  await act(async()=>t.mock.timers.tick(17000));assert.equal(closed,0);
  await act(async()=>t.mock.timers.tick(1000));assert.equal(closed,1);
  const stoppedStarts=starts;
  await act(async()=>t.mock.timers.tick(60000));assert.equal(starts,stoppedStarts,"dormant session must not restart itself");
});

test("realtime capture stays connected across idle speech events and background TTS resumes once", async t => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 0 });
  const originalNow = performance.now;
  const originalWindow = (globalThis as any).window, originalFetch = globalThis.fetch;
  const originalDevices = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  Object.defineProperty(performance, "now", { configurable: true, value: () => Date.now() });
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  const events = new EventTarget();
  (globalThis as any).window = { setTimeout, clearTimeout, setInterval, clearInterval,
    addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events) };
  const device = { kind: "audioinput", deviceId: "realtek", label: "Realtek Microphone" };
  Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: {
    enumerateDevices: async () => [device], addEventListener() {}, removeEventListener() {},
    getUserMedia: async () => ({ getAudioTracks: () => [{ getSettings: () => ({ deviceId: "realtek" }) }], getTracks: () => [{ stop() {} }] }),
  } });
  globalThis.fetch = async () => new Response(JSON.stringify({ turns: [], token: "test-token", keyterms: [] }), { status: 200 });
  let connects = 0, disconnects = 0, closed = 0, resumes = 0;
  let connection: any = null;
  const harness: any = { callBlocked: false, speechBusy: false,
    service: { playTone() {}, disarmWakeWord: async () => {} },
    stopSpeech() { harness.speechBusy = false; events.dispatchEvent(new Event("max-speech-state")); },
    scribe: {
      isConnected: false, getConnection: () => connection,
      connect: async () => { connects++; connection = { _mediaStreamTrack: { enabled: true, readyState: "live" } }; harness.scribe.isConnected = true; harness.scribeOptions.onSessionStarted(); },
      disconnect() { disconnects++; connection = null; harness.scribe.isConnected = false; },
      clearTranscripts() {}, mute() { connection._mediaStreamTrack.enabled = false; },
      unmute() { resumes++; connection._mediaStreamTrack.enabled = true; },
    },
  };
  let root: any;
  t.after(async () => {
    if (root) await act(async () => root.unmount());
    globalThis.fetch = originalFetch; (globalThis as any).window = originalWindow;
    Object.defineProperty(performance, "now", { configurable: true, value: originalNow });
    if (originalDevices) Object.defineProperty(navigator, "mediaDevices", originalDevices);
    else delete (navigator as any).mediaDevices;
    delete (globalThis as any).__maxVoiceHarness;
  });
  const Modal = await loadModal(harness);
  await act(async () => { root = create(React.createElement(Modal, { isOpen: true, onClose: () => closed++, memories: [],
    modelConfig: { preferredLanguage: "english", activeEngine: "test", sttEngine: "gemini-whisper", voiceIdleTimeoutSeconds: 18 }, autoStartListening: true })); });
  await act(async () => t.mock.timers.tick(80));
  assert.equal(connects, 1);
  for (let i = 0; i < 12; i++) {
    await act(async () => { events.dispatchEvent(new Event("max-speech-state")); t.mock.timers.tick(500); });
  }
  assert.equal(resumes, 0, "already-idle notifications must not restart/unmute the mic");
  assert.equal(disconnects, 0, "silence must retain the original realtime socket");
  await act(async () => { harness.speechBusy = true; events.dispatchEvent(new Event("max-speech-state")); });
  assert.equal(connection._mediaStreamTrack.enabled, false);
  await act(async () => t.mock.timers.tick(1000));
  await act(async () => { harness.speechBusy = false; events.dispatchEvent(new Event("max-speech-state")); });
  await act(async () => t.mock.timers.tick(200));
  assert.equal(resumes, 1, "actual TTS completion resumes once");
  assert.equal(connects, 1);
  await act(async () => t.mock.timers.tick(18_000));
  assert.equal(closed, 1);
  assert.equal(disconnects, 1, "only dormancy releases the connection");
});

test("real voice modal: disconnected ElevenLabs mute cannot strand a turn in thinking", async t => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 0 });
  const originalNow = performance.now;
  const originalWindow = (globalThis as any).window, originalFetch = globalThis.fetch;
  Object.defineProperty(performance,"now",{configurable:true,value:()=>Date.now()});
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  const events = new EventTarget();
  const win: any = { setTimeout, clearTimeout, setInterval, clearInterval, addEventListener: events.addEventListener.bind(events), removeEventListener: events.removeEventListener.bind(events) };
  (globalThis as any).window = win;
  globalThis.fetch = async()=>new Response(JSON.stringify({turns:[]}),{status:200});
  let sends = 0, spoken = 0;
  const harness:any={
    callBlocked:false,
    service:{playTone(){},disarmWakeWord:async()=>{},sendChatMessage:async()=>{sends++;return{text:"Done",localCommand:true};},extractMemory:async()=>null},
    speak:async()=>{spoken++;return{ok:true};},
    scribe:{disconnect(){},mute(){throw new Error("Not connected to Scribe");},clearTranscripts(){},getConnection(){return {}; }},
  };
  let root:any;
  t.after(async()=>{
    if(root)await act(async()=>root.unmount());
    globalThis.fetch=originalFetch;(globalThis as any).window=originalWindow;
    Object.defineProperty(performance,"now",{configurable:true,value:originalNow});
    delete (globalThis as any).__maxVoiceHarness;
  });
  const Modal=await loadModal(harness);
  await act(async()=>{root=create(React.createElement(Modal,{isOpen:true,onClose:()=>{},memories:[],modelConfig:{preferredLanguage:"english",activeEngine:"test",sttEngine:"browser",voiceIdleTimeoutSeconds:18},initialPrompt:"Hello"}));});
  await act(async()=>t.mock.timers.tick(50));
  await act(async()=>Promise.resolve());
  assert.equal(sends,1,"AI request should still run when Scribe is disconnected");
  assert.equal(spoken,1,"completed response should still reach the single TTS owner");
  assert.doesNotMatch(JSON.stringify(root.toJSON()),/MAX AI generating response/);
});
