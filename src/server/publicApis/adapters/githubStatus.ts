import { fetchTrustedJson } from "../fetchJson";
import type { PublicApiAdapter } from "../types";
import { cleanText, isRomanUrdu, result } from "./shared";

export const githubStatusAdapter: PublicApiAdapter = {
  definition: { id: "github-status", name: "GitHub Status", category: "Developer Tools", description: "Current GitHub platform status", homepage: "https://www.githubstatus.com/api/", auth: "none", https: true, cors: "yes", enabledByDefault: true, requiresSecret: false, capabilities: ["github-status"], priority: 100, timeoutMs: 4_000, cacheTtlMs: 60_000, attribution: "GitHub Statuspage" },
  match: (context) => /\bgithub\b.*\b(status|down|working|issue|outage|chal raha|band)\b/i.test(context.normalizedQuery) ? { score: 99, capability: "github-status", params: {} } : null,
  async execute(match, context, fetcher) {
    const payload = await fetchTrustedJson<{ status?: { indicator?: unknown; description?: unknown }; page?: { updated_at?: unknown } }>(new URL("https://www.githubstatus.com/api/v2/status.json"), { allowedHosts: ["www.githubstatus.com"], timeoutMs: 4_000, maxBytes: 32_000 }, fetcher);
    const indicator = cleanText(payload.status?.indicator, 40); const description = cleanText(payload.status?.description, 120); if (!indicator || !description) throw new Error("GitHub status response was incomplete");
    const summary = isRomanUrdu(context.query, context.preferredLanguage) ? `GitHub ka current official status: ${description}. Indicator ${indicator} hai.` : `GitHub's current official status is: ${description}. Indicator: ${indicator}.`;
    return result(this.definition.id, this.definition.category, match.capability, summary, [{ title: "GitHub Status", url: this.definition.homepage }], { indicator, description, updatedAt: payload.page?.updated_at });
  },
  test(fetcher) { return this.execute({ score: 100, capability: "github-status", params: {} }, { query: "GitHub status", normalizedQuery: "github status", preferredLanguage: "english", responseMode: "text" }, fetcher); },
};
