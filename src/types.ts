export type NavScreen = 
  | 'hub' 
  | 'keys' 
  | 'comms'
  | 'history'
  | 'contacts'
  | 'memory' 
  | 'activity' 
  | 'devices' 
  | 'screen'
  | 'media'
  | 'rules' 
  | 'settings';

export type ProviderId = 'gemini' | 'openai' | 'anthropic' | 'groq' | 'xai' | 'elevenlabs';

export type TtsLanguage = 'auto' | 'english' | 'hindi' | 'urdu' | 'roman-urdu' | 'mixed';
export type TtsProviderId = 'automatic' | 'gemini' | 'browser' | 'none';
export type TtsAudioFormat = 'pcm' | 'mp3' | 'opus';

export interface ProviderKeyStatus {
  provider: ProviderId;
  configured: boolean;   // true if a key is stored server-side
  lastFour?: string;     // masked, last 4 chars only, never the full key
  lastTestedAt?: string;
  lastTestOk?: boolean;
}

export interface EngineModelItem {
  id: string;
  name: string;
  provider: ProviderId;
  tier: string;
  description?: string;
  configured?: boolean;
}

export interface WhatsAppMessage {
  id: string;
  direction: 'inbound' | 'outbound';
  from: string;
  to: string;
  body: string;
  timestamp: string;
  status: 'QUEUED' | 'SENT' | 'DELIVERED' | 'READ' | 'FAILED' | 'RECEIVED';
  senderName?: string;
  messageType?: 'text' | 'extendedText' | 'image' | 'video' | 'audio' | 'document' | 'sticker';
}

export type WhatsAppConnectionState =
  | 'DISCONNECTED'
  | 'INITIALIZING'
  | 'WAITING_FOR_QR'
  | 'CONNECTING'
  | 'CONNECTED'
  | 'RECONNECTING'
  | 'LOGGED_OUT'
  | 'ERROR';

export interface WhatsAppSettings {
  enabled: boolean;
  autoReconnect: boolean;
  aiAutoReply: boolean;
  allowOwnerCommands: boolean;
  allowUnknownContacts: boolean;
  ignoreGroupChats: boolean;
  showTypingIndicator: boolean;
  markMessagesRead: boolean;
  ownerNumber: string;
  allowedNumbers: string[];
}

export interface WhatsAppConfigStatus {
  configured: boolean;
  connected: boolean;
  state: WhatsAppConnectionState;
  qrDataUrl?: string;
  phone?: string;
  displayName?: string;
  transport: 'WHATSAPP WEB / BAILEYS';
  sessionStored: boolean;
  lastError?: string;
  reconnectAttempt: number;
  settings: WhatsAppSettings;
  diagnostics?: {
    listenerAttached: boolean;
    upsertEvents: number;
    acceptedIncoming: number;
    decryptionFailures: number;
    lastIncomingAt?: number;
    lastDecryptionFailureAt?: number;
  };
}

export type MemoryTag = 'USER_CHAT' | 'WEB_SCRAPE' | 'SYS_AUTONOMOUS' | 'CORE_RULE' | 'DEVICE_SYNC' | 'FACT';

export interface MemoryItem {
  id: string;
  sourceId: string; // e.g. "MEM-A8F9"
  tag: MemoryTag;
  category: 'User Preferences' | 'Factual Knowledge' | 'System Rules' | 'Temporary Cache' | 'Projects';
  timestamp: string;
  content: string;
  pinned?: boolean;
  importance: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  syncedToCloud?: boolean;
}

export interface SystemTask {
  id: string;
  title: string;
  priority: 'P1' | 'P2' | 'P3' | 'P4';
  progress: number;
  status: 'IN_PROGRESS' | 'COMPLETED' | 'STANDBY' | 'PAUSED';
  category: string;
  eta: string;
}

export interface ContactNode {
  id: string;
  name: string;
  role: string;
  authLevel: number;
  status: 'ONLINE' | 'STANDBY' | 'OFFLINE';
  avatarInitials: string;
  lastPing: string;
}

