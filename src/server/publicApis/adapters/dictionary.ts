import { fetchTrustedJson } from "../fetchJson";
import type { PublicApiAdapter } from "../types";
import { cleanText, isRomanUrdu, result } from "./shared";

function word(query: string): string | undefined {
  const match = query.match(/(?:define|definition of|meaning of)\s+["']?([a-z-]{2,40})/i) || query.match(/^["']?([a-z-]{2,40})["']?\s+(?:ka|ki)\s+matlab/i);
  return match?.[1]?.toLowerCase();
}

export const dictionaryAdapter: PublicApiAdapter = {
  definition: { id: "free-dictionary", name: "Free Dictionary API", category: "Dictionary", description: "English word definitions and examples", homepage: "https://dictionaryapi.dev/", auth: "none", https: true, cors: "yes", enabledByDefault: true, requiresSecret: false, capabilities: ["definition"], priority: 100, timeoutMs: 6_000, cacheTtlMs: 24 * 60 * 60_000 },
  match(context) { const target = word(context.query); return target ? { score: 99, capability: "definition", params: { word: target } } : null; },
  async execute(match, context, fetcher) {
    const target = String(match.params.word).toLowerCase(); if (!/^[a-z-]{2,40}$/.test(target)) throw new Error("Invalid dictionary word");
    const url = new URL(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(target)}`);
    type Entry = { word?: unknown; meanings?: Array<{ partOfSpeech?: unknown; definitions?: Array<{ definition?: unknown; example?: unknown }> }> };
    const payload = await fetchTrustedJson<Entry[]>(url, { allowedHosts: ["api.dictionaryapi.dev"], timeoutMs: 6_000 }, fetcher);
    const meaning = payload?.[0]?.meanings?.find((item) => item.definitions?.[0]?.definition); const definition = cleanText(meaning?.definitions?.[0]?.definition, 360); const example = cleanText(meaning?.definitions?.[0]?.example, 180);
    if (!definition) throw new Error("Definition was not found");
    const roman = isRomanUrdu(context.query, context.preferredLanguage); const part = cleanText(meaning?.partOfSpeech, 30);
    const summary = roman ? `“${target}” ka matlab hai: ${definition}${part ? ` Ye ${part} hai.` : ""}${example ? ` Example: ${example}` : ""}` : `“${target}” means: ${definition}${part ? ` It is a ${part}.` : ""}${example ? ` Example: ${example}` : ""}`;
    return result(this.definition.id, this.definition.category, match.capability, summary, [{ title: "Free Dictionary API", url: this.definition.homepage }], { word: target, partOfSpeech: part, definition, example });
  },
  test(fetcher) { return this.execute({ score: 100, capability: "definition", params: { word: "hello" } }, { query: "define hello", normalizedQuery: "define hello", preferredLanguage: "english", responseMode: "text" }, fetcher); },
};
