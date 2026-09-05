import { fetchTrustedJson } from "../fetchJson";
import type { PublicApiAdapter } from "../types";
import { cleanText, result } from "./shared";

export const jokeAdapter: PublicApiAdapter = {
  definition: { id: "joke-api", name: "JokeAPI", category: "Entertainment", description: "Filtered safe-mode jokes", homepage: "https://v2.jokeapi.dev/info/", auth: "none", https: true, cors: "yes", enabledByDefault: true, requiresSecret: false, capabilities: ["safe-joke"], priority: 70, timeoutMs: 4_000, cacheTtlMs: 0, rateLimitHint: "120 requests per minute" },
  match: (context) => /\b(joke|mazak|lateefa|latifa)\b/i.test(context.normalizedQuery) ? { score: 92, capability: "safe-joke", params: {} } : null,
  async execute(match, _context, fetcher) {
    const url = new URL("https://v2.jokeapi.dev/joke/Any"); url.search = new URLSearchParams({ "safe-mode": "", blacklistFlags: "nsfw,religious,political,racist,sexist,explicit" }).toString();
    const payload = await fetchTrustedJson<{ error?: unknown; type?: unknown; joke?: unknown; setup?: unknown; delivery?: unknown }>(url, { allowedHosts: ["v2.jokeapi.dev"], timeoutMs: 4_000, maxBytes: 32_000 }, fetcher);
    if (payload.error) throw new Error("Joke provider returned an error"); const joke = payload.type === "twopart" ? `${cleanText(payload.setup, 240)} ${cleanText(payload.delivery, 240)}` : cleanText(payload.joke, 450); if (!joke) throw new Error("Joke response was empty");
    return result(this.definition.id, this.definition.category, match.capability, joke, [{ title: "JokeAPI (safe mode)", url: this.definition.homepage }], { type: payload.type });
  },
  test(fetcher) { return this.execute({ score: 100, capability: "safe-joke", params: {} }, { query: "tell me a joke", normalizedQuery: "tell me a joke", preferredLanguage: "english", responseMode: "text" }, fetcher); },
};
