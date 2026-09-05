function comparableToken(token: string): string {
  return token.toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}

/**
 * Removes the adjacent phrase duplication that streaming recognizers can emit
 * when an interim result is revised (for example: "kya kar rahe ho" twice).
 * Word order and the recognizer's original spelling are otherwise preserved.
 */
export function cleanVoiceTranscript(input: string): string {
  const words = input.trim().replace(/\s+/g, " ").split(" ").filter(Boolean);
  const output: string[] = [];

  for (let index = 0; index < words.length;) {
    let repeatedLength = 0;
    const maxPhraseLength = Math.min(10, Math.floor((words.length - index) / 2));
    for (let length = maxPhraseLength; length >= 1; length -= 1) {
      let matches = true;
      for (let offset = 0; offset < length; offset += 1) {
        if (comparableToken(words[index + offset]) !== comparableToken(words[index + length + offset])) {
          matches = false;
          break;
        }
      }
      if (matches) {
        repeatedLength = length;
        break;
      }
    }

    if (repeatedLength === 0) {
      output.push(words[index]);
      index += 1;
      continue;
    }

    output.push(...words.slice(index, index + repeatedLength));
    index += repeatedLength;
    while (index + repeatedLength <= words.length) {
      const repeatsAgain = words.slice(index, index + repeatedLength).every(
        (word, offset) => comparableToken(word) === comparableToken(output[output.length - repeatedLength + offset]),
      );
      if (!repeatsAgain) break;
      index += repeatedLength;
    }
  }

  return output.join(" ").trim();
}

/**
 * Realtime STT can commit a clipped fragment while its last partial result
 * still contains the complete fast-spoken phrase. Prefer that fuller partial
 * only when it contains materially more information.
 */
export function preferCompleteVoiceTranscript(committed: string, partial: string): string {
  const cleanCommitted = cleanVoiceTranscript(committed);
  const cleanPartial = cleanVoiceTranscript(partial);
  if (!cleanCommitted) return cleanPartial;
  if (!cleanPartial) return cleanCommitted;

  const committedWords = cleanCommitted.split(/\s+/).length;
  const partialWords = cleanPartial.split(/\s+/).length;
  const partialIsMateriallyFuller = partialWords >= committedWords + 2
    || (committedWords === 1 && partialWords >= 2 && cleanPartial.length >= cleanCommitted.length * 1.5);

  return partialIsMateriallyFuller ? cleanPartial : cleanCommitted;
}

export function isStaleRealtimeCommit(current: string, lastSubmitted: string, sawFreshPartial: boolean): boolean {
  if (sawFreshPartial) return false;
  const normalize = (value: string) => cleanVoiceTranscript(value)
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, "")
    .replace(/\s+/g, " ")
    .trim();
  const normalizedCurrent = normalize(current);
  const normalizedLast = normalize(lastSubmitted);
  return Boolean(normalizedCurrent && normalizedLast && normalizedCurrent === normalizedLast);
}
