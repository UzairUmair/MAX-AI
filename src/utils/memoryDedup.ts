import type { MemoryItem } from "../types";

function comparable(value: string): string {
  return String(value || "").toLowerCase().normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\b(?:education update|project update|personal fact|standing instruction)\b/g, " ")
    .replace(/\s+/g, " ").trim();
}

export function isDuplicateMemory(candidate: Pick<MemoryItem, "content">, existing: MemoryItem[]): boolean {
  const next = comparable(candidate.content);
  if (!next) return true;
  return existing.some((memory) => {
    const current = comparable(memory.content);
    if (!current) return false;
    if (current === next) return true;
    const shorter = current.length <= next.length ? current : next;
    const longer = current.length > next.length ? current : next;
    return shorter.length >= 24 && longer.includes(shorter) && shorter.length / longer.length >= 0.9;
  });
}
