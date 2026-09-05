import { TtsLanguage } from "../../types";

const PROTECTED_TERMS = [
  "YouTube", "Google", "Gemini", "ChatGPT", "MAX", "Windows", "Android", "Chrome", "Firefox",
  "GitHub", "Firebase", "Supabase", "Bluetooth", "Wi-Fi", "API", "GPU", "CPU", "RAM", "SSD",
  "NVIDIA", "AMD", "Intel", "Spotify", "WhatsApp", "Instagram", "Facebook", "TikTok", "Gmail",
  "Discord", "Steam", "Minecraft", "Palworld", "Battery", "Volume", "File",
];

const URDU_MARKERS = new Set([
  "aap", "ap", "main", "mai", "mein", "mene", "maine", "kya", "kia", "kiya", "kyu", "kyun",
  "nahi", "nai", "nh", "haan", "han", "acha", "accha", "bohat", "bahut", "kaise", "kese",
  "kar", "ker", "kr", "raha", "rha", "rahi", "rhi", "hoon", "hun", "hai", "hain", "hy", "he",
  "gaya", "gayi", "gayee", "reh", "thora", "doon", "karo", "aaj", "ab",
]);

const PHRASES: Array<[RegExp, string]> = [
  [/\bopen\s+kar\s+raha\s+(?:hoon|hun)\b/gi, "اوپن کر رہا ہوں"],
  [/\bopen\s+ho\s+gaya\s+(?:hai|hy|he)\b/gi, "اوپن ہو گیا ہے"],
  [/\bconnect\s+nahi\s+ho\s+raha\b/gi, "کنیکٹ نہیں ہو رہا"],
  [/\bconnect\s+ho\s+gaya\s+(?:hai|hy|he)\b/gi, "کنیکٹ ہو گیا ہے"],
  [/\bho\s+gaya\s+(?:hai|hy|he)\b/gi, "ہو گیا ہے"],
  [/\bho\s+gayi\s+(?:hai|hy|he)\b/gi, "ہو گئی ہے"],
  [/\breh\s+gayi\s+(?:hai|hy|he)\b/gi, "رہ گئی ہے"],
  [/\bconnect\s+kar\s+doon\b/gi, "کنیکٹ کر دوں"],
  [/\bincrease\s+kar\s+doon\b/gi, "increase کر دوں"],
  [/\bopen\s+karo\b/gi, "اوپن کرو"],
  [/\bband\s+karo\b/gi, "بند کرو"],
  [/\bchalao\b/gi, "چلاؤ"],
  [/\bbatao\b/gi, "بتاؤ"],
  [/\bdikhao\b/gi, "دکھاؤ"],
];

const WORDS: Record<string, string> = {
  main: "میں", mai: "میں", mein: "میں", mene: "میں نے", maine: "میں نے",
  aap: "آپ", ap: "آپ", ka: "کا", ki: "کی", ke: "کے", ko: "کو",
  aaj: "آج", ab: "اب", kya: "کیا", kia: "کیا", kiya: "کیا", kyu: "کیوں", kyun: "کیوں",
  nahi: "نہیں", nai: "نہیں", nh: "نہیں", han: "ہاں", haan: "ہاں",
  acha: "اچھا", accha: "اچھا", bohat: "بہت", bahut: "بہت", thora: "تھوڑا",
  kese: "کیسے", kaise: "کیسے", kar: "کر", ker: "کر", kr: "کر", raha: "رہا", rha: "رہا",
  rahi: "رہی", rhi: "رہی", hoon: "ہوں", hun: "ہوں", hai: "ہے", hy: "ہے", he: "ہے", hain: "ہیں",
  ho: "ہو", gaya: "گیا", gayi: "گئی", gayee: "گئی", reh: "رہ", doon: "دوں",
};

export interface NormalizedSpeechText {
  displayText: string;
  speechText: string;
  language: TtsLanguage;
  confidence: number;
}

function cleanForSpeech(text: string): string {
  return String(text || "")
    .replace(/```[\s\S]*?```/g, " Code example is shown on screen. ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/https?:\/\/\S+/gi, " link ")
    .replace(/[*#_>[\]]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectSpeechLanguage(text: string): TtsLanguage {
  if (/[\u0600-\u06ff]/u.test(text)) return /[A-Za-z]/.test(text) ? "mixed" : "urdu";
  if (/[\u0900-\u097f]/u.test(text)) return /[A-Za-z]/.test(text) ? "mixed" : "hindi";
  const tokens = text.toLowerCase().match(/[a-z]+/g) || [];
  const markerCount = tokens.filter((token) => URDU_MARKERS.has(token)).length;
  return markerCount >= 2 || (markerCount >= 1 && tokens.length <= 5) ? "roman-urdu" : "english";
}

export function normalizeRomanUrdu(text: string): string {
  const placeholders = new Map<string, string>();
  let output = text;
  const protect = (value: string) => {
    const key = `ZZPROTECTED${placeholders.size}ZZ`;
    placeholders.set(key, value);
    return key;
  };
  output = output.replace(/https?:\/\/\S+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}|(?:[A-Za-z]:\\|\/)[^\s]+/g, protect);
  for (const term of PROTECTED_TERMS) {
    output = output.replace(new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "gi"), (match) => protect(match));
  }
  for (const [pattern, replacement] of PHRASES) output = output.replace(pattern, replacement);
  output = output.replace(/\b[A-Za-z]+\b/g, (word) => WORDS[word.toLowerCase()] || word);
  output = output.replace(/,\s*/g, "، ").replace(/\?/g, "؟").replace(/\s+([۔؟!])/g, "$1").trim();
  output = output.replace(/[.]+$/, "۔");
  if (!/[۔؟!?]$/.test(output)) output += "۔";
  for (const [key, value] of placeholders) output = output.replaceAll(key, value);
  return output;
}

export function normalizeSpeechText(displayText: string, requested: TtsLanguage = "auto"): NormalizedSpeechText {
  const cleaned = cleanForSpeech(displayText);
  const detected = requested === "auto" ? detectSpeechLanguage(cleaned) : requested;
  const shouldNormalize = detected === "roman-urdu" || detected === "mixed";
  return {
    displayText,
    speechText: shouldNormalize ? normalizeRomanUrdu(cleaned) : cleaned,
    language: detected,
    confidence: shouldNormalize ? 0.86 : 1,
  };
}
