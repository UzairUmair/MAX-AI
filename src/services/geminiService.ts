import { MemoryItem, ActivityLog, ModelEngineConfig, ProviderKeyStatus, ProviderId, EngineModelItem, WhatsAppConfigStatus, WhatsAppMessage, WhatsAppSettings, OperatorProfile, SystemTask, DeviceNode, AutomationRule } from "../types";
import { migrateTtsConfig } from "../config/ttsDefaults";
import { ChatRequestError } from "./chatErrors";

const MEMORY_STORAGE_KEY = "MAX_PERMANENT_MEMORY_V3";
const APP_STATE_CACHE_KEY = "MAX_APP_STATE_CACHE_V1";

async function fetchWithTimeout(input: RequestInfo | URL, init: RequestInit = {}, timeoutMs = 20_000, completeBody = false): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = window.setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  const externalSignal = init.signal;
  const relayAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal?.aborted) relayAbort();
  else externalSignal?.addEventListener("abort", relayAbort, { once: true });
  try {
    const response = await fetch(input, { ...init, signal: controller.signal });
    // Chat stays under its deadline until the JSON body is complete, not just
    // until HTTP headers arrive. A stalled body otherwise strands the mic.
    if (!completeBody) return response;
    const body = await response.arrayBuffer();
    return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers });
  } catch (error) {
    if (timedOut) throw new ChatRequestError("MAX response timed out. Dobara try karein—chat aur mic unlock kar diye gaye hain.", { errorCode: "CLIENT_TIMEOUT" });
    throw error;
  } finally {
    window.clearTimeout(timer);
    externalSignal?.removeEventListener("abort", relayAbort);
  }
}

export interface AppPersistentState {
  memories: MemoryItem[];
  operator: OperatorProfile;
  config: ModelEngineConfig;
  tasks: SystemTask[];
  devices: DeviceNode[];
  rules: AutomationRule[];
  activityLogs: ActivityLog[];
}

export interface ServerHealth {
  status: string;
  readiness?: "STARTING" | "READY" | "DEGRADED" | "ERROR" | string;
  hasGeminiKey: boolean;
  hasLiveModel: boolean;
  configuredProviders: ProviderId[];
  active?: { provider: ProviderId; model: string };
  providers?: Array<{
    provider: ProviderId;
    state: string;
    available: boolean;
    consecutiveFailures: number;
    cooldownUntil?: string;
    lastErrorCode?: string;
    lastSuccessAt?: string;
    lastFailureAt?: string;
    lastLatencyMs?: number;
    lastModelUsed?: string;
  }>;
  debugMode?: boolean;
  services?: Record<string, string>;
}

export interface WakeWordStatus {
  available: boolean;
  running: boolean;
  detectedAt?: string;
  phrase?: string;
  confidence?: number;
  error?: string;
  paused?: boolean;
}

export interface PublicApiProviderStatus {
  id: string;
  name: string;
  category: string;
  description: string;
  homepage: string;
  auth: string;
  requiresSecret: boolean;
  capabilities: string[];
  enabled: boolean;
  health: {
    state: "healthy" | "degraded" | "cooldown" | "disabled";
    available: boolean;
    consecutiveFailures: number;
    lastSuccess?: string;
    lastFailure?: string;
    latencyMs?: number;
    lastErrorCode?: string;
  };
}

export interface PublicApiDirectory {
  enabled: boolean;
  registered: number;
  healthy: number;
  keyless: number;
  providers: PublicApiProviderStatus[];
}

export class GeminiService {
  // Audio context helper for sound synthesis
  private static audioCtx: AudioContext | null = null;
  private static stateSaveChain: Promise<boolean> = Promise.resolve(true);
  private static memorySaveBaseline: MemoryItem[] = [];

  public static async getPublicApis(): Promise<PublicApiDirectory> {
    const res = await fetchWithTimeout("/api/public-apis", {}, 10_000);
    if (!res.ok) throw new Error("Public API directory unavailable");
    return res.json();
  }

