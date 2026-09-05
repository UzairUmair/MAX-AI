import React, { useState, useEffect, useRef } from "react";
import { Mic, MicOff, Volume2, Send, Sparkles, X, Activity, ShieldCheck, Database, Radio } from "lucide-react";
import { GeminiService } from "../services/geminiService";
import { formatChatFailureForUser } from "../services/chatErrors";
import { MemoryItem, ModelEngineConfig } from "../types";
import ReactMarkdown from "react-markdown";
import { romanizeUrduScript } from "../utils/romanUrdu";
import { batchCaptureDecision, canArmVoiceIdle, voiceIdleTimeoutSeconds, shouldSubmitSpeechRecognitionResult, VoicePhase, VoiceSessionCoordinator, VoiceIdleDeadline, fatalMicError, classifyMicFailure, micRecoveryDelayMs, realtimeFallbackCooldownMs, realtimeMicNeedsRecovery } from "../voice/voiceSession";
import { cleanVoiceTranscript, isStaleRealtimeCommit, preferCompleteVoiceTranscript } from "../voice/transcript";
import { speakAsMax, stopMaxSpeech, isMaxSpeechBusy } from "../services/maxSpeech";
import { CommitStrategy, useScribe } from "@elevenlabs/react";
import { parseWhatsAppCall } from "../voice/whatsappCallIntent";
import { isExternalCallBlocked, prepareExternalCall, finishExternalCallRequest } from "../services/whatsappCallState";
import { chooseMicrophoneDevice, getPreferredMicrophoneId, MICROPHONE_PREFERENCE_EVENT } from "../voice/microphoneDevices";

interface AudioVoiceModalProps {
  isOpen: boolean;
  onClose: () => void;
  memories: MemoryItem[];
  modelConfig: ModelEngineConfig;
  onNewMemoryCreated?: (memory: MemoryItem) => void;
  onMemoryDeleted?: (id: string) => void;
  onConfigUpdated?: (config: Partial<ModelEngineConfig>) => void;
  autoStartListening?: boolean;
  initialPrompt?: string | null;
  onInitialPromptConsumed?: () => void;
  serverSynced?: boolean;
  onFallbackStatusChange?: (active: boolean) => void;
  onVoiceTurnComplete?: (latencyMs: number, engine?: string) => void;
  debugEnabled?: boolean;
  onBeforeResumeListening?: () => Promise<void>;
  onAppAction?: (action: "open-command-center" | "close-command-center" | "contacts" | "history") => void;
}

