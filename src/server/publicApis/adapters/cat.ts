import { fetchTrustedJson } from "../fetchJson";
import type { PublicApiAdapter } from "../types";
import { cleanText, isRomanUrdu, result } from "./shared";

export const catAdapter: PublicApiAdapter = {
  definition: { id: "cat-fact", name: "Cat Facts", category: "Animals", description: "Short random cat facts", homepage: "https://catfact.ninja/", auth: "none", https: true, cors: "yes", enabledByDefault: true, requiresSecret: false, capabilities: ["random-cat-fact"], priority: 85, timeoutMs: 4_000, cacheTtlMs: 0 },
  match: (context) => /\b(cat|billi)\b.*\b(fact|maloomat|information|batao)\b|\b(cat fact)\b/i.test(context.normalizedQuery) ? { score: 96, capability: "random-cat-fact", params: {} } : null,
  async execute(match, context, fetcher) {
    const url = new URL("https://catfact.ninja/fact"); url.searchParams.set("max_length", "180");
    const payload = await fetchTrustedJson<{ fact?: unknown }>(url, { allowedHosts: ["catfact.ninja"], timeoutMs: 4_000, maxBytes: 32_000 }, fetcher); const fact = cleanText(payload.fact, 220); if (!fact) throw new Error("Cat fact response was empty");
    const summary = isRomanUrdu(context.query, context.preferredLanguage) ? `Cat fact: ${fact}` : `Cat fact: ${fact}`;
    return result(this.definition.id, this.definition.category, match.capability, summary, [{ title: "Cat Facts", url: this.definition.homepage }], { fact });
  },
  test(fetcher) { return this.execute({ score: 100, capability: "random-cat-fact", params: {} }, { query: "cat fact", normalizedQuery: "cat fact", preferredLanguage: "english", responseMode: "text" }, fetcher); },
};
