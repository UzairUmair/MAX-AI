import React, { useState, useEffect, useRef } from "react";
import { 
  INITIAL_MEMORIES, 
  INITIAL_TASKS, 
  INITIAL_ACTIVITY_LOGS, 
  INITIAL_DEVICES, 
  INITIAL_RULES, 
  INITIAL_MODEL_CONFIG, 
  INITIAL_OPERATOR 
} from "./data/initialData";
import { 
  ActivityLog, 
  AutomationRule, 
  DeviceNode, 
  MemoryItem, 
  ModelEngineConfig, 
  NavScreen, 
  OperatorProfile, 
  ProactiveAlert, 
  SystemTask 
} from "./types";
import { AppPersistentState, GeminiService, ServerHealth } from "./services/geminiService";
import { speakAsMax, unlockMaxSpeech, isMaxSpeechBusy } from "./services/maxSpeech";
import { isDuplicateMemory } from "./utils/memoryDedup";
import { mergeMemoryChanges } from "./utils/mergeMemories";
import { Header } from "./components/Header";
import { AuthModal } from "./components/AuthModal";
import { ProactiveBanner } from "./components/ProactiveBanner";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { WhatsAppAlertToast } from "./components/WhatsAppAlertToast";

const AudioVoiceModal = React.lazy(() => import("./components/AudioVoiceModal").then((module) => ({ default: module.AudioVoiceModal })));

function providerStatusMessage(health: ServerHealth): string {
  const failed = health.providers?.find((provider) => provider.provider === health.active?.provider && provider.consecutiveFailures > 0)
    || health.providers?.find((provider) => provider.consecutiveFailures > 0);
  const code = failed?.lastErrorCode || failed?.state;
  const provider = failed?.provider ? failed.provider.toUpperCase() : "LIVE PROVIDER";
  const messages: Record<string, string> = {
    AUTH_ERROR: `${provider} rejected its API key. Replace or re-test that provider key.`,
    PERMISSION_DENIED: `${provider} key does not have access to the selected model.`,
    QUOTA_EXHAUSTED: `${provider} project quota is exhausted or unavailable. Local commands remain active.`,
    RATE_LIMITED: `${provider} is temporarily rate-limited. MAX will retry after its cooldown.`,
    MODEL_UNAVAILABLE: `${provider} selected model is unavailable for this key. Choose a supported model.`,
    TIMEOUT: `${provider} timed out. MAX will use another configured provider when possible.`,
    SERVER_ERROR: `${provider} is temporarily unavailable or under high demand. This is not reported as a key error.`,
    TEMPORARILY_UNAVAILABLE: `${provider} is temporarily unavailable. MAX will retry after its cooldown.`,
    NETWORK_ERROR: `${provider} could not be reached from this server.`,
    OFFLINE: `${provider} could not be reached from this server.`,
  };
  return messages[code || ""] || `${provider} did not complete the latest request. Local fallback is active.`;
}

// Screen Components
import { HubScreen } from "./components/screens/HubScreen";
import { KeysModelsScreen } from "./components/screens/KeysModelsScreen";
import { CommsScreen } from "./components/screens/CommsScreen";
import { ChatHistoryScreen } from "./components/screens/ChatHistoryScreen";
import { ContactsScreen } from "./components/screens/ContactsScreen";
import { useMessageAlerts } from "./services/useMessageAlerts";
import { useWhatsAppCallState } from "./services/whatsappCallState";
import { MemoryBankScreen } from "./components/screens/MemoryBankScreen";
import { ActivityPulseScreen } from "./components/screens/ActivityPulseScreen";
import { DeviceFleetScreen } from "./components/screens/DeviceFleetScreen";
import { AutomationRulesScreen } from "./components/screens/AutomationRulesScreen";
import { SettingsScreen } from "./components/screens/SettingsScreen";
import { ScreenControlScreen } from "./components/screens/ScreenControlScreen";
import { MediaMathScreen } from "./components/screens/MediaMathScreen";
import { evaluateWakeDetection, isWakePhraseMatch } from "./voice/wakeDetection";
import type { Contact } from "./server/contacts";

