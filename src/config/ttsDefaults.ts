import { ModelEngineConfig, TtsLanguage, TtsProviderId } from "../types";

export const TTS_PROFILE_VERSION = 8;
export const GEMINI_TTS_MODEL = "gemini-3.1-flash-tts-preview";
export const DEFAULT_GEMINI_TTS_VOICE = "Charon";
export const GEMINI_TTS_VOICES = ["Charon", "Achird", "Zubenelgenubi", "Sulafat", "Iapetus", "Kore", "Puck"] as const;

export const RECOMMENDED_TTS_DEFAULTS: Partial<ModelEngineConfig> = {
  ttsProfileVersion: TTS_PROFILE_VERSION,
  ttsPrimaryProvider: "gemini",
  ttsSecondaryProvider: "none",
  ttsThirdProvider: "none",
  ttsEmergencyFallback: "none",
  ttsAutomaticFallback: false,
  ttsAudioFormat: "pcm",
  ttsEnglishProvider: "gemini",
  ttsEnglishModel: GEMINI_TTS_MODEL,
  ttsEnglishVoiceId: DEFAULT_GEMINI_TTS_VOICE,
  ttsRomanUrduProvider: "gemini",
  ttsRomanUrduModel: GEMINI_TTS_MODEL,
  ttsRomanUrduVoiceId: DEFAULT_GEMINI_TTS_VOICE,
  ttsHindiProvider: "gemini",
  ttsHindiModel: GEMINI_TTS_MODEL,
  ttsHindiVoiceId: DEFAULT_GEMINI_TTS_VOICE,
  ttsUrduProvider: "gemini",
  ttsUrduModel: GEMINI_TTS_MODEL,
  ttsUrduVoiceId: DEFAULT_GEMINI_TTS_VOICE,
};

export function migrateTtsConfig(config: ModelEngineConfig): ModelEngineConfig {
  if ((config.ttsProfileVersion || 0) >= TTS_PROFILE_VERSION) return config;
  const { ttsGatewayUrl: _retiredGatewayUrl, ...withoutGateway } = config as ModelEngineConfig & { ttsGatewayUrl?: string };
  const requestedVoice = config.ttsRomanUrduVoiceId || config.ttsEnglishVoiceId || DEFAULT_GEMINI_TTS_VOICE;
  const voiceId = GEMINI_TTS_VOICES.some((voice) => voice.toLowerCase() === requestedVoice.toLowerCase())
    ? GEMINI_TTS_VOICES.find((voice) => voice.toLowerCase() === requestedVoice.toLowerCase())!
    : DEFAULT_GEMINI_TTS_VOICE;
  return {
    ...withoutGateway,
    ...RECOMMENDED_TTS_DEFAULTS,
    ttsEnglishVoiceId: voiceId,
    ttsHindiVoiceId: voiceId,
    ttsUrduVoiceId: voiceId,
    ttsRomanUrduVoiceId: voiceId,
  } as ModelEngineConfig;
}

export function languageConfigKey(language: TtsLanguage): "English" | "Hindi" | "Urdu" | "RomanUrdu" {
  if (language === "hindi") return "Hindi";
  if (language === "urdu") return "Urdu";
  if (language === "roman-urdu" || language === "mixed") return "RomanUrdu";
  return "English";
}

export function configuredLanguageRoute(config: ModelEngineConfig, language: TtsLanguage): {
  provider: TtsProviderId;
  model: string;
  voiceId: string;
} {
  const key = languageConfigKey(language);
  const languageProvider = config[`tts${key}Provider` as keyof ModelEngineConfig] as TtsProviderId;
  const provider = languageProvider && languageProvider !== "automatic"
    ? languageProvider
    : config.ttsPrimaryProvider;
  return {
    provider: provider === "automatic" ? "gemini" : provider,
    model: String(config[`tts${key}Model` as keyof ModelEngineConfig] || ""),
    voiceId: String(config[`tts${key}VoiceId` as keyof ModelEngineConfig] || ""),
  };
}
