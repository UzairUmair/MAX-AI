export interface WakeDetectionState {
  initialized: boolean;
  lastDetectedAt: string | null;
}

export function evaluateWakeDetection(state: WakeDetectionState, detectedAt?: string): {
  next: WakeDetectionState;
  shouldOpen: boolean;
} {
  if (!state.initialized) {
    return {
      next: { initialized: true, lastDetectedAt: detectedAt || null },
      shouldOpen: false,
    };
  }
  if (detectedAt && detectedAt !== state.lastDetectedAt) {
    return {
      next: { initialized: true, lastDetectedAt: detectedAt },
      shouldOpen: true,
    };
  }
  return { next: state, shouldOpen: false };
}

function similarity(left: string, right: string): number {
  const a = left.toLowerCase();
  const b = right.toLowerCase();
  const row = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const previous = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (a[i - 1] === b[j - 1] ? 0 : 1));
      diagonal = previous;
    }
  }
  return 1 - row[b.length] / Math.max(a.length, b.length, 1);
}

export function isWakePhraseMatch(transcript: string, sensitivity: number): boolean {
  const normalized = transcript.toLowerCase().replace(/[^a-z\s]/g, " ").replace(/\s+/g, " ").trim();
  if (!normalized) return false;
  const variants = ["hey max", "hey mac", "hi max"];
  const words = normalized.split(" ");
  const candidates = [normalized, ...words.slice(0, -1).map((_, index) => words.slice(index, index + 2).join(" "))];
  const boundedSensitivity = Math.max(0, Math.min(1, sensitivity));
  const threshold = Math.max(0.84, 0.97 - boundedSensitivity * 0.12);
  return candidates.some((candidate) => variants.some((variant) => similarity(candidate, variant) >= threshold));
}

