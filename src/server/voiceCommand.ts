export type VoiceCommandIntent = "OPEN_APP" | "PLAY_MEDIA" | "SEARCH" | "VOLUME" | "CLOSE_APP" | "UNKNOWN";

export interface KnownVoiceEntity {
  id: string;
  label: string;
  aliases: string[];
  kind: "app" | "web" | "system";
}

export interface VoiceCommandInterpretation {
  rawTranscript: string;
  normalizedTranscript: string;
  intent: VoiceCommandIntent;
  extractedEntity?: string;
  matchedEntity?: KnownVoiceEntity;
  confidence: number;
  query?: string;
  direction?: "up" | "down";
}

export const KNOWN_VOICE_ENTITIES: KnownVoiceEntity[] = [
  { id: "youtube", label: "YouTube", kind: "web", aliases: ["youtube", "you tube", "utube", "youtub", "iotob", "yootoob", "u tube"] },
  { id: "chrome", label: "Google Chrome", kind: "app", aliases: ["chrome", "google chrome", "crome", "krom", "browser", "mera browser"] },
  { id: "spotify", label: "Spotify", kind: "app", aliases: ["spotify", "spotfy", "spotifi", "spoti fy"] },
  { id: "whatsapp", label: "WhatsApp", kind: "app", aliases: ["whatsapp", "what s app", "whats app", "watsapp", "whatsap"] },
  { id: "vscode", label: "Visual Studio Code", kind: "app", aliases: ["vs code", "vscode", "visual studio code", "vs coat", "vs cold", "code editor"] },
  { id: "settings", label: "Windows Settings", kind: "system", aliases: ["settings", "setting", "windows settings", "system settings"] },
  { id: "calculator", label: "Calculator", kind: "system", aliases: ["calculator", "calc", "calcutor", "kalkulator"] },
  { id: "downloads", label: "Downloads", kind: "system", aliases: ["downloads", "download folder", "downloads folder", "meri downloads"] },
  { id: "google", label: "Google", kind: "web", aliases: ["google", "google search", "search engine"] },
  { id: "command-center", label: "Command Center", kind: "system", aliases: ["command center", "max", "max window", "max command center"] },
];

export function normalizeVoiceCommand(input: string): string {
  return String(input || "")
    .toLocaleLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/(.)\1{2,}/g, "$1$1")
    .replace(/\b(?:khol\s+do|khol\s+de|open\s+kar\s+do|open\s+kardo)\b/g, "kholo")
    .replace(/\b(?:band\s+kar\s+do|band\s+kardo|close\s+kar\s+do)\b/g, "band karo")
    .replace(/\b(?:play\s+kar\s+do|play\s+kardo|chala\s+do|chla\s+do|chlao|laga\s+do|laga\s+do|lagao)\b/g, "chalao")
    .replace(/\bph\b/g, "pe")
    .replace(/\b(?:talash\s+karo|dhondo|dhoondo|dhundo)\b/g, "search karo")
    .replace(/\s+/g, " ")
    .trim();
}

function levenshteinSimilarity(left: string, right: string): number {
  if (left === right) return 1;
  if (!left || !right) return 0;
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const previous = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (left[i - 1] === right[j - 1] ? 0 : 1));
      diagonal = previous;
    }
  }
  return 1 - row[right.length] / Math.max(left.length, right.length);
}

function phoneticKey(input: string): string {
  return normalizeVoiceCommand(input)
    .replace(/ph/g, "f")
    .replace(/(?:c|q)/g, "k")
    .replace(/(?:z|s)/g, "s")
    .replace(/(?:v|w)/g, "v")
    .replace(/[aeiouy\s]/g, "")
    .replace(/(.)\1+/g, "$1");
}

export function resolveVoiceEntity(input: string): { entity?: KnownVoiceEntity; confidence: number; matchedAlias?: string } {
  const query = normalizeVoiceCommand(input)
    .replace(/\b(?:app|application|please|plz|meri|mera|the|ko)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!query) return { confidence: 0 };

  const ranked = KNOWN_VOICE_ENTITIES.flatMap((entity) => entity.aliases.map((alias) => {
    const normalizedAlias = normalizeVoiceCommand(alias);
    const exact = query === normalizedAlias ? 1 : 0;
    const containment = query.includes(normalizedAlias) || normalizedAlias.includes(query) ? 0.92 : 0;
    const edit = levenshteinSimilarity(query, normalizedAlias);
    const phonetic = levenshteinSimilarity(phoneticKey(query), phoneticKey(normalizedAlias)) * 0.92;
    return { entity, alias, score: Math.max(exact, containment, edit, phonetic) };
  })).sort((left, right) => right.score - left.score);

  const best = ranked[0];
  if (!best || best.score < 0.55) return { confidence: best?.score || 0 };
  return { entity: best.entity, confidence: Number(best.score.toFixed(3)), matchedAlias: best.alias };
}