export interface ActivityLog {
  id: string;
  timestamp: string;
  action: string;
  status: 'SUCCESS' | 'INFO' | 'WARN' | 'ERROR' | 'TIMEOUT';
  category: 'TOOL_CALL' | 'CORE_SYS' | 'MEMORY_SYNC' | 'DEVICE' | 'ALERT' | 'COMMS';
  latencyMs: number;
  details?: Record<string, any> | string;
}

export interface DeviceNode {
  id: string;
  name: string;
  os: string;
  ip: string;
  location: string;
  battery?: number;
  isPrimary?: boolean;
  pushEnabled?: boolean;
  status: 'ONLINE' | 'STANDBY' | 'OFFLINE';
  uptime: string;
  role: string;
  lastSync: string;
  automationsCount?: number;
}

export interface AutomationRule {
  id: string;
  name: string;
  enabled: boolean;
  triggerType: 'SENSOR' | 'SCHEDULE_CRON' | 'EVENT' | 'THRESHOLD';
  triggerCondition: string;
  actionExecution: string;
  lastExecuted: string;
  executionCount: number;
  status: 'ACTIVE' | 'STANDBY' | 'DISABLED';
}

export interface ModelEngineConfig {
  activeEngine: string | { provider: ProviderId; model: string };
  geminiModelProfileVersion?: number;
  publicApiEngineEnabled?: boolean;
  publicApiProviders?: Record<string, boolean>;
  publicApiProfileVersion?: number;
  reasoningLevel: 'HIGH' | 'LOW' | 'MINIMAL';
  useSearchGrounding: boolean;
  useMapsGrounding: boolean;
  ttsEnabled: boolean;
  ttsProfileVersion?: number;
  ttsLogicalVoice: 'MAX';
  ttsPrimaryProvider: TtsProviderId;
  ttsSecondaryProvider: TtsProviderId;
  ttsThirdProvider: TtsProviderId;
  ttsEmergencyFallback: 'browser' | 'none';
  ttsAutomaticFallback: boolean;
  ttsAutoLanguageDetection: boolean;
  ttsRomanUrduOptimization: boolean;
  ttsStreaming: boolean;
  ttsCacheCommonResponses: boolean;
  ttsSpeechSpeed: number;
  ttsVolume: number;
  ttsPitch: number;
  ttsTimeoutMs: number;
  ttsRetryCount: number;
  ttsAudioFormat: TtsAudioFormat;
  ttsEnglishProvider: TtsProviderId;
  ttsHindiProvider: TtsProviderId;
  ttsUrduProvider: TtsProviderId;
  ttsRomanUrduProvider: TtsProviderId;
  ttsEnglishModel: string;
  ttsHindiModel: string;
  ttsUrduModel: string;
  ttsRomanUrduModel: string;
  ttsEnglishVoiceId: string;
  ttsHindiVoiceId: string;
  ttsUrduVoiceId: string;
  ttsRomanUrduVoiceId: string;
  personaMode?: 'natural' | 'tactical' | 'custom' | 'dost';
  personaProfileVersion?: number;
  customSystemPrompt?: string;
  preferredLanguage?: 'auto' | 'english' | 'roman-urdu';
  clockTimezone?: string;
  debugIntentLogging?: boolean;
  sttEngine: 'gemini-whisper' | 'deepgram' | 'browser';
  wakeWordEnabled: boolean;
  wakeWordSensitivity: number; // 0.0 - 1.0
  voiceIdleTimeoutSeconds?: number;
  proactiveIntervalSeconds: number; // e.g. 45
  proactiveMode: 'ACTIVE' | 'QUIET' | 'STANDBY';
  notifications: {
    criticalFaults: boolean;
    missionUpdates: boolean;
    securityBreaches: boolean;
    marketingComms: boolean;
  };
}

export interface OperatorProfile {
  id: string;
  callsign: string;
  name: string;
  email: string;
  role: string;
  clearance: string; // "L5 CLEARANCE"
  rootAccess: boolean;
  avatar: string;
}

export interface ProactiveAlert {
  id: string;
  text: string;
  type: 'insight' | 'task' | 'memory' | 'device' | 'warning';
  timestamp: string;
  read: boolean;
}
