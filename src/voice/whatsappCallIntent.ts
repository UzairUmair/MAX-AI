export function parseWhatsAppCall(input: string): { query: string; video: boolean } | null {
  const text = input.normalize("NFKC").toLowerCase()
    // Speech-to-text commonly stretches the final vowel ("lagaao") or
    // compresses it ("lagao"). Normalize only the call verb, before the
    // strict intent grammar decides whether this is an actual call request.
    .replace(/\blag+a+o+\b/g, "lagao")
    .replace(/\blag+a+\s+do\b/g, "laga do")
    .replace(/^(?:hey\s+)?max[\s,:]*/i, "").replace(/[.!?]+$/, "").trim();
  if (/\b(?:not|dont|don't|never|nahi|nahin|mat|can|could|how|code|function|api)\b/.test(text)) return null;
  const clean = text.replace(/^(?:please\s+)?whatsapp\s+(?:pe|par|ph)\s+/, "").replace(/\s+(?:on whatsapp|whatsapp (?:pe|par|ph))$/, "");
  const match = clean.match(/^(.+?)\s+ko\s+(?:whatsapp\s+)?(?:(voice|video)\s+)?(?:call|phone)\s+(?:lagao|laga do|karo|kero|kar do|ker do|mila do)$/)
    || clean.match(/^(?:(voice|video)\s+)?call\s+(.+)$/);
  if (!match) return null;
  const english = /^(?:voice |video )?call\s/.test(clean);
  return { query: (english ? match[2] : match[1]).trim(), video: (english ? match[1] : match[2]) === "video" };
}

export interface WhatsAppCallResult {
  ok: boolean; verified: boolean; action: "WHATSAPP_VOICE_CALL";
  state: "CALL_INITIATED" | "CALL_ENDED" | "CALL_NOT_STARTED" | "CALL_UNVERIFIED";
  provider: "whatsapp_web"; contactId?: string; displayName?: string;
  reason?: string; chatOpened?: boolean;
}