function removeActionWords(input: string): string {
  return input
    .replace(/\b(?:hey|max|please|plz|yaar|yar|bhai|meri|mera|open|launch|start|run|kholo|kholna|chalao|play|karo|kar|do|de|app|application|window)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function interpretVoiceCommand(input: string): VoiceCommandInterpretation {
  const normalizedTranscript = normalizeVoiceCommand(input);
  const base: VoiceCommandInterpretation = {
    rawTranscript: String(input || ""),
    normalizedTranscript,
    intent: "UNKNOWN",
    confidence: 0,
  };
  if (!normalizedTranscript) return base;

  if (/\bvolume\b/.test(normalizedTranscript)) {
    const direction = /\b(?:kam|down|decrease|lower|ghatao)\b/.test(normalizedTranscript) ? "down"
      : /\b(?:barhao|badhao|increase|up|tez|ziada|zyada)\b/.test(normalizedTranscript) ? "up" : undefined;
    return { ...base, intent: "VOLUME", confidence: direction ? 0.98 : 0.6, direction };
  }

  const youtubeEntity = KNOWN_VOICE_ENTITIES.find((entity) => entity.id === "youtube");
  const mentionsYouTube = /\b(?:youtube|you tube|utube|youtub|iotob|yootoob|u tube)\b/.test(normalizedTranscript)
    || /\b(?:latest|newest)\b.*\bvideo\b.*\b(?:play|chalao|chalaun|kholo)\b/.test(normalizedTranscript);
  const youtubeAction = /\b(?:search|find|dhundo|talash|chalao|chalaun|chala do|play|play karo|kholo|khol do|open)\b/.test(normalizedTranscript);
  const implicitYouTubeMedia = youtubeAction && /\b(?:song|gaana|gana|music|video|vlog|trailer|official|latest|newest)\b/.test(normalizedTranscript);
  if ((mentionsYouTube || implicitYouTubeMedia) && youtubeAction && youtubeEntity) {
    let query = normalizedTranscript
      .replace(/\b(?:youtube|you tube|utube|youtub|iotob|yootoob|u tube)\b/g, " ")
      .replace(/\b(?:search|find|dhundo|talash|chalao|chalaun|chala do|play|play karo|kholo|khol do|open|karo|kar do)\b/g, " ")
      .replace(/\b(?:pe|par|per)\b/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    query = query.replace(/^(latest|newest)\s+(.+)$/, "$2 $1");
    return {
      ...base,
      intent: query ? "SEARCH" : "OPEN_APP",
      extractedEntity: "youtube",
      matchedEntity: youtubeEntity,
      confidence: 0.99,
      query,
    };
  }

  const searchMarker = /\b(?:search|find|dhundo|talash)\b/;
  if (searchMarker.test(normalizedTranscript)) {
    const withoutAction = normalizedTranscript.replace(/\b(?:search\s+karo|search|find|dhundo|talash|karo|kar do)\b/g, " ").replace(/\s+/g, " ").trim();
    const [possibleEntity, ...queryParts] = withoutAction.split(/\s+pe\s+/);
    const resolved = resolveVoiceEntity(possibleEntity);
    const query = queryParts.join(" pe ").trim() || (resolved.entity ? "" : withoutAction);
    return {
      ...base,
      intent: "SEARCH",
      extractedEntity: possibleEntity,
      matchedEntity: resolved.entity,
      confidence: resolved.entity ? resolved.confidence : 0.62,
      query,
    };
  }

  const closeIntent = /\b(?:close|band karo|band|quit|exit)\b/.test(normalizedTranscript);
  const playIntent = /\b(?:chalao|chalaun|play)\b/.test(normalizedTranscript);
  const openIntent = /\b(?:open|launch|start|run|kholo|kholna)\b/.test(normalizedTranscript);
  if (closeIntent || playIntent || openIntent) {
    const extractedEntity = removeActionWords(normalizedTranscript.replace(/\b(?:band karo|band|close|quit|exit)\b/g, " "));
    const resolved = resolveVoiceEntity(extractedEntity);
    return {
      ...base,
      intent: closeIntent ? "CLOSE_APP" : playIntent ? "PLAY_MEDIA" : "OPEN_APP",
      extractedEntity,
      matchedEntity: resolved.entity,
      confidence: resolved.confidence,
    };
  }

  return base;
}
