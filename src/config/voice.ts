export const MAX_VOICE_CONFIG = {
  provider: "gemini",
  voice: "Charon",
  model: "gemini-3.1-flash-tts-preview",
} as const;

export const MAX_VOICE_TEST_TEXT =
  "Good evening, sir. All systems are operational and ready for your command.";

export const MAX_VOICE_MIXED_TEST_TEXT =
  "Good evening, sir. Aapki meeting saat baje hai. Would you like me to set a reminder?";

export const MAX_VOICE_URDU_TEST_TEXT =
  "جی سر، تمام سسٹمز درست طریقے سے کام کر رہے ہیں۔";

export const MAX_VOICE_HINDI_TEST_TEXT =
  "जी सर, सभी सिस्टम सही तरीके से काम कर रहे हैं।";

export function resolveMaxVoiceId(configuredVoiceId?: string): string {
  return configuredVoiceId?.trim() || MAX_VOICE_CONFIG.voice;
}

export function isMaxVoiceConfigured(voiceId: string): boolean {
  return Boolean(voiceId);
}
