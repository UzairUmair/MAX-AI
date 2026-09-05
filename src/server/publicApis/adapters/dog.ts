import { fetchTrustedJson } from "../fetchJson";
import type { PublicApiAdapter } from "../types";
import { isRomanUrdu, result } from "./shared";

export const dogAdapter: PublicApiAdapter = {
  definition: { id: "dog-ceo", name: "Dog CEO", category: "Animals", description: "Random dog images", homepage: "https://dog.ceo/dog-api/", auth: "none", https: true, cors: "yes", enabledByDefault: true, requiresSecret: false, capabilities: ["random-dog-image"], priority: 90, timeoutMs: 4_000, cacheTtlMs: 0 },
  match: (context) => /\b(random\s+)?dog\s+(image|photo|picture)|kutte?\s+ki\s+(photo|tasveer)/i.test(context.normalizedQuery) ? { score: 99, capability: "random-dog-image", params: {} } : null,
  async execute(match, context, fetcher) {
    const payload = await fetchTrustedJson<{ status?: unknown; message?: unknown }>(new URL("https://dog.ceo/api/breeds/image/random"), { allowedHosts: ["dog.ceo"], timeoutMs: 4_000, maxBytes: 32_000 }, fetcher);
    const image = String(payload.message || ""); const parsed = new URL(image); if (payload.status !== "success" || parsed.protocol !== "https:" || parsed.hostname !== "images.dog.ceo") throw new Error("Dog image response was invalid");
    const summary = isRomanUrdu(context.query, context.preferredLanguage) ? "Yeh rahi ek random dog photo." : "Here is a random dog photo.";
    return result(this.definition.id, this.definition.category, match.capability, summary, [{ title: "Dog CEO", url: this.definition.homepage }], { imageUrl: image });
  },
  test(fetcher) { return this.execute({ score: 100, capability: "random-dog-image", params: {} }, { query: "random dog image", normalizedQuery: "random dog image", preferredLanguage: "english", responseMode: "text" }, fetcher); },
};