  public static async testPublicApi(id: string): Promise<{ ok: boolean; result?: { summary: string }; error?: string; code?: string }> {
    const safeId = String(id || "").toLowerCase();
    if (!/^[a-z0-9-]{2,60}$/.test(safeId)) throw new Error("Invalid public API adapter");
    const res = await fetchWithTimeout(`/api/public-apis/${encodeURIComponent(safeId)}/test`, { method: "POST" }, 12_000);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return { ok: false, error: data.error || "Provider health test failed", code: data.code };
    return data;
  }

  public static async getWakeWordStatus(): Promise<WakeWordStatus> {
    const res = await fetchWithTimeout("/api/wake-word/status", {}, 2500);
    if (!res.ok) throw new Error("Wake listener status unavailable");
    return res.json();
  }

  public static async armWakeWord(): Promise<WakeWordStatus> {
    const res = await fetchWithTimeout("/api/wake-word/resume", { method: "POST" }, 3000);
    if (!res.ok) throw new Error("Wake listener could not start");
    return res.json();
  }

  public static async disarmWakeWord(): Promise<WakeWordStatus> {
    const res = await fetchWithTimeout("/api/wake-word/disarm", { method: "POST" }, 2500);
    if (!res.ok) throw new Error("Wake listener could not stop");
    return res.json();
  }


  public static getAudioContext(): AudioContext {
    if (!this.audioCtx) {
      const AudioCtxClass = window.AudioContext || (window as any).webkitAudioContext;
      this.audioCtx = new AudioCtxClass();
    }
    if (this.audioCtx.state === "suspended") {
      this.audioCtx.resume();
    }
    return this.audioCtx;
  }

