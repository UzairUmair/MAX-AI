import type { ChatMessage } from "./providers/types";

/** Bound context by both size and turns; never start with an orphan assistant. */
export function buildChatMessages(history: unknown[], message: string, mode: "voice" | "text"): ChatMessage[] {
  const maxChars = mode === "voice" ? 24000 : 48000;
  const maxMessages = mode === "voice" ? 24 : 40;
  const clean = history.flatMap((entry: any): ChatMessage[] => {
    if (!entry || !["user", "assistant"].includes(entry.role)) return [];
    const content = entry.content ?? entry.text;
    return typeof content === "string" && content.trim() ? [{ role: entry.role, content }] : [];
  });
  const selected: ChatMessage[] = [];
  let chars = message.length;
  for (let i = clean.length - 1; i >= 0 && selected.length < maxMessages; i--) {
    if (chars + clean[i].content.length > maxChars) break;
    selected.unshift(clean[i]); chars += clean[i].content.length;
  }
  while (selected[0]?.role === "assistant") selected.shift();
  return [...selected, { role: "user", content: message }];
}

export function validChatHistory(value: unknown): value is unknown[] {
  return Array.isArray(value) && value.length <= 100 && value.every((entry: any) =>
    entry && ["user", "assistant"].includes(entry.role)
    && typeof (entry.content ?? entry.text) === "string"
    && (entry.content ?? entry.text).length <= 100000);
}
