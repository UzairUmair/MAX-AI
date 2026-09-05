export type VoicePhase =
  | "idle"
  | "initializing-mic"
  | "listening"
  | "speech-detected"
  | "transcribing"
  | "thinking"
  | "speaking"
  | "recovering"
  | "external-call"
  | "error"
  | "stopped";

export interface VoiceSessionSnapshot {
  id: number;
  phase: VoicePhase;
}

export function voiceIdleTimeoutSeconds(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? Math.min(20, Math.max(15, Math.round(value))) : 18;
}

/** One monotonic deadline per conversation, not per recorder/socket turn.
 * Silent transport recovery preserves the deadline; actual work/speech pauses it. */
export class VoiceIdleDeadline {
  private deadline: number | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  constructor(private expire: () => void, private now = () => performance.now(),
    private schedule: (callback: () => void, delay?: number) => ReturnType<typeof setTimeout> = setTimeout,
    private unschedule: (timer: ReturnType<typeof setTimeout>) => void = clearTimeout) {}
  update(phase: VoicePhase, busy: boolean, timeoutMs: number) {
    this.suspend();
    if (canArmVoiceIdle(phase, busy)) {
      this.deadline ??= this.now() + timeoutMs;
      // Browser timer functions are Web-IDL methods and may reject a foreign
      // `this` value. Calling a function stored as `this.schedule(...)` binds
      // the VoiceIdleDeadline instance and causes Chrome's "Illegal invocation".
      const schedule = this.schedule;
      this.timer = schedule(() => { this.timer = undefined; this.deadline = null; this.expire(); }, Math.max(0, this.deadline - this.now()));
    } else if (busy || !["initializing-mic", "recovering", "speech-detected"].includes(phase)) this.deadline = null;
  }
  suspend() {
    if (this.timer !== undefined) {
      const unschedule = this.unschedule;
      unschedule(this.timer);
    }
    this.timer = undefined;
  }
  clear() { this.suspend(); this.deadline = null; }
  remainingSeconds() { return this.deadline === null ? null : Math.max(0, Math.ceil((this.deadline - this.now()) / 1000)); }
}

export function fatalMicError(name: string) {
  return ["NotAllowedError", "NotFoundError", "not-allowed", "service-not-allowed", "audio-capture"].includes(name);
}

/** Transport/provider timeouts are recoverable. Only permission and missing-device
 * failures require user action. The delay is capped so a live HUD keeps healing
 * without tight reconnect loops. */
export function micRecoveryDelayMs(attempt: number): number {
  return Math.min(8_000, 250 * 2 ** Math.min(5, Math.max(0, attempt - 1)));
}

/** Once a realtime provider has connected and then fallen over, do not bounce
 * between sockets during the same spoken turn. The verified recorder remains
 * available immediately while realtime gets a bounded circuit-breaker pause. */
export function realtimeFallbackCooldownMs(attempt: number): number {
  return Math.min(120_000, 30_000 * Math.max(1, Math.min(4, attempt)));
}

/** The conversation-level idle deadline owns ordinary silence. This longer
 * fallback guard only prevents a recorder leak if that deadline is disrupted;
 * it must not cycle a healthy Windows microphone during normal listening. */
export function batchCaptureDecision(heardSpeech: boolean, elapsedMs: number, silenceMs: number): "continue" | "submit" | "discard" {
  // This is only the upload fallback. A shorter end-of-utterance boundary
  // keeps it responsive when realtime Scribe is unavailable, without
  // changing the 18-second conversation idle deadline.
  if (heardSpeech && silenceMs >= 550) return "submit";
  if (heardSpeech && elapsedMs >= 8_000) return "submit";
  if (!heardSpeech && elapsedMs >= 20_000) return "discard";
  return "continue";
}

/** The realtime hook can retain a connection object after its microphone
 * track was muted or ended. That object must not be labelled healthy. */
export function realtimeMicNeedsRecovery(connection: unknown): boolean {
  if (!connection || typeof connection !== "object") return true;
  const candidate = connection as { isMuted?: boolean; _mediaStreamTrack?: { enabled?: boolean; readyState?: string } };
  return !candidate._mediaStreamTrack
    || candidate.isMuted === true
    || candidate._mediaStreamTrack?.enabled === false
    || candidate._mediaStreamTrack?.readyState === "ended";
}

export function classifyMicFailure(error: unknown): "fatal-device" | "recoverable-transport" {
  const value = typeof error === "string" ? error : error && typeof error === "object"
    ? `${String((error as any).name || "")} ${String((error as any).error || "")} ${String((error as any).message || "")}` : "";
  return fatalMicError(value.trim().split(/\s+/)[0]) || /permission denied|device not found/i.test(value)
    ? "fatal-device" : "recoverable-transport";
}

export function canArmVoiceIdle(phase: VoicePhase, requestInFlight: boolean): boolean {
  return !requestInFlight && (phase === "idle" || phase === "listening");
}

/** Interim browser recognition text is display-only; only a final result may
 * enter the command/LLM pipeline. */
export function shouldSubmitSpeechRecognitionResult(isFinal: boolean, transcript: string): boolean {
  return isFinal && transcript.trim().length > 0;
}

/**
 * Small synchronous authority for the voice lifecycle. React renders its
 * snapshot, while async recorder/STT/LLM callbacks use the session id to prove
 * that they still belong to the active turn.
 */
export class VoiceSessionCoordinator {
  private sessionId = 0;
  private phase: VoicePhase = "idle";
  private claimedTranscripts = new Set<string>();

  public begin(initialPhase: VoicePhase = "initializing-mic"): VoiceSessionSnapshot {
    this.sessionId += 1;
    this.phase = initialPhase;
    this.claimedTranscripts.clear();
    return this.snapshot();
  }

  public currentId(): number {
    return this.sessionId;
  }

  public isCurrent(id: number): boolean {
    return id === this.sessionId && this.phase !== "stopped";
  }

  public transition(id: number, phase: VoicePhase): VoiceSessionSnapshot | null {
    if (!this.isCurrent(id)) return null;
    this.phase = phase;
    return this.snapshot();
  }

  public claimTranscript(id: number, transcript: string): boolean {
    if (!this.isCurrent(id)) return false;
    const normalized = transcript.toLowerCase().trim().replace(/\s+/g, " ");
    if (!normalized || this.claimedTranscripts.has(normalized)) return false;
    this.claimedTranscripts.add(normalized);
    return true;
  }

  public stop(): VoiceSessionSnapshot {
    this.sessionId += 1;
    this.phase = "stopped";
    this.claimedTranscripts.clear();
    return this.snapshot();
  }

  public snapshot(): VoiceSessionSnapshot {
    return { id: this.sessionId, phase: this.phase };
  }
}