  // Play tactical sci-fi HUD sound effects
  public static playTone(type: "beep" | "chime" | "alert" | "lock" | "transmit" | "purge"): void {
    try {
      const ctx = this.getAudioContext();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();

      osc.connect(gain);
      gain.connect(ctx.destination);

      const now = ctx.currentTime;

      if (type === "beep") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(880, now);
        osc.frequency.exponentialRampToValueAtTime(1760, now + 0.08);
        gain.gain.setValueAtTime(0.12, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc.start(now);
        osc.stop(now + 0.08);
      } else if (type === "chime") {
        osc.type = "triangle";
        osc.frequency.setValueAtTime(523.25, now); // C5
        osc.frequency.setValueAtTime(659.25, now + 0.07); // E5
        osc.frequency.setValueAtTime(1046.50, now + 0.14); // C6
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        osc.start(now);
        osc.stop(now + 0.35);
      } else if (type === "alert") {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(440, now);
        osc.frequency.setValueAtTime(330, now + 0.1);
        gain.gain.setValueAtTime(0.18, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        osc.start(now);
        osc.stop(now + 0.25);
      } else if (type === "transmit") {
        osc.type = "sine";
        osc.frequency.setValueAtTime(1200, now);
        osc.frequency.linearRampToValueAtTime(2400, now + 0.12);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
        osc.start(now);
        osc.stop(now + 0.12);
      } else if (type === "lock") {
        osc.type = "square";
        osc.frequency.setValueAtTime(300, now);
        osc.frequency.setValueAtTime(600, now + 0.05);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
        osc.start(now);
        osc.stop(now + 0.15);
      } else if (type === "purge") {
        osc.type = "sawtooth";
        osc.frequency.setValueAtTime(600, now);
        osc.frequency.exponentialRampToValueAtTime(80, now + 0.4);
        gain.gain.setValueAtTime(0.2, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
        osc.start(now);
        osc.stop(now + 0.4);
      }
    } catch (e) {
      // Audio autoplay policy or not supported
    }
  }

  // Load permanent memories from storage
  public static loadMemories(fallback: MemoryItem[]): MemoryItem[] {
    try {
      const saved = localStorage.getItem(MEMORY_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch (e) {
      console.warn("Could not parse local memory cache", e);
    }
    this.saveMemories(fallback);
    return fallback;
  }

  // Save memories permanently
  public static saveMemories(memories: MemoryItem[]): void {
    try {
      localStorage.setItem(MEMORY_STORAGE_KEY, JSON.stringify(memories));
    } catch (e) {
      console.error("Failed to persist memories", e);
    }
  }

  public static loadCachedState(fallback: AppPersistentState): AppPersistentState {
    try {
      const raw = localStorage.getItem(APP_STATE_CACHE_KEY);
      if (!raw) return fallback;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return fallback;
      for (const key of ["memories", "tasks", "devices", "rules", "activityLogs"]) {
        if (parsed[key] !== undefined && (!Array.isArray(parsed[key]) || parsed[key].some((item: unknown) => !item || typeof item !== "object"))) return fallback;
      }
      if ([parsed.config, parsed.operator].some(value => value !== undefined && (!value || typeof value !== "object" || Array.isArray(value)))) return fallback;
      const cached = { ...fallback, ...parsed } as AppPersistentState;
      return { ...cached, config: migrateTtsConfig({ ...fallback.config, ...cached.config }) };
    } catch {
      return fallback;
    }
  }

  public static async loadServerState(fallback: AppPersistentState): Promise<{ state: AppPersistentState; serverSynced: boolean }> {
    try {
      const res = await fetchWithTimeout("/api/state", {}, 8000);
      if (res.ok) {
        const data = await res.json();
        if (data.state) {
          this.memorySaveBaseline = structuredClone(data.state.memories || []);
          try { localStorage.setItem(APP_STATE_CACHE_KEY, JSON.stringify(data.state)); } catch { /* Cache failure must not discard authoritative server state. */ }
          const state = { ...fallback, ...data.state } as AppPersistentState;
          state.config = migrateTtsConfig({ ...fallback.config, ...state.config });
          return { state, serverSynced: true };
        }
        return { state: this.loadCachedState(fallback), serverSynced: true };
      }
    } catch (error) {
      console.warn("Durable state server unavailable; using local cache", error);
    }
    return { state: this.loadCachedState(fallback), serverSynced: false };
  }

  public static async saveAppState(state: AppPersistentState): Promise<boolean> {
    try { localStorage.setItem(APP_STATE_CACHE_KEY, JSON.stringify(state)); } catch { /* Server persistence remains available when browser storage is full. */ }
    const snapshot = structuredClone(state);
    const save = this.stateSaveChain.then(async () => {
      try {
        const res = await fetchWithTimeout("/api/state", {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...snapshot, baseMemories: this.memorySaveBaseline }),
        }, 8_000);
        if (res.ok) {
          const saved = await res.json();
          // Baseline tracks what this client submitted, not remote additions.
          // The reconciliation event brings those additions into React safely.
          this.memorySaveBaseline = snapshot.memories;
          window.dispatchEvent(new CustomEvent("max-memories-synced", { detail: { base: snapshot.memories, saved: saved.state.memories } }));
        }
        return res.ok;
      } catch (error) {
        console.warn("[MAX State] Durable state save failed", error);
        return false;
      }
    });
    this.stateSaveChain = save;
    return save;
  }

  public static async clearServerState(): Promise<void> {
    await this.stateSaveChain;
    const response = await fetchWithTimeout("/api/state", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: true }) }, 8000);
    if (!response.ok) throw new Error("MAX could not reset saved state. Existing data has not been reset in this window.");
    this.memorySaveBaseline = [];
    try { localStorage.removeItem(APP_STATE_CACHE_KEY); localStorage.removeItem(MEMORY_STORAGE_KEY); } catch { /* Server reset succeeded even if browser storage is unavailable. */ }
  }

  public static async getHealth(): Promise<ServerHealth | null> {
    try {
      const res = await fetchWithTimeout("/api/health", {}, 5000);
      return res.ok ? await res.json() : null;
    } catch {
      return null;
    }
  }

  // Export memory archive JSON file
  public static exportMemoryBackup(memories: MemoryItem[]): void {
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify({
      system: "MAX_AI_COMMAND_CENTER",
      version: "9.4.2",
      exportDate: new Date().toISOString(),
      recordCount: memories.length,
      memories,
    }, null, 2));
    const downloadAnchor = document.createElement("a");
    downloadAnchor.setAttribute("href", dataStr);
    downloadAnchor.setAttribute("download", `MAX_MEMORY_BACKUP_${new Date().toISOString().slice(0, 10)}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  }

  // ==========================================
  // MULTI-PROVIDER CHAT CLIENT
  // ==========================================

  public static async sendChatMessage(params: {
    requestId?: string;
    message: string;
    history: { role: 'user' | 'assistant'; content: string }[];
    memories: MemoryItem[];
    modelOverride?: string | { provider: ProviderId; model: string };
    useSearchGrounding?: boolean;
    useMapsGrounding?: boolean;
    reasoningLevel?: "HIGH" | "LOW" | "MINIMAL";
    provider?: ProviderId;
    personaMode?: "natural" | "tactical" | "custom" | "dost";
    customSystemPrompt?: string;
    preferredLanguage?: "auto" | "english" | "roman-urdu";
    responseMode?: "voice" | "text";
  }, signal?: AbortSignal): Promise<{
    text: string;
    sources?: { title: string; uri: string }[];
    simulated?: boolean;
    quotaLimited?: boolean;
    providerUsed?: string;
    modelUsed?: string;
    requestedProvider?: string;
    requestedModel?: string;
    actualModel?: string;
    fallbackUsed?: boolean;
    latencyMs?: number;
    requestId?: string;
    errorCode?: string;
    degradedReason?: string;
    mode?: "CLOUD_AI" | "LOCAL_COMMAND" | "AI_UNAVAILABLE";
    toolUsed?: string;
    status?: string;
    providerAttempts?: { provider: string; requestedModel?: string; errorCode?: string; latencyMs: number; skipped?: boolean }[];
    localCommand?: boolean;
    historyWarning?: string;
    appAction?: "open-command-center" | "close-command-center" | "contacts" | "history";
    detectedIntent?: string;
    configPatch?: Partial<ModelEngineConfig>;
    memoryAdded?: MemoryItem;
    memoryDeletedId?: string;
    publicApi?: { provider: string; capability: string; cached: boolean; fetchedAt: string; data?: unknown };
  }> {
    try {
      const res = await fetchWithTimeout("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...params, history: params.history?.slice(-60) }),
        signal,
      }, params.responseMode === "voice" ? 18_000 : 45_000, true);

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new ChatRequestError(errJson.error || "Server response error", {
          status: res.status,
          errorCode: errJson.errorCode,
          quotaLimited: Boolean(errJson.quotaLimited),
          providerAttempts: Array.isArray(errJson.providerAttempts) ? errJson.providerAttempts : undefined,
        });
      }

      const data = await res.json();
      // Provider availability is turn-scoped and recoverable. Refresh the
      // global health banner after every completed backend response so one
      // failed request cannot remain visible after a later success.
      window.dispatchEvent(new Event("max-health-changed"));
      return data;
    } catch (err: any) {
      if (signal?.aborted) throw err;
      console.warn("Chat server/provider error:", err);
      throw err;
    }
  }

  public static async solveMath(expression: string): Promise<{ text: string; solution: any; memoryAdded?: MemoryItem }> {
    const res = await fetch("/api/math/solve", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ expression }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Math solver failed");
    return data;
  }

  public static async analyzeMedia(params: {
    fileName: string;
    mimeType: string;
    dataBase64: string;
    prompt?: string;
    mode?: "auto" | "math" | "analyze";
  }): Promise<{ result: any; memoryAdded?: MemoryItem }> {
    const res = await fetch("/api/media/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(params),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Media analysis failed");
    return data;
  }

  // ==========================================
  // KEY MANAGEMENT CLIENT
  // ==========================================

  public static async getKeyStatuses(): Promise<ProviderKeyStatus[]> {
    try {
      const res = await fetch("/api/keys");
      if (res.ok) {
        return await res.json();
      }
    } catch (e) {
      console.warn("Error fetching key statuses", e);
    }
    return [
      { provider: "gemini", configured: false },
      { provider: "openai", configured: false },
      { provider: "anthropic", configured: false },
      { provider: "groq", configured: false },
      { provider: "xai", configured: false },
      { provider: "elevenlabs", configured: false },
    ];
  }

  public static async saveKey(provider: ProviderId, key: string): Promise<ProviderKeyStatus> {
    const res = await fetch(`/api/keys/${provider}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key }),
    });
    if (!res.ok) throw new Error("Failed to store key");
    const status = await res.json();
    window.dispatchEvent(new Event("max-health-changed"));
    return status;
  }

  public static async deleteKey(provider: ProviderId): Promise<ProviderKeyStatus> {
    const res = await fetch(`/api/keys/${provider}`, {
      method: "DELETE",
    });
    if (!res.ok) throw new Error("Failed to delete key");
    const status = await res.json();
    window.dispatchEvent(new Event("max-health-changed"));
    return status;
  }

  public static async testKey(provider: ProviderId, key?: string): Promise<{ ok: boolean; latencyMs: number; error?: string; saved?: boolean }> {
    try {
      const res = await fetchWithTimeout(`/api/keys/${provider}/test`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ key }),
      }, 17_000);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { ok: false, latencyMs: 0, error: data.error || `HTTP ${res.status}` };
      }
      if (data.ok) window.dispatchEvent(new Event("max-health-changed"));
      return data;
    } catch (err: any) {
      return { ok: false, latencyMs: 0, error: err?.name === "AbortError" ? "API test timed out after 17 seconds" : err?.message || "Cannot reach the MAX server" };
    }
  }

  // ==========================================
  // MODELS CLIENT
  // ==========================================

  public static async getModels(): Promise<EngineModelItem[]> {
    try {
      const res = await fetch("/api/models");
      if (res.ok) {
        return await res.json();
      }
    } catch (e) {
      console.warn("Error fetching models", e);
    }
    return [];
  }

  // Speech input remains server-side ElevenLabs Scribe v2 (with Gemini STT
  // fallback). Speech output uses the provider-neutral /api/tts endpoint.

  public static async transcribeAudio(
    audio: Blob,
    preferredLanguage: "auto" | "english" | "roman-urdu" = "roman-urdu",
    signal?: AbortSignal,
    sessionId?: number,
    fastFallback = false,
  ): Promise<{ text: string; modelUsed?: string }> {
    const bytes = new Uint8Array(await audio.arrayBuffer());
    let binary = "";
    const chunkSize = 0x8000;
    for (let offset = 0; offset < bytes.length; offset += chunkSize) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize));
    }
    const res = await fetchWithTimeout("/api/stt/gemini", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        audioBase64: btoa(binary),
        mimeType: audio.type || "audio/webm",
        preferredLanguage,
        sessionId,
        // The realtime recognizer has already failed for this turn. Do not
        // make a person wait through the same slow provider again before the
        // low-latency STT fallback is allowed to start.
        fastFallback,
      }),
      signal,
    // The server tries Scribe first and has a bounded Gemini fallback.  Keep
    // the browser watchdog close to that budget so a broken batch path never
    // leaves the Command Center frozen for half a minute.
    }, 10_000);
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.text) throw new Error(data.error || "Speech recognition failed");
    return data;
  }

  // ==========================================
  // WHATSAPP CLIENT
  // ==========================================

  public static async getWhatsAppStatus(): Promise<WhatsAppConfigStatus> {
    try {
      const res = await fetchWithTimeout("/api/whatsapp/status", {}, 5000);
      if (res.ok) {
        return await res.json();
      }
    } catch (e) {
      console.warn("Error fetching WhatsApp status", e);
    }
    return {
      configured: false,
      connected: false,
      state: "ERROR",
      transport: "WHATSAPP WEB / BAILEYS",
      sessionStored: false,
      reconnectAttempt: 0,
      lastError: "Local WhatsApp service is unavailable.",
      settings: {
        enabled: true,
        autoReconnect: true,
        aiAutoReply: true,
        allowOwnerCommands: true,
        allowUnknownContacts: false,
        ignoreGroupChats: true,
        showTypingIndicator: true,
        markMessagesRead: false,
        ownerNumber: "",
        allowedNumbers: [],
      },
    };
  }

  public static async getScreenControlStatus(): Promise<any> {
    const res = await fetch("/api/screen-control/status");
    if (!res.ok) throw new Error("Screen control status unavailable");
    return res.json();
  }

  public static async getScreenActions(): Promise<any[]> {
    const res = await fetch("/api/screen-control/actions");
    if (!res.ok) return [];
    return res.json();
  }

  public static async executeScreenCommand(command: string, dryRun = false): Promise<any> {
    const res = await fetch("/api/screen-control/execute", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ command, dryRun }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "Screen action failed");
    return data;
  }

  public static async confirmScreenAction(confirmationId: string): Promise<any> {
    const res = await fetch("/api/screen-control/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ confirmationId }),
    });
    return res.json();
  }

  public static async emergencyStopScreenControl(): Promise<any> {
    const res = await fetch("/api/screen-control/stop", { method: "POST" });
    return res.json();
  }

  private static async whatsAppAction(action: "connect" | "reconnect" | "disconnect" | "logout"): Promise<WhatsAppConfigStatus> {
    const res = await fetch(`/api/whatsapp/${action}`, { method: "POST" });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `WhatsApp ${action} failed`);
    return data;
  }

  public static connectWhatsApp() { return GeminiService.whatsAppAction("connect"); }
  public static reconnectWhatsApp() { return GeminiService.whatsAppAction("reconnect"); }
  public static disconnectWhatsApp() { return GeminiService.whatsAppAction("disconnect"); }
  public static logoutWhatsApp() { return GeminiService.whatsAppAction("logout"); }

  public static async updateWhatsAppSettings(settings: Partial<WhatsAppSettings>): Promise<WhatsAppConfigStatus> {
    const res = await fetch("/api/whatsapp/settings", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(settings),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "WhatsApp settings could not be saved");
    return data;
  }

  public static async getWhatsAppMessages(): Promise<WhatsAppMessage[]> {
    try {
      const res = await fetch("/api/whatsapp/messages");
      if (res.ok) {
        return await res.json();
      }
    } catch (e) {
      console.warn("Error fetching WhatsApp messages", e);
    }
    return [];
  }

  public static async sendWhatsAppMessage(to: string, text: string): Promise<{ ok: boolean; messageId?: string; code?: string; error?: string; timings?: { totalMs: number; lookupMs: number; recipientCached: boolean } }> {
    const res = await fetch("/api/whatsapp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ to, message: text }),
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      return { ok: false, error: errJson.error || `HTTP ${res.status}` };
    }
    return await res.json();
  }

  // ==========================================
  // MEMORY EXTRACTION & PROACTIVE PULSE
  // ==========================================

  public static async extractMemory(userMessage: string, aiResponse: string): Promise<Partial<MemoryItem> | null> {
    try {
      const res = await fetch("/api/gemini/extract-memory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userMessage, text: aiResponse }),
      });

      if (res.ok) {
        const data = await res.json();
        if (data.shouldStore && data.summary) {
          return {
            sourceId: `MEM-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
            tag: data.tag || "USER_CHAT",
            category: data.category || "User Preferences",
            timestamp: new Date().toISOString().replace("T", " ").substring(0, 19),
            content: data.summary,
            importance: data.importance || "HIGH",
            syncedToCloud: true,
          };
        }
      }
    } catch (e) {
      // ignore
    }
    return null;
  }

  public static async runProactivePulse(systemState: any, activeTasks: any[], devices: any[]): Promise<{ text: string; type: any }> {
    try {
      const res = await fetch("/api/gemini/proactive-pulse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ systemState, activeTasks, devices }),
      });

      if (res.ok) {
        const data = await res.json();
        return { text: data.proactiveMessage, type: data.type || "insight" };
      }
    } catch (e) {
      // ignore
    }
    return {
      text: "",
      type: "insight",
    };
  }
}
