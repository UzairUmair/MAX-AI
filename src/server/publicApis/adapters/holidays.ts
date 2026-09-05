import { fetchTrustedJson } from "../fetchJson";
import type { PublicApiAdapter } from "../types";
import { cleanText, countryCode, isRomanUrdu, result } from "./shared";

export const holidaysAdapter: PublicApiAdapter = {
  definition: { id: "nager-holidays", name: "Nager.Date", category: "Calendar", description: "Official public holidays by country and year", homepage: "https://github.com/nager/Nager.Date", auth: "none", https: true, cors: "yes", enabledByDefault: true, requiresSecret: false, capabilities: ["public-holidays"], priority: 85, timeoutMs: 5_000, cacheTtlMs: 24 * 60 * 60_000, rateLimitHint: "Community API v3 supported through January 2027" },
  match(context) { const code = countryCode(context.normalizedQuery); const year = Number(context.normalizedQuery.match(/\b(20\d{2})\b/)?.[1] || new Date().getFullYear()); return code && /\b(public holiday|holidays|chutti|chuttiyan|bank holiday)\b/i.test(context.normalizedQuery) ? { score: 95, capability: "public-holidays", params: { code, year } } : null; },
  async execute(match, context, fetcher) {
    const code = String(match.params.code).toUpperCase(); const year = Number(match.params.year); if (!/^[A-Z]{2}$/.test(code) || !Number.isInteger(year) || year < 2000 || year > 2100) throw new Error("Invalid holiday query");
    type Holiday = { date?: unknown; localName?: unknown; name?: unknown; global?: unknown; types?: unknown[] };
    const payload = await fetchTrustedJson<Holiday[]>(new URL(`https://date.nager.at/api/v3/PublicHolidays/${year}/${code}`), { allowedHosts: ["date.nager.at"], timeoutMs: 5_000, maxBytes: 128_000 }, fetcher);
    const today = new Date().toISOString().slice(0, 10); const holidays = (Array.isArray(payload) ? payload : []).map((item) => ({ date: cleanText(item.date, 10), name: cleanText(item.name, 120), localName: cleanText(item.localName, 120) })).filter((item) => item.date && item.name); const upcoming = holidays.filter((item) => item.date >= today).slice(0, 3); const shown = upcoming.length ? upcoming : holidays.slice(0, 3); if (!shown.length) throw new Error("No holiday data was found");
    const list = shown.map((item) => `${item.date}: ${item.name}`).join("; "); const summary = isRomanUrdu(context.query, context.preferredLanguage) ? `${code} ke ${year} public holidays mein yeh dates ${upcoming.length ? "upcoming hain" : "listed hain"}: ${list}. Moon-sighting wali Islamic dates is source mein complete nahi ho sakti.` : `${upcoming.length ? "Upcoming" : "Listed"} ${year} public holidays for ${code}: ${list}. Moon-sighting-based Islamic holidays may not be included by this source.`;
    return result(this.definition.id, this.definition.category, match.capability, summary, [{ title: "Nager.Date", url: this.definition.homepage }], { countryCode: code, year, holidays: shown });
  },
  test(fetcher) { return this.execute({ score: 100, capability: "public-holidays", params: { code: "US", year: new Date().getFullYear() } }, { query: "US public holidays", normalizedQuery: "us public holidays", preferredLanguage: "english", responseMode: "text" }, fetcher); },
};