export default function App() {
  const [currentScreen, setCurrentScreen] = useState<NavScreen>("hub");
  
  // Permanent Memory state
  const [memories, setMemories] = useState<MemoryItem[]>(() => 
    GeminiService.loadMemories(INITIAL_MEMORIES)
  );

  // System & Fleet state
  const [tasks, setTasks] = useState<SystemTask[]>(INITIAL_TASKS);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [activityLogs, setActivityLogs] = useState<ActivityLog[]>(INITIAL_ACTIVITY_LOGS);
  const [devices, setDevices] = useState<DeviceNode[]>(INITIAL_DEVICES);
  const [rules, setRules] = useState<AutomationRule[]>(INITIAL_RULES);
  const [modelConfig, setModelConfig] = useState<ModelEngineConfig>(INITIAL_MODEL_CONFIG);
  const [operator, setOperator] = useState<OperatorProfile>(INITIAL_OPERATOR);

  // Modals & UI Toggles
  const [isVoiceModalOpen, setIsVoiceModalOpen] = useState(false);
  const [speechBusy, setSpeechBusy] = useState(isMaxSpeechBusy);
  useEffect(() => {
    const sync = () => setSpeechBusy(isMaxSpeechBusy());
    window.addEventListener("max-speech-state", sync);
    return () => window.removeEventListener("max-speech-state", sync);
  }, []);

  useEffect(() => {
    let cancelled = false;
    const refreshContacts = async () => {
      try {
        const response = await fetch("/api/contacts", { cache: "no-store" });
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || "Contacts unavailable");
        if (!cancelled) setContacts(Array.isArray(body.contacts) ? body.contacts : []);
      } catch {
        if (!cancelled) setContacts([]);
      }
    };
    void refreshContacts();
    window.addEventListener("max-contacts-changed", refreshContacts);
    return () => {
      cancelled = true;
      window.removeEventListener("max-contacts-changed", refreshContacts);
    };
  }, []);
  const { micBlocked: externalCallBlocked } = useWhatsAppCallState();
  const messageAlerts = useMessageAlerts(isVoiceModalOpen, modelConfig);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [proactiveAlert, setProactiveAlert] = useState<ProactiveAlert | null>(null);
  const [serverHealth, setServerHealth] = useState<ServerHealth | null>(null);
  const [serverSynced, setServerSynced] = useState(false);
  const [stateHydrated, setStateHydrated] = useState(false);
  const [wakeWordStatus, setWakeWordStatus] = useState("Initializing microphone detector...");
  const [nativeWakeAvailable, setNativeWakeAvailable] = useState<boolean | null>(null);
  const [wakeOpenedVoice, setWakeOpenedVoice] = useState(false);
  const [pendingVoicePrompt, setPendingVoicePrompt] = useState<string | null>(null);

  const proactiveTimerRef = useRef<any>(null);
  const lastNativeWakeRef = useRef<string | null>(null);
  const nativeWakeInitializedRef = useRef(false);
  const nativeWakePollInFlightRef = useRef(false);
  const proactiveCheckInFlightRef = useRef(false);

  const openVoiceCommandCenter = (source: "voice-command" | "wake-word-native" | "wake-word-browser" | "header-button" | "hub-button" | "quick-command") => {
    unlockMaxSpeech();
    if (serverHealth?.debugMode) console.info(`[MAX CommandCenter] Opened; trigger=${source}; timestamp=${new Date().toISOString()}`);
    // Opening Command Center is the single user gesture needed to start a
    // hands-free session. Typed quick commands are the only exception.
    setWakeOpenedVoice(source !== "quick-command" && !externalCallBlocked);
    setIsVoiceModalOpen(true);
  };

  // Load the server-owned durable state first; localStorage is an offline cache only.
  useEffect(() => {
    const fallback: AppPersistentState = {
      memories: GeminiService.loadMemories(INITIAL_MEMORIES),
      operator: INITIAL_OPERATOR,
      config: INITIAL_MODEL_CONFIG,
      tasks: INITIAL_TASKS,
      devices: INITIAL_DEVICES,
      rules: INITIAL_RULES,
      activityLogs: INITIAL_ACTIVITY_LOGS,
    };
    GeminiService.loadServerState(fallback).then(({ state, serverSynced: synced }) => {
      setMemories(state.memories);
      setOperator(state.operator);
      setModelConfig(state.config);
      setTasks(state.tasks);
      setDevices(state.devices);
      setRules(state.rules);
      setActivityLogs(state.activityLogs);
      setServerSynced(synced);
      setStateHydrated(true);
    });
    GeminiService.getHealth().then(setServerHealth);
    const refreshHealth = () => GeminiService.getHealth().then(setServerHealth);
    window.addEventListener("max-health-changed", refreshHealth);
    const healthTimer = window.setInterval(refreshHealth, 15000);
    return () => {
      window.removeEventListener("max-health-changed", refreshHealth);
      window.clearInterval(healthTimer);
    };
  }, []);

  useEffect(() => {
    const emergencyStop = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.altKey && event.key === "Escape") {
        event.preventDefault();
        void GeminiService.emergencyStopScreenControl();
        addActivityLog("screen_control_emergency_stop", "WARN", "TOOL_CALL", 0);
      }
    };
    window.addEventListener("keydown", emergencyStop);
    return () => window.removeEventListener("keydown", emergencyStop);
  }, []);

  // Persist all operator-owned state to the server, with a browser cache for offline use.
  useEffect(() => {
    const reconcile = (event: Event) => {
      const { base, saved } = (event as CustomEvent<{ base: MemoryItem[]; saved: MemoryItem[] }>).detail;
      setMemories((local) => {
        try {
          const merged = mergeMemoryChanges(base, local, saved);
          return JSON.stringify(merged) === JSON.stringify(local) ? local : merged;
        } catch {
          // A newer local edit is never silently replaced by a server response.
          return local;
        }
      });
    };
    window.addEventListener("max-memories-synced", reconcile);
    return () => window.removeEventListener("max-memories-synced", reconcile);
  }, []);

  useEffect(() => {
    if (!stateHydrated) return;
    const timer = window.setTimeout(async () => {
      GeminiService.saveMemories(memories);
      const synced = await GeminiService.saveAppState({ memories, operator, config: modelConfig, tasks, devices, rules, activityLogs });
      setServerSynced(synced);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [stateHydrated, memories, operator, modelConfig, tasks, devices, rules, activityLogs]);

  // Windows-native listener keeps "Hey Max" active while another window or game is focused.
  useEffect(() => {
    if (!modelConfig.wakeWordEnabled) {
      setNativeWakeAvailable(null);
      setWakeWordStatus("Wake word disabled");
      nativeWakeInitializedRef.current = false;
      lastNativeWakeRef.current = null;
      void GeminiService.disarmWakeWord().catch(() => undefined);
      return;
    }
    let cancelled = false;
    const syncNativeListener = async () => {
      if (nativeWakePollInFlightRef.current) return;
      nativeWakePollInFlightRef.current = true;
      try {
        if (isVoiceModalOpen || speechBusy || externalCallBlocked) {
          const status = await GeminiService.disarmWakeWord();
          if (!cancelled) {
            setNativeWakeAvailable(status.available);
            setWakeWordStatus("Paused while Voice HUD is open");
          }
          return;
        }

        let status = await GeminiService.getWakeWordStatus();
        if (cancelled) return;
        setNativeWakeAvailable(status.available);
        if (!status.available) {
          setWakeWordStatus(status.error || "Windows listener unavailable; using browser detector");
          return;
        }
        // The first status after a reload is a baseline, not a fresh wake. This
        // prevents an old retained detectedAt value from reopening the HUD.
        const wakeDecision = evaluateWakeDetection({
          initialized: nativeWakeInitializedRef.current,
          lastDetectedAt: lastNativeWakeRef.current,
        }, status.detectedAt);
        nativeWakeInitializedRef.current = wakeDecision.next.initialized;
        lastNativeWakeRef.current = wakeDecision.next.lastDetectedAt;
        if (wakeDecision.shouldOpen) {
          GeminiService.playTone("chime");
          // Ensure the native recognizer has released the microphone before
          // the Command Center starts realtime Scribe.
          await GeminiService.disarmWakeWord().catch(() => undefined);
          if (cancelled) return;
          openVoiceCommandCenter("wake-word-native");
          setWakeWordStatus("Wake word detected");
          return;
        }
        if (!status.running) {
          status = await GeminiService.armWakeWord();
          if (cancelled) return;
        }
        setWakeWordStatus(status.running ? "Background listening for “Hey Max”" : "Wake listener rearming...");
      } catch (error) {
        if (!cancelled) {
          setNativeWakeAvailable(false);
          setWakeWordStatus(`Wake detector error: ${error instanceof Error ? error.message : "unavailable"}`);
        }
      } finally {
        nativeWakePollInFlightRef.current = false;
      }
    };
    void syncNativeListener();
    const timer = isVoiceModalOpen || speechBusy || externalCallBlocked ? null : window.setInterval(syncNativeListener, 350);
    return () => {
      cancelled = true;
      if (timer !== null) window.clearInterval(timer);
    };
  }, [modelConfig.wakeWordEnabled, isVoiceModalOpen, speechBusy, externalCallBlocked]);

  // Browser detector remains as a fallback when the Windows listener is unavailable.
  useEffect(() => {
    if (nativeWakeAvailable !== false) return;
    if (!modelConfig.wakeWordEnabled || isVoiceModalOpen || speechBusy || externalCallBlocked) {
      setWakeWordStatus(modelConfig.wakeWordEnabled ? "Paused while Voice HUD is open" : "Wake word disabled");
      return;
    }
    const Recognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Recognition) {
      setWakeWordStatus("Unsupported browser — use Chrome or Edge");
      return;
    }

    const recognition = new Recognition();
    let stopped = false;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-US";

    recognition.onstart = () => setWakeWordStatus("Listening for “Hey Max”");
    recognition.onresult = (event: any) => {
      let transcript = "";
      for (let index = event.resultIndex; index < event.results.length; index++) transcript += ` ${event.results[index][0].transcript}`;
      if (isWakePhraseMatch(transcript, modelConfig.wakeWordSensitivity)) {
        stopped = true;
        recognition.stop();
        GeminiService.playTone("chime");
        openVoiceCommandCenter("wake-word-browser");
        setWakeWordStatus("Wake word detected");
      }
    };
    recognition.onerror = (event: any) => {
      const reason = event.error === "not-allowed" ? "Microphone access denied — wake word disabled" : `Wake detector error: ${event.error}`;
      setWakeWordStatus(reason);
    };
    recognition.onend = () => {
      if (!stopped) window.setTimeout(() => {
        try { recognition.start(); } catch { /* browser restart race */ }
      }, 500);
    };
    try { recognition.start(); } catch { setWakeWordStatus("Microphone detector could not start"); }
    return () => {
      stopped = true;
      try { recognition.abort(); } catch { /* already stopped */ }
    };
  }, [modelConfig.wakeWordEnabled, modelConfig.wakeWordSensitivity, isVoiceModalOpen, nativeWakeAvailable, speechBusy, externalCallBlocked]);

  // Log an activity entry helper
  const addActivityLog = (action: string, status: ActivityLog["status"], category: ActivityLog["category"], latencyMs: number, details?: any) => {
    const newLog: ActivityLog = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" }),
      action,
      status,
      category,
      latencyMs,
      details,
    };
    setActivityLogs((prev) => [newLog, ...prev.slice(0, 49)]);
  };

  // Add new Memory
  const handleAddMemory = (memory: MemoryItem) => {
    if (isDuplicateMemory(memory, memories)) return;
    setMemories((prev) => isDuplicateMemory(memory, prev) ? prev : [memory, ...prev]);
    addActivityLog("memory_synapse_injected", "SUCCESS", "MEMORY_SYNC", 24, { sourceId: memory.sourceId, tag: memory.tag });
  };

  // Delete Memory
  const handleDeleteMemory = (id: string) => {
    setMemories((prev) => prev.filter((m) => m.id !== id));
    addActivityLog("memory_synapse_purged", "INFO", "MEMORY_SYNC", 12, { memoryId: id });
  };

  // Purge temporary cache
  const handlePurgeCache = () => {
    sessionStorage.clear();
    if ("caches" in window) {
      window.caches.keys().then((names) => Promise.all(names.map((name) => window.caches.delete(name))));
    }
    addActivityLog("browser_cache_cleared", "SUCCESS", "CORE_SYS", 0, { durableStatePreserved: true });
    alert("Browser session and Cache Storage entries cleared. Durable memories remain intact.");
  };

  // Add Task
  const handleAddTask = (task: SystemTask) => {
    setTasks((prev) => [task, ...prev]);
    addActivityLog("task_dispatched", "SUCCESS", "TOOL_CALL", 18, { title: task.title, priority: task.priority });
  };

  // Update Task Status
  const handleUpdateTaskStatus = (id: string, status: SystemTask["status"]) => {
    setTasks((prev) =>
      prev.map((t) => (t.id === id ? { ...t, status, progress: status === "COMPLETED" ? 100 : 50 } : t))
    );
    addActivityLog("task_state_updated", "SUCCESS", "TOOL_CALL", 14, { taskId: id, newStatus: status });
  };

  // Add Device
  const handleAddDevice = (device: DeviceNode) => {
    setDevices((prev) => [device, ...prev]);
    addActivityLog("device_enrolled", "SUCCESS", "DEVICE", 55, { deviceName: device.name, ip: device.ip });
  };

  // Toggle Device status
  const handleToggleDeviceStatus = (id: string) => {
    setDevices((prev) =>
      prev.map((d) => (d.id === id ? { ...d, status: d.status === "ONLINE" ? "OFFLINE" : "ONLINE" } : d))
    );
  };

  // Add Rule
  const handleAddRule = (rule: AutomationRule) => {
    setRules((prev) => [rule, ...prev]);
    addActivityLog("logic_rule_deployed", "SUCCESS", "CORE_SYS", 32, { ruleName: rule.name });
  };

  // Toggle Rule
  const handleToggleRule = (id: string) => {
    setRules((prev) =>
      prev.map((r) => (r.id === id ? { ...r, enabled: !r.enabled, status: !r.enabled ? "ACTIVE" : "STANDBY" } : r))
    );
  };

  // Execute Rule manually
  const handleExecuteRule = (id: string) => {
    setRules((prev) =>
      prev.map((r) =>
        r.id === id
          ? {
              ...r,
              executionCount: r.executionCount + 1,
              lastExecuted: "Just now",
            }
          : r
      )
    );
    addActivityLog("rule_manual_trigger", "SUCCESS", "CORE_SYS", 64, { ruleId: id });
  };

  // Update Engine config
  const handleUpdateConfig = (updated: Partial<ModelEngineConfig>) => {
    setModelConfig((prev) => ({ ...prev, ...updated }));
    addActivityLog("engine_config_calibrated", "SUCCESS", "CORE_SYS", 10, updated);
  };

  // Reset all to factory baseline (Protocol Omega)
  const handleResetAllData = async () => {
    await GeminiService.clearServerState();
    setMemories(INITIAL_MEMORIES);
    setTasks(INITIAL_TASKS);
    setDevices(INITIAL_DEVICES);
    setRules(INITIAL_RULES);
    setActivityLogs(INITIAL_ACTIVITY_LOGS);
    setModelConfig(INITIAL_MODEL_CONFIG);
    setOperator(INITIAL_OPERATOR);
    GeminiService.saveMemories(INITIAL_MEMORIES);
    addActivityLog("protocol_omega_executed", "SUCCESS", "CORE_SYS", 120, { status: "FACTORY_ZERO" });
  };

  // Execute quick text command
  const handleExecuteCommand = async (cmd: string) => {
    setPendingVoicePrompt(cmd);
    openVoiceCommandCenter("quick-command");
  };

  // Autonomous Proactive Engagement Loop
  useEffect(() => {
    if (modelConfig.proactiveMode !== "ACTIVE") return;

    // A free Gemini project may permit only a small number of daily requests.
    // Do not let an old 30-second saved setting silently consume that budget.
    const intervalMs = Math.max(60 * 60_000, (modelConfig.proactiveIntervalSeconds || 3600) * 1000);

    const runCheck = async () => {
      if (proactiveCheckInFlightRef.current) return;
      proactiveCheckInFlightRef.current = true;
      try {
        const pulse = await GeminiService.runProactivePulse(
          { activeScreen: currentScreen, taskCount: tasks.length },
          tasks,
          devices
        );

        if (pulse.text && modelConfig.proactiveMode !== "QUIET") {
          setProactiveAlert({
            id: `alert-${Date.now()}`,
            text: pulse.text,
            type: pulse.type || "insight",
            timestamp: "Just now",
            read: false,
          });
          GeminiService.playTone("beep");
        }
      } catch (error) {
        if (serverHealth?.debugMode) console.warn("[MAX Proactive] Pulse failed", error);
      } finally {
        proactiveCheckInFlightRef.current = false;
      }
    };

    const timer = setInterval(runCheck, intervalMs);
    proactiveTimerRef.current = timer;

    return () => clearInterval(timer);
  }, [modelConfig.proactiveIntervalSeconds, modelConfig.proactiveMode, currentScreen, tasks, devices]);

  // Render Screen Switcher
  const renderScreen = () => {
    switch (currentScreen) {
      case "keys":
        return <KeysModelsScreen config={modelConfig} onUpdateConfig={handleUpdateConfig} wakeWordStatus={wakeWordStatus} />;
      case "comms":
        return <CommsScreen />;
      case "history":
        return <ChatHistoryScreen />;
      case "contacts":
        return <ContactsScreen onMessage={name => { setPendingVoicePrompt(`WhatsApp pe ${name} ko message bhejo`); setIsVoiceModalOpen(true); }} />;
      case "memory":
        return (
          <MemoryBankScreen
            memories={memories}
            onAddMemory={handleAddMemory}
            onDeleteMemory={handleDeleteMemory}
            onPurgeCache={handlePurgeCache}
            clockTimezone={modelConfig.clockTimezone || "Asia/Karachi"}
            onClockTimezoneChange={(clockTimezone) => handleUpdateConfig({ clockTimezone })}
          />
        );
      case "activity":
        return <ActivityPulseScreen logs={activityLogs} />;
      case "devices":
        return (
          <DeviceFleetScreen
            devices={devices}
            onAddDevice={handleAddDevice}
            onToggleDeviceStatus={handleToggleDeviceStatus}
          />
        );
      case "screen":
        return <ScreenControlScreen />;
      case "media":
        return <MediaMathScreen onMemoryAdded={handleAddMemory} />;
      case "rules":
        return (
          <AutomationRulesScreen
            rules={rules}
            onAddRule={handleAddRule}
            onToggleRule={handleToggleRule}
            onExecuteRule={handleExecuteRule}
          />
        );
      case "settings":
        return (
          <SettingsScreen
            operator={operator}
            onUpdateOperator={(up) => setOperator((prev) => ({ ...prev, ...up }))}
            config={modelConfig}
            onUpdateConfig={handleUpdateConfig}
            onOpenAuthModal={() => setIsAuthModalOpen(true)}
            onResetAllData={handleResetAllData}
            onSaveSettings={async () => {
              const saved = await GeminiService.saveAppState({ memories, operator, config: modelConfig, tasks, devices, rules, activityLogs });
              setServerSynced(saved); return saved;
            }}
          />
        );
      case "hub":
      default:
        return (
          <HubScreen
            tasks={tasks}
            onAddTask={handleAddTask}
            onUpdateTaskStatus={handleUpdateTaskStatus}
            contacts={contacts}
            serverHealth={serverHealth}
            activityLogs={activityLogs}
            memories={memories}
            onOpenVoiceModal={() => openVoiceCommandCenter("hub-button")}
            onExecuteCommand={handleExecuteCommand}
          />
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#070707] text-[#E8E6E3] cyber-grid flex flex-col font-sans selection:bg-[#FFC24B]/30 selection:text-[#FFC24B]">
      {/* Top Header Nav */}
      <Header
        currentScreen={currentScreen}
        onNavigate={(screen) => setCurrentScreen(screen)}
        onOpenVoiceModal={() => openVoiceCommandCenter("header-button")}
        onOpenAuthModal={() => setIsAuthModalOpen(true)}
        operator={operator}
        wakeWordActive={modelConfig.wakeWordEnabled}
        onToggleWakeWord={() => handleUpdateConfig({ wakeWordEnabled: !modelConfig.wakeWordEnabled })}
        wakeWordStatus={wakeWordStatus}
        proactiveActive={modelConfig.proactiveMode === "ACTIVE"}
        serverSynced={serverSynced}
      />

      {serverHealth && !serverHealth.configuredProviders.some((provider) => provider !== "elevenlabs") && (
        <div className="sticky top-[60px] z-20 border-b border-amber-500/40 bg-amber-950/90 px-4 py-2 text-center text-xs font-mono font-bold text-amber-300">
          ⚠ NO MODEL API KEY CONFIGURED — MAX is running on local fallback. Add a conversational provider key in Keys &amp; Models.
        </div>
      )}
      {serverHealth && serverHealth.configuredProviders.some((provider) => provider !== "elevenlabs") && !serverHealth.hasLiveModel && (
        <div className="sticky top-[60px] z-20 border-b border-amber-500/40 bg-amber-950/90 px-4 py-2 text-center text-xs font-mono font-bold text-amber-300">
          ⚠ {providerStatusMessage(serverHealth)}
        </div>
      )}

      <div className={`px-4 py-1 text-center text-[10px] font-mono ${serverSynced ? "text-emerald-400 bg-emerald-950/20" : "text-amber-400 bg-amber-950/20"}`}>
        MEMORY &amp; IDENTITY: {serverSynced ? "SYNCED TO SERVER" : "LOCAL ONLY (SERVER UNREACHABLE)"}
      </div>
      {modelConfig.wakeWordEnabled && /(denied|unsupported|error|could not)/i.test(wakeWordStatus) && (
        <div className="px-4 py-1.5 text-center text-[10px] font-mono text-red-300 bg-red-950/30 border-b border-red-500/30">
          WAKE WORD: {wakeWordStatus}
        </div>
      )}

      {/* Proactive Pop-in Banner */}
      <ProactiveBanner
        alert={proactiveAlert}
        onDismiss={() => setProactiveAlert(null)}
        onSpeak={(txt) =>
          speakAsMax(txt, {
            config: modelConfig,
            language: modelConfig.preferredLanguage === "roman-urdu" ? "roman-urdu" : modelConfig.preferredLanguage,
            priority: "background",
          })
        }
      />

      {/* Main Content Viewport */}
      {messageAlerts.error && <div role="status" className="mx-auto max-w-7xl px-4 pt-3 text-xs text-amber-300">{messageAlerts.error}</div>}
      {messageAlerts.notice && <WhatsAppAlertToast
        alert={messageAlerts.notice}
        onDismiss={messageAlerts.dismiss}
        onOpenComms={() => { setCurrentScreen("comms"); messageAlerts.dismiss(); }}
      />}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 py-6">
        {/* A broken optional panel must not take down navigation, alerts, or
            the global voice controls. Navigation remounts a clean boundary. */}
        <ErrorBoundary key={currentScreen}>{renderScreen()}</ErrorBoundary>
      </main>

      {/* Live Voice Interaction Modal */}
      {isVoiceModalOpen && <React.Suspense fallback={null}><AudioVoiceModal
        isOpen={isVoiceModalOpen}
        onClose={() => {
          setIsVoiceModalOpen(false);
          setWakeOpenedVoice(false);
          // A failed turn is shown inside the Command Center itself. It must
          // not leave a permanent global warning after the modal closes or a
          // provider/key subsequently recovers.
          GeminiService.getHealth().then(setServerHealth);
        }}
        memories={memories}
        modelConfig={modelConfig}
        onBeforeResumeListening={messageAlerts.drainBetweenTurns}
        onAppAction={action => { if (action === "contacts" || action === "history") setCurrentScreen(action); setIsVoiceModalOpen(action === "open-command-center"); }}
        onNewMemoryCreated={handleAddMemory}
        onMemoryDeleted={handleDeleteMemory}
        onConfigUpdated={handleUpdateConfig}
        autoStartListening={wakeOpenedVoice}
        initialPrompt={pendingVoicePrompt}
        onInitialPromptConsumed={() => setPendingVoicePrompt(null)}
        serverSynced={serverSynced}
        onVoiceTurnComplete={(latencyMs, engine) =>
          addActivityLog("voice_turn_audio_started", latencyMs <= 2500 ? "SUCCESS" : "WARN", "TOOL_CALL", latencyMs, { engine })
        }
        debugEnabled={serverHealth?.debugMode}
      /></React.Suspense>}

      {/* Auth & Operator Access Modal */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        currentOperator={operator}
        onLoginSuccess={(newOp) => setOperator(newOp)}
      />
    </div>
  );
}
