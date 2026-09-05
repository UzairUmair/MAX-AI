import { GoogleGenAI } from "@google/genai";
import { romanizeUrduScript } from "../../utils/romanUrdu";

const STT_MODEL = "gemini-3.5-flash-lite";

export async function transcribeElevenLabsAudio(params: {
  audioBase64: string;
  mimeType: string;
  apiKey: string;
  romanUrdu?: boolean;
}): Promise<{ text: string; modelUsed: string }> {
  const { audioBase64, mimeType, apiKey, romanUrdu = true } = params;
  if (!apiKey) throw new Error("ElevenLabs API key is not configured");
  if (!/^audio\//i.test(mimeType)) throw new Error("Unsupported microphone audio format");
  const extension = mimeType.includes("ogg") ? "ogg" : mimeType.includes("mpeg") || mimeType.includes("mp3") ? "mp3" : "webm";
  const form = new FormData();
  form.append("file", new Blob([Buffer.from(audioBase64, "base64")], { type: mimeType }), `speech.${extension}`);
  form.append("model_id", "scribe_v2");
  // Lock Pakistani voice sessions to Urdu. Scribe accepts ISO-639-3 and this
  // prevents an Urdu speaker from being displayed as Hindi/Devanagari.
  if (romanUrdu) form.append("language_code", "urd");
  // Preserve short Urdu connector words; they are meaningful even when an
  // English-centric recognizer might classify them as disfluencies.
  form.append("no_verbatim", "false");
  form.append("tag_audio_events", "false");
  const response = await fetch("https://api.elevenlabs.io/v1/speech-to-text", {
    method: "POST",
    headers: { "xi-api-key": apiKey },
    body: form,
    signal: AbortSignal.timeout(2_800),
  });
  const data: any = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`ElevenLabs speech recognition failed (HTTP ${response.status})`);
  let text = String(data.text || "").replace(/\([^)]*\)|\[[^\]]*\]/g, " ").replace(/\s+/g, " ").trim();
  if (romanUrdu) text = romanizeUrduScript(text);
  if (!text) throw new Error("No clear speech detected");
  return { text, modelUsed: "elevenlabs-scribe-v2" };
}

export async function transcribeGeminiAudio(params: {
  audioBase64: string;
  mimeType: string;
  apiKey: string;
  romanUrdu?: boolean;
}): Promise<{ text: string; modelUsed: string }> {
  const { audioBase64, mimeType, apiKey, romanUrdu = true } = params;
  if (!apiKey) throw new Error("Gemini API key is not configured");
  if (!/^audio\//i.test(mimeType)) throw new Error("Unsupported microphone audio format");
  if (!audioBase64 || audioBase64.length > 18_000_000) throw new Error("Microphone recording is empty or too large");

  const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 5_000 } });
  const instruction = romanUrdu
    ? `Transcribe this Pakistani speaker accurately. The speaker may use Urdu, Roman Urdu, Hindi, and English in the same sentence. Return only the spoken words as natural Roman Urdu written in Latin/English letters, like a Pakistani WhatsApp message. Preserve English app and product names exactly, especially commands such as VS Code, Chrome, WhatsApp, YouTube, Spotify, open, close, start, and stop. Never translate the meaning, answer the speaker, add punctuation commentary, or use Arabic Urdu script. If there is no intelligible speech, return exactly NO_SPEECH.`
    : `Transcribe the attached speech verbatim. It may mix English, Urdu, and Hindi. Return only the transcript with no commentary. If there is no intelligible speech, return exactly NO_SPEECH.`;

  const response = await ai.models.generateContent({
    model: STT_MODEL,
    contents: [{
      role: "user",
      parts: [
        { inlineData: { mimeType, data: audioBase64 } },
        { text: instruction },
      ],
    }],
    config: {
      temperature: 0,
      maxOutputTokens: 160,
      // Transcription is extraction, not reasoning. Minimal thinking keeps
      // the recorder fallback conversationally responsive.
      thinkingConfig: { thinkingLevel: "MINIMAL" as any },
    },
  });

  let text = String(response.text || "")
    .replace(/^```(?:text)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .replace(/^['\"]|['\"]$/g, "")
    .trim();
  if (romanUrdu) text = romanizeUrduScript(text);
  if (!text || /^NO[_ ]SPEECH[.!]?$/i.test(text)) throw new Error("No clear speech detected");
  return { text, modelUsed: STT_MODEL };
}