export const AudioVoiceModal: React.FC<AudioVoiceModalProps> = ({
  isOpen,
  onClose,
  memories,
  modelConfig,
  onNewMemoryCreated,
  onMemoryDeleted,
  onConfigUpdated,
  autoStartListening = false,
  initialPrompt,
  onInitialPromptConsumed,
  serverSynced = false,
  onFallbackStatusChange,
  onVoiceTurnComplete,
  debugEnabled = false,
  onBeforeResumeListening,
  onAppAction,
}) => {
  const [inputText, setInputText] = useState("");
  const [messages, setMessages] = useState<{
    id: string;
    role: "user" | "assistant";
    content: string;
    timestamp: string;
    sources?: { title: string; uri: string }[];
    engine?: string;
    error?: boolean;
  }[]>([
    {
      id: "msg-0",
      role: "assistant",
      content: modelConfig.preferredLanguage === "roman-urdu"
        ? "Salam, main MAX hoon. Jab aap ready hon bol dein, main sun raha hoon."
        : "Hi, I’m MAX. I’m listening whenever you’re ready.",
      timestamp: "Just now",
    },
  ]);
  const [audioWaves, setAudioWaves] = useState<number[]>(Array(16).fill(8));
  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/history?offset=0", { signal: controller.signal }).then(async response => {
      if (!response.ok) throw new Error("Saved history unavailable");
      const data = await response.json();
      if (controller.signal.aborted) return;
      const restored = data.turns.slice(0, 15).reverse().flatMap((turn: any) => [
        { id: `${turn.id}-user`, role: "user" as const, content: turn.user, timestamp: new Date(turn.timestamp).toLocaleString() },
        { id: `${turn.id}-assistant`, role: "assistant" as const, content: turn.assistant, timestamp: new Date(turn.timestamp).toLocaleString(), engine: turn.model || turn.provider || "SAVED HISTORY", error: turn.status !== "completed" },
      ]);
      // Never overwrite a live turn that arrived before the archive loaded.
      setMessages(current => current.length === 1 && current[0].id === "msg-0" && restored.length ? restored : current);
    }).catch(() => { /* History screen reports storage errors; microphone remains available. */ });
    return () => controller.abort();
  }, []);
  const [voicePhase, setVoicePhase] = useState<VoicePhase>("idle");
  const [speechError, setSpeechError] = useState<string | null>(null);
  const [micTransportState, setMicTransportState] = useState<"idle" | "healthy" | "recovering" | "blocked">("idle");
  const [sttProviderState, setSttProviderState] = useState<"idle" | "ready" | "recovering" | "fallback">("idle");
  const [, setMicDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedMicId, setSelectedMicId] = useState(getPreferredMicrophoneId);
  const [historyWarning, setHistoryWarning] = useState<string | null>(null);
  const [fallbackActive, setFallbackActive] = useState(false);
  const [servingEngine, setServingEngine] = useState(() => typeof modelConfig.activeEngine === "string" ? modelConfig.activeEngine : modelConfig.activeEngine.model);
  const [servingTool, setServingTool] = useState<string | null>(null);

  useEffect(() => {
    const greeting = modelConfig.preferredLanguage === "roman-urdu"
      ? "Salam, main MAX hoon. Jab aap ready hon bol dein, main sun raha hoon."
      : "Hi, I’m MAX. I’m listening whenever you’re ready.";
    setMessages((current) => current.map((message) => message.id === "msg-0" ? { ...message, content: greeting } : message));
  }, [modelConfig.preferredLanguage]);
  useEffect(() => {
    if (!requestInFlightRef.current) {
      setServingEngine(typeof modelConfig.activeEngine === "string" ? modelConfig.activeEngine : modelConfig.activeEngine.model);
    }
  }, [modelConfig.activeEngine]);
  // The browser fallback should listen for spoken Urdu, then the display layer
  // transliterates its Arabic-script result into WhatsApp-style Roman Urdu.
  // Prefer Pakistani Urdu for Auto as well. The normalizer retains English app
  // names and converts any accidental Devanagari result to Roman Urdu.
  const recognitionLanguage = modelConfig.preferredLanguage === "english" ? "en-US" : "ur-PK";

  const recognitionRef = useRef<any>(null);
  const recognitionSessionRef = useRef<number | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const vadTimerRef = useRef<number | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const discardRecordingRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const autoSubmitTimerRef = useRef<number | null>(null);
  const startupRef = useRef<Promise<void> | null>(null);
  const restartRef = useRef<() => Promise<void>>(async () => undefined);
  const recoveryAttemptsRef = useRef(0);
  const intentionalBrowserStopRef = useRef(false);
  const sendMessageRef = useRef<(text?: string, visibleText?: string, sessionId?: number) => void>(() => undefined);
  const handsFreeModeRef = useRef(false);
  const isOpenRef = useRef(isOpen);
  const coordinatorRef = useRef(new VoiceSessionCoordinator());
  const requestInFlightRef = useRef(false);
  const activeRequestSessionRef = useRef<number | null>(null);
  const requestAbortRef = useRef<AbortController | null>(null);
  const sessionStartedAtRef = useRef(0);
  const activeRealtimeSessionRef = useRef<number | null>(null);
  const realtimeSubmittedRef = useRef(false);
  const realtimeUnavailableRef = useRef(false);
  const realtimeFallbackPendingRef = useRef(false);
  const realtimeRetryCountRef = useRef(0);
  const realtimeRetryAtRef = useRef(0);
  const handsFreeRestartTimerRef = useRef<number | null>(null);
  const realtimePartialRef = useRef("");
  const realtimeCommittedRef = useRef("");
  const realtimeSawPartialRef = useRef(false);
  const lastRealtimeSubmissionRef = useRef("");
  const realtimeCommitTimerRef = useRef<number | null>(null);
  const batchSttActiveRef = useRef(false);
  const realtimeConnectedAtRef = useRef(0);
  const browserAudioStartedRef = useRef(false);
  const browserMicWatchdogRef = useRef<number | null>(null);
  const selectedMicIdRef = useRef(selectedMicId);
  selectedMicIdRef.current = selectedMicId;
  const closeSessionRef = useRef<() => void>(() => undefined);
  const idleClockRef = useRef<VoiceIdleDeadline | null>(null);
  idleClockRef.current ??= new VoiceIdleDeadline(() => closeSessionRef.current());
  const [idleRemaining, setIdleRemaining] = useState<number | null>(null);
  const idleTimeoutRef = useRef(18);
  idleTimeoutRef.current = voiceIdleTimeoutSeconds(modelConfig.voiceIdleTimeoutSeconds);

  const clearCommandCenterIdleTimer = () => {
    idleClockRef.current?.clear();
  };

  const armCommandCenterIdleTimer = () => {
    if (!isOpenRef.current) return;
    idleClockRef.current?.update(coordinatorRef.current.snapshot().phase, requestInFlightRef.current, idleTimeoutRef.current * 1000);
  };

  const markCommandCenterActivity = () => { clearCommandCenterIdleTimer(); armCommandCenterIdleTimer(); };
  useEffect(() => {
    const timer = window.setInterval(() => setIdleRemaining(idleClockRef.current?.remainingSeconds() ?? null), 500);
    return () => window.clearInterval(timer);
  }, []);

  const realtimeScribe = useScribe({
    onSessionStarted: () => {
      if (!isOpenRef.current || !handsFreeModeRef.current || isExternalCallBlocked()) { realtimeScribe.disconnect(); return; }
      realtimeUnavailableRef.current = false;
      realtimeRetryAtRef.current = 0;
      // SESSION_STARTED only proves that the websocket is ready. The SDK
      // acquires getUserMedia asynchronously afterwards, so do not claim a
      // healthy microphone until its live MediaStreamTrack is observable.
      realtimeConnectedAtRef.current = Date.now();
      setMicTransportState("recovering");
      setSttProviderState("ready");
      const sessionId = activeRealtimeSessionRef.current;
      if (sessionId === null || !coordinatorRef.current.isCurrent(sessionId)) { realtimeScribe.disconnect(); return; }
      if (sessionId !== null) setPhaseForSession(sessionId, "listening");
      setSpeechError(null);
      // Silence is a valid listening state. Provider errors and the live-track
      // health check below own recovery; lack of transcript must never cycle
      // Windows microphone hardware on and off.
      GeminiService.playTone("beep");
    },
    onPartialTranscript: ({ text }) => {
      const sessionId = activeRealtimeSessionRef.current;
      if (sessionId === null || requestInFlightRef.current || realtimeSubmittedRef.current || !handsFreeModeRef.current || !coordinatorRef.current.isCurrent(sessionId) || !text.trim()) return;
      setPhaseForSession(sessionId, "speech-detected");
      const cleaned = cleanVoiceTranscript(text);
      realtimeSawPartialRef.current = true;
      realtimePartialRef.current = cleaned;
      setInputText(modelConfig.preferredLanguage !== "english" ? romanizeUrduScript(cleaned) : cleaned);
    },
    onCommittedTranscript: ({ text }) => {
      const sessionId = activeRealtimeSessionRef.current;
      if (sessionId === null || requestInFlightRef.current || realtimeSubmittedRef.current || !handsFreeModeRef.current || isExternalCallBlocked() || !coordinatorRef.current.isCurrent(sessionId)) return;
      const cleaned = preferCompleteVoiceTranscript(text, realtimePartialRef.current);
      const visible = modelConfig.preferredLanguage !== "english" ? romanizeUrduScript(cleaned) : cleaned;
      if (!visible.trim()) return;
      // A closing WebSocket can deliver its final committed event after the
      // next session has already become active. Never let that stale event
      // resend the previous command when no fresh partial speech was heard.
      if (isStaleRealtimeCommit(visible, lastRealtimeSubmissionRef.current, realtimeSawPartialRef.current)) {
        realtimeScribe.clearTranscripts();
        return;
      }
      realtimeCommittedRef.current = cleanVoiceTranscript(`${realtimeCommittedRef.current} ${visible}`);
      realtimeRetryCountRef.current = 0;
      realtimePartialRef.current = "";
      setInputText(realtimeCommittedRef.current);
      if (realtimeCommitTimerRef.current) window.clearTimeout(realtimeCommitTimerRef.current);

      // A one-word commit is often a fast Urdu fragment cut at a tiny pause.
      // Give it a short joining window; normal phrases submit almost instantly.
      const wordCount = realtimeCommittedRef.current.split(/\s+/).filter(Boolean).length;
      realtimeCommitTimerRef.current = window.setTimeout(() => {
        realtimeCommitTimerRef.current = null;
        if (realtimeSubmittedRef.current || !coordinatorRef.current.isCurrent(sessionId)) return;
        const completeTranscript = realtimeCommittedRef.current.trim();
        if (!completeTranscript) return;
        realtimeSubmittedRef.current = true;
        lastRealtimeSubmissionRef.current = cleanVoiceTranscript(completeTranscript);
        // Keep the realtime socket warm between turns. Muting prevents MAX's
        // own reply from feeding back into STT and avoids reconnect latency.
        muteRealtimeScribe();
        sendMessageRef.current(completeTranscript, completeTranscript, sessionId);
      }, wordCount <= 1 ? 280 : 100);
    },
    onError: (error) => {
      // A late event from the old realtime socket must never take ownership
      // away from an active batch capture/upload fallback.
      if (batchSttActiveRef.current) return;
      if (realtimeFallbackPendingRef.current || realtimeSubmittedRef.current) return;
      realtimeFallbackPendingRef.current = true;
      if (realtimeCommitTimerRef.current) window.clearTimeout(realtimeCommitTimerRef.current);
      realtimeCommitTimerRef.current = null;
      realtimeScribe.disconnect();
      const recoverable = classifyMicFailure(error) === "recoverable-transport";
      realtimeRetryCountRef.current += 1;
      realtimeUnavailableRef.current = true;
      realtimeRetryAtRef.current = Date.now() + realtimeFallbackCooldownMs(realtimeRetryCountRef.current);
      setSttProviderState(recoverable ? "fallback" : "recovering");
      if (!recoverable) setMicTransportState("blocked");
      setSpeechError(recoverable
        ? "Realtime link disconnect hua; stable recorder microphone use ho raha hai..."
        : `Realtime Scribe fallback: ${error instanceof Error ? error.message : "connection error"}`);
      window.setTimeout(() => {
        realtimeFallbackPendingRef.current = false;
        if (!handsFreeModeRef.current || !isOpenRef.current || requestInFlightRef.current || isExternalCallBlocked()) return;
        queueHandsFreeRestart(100);
      }, 150);
    },
    onDisconnect: () => {
      // Clean server-side socket closes do not emit onError. Without this
      // handler the HUD looked ready while no microphone stream existed.
      if (batchSttActiveRef.current || !handsFreeModeRef.current || !isOpenRef.current || requestInFlightRef.current || realtimeSubmittedRef.current) return;
      if (realtimeFallbackPendingRef.current || realtimeUnavailableRef.current) return;
      realtimeRetryCountRef.current += 1;
      realtimeUnavailableRef.current = true;
      realtimeRetryAtRef.current = Date.now() + realtimeFallbackCooldownMs(realtimeRetryCountRef.current);
      setSpeechError("Realtime link close hua; stable recorder microphone use ho raha hai...");
      setMicTransportState("recovering");
      setSttProviderState("fallback");
      queueHandsFreeRestart(100);
    },
  });
  const scribeRef = useRef(realtimeScribe);
  scribeRef.current = realtimeScribe;

  // ElevenLabs throws when mute() is called after its WebSocket has already
  // disconnected. Muting is best-effort: an STT disconnect must never block
  // the AI request or leave the HUD stranded in the "thinking" phase.
  function muteRealtimeScribe() {
    try {
      if (realtimeScribe.getConnection()) realtimeScribe.mute();
    } catch {
      try { realtimeScribe.disconnect(); } catch { /* already disconnected */ }
    }
  }

  const isRecording = voicePhase === "listening" || voicePhase === "speech-detected";
  const isTranscribing = voicePhase === "transcribing";
  const isLoading = voicePhase === "thinking";
  const speechPlaybackActive = voicePhase === "speaking";
  const micStatus = voicePhase === "initializing-mic"
    ? "preparing"
    : isRecording
      ? "listening"
      : isTranscribing
        ? "transcribing"
        : "idle";

  const setPhaseForSession = (sessionId: number, phase: VoicePhase): boolean => {
    const previousPhase = coordinatorRef.current.snapshot().phase;
    const snapshot = coordinatorRef.current.transition(sessionId, phase);
    if (!snapshot) return false;
    setVoicePhase(snapshot.phase);
    armCommandCenterIdleTimer();
    if (debugEnabled) console.info(`[MAX Voice][Session ${sessionId}] ${phase}: ${Math.round(performance.now() - sessionStartedAtRef.current)}ms`);
    return true;
  };

  const beginSession = (phase: VoicePhase = "initializing-mic"): number => {
    idleClockRef.current?.suspend();
    if (realtimeCommitTimerRef.current) window.clearTimeout(realtimeCommitTimerRef.current);
    realtimeCommitTimerRef.current = null;
    realtimePartialRef.current = "";
    realtimeCommittedRef.current = "";
    realtimeSawPartialRef.current = false;
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    requestInFlightRef.current = false;
    activeRequestSessionRef.current = null;
    const snapshot = coordinatorRef.current.begin(phase);
    sessionStartedAtRef.current = performance.now();
    setVoicePhase(snapshot.phase);
    armCommandCenterIdleTimer();
    if (debugEnabled) console.info(`[MAX Voice][Session ${snapshot.id}] ${phase}: 0ms`);
    return snapshot.id;
  };

  const cancelActiveSession = (updateUi = true) => {
    clearCommandCenterIdleTimer();
    intentionalBrowserStopRef.current = true;
    if (realtimeCommitTimerRef.current) window.clearTimeout(realtimeCommitTimerRef.current);
    realtimeCommitTimerRef.current = null;
    realtimePartialRef.current = "";
    realtimeCommittedRef.current = "";
    realtimeSawPartialRef.current = false;
    requestAbortRef.current?.abort();
    requestAbortRef.current = null;
    requestInFlightRef.current = false;
    activeRequestSessionRef.current = null;
    batchSttActiveRef.current = false;
    if (browserMicWatchdogRef.current) window.clearTimeout(browserMicWatchdogRef.current);
    browserMicWatchdogRef.current = null;
    browserAudioStartedRef.current = false;
    coordinatorRef.current.stop();
    if (updateUi) setVoicePhase("stopped");
  };

  useEffect(() => {
    isOpenRef.current = isOpen;
    if (isOpen) {
      // A transient failure from a previous HUD session must not permanently
      // force every later conversation onto a slower fallback.
      realtimeUnavailableRef.current = false;
      realtimeFallbackPendingRef.current = false;
      realtimeRetryCountRef.current = 0;
      realtimeRetryAtRef.current = 0;
      armCommandCenterIdleTimer();
    }
    if (!isOpen) {
      handsFreeModeRef.current = false;
      clearCommandCenterIdleTimer();
      if (handsFreeRestartTimerRef.current) window.clearTimeout(handsFreeRestartTimerRef.current);
      handsFreeRestartTimerRef.current = null;
      cancelActiveSession();
      discardRecordingRef.current = true;
      try { recognitionRef.current?.abort(); } catch { /* already stopped */ }
      if (mediaRecorderRef.current?.state === "recording") mediaRecorderRef.current.stop();
      else cleanupMicCapture();
      stopMaxSpeech();
      realtimeScribe.disconnect();
    }
  }, [isOpen]);

  const cleanupMicCapture = () => {
    if (vadTimerRef.current) window.clearInterval(vadTimerRef.current);
    vadTimerRef.current = null;
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
    void audioContextRef.current?.close().catch(() => undefined);
    audioContextRef.current = null;
    mediaRecorderRef.current = null;
  };

  const stopGeminiRecording = (discard = false) => {
    discardRecordingRef.current = discard;
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== "inactive") recorder.stop();
    else cleanupMicCapture();
  };

  const rememberMicrophone = (deviceId: string, devices: MediaDeviceInfo[]) => {
    selectedMicIdRef.current = deviceId;
    setSelectedMicId(deviceId);
    setMicDevices(devices);
  };

  useEffect(() => {
    const syncPreference = (event: Event) => {
      const deviceId = (event as CustomEvent<{ deviceId?: string }>).detail?.deviceId ?? getPreferredMicrophoneId();
      selectedMicIdRef.current = deviceId;
      setSelectedMicId(deviceId);
    };
    window.addEventListener(MICROPHONE_PREFERENCE_EVENT, syncPreference);
    return () => window.removeEventListener(MICROPHONE_PREFERENCE_EVENT, syncPreference);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    const preferred = getPreferredMicrophoneId();
    selectedMicIdRef.current = preferred;
    setSelectedMicId(preferred);
  }, [isOpen]);

  const resolveMicrophoneDevice = async (): Promise<string> => {
    const known = (await navigator.mediaDevices.enumerateDevices().catch(() => [] as MediaDeviceInfo[]))
      .filter(device => device.kind === "audioinput");
    if (selectedMicIdRef.current && known.some(device => device.deviceId === selectedMicIdRef.current)) {
      setMicDevices(known);
      return selectedMicIdRef.current;
    }
    // Labels are commonly hidden until permission is granted. Open a short
    // probe, then select a physical device if Windows defaulted to a virtual mic.
    const probe = await navigator.mediaDevices.getUserMedia({ audio: true });
    let currentId = "";
    let devices = known;
    try {
      currentId = probe.getAudioTracks()[0]?.getSettings().deviceId || "";
      devices = (await navigator.mediaDevices.enumerateDevices().catch(() => known))
        .filter(device => device.kind === "audioinput");
    } finally {
      probe.getTracks().forEach(track => track.stop());
    }
    const chosen = chooseMicrophoneDevice(devices, currentId);
    rememberMicrophone(chosen, devices);
    return chosen;
  };

  const microphoneConstraints = (deviceId: string): {
    deviceId?: { exact: string };
    echoCancellation: boolean;
    noiseSuppression: boolean;
    autoGainControl: boolean;
  } => ({
    ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  });

  const releaseForCallRef = useRef<() => void>(() => undefined);
  releaseForCallRef.current = () => {
    clearCommandCenterIdleTimer();
    intentionalBrowserStopRef.current = true;
    realtimeSubmittedRef.current = true;
    if (handsFreeRestartTimerRef.current) window.clearTimeout(handsFreeRestartTimerRef.current);
    if (autoSubmitTimerRef.current) window.clearTimeout(autoSubmitTimerRef.current);
    autoSubmitTimerRef.current = null;
    try { recognitionRef.current?.abort(); } catch { /* already stopped */ }
    realtimeScribe.disconnect();
    stopGeminiRecording(true);
    cleanupMicCapture();
    stopMaxSpeech();
    if (!requestInFlightRef.current) {
      handsFreeModeRef.current = false;
      requestAbortRef.current?.abort(); // Discard a batch-STT turn still uploading.
      requestAbortRef.current = null;
      const callSession = coordinatorRef.current.begin("external-call");
      setVoicePhase(callSession.phase);
    }
  };
  useEffect(() => {
    let wasBlocked = isExternalCallBlocked();
    const changed = () => {
      const blocked = isExternalCallBlocked();
      if (blocked) releaseForCallRef.current();
      else if (wasBlocked && !requestInFlightRef.current) closeSessionRef.current();
      wasBlocked = blocked;
    };
    window.addEventListener("max-call-state", changed);
    return () => window.removeEventListener("max-call-state", changed);
  }, []);

  closeSessionRef.current = () => {
    handsFreeModeRef.current = false;
    isOpenRef.current = false;
    cancelActiveSession();
    if (handsFreeRestartTimerRef.current) window.clearTimeout(handsFreeRestartTimerRef.current);
    if (autoSubmitTimerRef.current) window.clearTimeout(autoSubmitTimerRef.current);
    autoSubmitTimerRef.current = null;
    try { recognitionRef.current?.abort(); } catch { /* already stopped */ }
    realtimeScribe.disconnect();
    stopGeminiRecording(true);
    cleanupMicCapture();
    onClose(); // Only closes the voice session; never touches Baileys.
  };

  useEffect(() => {
    let speechWasBusy = isMaxSpeechBusy();
    const deviceChanged = () => {
      if (handsFreeModeRef.current && mediaStreamRef.current?.getTracks().some(t => t.readyState === "ended")) queueHandsFreeRestart(500);
    };
    const speechChanged = () => {
      const busy = isMaxSpeechBusy();
      const changed = busy !== speechWasBusy;
      speechWasBusy = busy;
      // stopMaxSpeech also emits while already idle. Starting capture calls it;
      // treating that notification as TTS completion recursively restarts capture.
      if (!changed) return;
      if (!isOpenRef.current || requestInFlightRef.current) return;
      if (busy) {
        realtimeSubmittedRef.current = true;
        muteRealtimeScribe();
        intentionalBrowserStopRef.current = true;
        try { recognitionRef.current?.abort(); } catch { /* already stopped */ }
        stopGeminiRecording(true);
        setPhaseForSession(coordinatorRef.current.currentId(), "speaking");
      } else {
        setPhaseForSession(coordinatorRef.current.currentId(), "idle");
        if (handsFreeModeRef.current) queueHandsFreeRestart();
      }
    };
    navigator.mediaDevices?.addEventListener("devicechange", deviceChanged);
    window.addEventListener("max-speech-state", speechChanged);
    return () => {
      navigator.mediaDevices?.removeEventListener("devicechange", deviceChanged);
      window.removeEventListener("max-speech-state", speechChanged);
    };
  }, []);

  const startRealtimeRecognition = async () => {
    if (batchSttActiveRef.current || requestInFlightRef.current || !isOpenRef.current || !handsFreeModeRef.current || isExternalCallBlocked()) return;
    const sessionId = beginSession("initializing-mic");
    activeRealtimeSessionRef.current = sessionId;
    realtimeSubmittedRef.current = false;
    realtimePartialRef.current = "";
    realtimeCommittedRef.current = "";
    try {
      stopMaxSpeech();
      setSpeechError(null);
      await GeminiService.disarmWakeWord().catch(() => undefined);
      const microphoneDeviceId = await resolveMicrophoneDevice();
      const warmConnection = realtimeScribe.getConnection() as any;
      if (warmConnection && scribeRef.current.isConnected) {
        try {
          realtimeScribe.clearTranscripts();
          realtimeScribe.unmute();
          realtimeUnavailableRef.current = false;
          realtimeRetryAtRef.current = 0;
          setMicTransportState("healthy");
          setSttProviderState("ready");
          setPhaseForSession(sessionId, "listening");
          GeminiService.playTone("beep");
          return;
        } catch {
          realtimeScribe.disconnect();
        }
      } else if (warmConnection) {
        realtimeScribe.disconnect();
      }
      const tokenController = new AbortController();
      // A stalled realtime handshake used to hold a complete voice turn for
      // 6.5 seconds before the working browser/recorder fallback began.
      // Fail over promptly; the circuit breaker prevents reconnect thrashing.
      const tokenTimeout = window.setTimeout(() => tokenController.abort(), 1_500);
      const contactKeytermsPromise = fetch("/api/stt/contact-keyterms", { signal: AbortSignal.timeout(1_500) })
        .then(response => response.ok ? response.json() : { keyterms: [] })
        .then(data => Array.isArray(data?.keyterms) ? data.keyterms.filter((term: unknown): term is string => typeof term === "string").slice(0, 60) : [])
        .catch(() => [] as string[]);
      const response = await fetch("/api/stt/elevenlabs/realtime-token", {
        method: "POST",
        signal: tokenController.signal,
      }).finally(() => window.clearTimeout(tokenTimeout));
      const data = await response.json().catch(() => ({}));
      const contactKeyterms = await contactKeytermsPromise;
      if (!coordinatorRef.current.isCurrent(sessionId) || !isOpenRef.current || !handsFreeModeRef.current) return;
      if (!response.ok || !data?.token) throw new Error(data?.error || "Realtime Scribe token unavailable");
      const connectPromise = realtimeScribe.connect({
        token: data.token,
        modelId: "scribe_v2_realtime",
        commitStrategy: CommitStrategy.VAD,
        // Natural Urdu contains very short pauses between clauses. The old
        // 450ms boundary clipped fast speech into isolated, English-like words.
        vadSilenceThresholdSecs: 0.58,
        vadThreshold: 0.2,
        minSpeechDurationMs: 160,
        minSilenceDurationMs: 280,
        languageCode: modelConfig.preferredLanguage === "english" ? "eng" : "urd",
        keyterms: [
          "MAX", "VS Code", "Chrome", "YouTube", "WhatsApp", "Spotify",
          "suno", "batao", "kya kar rahe ho", "khol do", "band karo",
          "abhi", "mujhe", "mera", "aap", "zara", "Roman Urdu",
          ...contactKeyterms,
        ].map(term => term.trim()).filter(term => term.length > 0 && term.length <= 20).slice(0, 50),
        // Preserve fast conversational words instead of letting the recognizer
        // remove what it assumes are Urdu disfluencies.
        noVerbatim: false,
        microphone: microphoneConstraints(microphoneDeviceId),
      });
      let connectTimeout: number | null = null;
      await Promise.race([
        connectPromise,
        new Promise<never>((_, reject) => {
          connectTimeout = window.setTimeout(() => reject(new Error("Realtime Scribe connection timed out")), 1_800);
        }),
      ]).finally(() => {
        if (connectTimeout !== null) window.clearTimeout(connectTimeout);
      });
      if (!coordinatorRef.current.isCurrent(sessionId) || !isOpenRef.current || !handsFreeModeRef.current) realtimeScribe.disconnect();
    } catch (error: any) {
      realtimeUnavailableRef.current = true;
      realtimeRetryCountRef.current += 1;
      realtimeRetryAtRef.current = Date.now() + realtimeFallbackCooldownMs(realtimeRetryCountRef.current);
      setSttProviderState("fallback");
      realtimeScribe.disconnect();
      throw error;
    }
  };

  const startPreferredRecognition = async () => {
    if (startupRef.current) return startupRef.current;
    if (batchSttActiveRef.current || !handsFreeModeRef.current || !isOpenRef.current || requestInFlightRef.current || isExternalCallBlocked()) return;
    const startup = (async () => {
    if (!realtimeUnavailableRef.current || Date.now() >= realtimeRetryAtRef.current) {
      realtimeUnavailableRef.current = false;
      try {
        await startRealtimeRecognition();
        return;
      } catch (error: any) {
        if (fatalMicError(error?.name)) { handsFreeModeRef.current = false; setPhaseForSession(coordinatorRef.current.currentId(), "error"); setSpeechError(`MIC ERROR: ${error.name}. Check microphone permission/device, then press the mic button.`); return; }
        setSttProviderState("fallback");
        // Chrome SpeechRecognition usually produces a final phrase faster than
        // uploading a recorded chunk. Its audio watchdog falls back to the
        // observable recorder if Chrome has not acquired real microphone audio.
        if (recognitionRef.current) {
          const fallbackSession = beginSession("initializing-mic");
          recognitionSessionRef.current = fallbackSession;
          intentionalBrowserStopRef.current = false;
          try {
            recognitionRef.current.lang = recognitionLanguage;
            recognitionRef.current.start();
            return;
          } catch { /* Recorder fallback below owns a busy recognizer. */ }
        }
        setSpeechError(`${error?.message || "Realtime Scribe unavailable"}; verified recorder fallback use ho rahi hai.`);
      }
    }
    if (handsFreeModeRef.current && isOpenRef.current) await startGeminiRecognition();
    })();
    startupRef.current = startup;
    try { await startup; } finally { if (startupRef.current === startup) startupRef.current = null; }
  };

  const startGeminiRecognition = async () => {
    if (!handsFreeModeRef.current || !isOpenRef.current || isExternalCallBlocked()) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setSpeechError("Server Urdu STT ke liye microphone recording available nahi. Chrome/Edge use karein.");
      return;
    }
    if (batchSttActiveRef.current || mediaRecorderRef.current?.state === "recording" || isTranscribing || requestInFlightRef.current) return;
    const sessionId = beginSession("initializing-mic");
    try {
      stopMaxSpeech();
      setSpeechError(null);
      // The native Windows wake listener can briefly retain the microphone
      // after the Voice HUD opens. Release it without blocking mic acquisition.
      await GeminiService.disarmWakeWord().catch(() => undefined);
      const microphoneDeviceId = await resolveMicrophoneDevice();
      const stream = mediaStreamRef.current?.getAudioTracks().some(t => t.readyState === "live" && (!microphoneDeviceId || t.getSettings().deviceId === microphoneDeviceId))
        ? mediaStreamRef.current
        : await navigator.mediaDevices.getUserMedia({ audio: microphoneConstraints(microphoneDeviceId) });
      if (!coordinatorRef.current.isCurrent(sessionId) || !isOpenRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      mediaStreamRef.current = stream;
      setMicTransportState("healthy");
      setSttProviderState(realtimeUnavailableRef.current ? "fallback" : "ready");
      stream.getAudioTracks().forEach(track => { track.onended = () => { if (handsFreeModeRef.current && isOpenRef.current) queueHandsFreeRestart(500); }; });
      const mimeType = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"]
        .find((candidate) => MediaRecorder.isTypeSupported(candidate));
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      discardRecordingRef.current = false;
      recorder.ondataavailable = (event) => {
        if (coordinatorRef.current.isCurrent(sessionId) && event.data.size > 0) audioChunksRef.current.push(event.data);
      };
      recorder.onstop = async () => {
        const discard = discardRecordingRef.current;
        const chunks = [...audioChunksRef.current];
        if (vadTimerRef.current) window.clearInterval(vadTimerRef.current);
        vadTimerRef.current = null;
        // Release the per-turn analyser, retain the healthy session device stream.
        void audioContextRef.current?.close().catch(() => undefined);
        audioContextRef.current = null;
        if (mediaRecorderRef.current === recorder) mediaRecorderRef.current = null;
        if (!coordinatorRef.current.isCurrent(sessionId)) { batchSttActiveRef.current = false; return; }
        if (requestInFlightRef.current || isMaxSpeechBusy()) { batchSttActiveRef.current = false; return; }
        if (discard || chunks.length === 0) {
          batchSttActiveRef.current = false;
          setPhaseForSession(sessionId, "idle");
          if (handsFreeModeRef.current && isOpenRef.current) queueHandsFreeRestart();
          return;
        }
        setPhaseForSession(sessionId, "transcribing");
        const controller = new AbortController();
        requestAbortRef.current = controller;
        try {
          const audio = new Blob(chunks, { type: recorder.mimeType || "audio/webm" });
          const result = await GeminiService.transcribeAudio(
            audio,
            modelConfig.preferredLanguage,
            controller.signal,
            sessionId,
            realtimeUnavailableRef.current,
          );
          if (!coordinatorRef.current.isCurrent(sessionId)) return;
          const cleanedTranscript = cleanVoiceTranscript(result.text);
          const visibleTranscript = modelConfig.preferredLanguage !== "english"
            ? romanizeUrduScript(cleanedTranscript)
            : cleanedTranscript;
          setInputText(visibleTranscript);
          if (!visibleTranscript.trim()) { setPhaseForSession(sessionId, "idle"); queueHandsFreeRestart(); return; }
          // Route the normalized Latin transcript too, so Urdu commands do not
          // reach the local app router as Devanagari/Hindi script.
          sendMessageRef.current(visibleTranscript, visibleTranscript, sessionId);
        } catch (error: any) {
          if (!coordinatorRef.current.isCurrent(sessionId) || controller.signal.aborted) return;
          setSpeechError(error?.message || "Urdu speech samajh nahi aayi. Dobara bolain.");
          setPhaseForSession(sessionId, "error");
          if (handsFreeModeRef.current) {
            queueHandsFreeRestart(500);
          } else {
            setPhaseForSession(sessionId, "idle");
          }
        } finally {
          batchSttActiveRef.current = false;
          if (requestAbortRef.current === controller) requestAbortRef.current = null;
        }
      };

      const context = new AudioContext();
      audioContextRef.current = context;
      if (context.state === "suspended") await context.resume().catch(() => undefined);
      const analyser = context.createAnalyser();
      analyser.fftSize = 512;
      context.createMediaStreamSource(stream).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const startedAt = Date.now();
      let heardSpeech = false;
      let lastSpeechAt = startedAt;
      let noiseFloor = 0.004;
      let calibrationSamples = 0;
      let voiceFrames = 0;
      vadTimerRef.current = window.setInterval(() => {
        analyser.getByteTimeDomainData(samples);
        let energy = 0;
        for (const sample of samples) {
          const normalized = (sample - 128) / 128;
          energy += normalized * normalized;
        }
        const rms = Math.sqrt(energy / samples.length);
        setAudioWaves(Array.from({ length: 16 }, (_, i) => Math.max(4, Math.min(100, Math.abs(samples[i * 16] - 128) * 3))));
        const now = Date.now();
        const elapsed = now - startedAt;
        // Never learn the user's first quiet syllable as room noise. Only
        // samples still close to the current floor may calibrate the floor.
        if (!heardSpeech && elapsed < 600 && rms < Math.max(0.018, noiseFloor * 2.5)) {
          noiseFloor = (noiseFloor * calibrationSamples + rms) / (calibrationSamples + 1);
          calibrationSamples += 1;
        }
        const speechThreshold = Math.max(0.007, noiseFloor * 1.7);
        voiceFrames = rms >= speechThreshold ? voiceFrames + 1 : 0;
        if (voiceFrames >= 2) {
          heardSpeech = true;
          lastSpeechAt = now;
          setPhaseForSession(sessionId, "speech-detected");
        }
        // A stricter sustaining threshold prevents fan/room noise from keeping
        // a cloud recording alive until the hard timeout.
        if (heardSpeech && rms >= speechThreshold * 1.12) lastSpeechAt = now;
        // Urdu syllables and natural pauses can be longer than English. The
        // conversation-level 18-second deadline owns normal silence; this
        // capture guard exists only as a last-resort leak boundary.
        const decision = batchCaptureDecision(heardSpeech, now - startedAt, now - lastSpeechAt);
        if (decision === "submit") stopGeminiRecording(false);
        else if (decision === "discard") stopGeminiRecording(true);
      }, 50);
      batchSttActiveRef.current = true;
      recorder.start(100);
      setPhaseForSession(sessionId, "listening");
      GeminiService.playTone("beep");
    } catch (error: any) {
      batchSttActiveRef.current = false;
      cleanupMicCapture();
      if (!coordinatorRef.current.isCurrent(sessionId)) return;
      const message = error?.name === "NotAllowedError"
        ? "Microphone permission denied hai. Chrome address bar ke mic icon se Allow karein."
        : error?.name === "NotReadableError"
          ? "Microphone kisi aur listener ke paas busy tha; Urdu browser fallback start kar raha hoon."
          : "Cloud microphone recorder start nahi hua; Urdu browser fallback start kar raha hoon.";
      setSpeechError(message);
      setPhaseForSession(sessionId, "error");
      if (fatalMicError(error?.name)) { handsFreeModeRef.current = false; setMicTransportState("blocked"); setSpeechError(error.name === "NotFoundError" ? "NO MICROPHONE FOUND. Connect an input device, then press the mic button." : message); return; }
      setMicTransportState("recovering");
      if (recognitionRef.current) {
        window.setTimeout(() => {
          if (!isOpenRef.current || !handsFreeModeRef.current || requestInFlightRef.current) return;
          const fallbackSession = beginSession("initializing-mic");
          recognitionSessionRef.current = fallbackSession;
          try { recognitionRef.current.lang = "ur-PK"; recognitionRef.current.start(); } catch { setPhaseForSession(fallbackSession, "idle"); }
        }, 350);
      } else {
        setPhaseForSession(sessionId, "idle");
      }
    }
  };

  const queueHandsFreeRestart = (delayMs = 180) => {
    if (handsFreeRestartTimerRef.current) window.clearTimeout(handsFreeRestartTimerRef.current);
    handsFreeRestartTimerRef.current = window.setTimeout(async () => {
      handsFreeRestartTimerRef.current = null;
      if (!handsFreeModeRef.current || !isOpenRef.current || requestInFlightRef.current || isExternalCallBlocked()) return;
      await restartRef.current();
    }, delayMs);
  };

  restartRef.current = async () => {
      if (batchSttActiveRef.current || !handsFreeModeRef.current || !isOpenRef.current || requestInFlightRef.current || isExternalCallBlocked()) return;
      recoveryAttemptsRef.current += 1;
      setMicTransportState("recovering");
      if (modelConfig.sttEngine === "gemini-whisper") {
        await startPreferredRecognition();
        // Never leave the HUD in a fake "ready" state. If neither realtime
        // nor batch capture actually started, keep rearming hands-free mode.
        if (!realtimeScribe.getConnection()
          && mediaRecorderRef.current?.state !== "recording"
          && handsFreeModeRef.current
          && isOpenRef.current
          && !requestInFlightRef.current) {
          queueHandsFreeRestart(micRecoveryDelayMs(recoveryAttemptsRef.current));
        }
        return;
      }
      if (!recognitionRef.current) return;
      intentionalBrowserStopRef.current = false;
      const nextSession = beginSession("initializing-mic");
      recognitionSessionRef.current = nextSession;
      try {
        recognitionRef.current.start();
      } catch {
        setPhaseForSession(nextSession, "idle");
        queueHandsFreeRestart(500);
      }
  };

  // Self-heal a warm realtime socket whose microphone track stayed muted or
  // ended after TTS/call hand-off. This prevents a green HEALTHY / READY HUD
  // from accepting no speech.
  useEffect(() => {
    if (!isOpen || modelConfig.sttEngine !== "gemini-whisper") return;
    const timer = window.setInterval(() => {
      if (!handsFreeModeRef.current || requestInFlightRef.current || isExternalCallBlocked()) return;
      // Batch recording owns the microphone while realtime is unavailable.
      // Reconnecting here would invalidate that recording's session every second.
      if (startupRef.current || mediaRecorderRef.current?.state === "recording" || isTranscribing) return;
      const phase = coordinatorRef.current.snapshot().phase;
      if (phase !== "listening" && phase !== "speech-detected") return;
      const connection = scribeRef.current.getConnection() as any;
      if (!connection) {
        setMicTransportState("recovering");
        // A known failed socket is cooling down. Route to the recorder; never
        // overwrite FALLBACK with a misleading RECONNECTING loop.
        setSttProviderState(realtimeUnavailableRef.current && Date.now() < realtimeRetryAtRef.current ? "fallback" : "recovering");
        queueHandsFreeRestart(100);
        return;
      }
      // The SDK reports SESSION_STARTED before its asynchronous getUserMedia
      // setup necessarily finishes. Allow a short acquisition grace period,
      // then require a real live track before displaying HEALTHY / READY.
      if (!connection._mediaStreamTrack && Date.now() - realtimeConnectedAtRef.current < 3_000) return;
      if (!realtimeMicNeedsRecovery(connection)) {
        recoveryAttemptsRef.current = 0;
        setMicTransportState("healthy");
        setSttProviderState("ready");
        setSpeechError(null);
        return;
      }
      try {
        realtimeScribe.unmute();
        if (!realtimeMicNeedsRecovery(connection)) {
          setMicTransportState("healthy");
          setSttProviderState("ready");
          setSpeechError(null);
          return;
        }
      } catch { /* reconnect below */ }
      realtimeUnavailableRef.current = true;
      realtimeRetryCountRef.current += 1;
      realtimeRetryAtRef.current = Date.now() + realtimeFallbackCooldownMs(realtimeRetryCountRef.current);
      realtimeScribe.disconnect();
      setMicTransportState("recovering");
      setSttProviderState("fallback");
      queueHandsFreeRestart(100);
    }, 1_000);
    return () => window.clearInterval(timer);
  }, [isOpen, modelConfig.sttEngine, isTranscribing]);

  useEffect(() => () => {
    handsFreeModeRef.current = false;
    isOpenRef.current = false;
    cancelActiveSession(false);
    discardRecordingRef.current = true;
    if (mediaRecorderRef.current?.state === "recording") mediaRecorderRef.current.stop();
    if (vadTimerRef.current) window.clearInterval(vadTimerRef.current);
    if (autoSubmitTimerRef.current) window.clearTimeout(autoSubmitTimerRef.current);
    if (realtimeCommitTimerRef.current) window.clearTimeout(realtimeCommitTimerRef.current);
    clearCommandCenterIdleTimer();
    if (handsFreeRestartTimerRef.current) window.clearTimeout(handsFreeRestartTimerRef.current);
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    void audioContextRef.current?.close().catch(() => undefined);
  }, []);

  // Auto scroll message feed
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  // Observe the SDK-owned track without acquiring a second microphone. Meter
  // disposal disconnects only the analyser and never stops the provider track.
  useEffect(() => {
    setAudioWaves(Array(16).fill(8));
    if (!isOpen || !isRecording || modelConfig.sttEngine !== "gemini-whisper"
      || typeof AudioContext === "undefined" || typeof MediaStream === "undefined") return;
    let context: AudioContext | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let analyser: AnalyserNode | null = null;
    let observedTrack: MediaStreamTrack | null = null;
    const samples = new Uint8Array(256);
    const release = () => {
      source?.disconnect(); analyser?.disconnect();
      void context?.close().catch(() => undefined);
      context = null; source = null; analyser = null; observedTrack = null;
    };
    const timer = window.setInterval(() => {
      const track = (scribeRef.current.getConnection() as any)?._mediaStreamTrack as MediaStreamTrack | undefined;
      if (!track || track.readyState !== "live" || !track.enabled) {
        if (observedTrack) { release(); setAudioWaves(Array(16).fill(8)); }
        return;
      }
      try {
        if (observedTrack !== track) {
          release(); context = new AudioContext();
          if (context.state === "suspended") void context.resume().catch(() => undefined);
          source = context.createMediaStreamSource(new MediaStream([track]));
          analyser = context.createAnalyser(); analyser.fftSize = 256;
          source.connect(analyser); observedTrack = track;
        }
        analyser!.getByteTimeDomainData(samples);
        setAudioWaves(Array.from({ length: 16 }, (_, index) => {
          let peak = 0;
          for (let offset = 0; offset < 16; offset++) peak = Math.max(peak, Math.abs(samples[index * 16 + offset] - 128));
          return Math.max(8, Math.min(100, peak * 5));
        }));
      } catch { release(); }
    }, 80);
    return () => { window.clearInterval(timer); release(); };
  }, [isOpen, isRecording, modelConfig.sttEngine]);

  // Initialize Web Speech Recognition
  useEffect(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (SpeechRecognition) {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = recognitionLanguage;

      recognition.onstart = () => {
        const sessionId = recognitionSessionRef.current;
        if (sessionId === null || !setPhaseForSession(sessionId, "listening")) {
          try { recognition.abort(); } catch { /* stale recognizer */ }
          return;
        }
        browserAudioStartedRef.current = false;
        setMicTransportState("recovering");
        if (browserMicWatchdogRef.current) window.clearTimeout(browserMicWatchdogRef.current);
        browserMicWatchdogRef.current = modelConfig.sttEngine === "gemini-whisper" ? window.setTimeout(() => {
          browserMicWatchdogRef.current = null;
          if (browserAudioStartedRef.current || recognitionSessionRef.current !== sessionId || !coordinatorRef.current.isCurrent(sessionId)) return;
          intentionalBrowserStopRef.current = true;
          try { recognition.abort(); } catch { /* already stopped */ }
          setSpeechError("Browser listener ne microphone audio start nahi ki; verified recorder se recover kar raha hoon...");
          setMicTransportState("recovering");
          setPhaseForSession(sessionId, "recovering");
          window.setTimeout(() => {
            intentionalBrowserStopRef.current = false;
            if (handsFreeModeRef.current && isOpenRef.current && !requestInFlightRef.current) void startGeminiRecognition();
          }, 100);
        }, 2_500) : null;
        GeminiService.playTone("beep");
      };

      recognition.onaudiostart = () => {
        browserAudioStartedRef.current = true;
        if (browserMicWatchdogRef.current) window.clearTimeout(browserMicWatchdogRef.current);
        browserMicWatchdogRef.current = null;
        setMicTransportState("healthy");
        setSttProviderState("fallback");
        setSpeechError(null);
      };

      recognition.onspeechstart = () => {
        const sessionId = recognitionSessionRef.current;
        if (sessionId !== null) setPhaseForSession(sessionId, "speech-detected");
      };

      recognition.onresult = (event: any) => {
        const sessionId = recognitionSessionRef.current;
        if (sessionId === null || intentionalBrowserStopRef.current || requestInFlightRef.current || !coordinatorRef.current.isCurrent(sessionId)) return;
        recoveryAttemptsRef.current = 0;
        browserAudioStartedRef.current = true;
        setMicTransportState("healthy");
        let transcript = "";
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        const cleanedTranscript = cleanVoiceTranscript(transcript);
        const visibleTranscript = modelConfig.preferredLanguage !== "english" ? romanizeUrduScript(cleanedTranscript) : cleanedTranscript;
        setInputText(visibleTranscript);
        if (autoSubmitTimerRef.current) window.clearTimeout(autoSubmitTimerRef.current);
        autoSubmitTimerRef.current = null;
        const lastResult = event.results[event.results.length - 1];
        if (shouldSubmitSpeechRecognitionResult(Boolean(lastResult?.isFinal), cleanedTranscript)) {
          // Chrome can mark a fragment final during a natural Urdu pause. Keep
          // a compact joining window so the rest of a fast sentence is retained.
          autoSubmitTimerRef.current = window.setTimeout(() => {
            autoSubmitTimerRef.current = null;
            if (!coordinatorRef.current.isCurrent(sessionId)) return;
            intentionalBrowserStopRef.current = true;
            recognition.stop();
            sendMessageRef.current(visibleTranscript, visibleTranscript, sessionId);
          }, 300);
        } else if (cleanedTranscript) {
          // Keep showing interim text, but never turn it into an AI request.
          setPhaseForSession(sessionId, "speech-detected");
        }
      };

      recognition.onerror = (err: any) => {
        const sessionId = recognitionSessionRef.current;
        if (sessionId === null || intentionalBrowserStopRef.current || !coordinatorRef.current.isCurrent(sessionId)) return;
        if (err.error === "language-not-supported") {
          recognition.lang = "en-US";
          setSpeechError("Pakistan Roman Urdu recognition unavailable; multilingual English recognition use ho rahi hai.");
          setPhaseForSession(sessionId, "error");
          queueHandsFreeRestart(500);
          return;
        }
        if (err.error === "no-speech" || err.error === "aborted") {
          setSpeechError(null);
          setPhaseForSession(sessionId, "idle");
          // onend is the single restart owner for ordinary silent stops.
          return;
        }
        console.warn("Speech recognition error:", err);
        setSpeechError(err.error === "not-allowed" ? "Microphone access denied." : `Speech recognition error: ${err.error}`);
        setPhaseForSession(sessionId, "error");
        if (fatalMicError(err.error)) { handsFreeModeRef.current = false; setMicTransportState("blocked"); }
        else if (handsFreeModeRef.current && isOpenRef.current) queueHandsFreeRestart(500);
      };

      recognition.onend = () => {
        if (browserMicWatchdogRef.current) window.clearTimeout(browserMicWatchdogRef.current);
        browserMicWatchdogRef.current = null;
        // Final text has a joining timer. Starting a new session here would
        // invalidate that text before its 620ms submission callback ran.
        if (intentionalBrowserStopRef.current || autoSubmitTimerRef.current !== null) return;
        const sessionId = recognitionSessionRef.current;
        if (sessionId !== null && coordinatorRef.current.isCurrent(sessionId) && !requestInFlightRef.current) {
          setPhaseForSession(sessionId, "idle");
          if (handsFreeModeRef.current && isOpenRef.current) queueHandsFreeRestart(250);
        }
      };

      recognitionRef.current = recognition;
    }
    return () => {
      if (autoSubmitTimerRef.current) window.clearTimeout(autoSubmitTimerRef.current);
      const old = recognitionRef.current;
      if (old) { old.onend = null; old.onerror = null; old.onresult = null; old.onstart = null; old.onaudiostart = null; old.onspeechstart = null; }
      try { recognitionRef.current?.abort(); } catch { /* already stopped */ }
      recognitionRef.current = null;
      recognitionSessionRef.current = null;
    };
  }, [recognitionLanguage, modelConfig.sttEngine]);

  const handleToggleVoice = () => {
    if (isExternalCallBlocked()) {
      handsFreeModeRef.current = false;
      const sessionId = coordinatorRef.current.currentId();
      if (!setPhaseForSession(sessionId, "external-call")) setVoicePhase("external-call");
      setSpeechError("MAX mic paused for WhatsApp call privacy. Finish the call, then confirm ‘Call has ended’ in Comms.");
      return;
    }
    recoveryAttemptsRef.current = 0;
    intentionalBrowserStopRef.current = false;
    markCommandCenterActivity();
    if (isTranscribing) {
      requestAbortRef.current?.abort();
      requestAbortRef.current = null;
      batchSttActiveRef.current = false;
      setPhaseForSession(coordinatorRef.current.currentId(), "idle");
      setMicTransportState("recovering");
      handsFreeModeRef.current = true;
      queueHandsFreeRestart(100);
      return;
    }
    if (requestInFlightRef.current && voicePhase === "speaking") {
      stopMaxSpeech();
      requestAbortRef.current?.abort();
      requestAbortRef.current = null;
      requestInFlightRef.current = false;
      activeRequestSessionRef.current = null;
      handsFreeModeRef.current = true;
      setVoicePhase("idle");
      if (modelConfig.sttEngine === "gemini-whisper") void startPreferredRecognition();
      else if (recognitionRef.current) {
        const sessionId = beginSession("initializing-mic");
        recognitionSessionRef.current = sessionId;
        try { recognitionRef.current.start(); } catch { setPhaseForSession(sessionId, "error"); }
      }
      return;
    }
    if (isRecording) {
      intentionalBrowserStopRef.current = true;
      handsFreeModeRef.current = false;
      if (handsFreeRestartTimerRef.current) window.clearTimeout(handsFreeRestartTimerRef.current);
      handsFreeRestartTimerRef.current = null;
      if (modelConfig.sttEngine === "gemini-whisper") {
        if (realtimeScribe.getConnection()) {
          realtimeScribe.disconnect();
          cancelActiveSession();
        } else { stopGeminiRecording(true); cleanupMicCapture(); }
      }
      else recognitionRef.current?.stop();
    } else {
      if (requestInFlightRef.current) return;
      if (modelConfig.sttEngine === "gemini-whisper") {
        handsFreeModeRef.current = true;
        void startPreferredRecognition();
        return;
      }
      if (!recognitionRef.current) {
        setSpeechError("Speech recognition is unavailable. Use Chrome or Edge, or type your directive.");
        return;
      }
      try {
        handsFreeModeRef.current = true;
        stopMaxSpeech();
        const sessionId = beginSession("initializing-mic");
        recognitionSessionRef.current = sessionId;
        recognitionRef.current?.start();
      } catch (e) {
        const sessionId = recognitionSessionRef.current;
        if (sessionId !== null) setPhaseForSession(sessionId, "error");
        setSpeechError("Microphone pehle se busy hai. Ek second baad dobara try karein.");
      }
    }
  };

  const handleSendMessage = async (textToSend?: string, visibleTextOverride?: string, suppliedSessionId?: number) => {
    const rawText = (textToSend || inputText).trim();
    const visibleText = visibleTextOverride?.trim() || (modelConfig.preferredLanguage !== "english" ? romanizeUrduScript(rawText) : rawText);
    if (!rawText || requestInFlightRef.current) return;
    clearCommandCenterIdleTimer();
    const sessionId = suppliedSessionId ?? beginSession("thinking");
    if (!coordinatorRef.current.isCurrent(sessionId)) return;
    if (!coordinatorRef.current.claimTranscript(sessionId, rawText)) return;
    requestInFlightRef.current = true;
    recoveryAttemptsRef.current = 0;
    activeRequestSessionRef.current = sessionId;
    const requestController = new AbortController();
    requestAbortRef.current = requestController;
    setPhaseForSession(sessionId, "thinking");
    const calling = !!parseWhatsAppCall(rawText);
    if (calling) { prepareExternalCall(); releaseForCallRef.current(); }
    setFallbackActive(false);
    const turnStartedAt = Date.now();
    if (autoSubmitTimerRef.current) window.clearTimeout(autoSubmitTimerRef.current);
    autoSubmitTimerRef.current = null;
    intentionalBrowserStopRef.current = true;
    muteRealtimeScribe();
    if (mediaRecorderRef.current?.state === "recording") stopGeminiRecording(true);
    try { recognitionRef.current?.stop(); } catch { /* already stopped */ }

    GeminiService.playTone("transmit");
    const userMsg = {
      id: `usr-${Date.now()}`,
      role: "user" as const,
      content: visibleText,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputText("");

    try {
      const chatHistory = messages.map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const res = await GeminiService.sendChatMessage({
        requestId: `voice-${sessionId}-${turnStartedAt}`,
        message: rawText,
        history: chatHistory,
        memories,
        modelOverride: modelConfig.activeEngine,
        // Grounding is valuable for an explicit web request, but enabling it
        // on every spoken greeting adds an avoidable provider round trip.
        useSearchGrounding: false,
        useMapsGrounding: false,
        reasoningLevel: modelConfig.reasoningLevel,
        personaMode: modelConfig.personaMode,
        customSystemPrompt: modelConfig.customSystemPrompt,
        preferredLanguage: modelConfig.preferredLanguage,
        responseMode: "voice",
      }, requestController.signal);
      if (!coordinatorRef.current.isCurrent(sessionId)) return;
      setFallbackActive(Boolean(res.simulated));
      setHistoryWarning(res.historyWarning || null);
      setServingEngine(res.mode === "AI_UNAVAILABLE" ? "AI UNAVAILABLE" : res.localCommand ? "LOCAL COMMAND" : (res.actualModel || res.modelUsed || res.providerUsed || "AI UNAVAILABLE"));
      setServingTool(res.toolUsed || null);
      onFallbackStatusChange?.(Boolean(res.simulated));
      if (res.configPatch) onConfigUpdated?.(res.configPatch);
      if (res.memoryAdded) onNewMemoryCreated?.(res.memoryAdded);
      if (res.memoryDeletedId) onMemoryDeleted?.(res.memoryDeletedId);

      const assistantMsg = {
        id: `ast-${Date.now()}`,
        role: "assistant" as const,
        content: res.text,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
        sources: (res.sources || []).filter((source) => /^https?:\/\//i.test(source.uri || "")).slice(0, 6),
        engine: res.localCommand ? "LOCAL COMMAND" : (res.actualModel || res.modelUsed || res.providerUsed || "MAX AI"),
      };

      setMessages((prev) => [...prev, assistantMsg]);
      if (calling) {
        await finishExternalCallRequest();
      }
      // An incoming/other-tab call can also arrive while an AI/tool request is
      // in flight. Its result stays visible but must not speak into the call.
      if (isExternalCallBlocked()) { handsFreeModeRef.current = false; setPhaseForSession(sessionId, "external-call"); return; }
      if (res.appAction) {
        onAppAction?.(res.appAction);
        if (res.appAction !== "open-command-center") return;
      }

      // Play audio response
      setPhaseForSession(sessionId, "speaking");
      const playback = await speakAsMax(res.text, {
          config: modelConfig,
          language: modelConfig.preferredLanguage === "roman-urdu" ? "roman-urdu" : modelConfig.preferredLanguage,
          priority: "interrupt",
          onPlaybackStart: (engineUsed) => onVoiceTurnComplete?.(Date.now() - turnStartedAt, engineUsed),
        }).catch((error: any) => ({ ok: false, error: error?.message || "Voice playback failed" }));
      if (!coordinatorRef.current.isCurrent(sessionId)) return;
      if (!playback.ok) setSpeechError(playback.error || "Voice playback failed.");
      await onBeforeResumeListening?.();
      if (!coordinatorRef.current.isCurrent(sessionId)) return;
      setPhaseForSession(sessionId, playback.ok ? "idle" : "error");

      // Background extract candidate permanent memory
      if (!res.localCommand && !res.memoryAdded) GeminiService.extractMemory(rawText, res.text).then((extracted) => {
        if (extracted && onNewMemoryCreated) {
          const newMem: MemoryItem = {
            id: `mem-${Date.now()}`,
            sourceId: extracted.sourceId || `MEM-${Math.floor(Math.random() * 9000 + 1000)}`,
            tag: extracted.tag || "USER_CHAT",
            category: extracted.category || "User Preferences",
            timestamp: new Date().toISOString().replace("T", " ").substring(0, 19),
            content: extracted.content || visibleText,
            importance: extracted.importance || "HIGH",
            syncedToCloud: true,
          };
          onNewMemoryCreated(newMem);
        }
      }).catch(() => { /* Background memory extraction must not reject the voice turn. */ });
    } catch (e: any) {
      if (!coordinatorRef.current.isCurrent(sessionId) || requestController.signal.aborted) return;
      setPhaseForSession(sessionId, "error");
      const visibleError = formatChatFailureForUser(e);
      setServingEngine("PROVIDER ERROR");
      setServingTool(null);
      setFallbackActive(true);
      onFallbackStatusChange?.(true);
      setSpeechError(visibleError);
      // Complete failed turns visibly. The old transient microphone error was
      // cleared during hands-free restart, making MAX appear to ignore users.
      setMessages((prev) => [...prev, {
        id: `err-${Date.now()}`,
        role: "assistant" as const,
        content: visibleError,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
        engine: "PROVIDER ERROR",
        error: true,
      }]);
    } finally {
      if (calling) await finishExternalCallRequest();
      if (requestAbortRef.current === requestController) requestAbortRef.current = null;
      if (activeRequestSessionRef.current === sessionId) {
        activeRequestSessionRef.current = null;
        requestInFlightRef.current = false;
        armCommandCenterIdleTimer();
        // Rearm only after the owning request is complete. A stale cancelled
        // turn must never stop or restart the newer microphone session.
        if (handsFreeModeRef.current && isOpenRef.current && !isExternalCallBlocked()) queueHandsFreeRestart();
      }
    }
  };

  sendMessageRef.current = (text?: string, visibleText?: string, sessionId?: number) => {
    void handleSendMessage(text, visibleText, sessionId);
  };

  useEffect(() => {
    if (!isOpen || !autoStartListening) return;
    handsFreeModeRef.current = true;
    if (isExternalCallBlocked()) {
      handsFreeModeRef.current = false;
      setVoicePhase("external-call");
      setSpeechError("MAX mic paused for WhatsApp call privacy. Finish the call, then confirm ‘Call has ended’ in Comms.");
      return;
    }
    const timer = window.setTimeout(() => handleToggleVoice(), 80);
    return () => window.clearTimeout(timer);
  }, [isOpen, autoStartListening]);

  useEffect(() => {
    if (!isOpen || !initialPrompt) return;
    const prompt = initialPrompt;
    onInitialPromptConsumed?.();
    const timer = window.setTimeout(() => handleSendMessage(prompt), 50);
    return () => window.clearTimeout(timer);
  }, [isOpen, initialPrompt]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
      <div
        onPointerDown={markCommandCenterActivity}
        className="hud-panel relative w-full max-w-2xl max-h-[85vh] rounded-lg flex flex-col overflow-hidden border border-[#FFC24B]/30 shadow-[0_0_50px_rgba(255,194,75,0.15)] animate-in fade-in zoom-in duration-200"
      >
        {/* Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[#FFC24B]/20 bg-[#0B0A08]/90">
          <div className="flex min-w-0 items-center gap-3">
            <div className="w-8 h-8 rounded border border-[#FFC24B]/40 flex items-center justify-center bg-[#FFC24B]/10 text-[#FFC24B]">
              <Radio className="w-4 h-4 animate-pulse" />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-display font-bold text-sm tracking-wider text-[#FFC24B]">MAX LIVE VOICE LINK</span>
                <span className="text-[10px] font-mono bg-[#FFC24B]/10 text-[#FFC24B] px-1.5 py-0.5 rounded border border-[#FFC24B]/20">
                  {servingEngine}
                </span>
                {servingTool && <span className="text-[9px] font-mono text-blue-300">TOOL: {servingTool.toUpperCase()}</span>}
              </div>
              <p className="text-[11px] font-mono text-neutral-400">ENC: 256-GCM // INTERRUPTIBLE AUTO-TURN VOICE</p>
            </div>
          </div>

          <button
            onClick={() => {
              GeminiService.playTone("beep");
              clearCommandCenterIdleTimer();
              handsFreeModeRef.current = false;
              if (autoSubmitTimerRef.current) window.clearTimeout(autoSubmitTimerRef.current);
              try { recognitionRef.current?.abort(); } catch { /* already stopped */ }
              stopGeminiRecording(true);
              stopMaxSpeech();
              cancelActiveSession();
              onClose();
            }}
            className="p-1.5 rounded hover:bg-[#FFC24B]/10 text-neutral-400 hover:text-[#FFC24B] transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Real-time Equalizer Waveform */}
        <div className="bg-[#070707] px-5 py-3 border-b border-[#FFC24B]/15 flex flex-wrap items-center justify-between gap-4">
          <div role="img" aria-label={isRecording ? "Microphone input level" : "Microphone paused"} className="flex shrink-0 items-center gap-1 h-8 w-36">
            {audioWaves.map((height, i) => (
              <div
                key={i}
                style={{ height: `${height}%` }}
                className={`w-1.5 shrink-0 rounded-full transition-all duration-75 ${
                  isRecording
                    ? "bg-red-500 shadow-[0_0_8px_rgba(239,68,68,0.5)]"
                    : speechPlaybackActive
                    ? "bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.5)]"
                    : "bg-[#FFC24B]/60"
                }`}
              />
            ))}
          </div>

          <div className="flex flex-1 min-w-0 flex-wrap items-center gap-x-4 gap-y-2 text-xs font-mono">
            <div className="flex items-center gap-1.5 text-neutral-400">
              <Database className="w-3.5 h-3.5 text-[#FFC24B]" />
              <span>Memories: <strong className="text-[#FFC24B]">{memories.length}</strong></span>
            </div>
            <div className={`flex items-center gap-1.5 ${serverSynced ? "text-emerald-400" : "text-amber-400"}`}>
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>{serverSynced ? "SYNCED TO SERVER" : "LOCAL ONLY"}</span>
            </div>
            <div className="text-[10px] font-mono text-neutral-400">
              STT: {modelConfig.sttEngine === "gemini-whisper"
                ? modelConfig.preferredLanguage === "roman-urdu" ? "LIVE URDU / LATIN" : "CLOUD MULTILINGUAL"
                : modelConfig.preferredLanguage === "roman-urdu" ? "URDU / LATIN (BROWSER)" : "ENGLISH (US)"}
            </div>
            <div className="text-[10px] font-mono text-emerald-400">{voicePhase.toUpperCase()} · {idleRemaining === null ? "TIMEOUT PAUSED" : `DORMANT IN ${idleRemaining}S`}</div>
          </div>
        </div>

        {historyWarning && <div role="alert" className="border-b border-amber-500/30 bg-amber-950/30 px-5 py-2 text-xs text-amber-300">{historyWarning}</div>}
        {isTranscribing && (
          <div className="border-b border-blue-500/30 bg-blue-950/30 px-5 py-2 text-[11px] font-mono text-blue-300">
            Speech samajh raha hoon...
          </div>
        )}

        {(fallbackActive || speechError) && (
          <div className="border-b border-amber-500/30 bg-amber-950/40 px-5 py-2 text-[11px] font-mono text-amber-300">
            {fallbackActive ? "⚠ AI providers temporarily unavailable; local MAX commands remain available." : speechError}
          </div>
        )}

        {/* Message Dialogue Feed */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4 max-h-[380px] bg-[#0A0907]/60">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === "user" ? "items-end" : "items-start"}`}
            >
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[10px] font-mono text-neutral-400">
                  {m.role === "user" ? "COMMANDER" : (m.engine || (servingEngine ? String(servingEngine).toUpperCase() : "MAX AI"))}
                </span>
                <span className="text-[10px] font-mono text-neutral-500">{m.timestamp}</span>
              </div>

              <div
                className={`max-w-[85%] rounded-lg p-3 text-sm leading-relaxed ${
                  m.role === "user"
                    ? "bg-[#FFC24B]/15 border border-[#FFC24B]/40 text-neutral-100 shadow-[0_0_15px_rgba(255,194,75,0.08)]"
                    : m.error
                      ? "bg-red-950/20 border border-red-700/50 text-red-100"
                      : "bg-[#14120E] border border-neutral-800 text-neutral-200"
                }`}
              >
                {m.role === "assistant" ? (
                  <div>
                    <div className="max-markdown"><ReactMarkdown>{m.content}</ReactMarkdown></div>
                    {m.sources && m.sources.length > 0 && (
                      <div className="mt-3 border-t border-[#FFC24B]/15 pt-2">
                        <div className="mb-1.5 text-[9px] font-mono font-bold tracking-wider text-[#FFC24B]">LIVE WEB SOURCES</div>
                        <div className="space-y-1">
                          {m.sources.map((source, index) => (
                            <a
                              key={`${source.uri}-${index}`}
                              href={source.uri}
                              target="_blank"
                              rel="noreferrer"
                              className="block truncate text-[10px] font-mono text-blue-300 hover:text-blue-200 hover:underline"
                              title={source.uri}
                            >
                              [{index + 1}] {source.title || new URL(source.uri).hostname}
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : m.content}
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="flex items-center gap-2 text-xs font-mono text-[#FFC24B] animate-pulse py-2">
              <Activity className="w-4 h-4 animate-spin" />
              <span>MAX AI generating response...</span>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Voice & Input Action Bar */}
        <div className="p-4 border-t border-[#FFC24B]/20 bg-[#0B0A08] space-y-3">
          {/* Quick Command Chips */}
          <div className="flex flex-wrap items-center gap-2 pb-1 text-xs font-mono">
            {[
              "Status report",
              "Scan device fleet",
              "Review memory bank",
              "Check active automations",
              "Summarize today's mission",
            ].map((chip, idx) => (
              <button
                key={idx}
                onClick={() => handleSendMessage(chip)}
                className="whitespace-nowrap px-2.5 py-1 rounded bg-[#1A1713] border border-[#FFC24B]/25 hover:border-[#FFC24B] text-neutral-300 hover:text-[#FFC24B] transition-colors"
              >
                {chip}
              </button>
            ))}
          </div>

          <div className={`text-[10px] font-mono ${micStatus === "listening" ? "text-red-400" : micStatus === "transcribing" ? "text-blue-300" : micStatus === "preparing" ? "text-amber-300" : "text-neutral-500"}`}>
            MIC: {voicePhase === "external-call" ? "PAUSED FOR WHATSAPP CALL PRIVACY" : voicePhase === "error" ? "MIC / PROVIDER ERROR — SEE DETAILS ABOVE" : voicePhase === "speaking" ? "MAX SPEAKING — INPUT GATED" : voicePhase === "thinking" ? "PROCESSING YOUR REQUEST" : voicePhase === "speech-detected" ? "USER SPEAKING" : micStatus === "listening" ? "LISTENING" : micStatus === "transcribing" ? "TRANSCRIBING" : micStatus === "preparing" ? "PREPARING MICROPHONE" : handsFreeModeRef.current ? "RECOVERING MICROPHONE" : "MIC MUTED / PRESS TO START"}
          </div>
          <div className="text-[9px] font-mono text-neutral-500">MIC STREAM: {micTransportState.toUpperCase()} · STT: {sttProviderState.toUpperCase()}</div>
          <div className="flex items-center gap-2">
            {/* Push to Talk Mic Button */}
            <button
              onClick={handleToggleVoice}
              disabled={micStatus === "preparing"}
              className={`p-3 rounded-lg border transition-all flex items-center justify-center ${
                isRecording
                  ? "bg-red-500/20 border-red-500 text-red-400 shadow-[0_0_20px_rgba(239,68,68,0.4)] animate-pulse"
                  : "hud-btn"
              }`}
              title={isRecording ? "Stop recording" : "Urdu bolne ke liye click karein"}
            >
              {isRecording ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>

            {/* Text Input field */}
            <input
              type="text"
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value);
                markCommandCenterActivity();
              }}
              onKeyDown={(e) => e.key === "Enter" && handleSendMessage()}
              placeholder={micStatus === "preparing" ? "Microphone ready ho raha hai..." : isTranscribing ? "Speech samajh raha hoon..." : isRecording ? "Urdu bolain — MAX sun raha hai..." : "Type directive or question for MAX..."}
              className="flex-1 bg-[#12100C] border border-[#FFC24B]/25 focus:border-[#FFC24B] rounded-lg px-3.5 py-2.5 text-sm text-neutral-100 placeholder-neutral-500 outline-none font-sans transition-colors"
            />

            {/* Send button */}
            <button
              onClick={() => handleSendMessage()}
              disabled={isLoading || !inputText.trim()}
              className="hud-btn-primary px-4 py-2.5 rounded-lg flex items-center gap-1.5 text-xs font-mono font-semibold disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Send className="w-3.5 h-3.5" />
              <span>TRANSMIT</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
