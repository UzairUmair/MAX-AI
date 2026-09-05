import { GoogleGenAI } from "@google/genai";
import { GEMINI_TTS_MODEL, GEMINI_TTS_VOICES, DEFAULT_GEMINI_TTS_VOICE } from "../../config/ttsDefaults";
import { TtsLanguage } from "../../types";

export interface GeminiTtsRequest {
  apiKey: string;
  speechText: string;
  language: TtsLanguage;
  voice?: string;
  style?: string;
  signal?: AbortSignal;
}

export interface GeminiAudioChunk {
  audio: Buffer;
  sampleRate: number;
  channels: number;
  mimeType: string;
}

function safeVoice(value?: string): string {
  return GEMINI_TTS_VOICES.find((voice) => voice.toLowerCase() === String(value || "").toLowerCase()) || DEFAULT_GEMINI_TTS_VOICE;
}

function directorPrompt(request: GeminiTtsRequest): string {
  const pronunciation = request.language === "urdu" || request.language === "roman-urdu" || request.language === "mixed"
    ? "Use natural Pakistani Urdu pronunciation, while preserving technology, product, and brand names in natural English."
    : request.language === "hindi" ? "Use clear natural Hindi pronunciation." : "Use natural conversational English pronunciation.";
  return `Generate only the spoken audio for MAX, a warm natural conversational AI assistant. Speak clearly with quick human conversational pacing. ${pronunciation} ${request.style ? `Style: ${request.style}.` : ""} Do not read these instructions aloud.\n\nTRANSCRIPT:\n${request.speechText}`;
}

function statusOf(error: any): number {
  return Number(error?.status || error?.statusCode || error?.response?.status || 0);
}

export function friendlyGeminiTtsError(error: any): Error & { status?: number } {
  const status = statusOf(error);
  const message = status === 401 || status === 403 ? "Gemini API key was rejected. Please reconnect it in Voice Settings."
    : status === 429 ? "Gemini TTS quota is currently exhausted. Please check your Google AI Studio quota or billing."
      : status >= 500 ? "Gemini TTS is temporarily unavailable. Please try again."
        : error?.name === "AbortError" ? "Speech was interrupted."
          : "Gemini TTS could not generate speech.";
  return Object.assign(new Error(message), { status: status || (error?.name === "AbortError" ? 499 : 502) });
}

export async function* streamGeminiTts(request: GeminiTtsRequest): AsyncGenerator<GeminiAudioChunk> {
  const client = new GoogleGenAI({ apiKey: request.apiKey });
  let emitted = false;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      // The Interactions endpoint is the preferred Gemini 3.1 TTS path. The
      // preview service can occasionally complete a stream without emitting an
      // audio delta, so the second attempt uses the documented GenerateContent
      // streaming endpoint for the same model instead of repeating the same
      // empty request path.
      if (attempt === 1) {
        const responseStream = await client.models.generateContentStream({
          model: GEMINI_TTS_MODEL,
          contents: [{ parts: [{ text: directorPrompt(request) }] }],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: safeVoice(request.voice) },
              },
            },
            abortSignal: request.signal,
          },
        });
        for await (const chunk of responseStream) {
          if (request.signal?.aborted) throw new DOMException("Aborted", "AbortError");
          for (const part of chunk.candidates?.[0]?.content?.parts || []) {
            const data = part.inlineData?.data;
            if (!data) continue;
            const audio = Buffer.from(data, "base64");
            if (!audio.length) continue;
            emitted = true;
            const mimeType = part.inlineData?.mimeType || "audio/L16;rate=24000";
            const sampleRate = Number(/rate=(\d+)/i.exec(mimeType)?.[1] || 24_000);
            yield { audio, sampleRate, channels: 1, mimeType };
          }
        }
        if (!emitted) throw Object.assign(new Error("Gemini TTS fallback stream completed without audio."), { status: 503 });
        return;
      }

      const stream = await client.interactions.create({
        model: GEMINI_TTS_MODEL,
        input: directorPrompt(request),
        response_format: { type: "audio" },
        generation_config: { speech_config: [{ voice: safeVoice(request.voice) }] },
        stream: true,
      }, { timeout: 30_000, maxRetries: 0, fetchOptions: request.signal ? { signal: request.signal } : undefined });
      for await (const event of stream) {
        if (request.signal?.aborted) throw new DOMException("Aborted", "AbortError");
        if (event.event_type !== "step.delta" || event.delta.type !== "audio" || !event.delta.data) continue;
        const audio = Buffer.from(event.delta.data, "base64");
        if (!audio.length) continue;
        emitted = true;
        yield {
          audio,
          sampleRate: event.delta.sample_rate || 24_000,
          channels: event.delta.channels || 1,
          mimeType: event.delta.mime_type || "audio/l16",
        };
      }
      if (!emitted) throw Object.assign(new Error("Gemini TTS stream completed without an audio delta."), { status: 503 });
      return;
    } catch (error: any) {
      const status = statusOf(error);
      const retryable = !emitted && attempt === 0 && !request.signal?.aborted && (!status || status >= 500);
      if (retryable) continue;
      throw friendlyGeminiTtsError(error);
    }
  }
}
