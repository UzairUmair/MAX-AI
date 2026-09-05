import { ModelEngineConfig, TtsLanguage } from "../../types";
import { DEFAULT_GEMINI_TTS_VOICE, GEMINI_TTS_MODEL } from "../../config/ttsDefaults";
import { keyStore } from "../keyStore";
import { normalizeSpeechText } from "./speechTextNormalizer";
import { streamGeminiTts } from "./geminiTts";

export interface UniversalTtsInput {
  text?: string;
  displayText?: string;
  speechText?: string;
  language?: TtsLanguage;
  voiceId?: string;
  style?: string;
}

export class UniversalTtsService {
  static getStatus(_config?: ModelEngineConfig) {
    const key = keyStore.getStatus("gemini");
    return {
      provider: "gemini",
      model: GEMINI_TTS_MODEL,
      configured: key.configured,
      lastFour: key.lastFour,
      lastTestedAt: key.lastTestedAt,
      lastTestOk: key.lastTestOk,
      outputFormat: "pcm_s16le",
      sampleRate: 24_000,
      channels: 1,
    };
  }

  static createStream(config: ModelEngineConfig, input: UniversalTtsInput, signal?: AbortSignal) {
    const apiKey = keyStore.getKey("gemini");
    if (!apiKey) throw Object.assign(new Error("Connect a Gemini API key in Voice Settings first."), { status: 400 });
    const displayText = String(input.displayText || input.text || "").trim();
    if (!displayText) throw Object.assign(new Error("Speech text is required."), { status: 400 });
    if (displayText.length > 12000 || String(input.speechText || "").length > 12000) throw Object.assign(new Error("Speech text exceeds the 12,000 character playback limit. Split it into smaller passages."), { status: 413 });
    const normalized = input.speechText
      ? { displayText, speechText: String(input.speechText).trim(), language: input.language || "auto" as TtsLanguage, confidence: 1 }
      : normalizeSpeechText(displayText, input.language || "auto");
    const voice = input.voiceId || config.ttsEnglishVoiceId || DEFAULT_GEMINI_TTS_VOICE;
    return {
      ...normalized,
      provider: "gemini",
      model: GEMINI_TTS_MODEL,
      voiceId: voice,
      chunks: streamGeminiTts({ apiKey, speechText: normalized.speechText, language: normalized.language, voice, style: input.style, signal }),
    };
  }
}
