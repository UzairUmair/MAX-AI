import type { TrustedTimeSnapshot } from "./timeNow";

export type ClockIntent = "time_now" | "date_today";

function normalizeClockQuery(input: string): string {
  return (input || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectClockIntent(input: string): ClockIntent | null {
  const query = normalizeClockQuery(input);
  if (!query) return null;

  const datePatterns = [
    /\bwhat(?: s| is)? (?:today s )?date\b/,
    /\btoday s date\b/,
    /\b(?:aaj|aj) (?:ki )?(?:date|tareekh|tarikh|din) (?:kya|bata|batao|hai)\b/,
    /\b(?:date|tareekh|tarikh) (?:kya|bata|batao)\b/,
    /آج\s+(?:کی\s+)?(?:تاریخ|دن)\s+(?:کیا|بتاؤ|ہے)/u,
  ];
  if (datePatterns.some((pattern) => pattern.test(query))) return "date_today";

  const timePatterns = [
    /\bwhat time is it\b/,
    /\bcurrent time\b/,
    /\btell me (?:the )?time\b/,
    /\b(?:abhi |abi )?(?:exact )?time (?:kya|kitna|bata|batao|ho raha|hua|hai)\b/,
    /\b(?:abhi |abi )?(?:kya|kitna) time\b/,
    /\b(?:abhi |abi )?(?:waqt|wakht) (?:kya|kitna|bata|batao|hai)\b/,
    /\bkitne baje (?:hain|hai|hue|huay)?\b/,
    /(?:ابھی\s+)?(?:وقت|ٹائم)\s+(?:کیا|کتنا|بتاؤ|ہے)/u,
    /کتنے\s+بجے/u,
  ];
  return timePatterns.some((pattern) => pattern.test(query)) ? "time_now" : null;
}

export function formatClockReply(
  snapshot: TrustedTimeSnapshot,
  intent: ClockIntent,
  preferredLanguage: "auto" | "english" | "roman-urdu",
  originalInput: string,
): string {
  const instant = new Date(snapshot.utcDatetime);
  const time = new Intl.DateTimeFormat("en-PK", {
    timeZone: snapshot.timezone,
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
  }).format(instant).replace(/\b(am|pm)\b/i, (period) => period.toUpperCase());
  const date = new Intl.DateTimeFormat("en-PK", {
    timeZone: snapshot.timezone,
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(instant);
  const clearlyEnglish = /\b(?:what|tell|current|today|date)\b/i.test(originalInput) && !/\b(?:abhi|aaj|bata|kya|waqt|kitne|baje)\b/i.test(originalInput);
  const useEnglish = preferredLanguage === "english" || (preferredLanguage === "auto" && clearlyEnglish);

  if (intent === "date_today") {
    return useEnglish
      ? `Today is ${date} in ${snapshot.timezone}.`
      : `Aaj ${date} hai, ${snapshot.timezone} mein.`;
  }
  return useEnglish
    ? `The current time is ${time} in ${snapshot.timezone}. Today is ${date}.`
    : `Abhi ${time} ho rahe hain, ${snapshot.timezone} mein. Aaj ${date} hai.`;
}
