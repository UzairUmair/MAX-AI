import type { MemoryItem } from "../types";

/** Apply only this client's changes to the authoritative bank. A stale full
 * application snapshot must not erase records added by another tab or tool. */
export function mergeMemoryChanges(base: MemoryItem[], incoming: MemoryItem[], current: MemoryItem[]): MemoryItem[] {
  const baseline = new Map(base.map((entry) => [entry.id, entry]));
  const desired = new Map(incoming.map((entry) => [entry.id, entry]));
  const merged = new Map(current.map((entry) => [entry.id, entry]));
  const same = (a: MemoryItem | undefined, b: MemoryItem | undefined) => JSON.stringify(a) === JSON.stringify(b);
  for (const [id, previous] of baseline) {
    const next = desired.get(id);
    if (same(previous, next)) continue;
    const saved = merged.get(id);
    if (!same(saved, previous) && !same(saved, next)) throw new Error("MEMORY_SYNC_CONFLICT");
    if (next) merged.set(id, next);
    else merged.delete(id);
  }
  for (const [id, next] of desired) {
    if (baseline.has(id)) continue;
    if (merged.has(id) && !same(merged.get(id), next)) throw new Error("MEMORY_SYNC_CONFLICT");
    merged.set(id, next);
  }
  return [...merged.values()];
}
