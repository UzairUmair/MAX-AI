import { fetchTrustedJson } from "../fetchJson";
import type { PublicApiAdapter } from "../types";
import { COUNTRY_CODES, countryCode, isRomanUrdu, numberText, result } from "./shared";

export const countryAdapter: PublicApiAdapter = {
  definition: { id: "world-bank-country", name: "World Bank Open Data", category: "Countries", description: "Country capital, region, income group, and latest population", homepage: "https://datahelpdesk.worldbank.org/knowledgebase/articles/889392", auth: "none", https: true, cors: "yes", enabledByDefault: true, requiresSecret: false, capabilities: ["country-info", "country-population"], priority: 95, timeoutMs: 6_000, cacheTtlMs: 24 * 60 * 60_000, attribution: "World Bank Open Data" },
  match(context) { const code = countryCode(context.normalizedQuery); return code && /\b(population|capital|country|region|abaadi|abadi|darul hakumat|dar-ul-hukumat)\b/i.test(context.normalizedQuery) ? { score: 96, capability: /population|abaadi|abadi/i.test(context.normalizedQuery) ? "country-population" : "country-info", params: { code } } : null; },
  async execute(match, context, fetcher) {
    const code = String(match.params.code).toUpperCase(); if (!/^[A-Z]{2}$/.test(code)) throw new Error("Invalid country code");
    const countryUrl = new URL(`https://api.worldbank.org/v2/country/${code}`); countryUrl.searchParams.set("format", "json");
    type CountryRecord = { name?: unknown; capitalCity?: unknown; region?: { value?: unknown }; incomeLevel?: { value?: unknown }; iso2Code?: unknown };
    const countryPayload = await fetchTrustedJson<[unknown, CountryRecord[]]>(countryUrl, { allowedHosts: ["api.worldbank.org"], timeoutMs: 6_000 }, fetcher);
    const country = countryPayload?.[1]?.[0]; if (!country || country.iso2Code !== code) throw new Error("Country was not found");
    const name = String(country.name); const capital = String(country.capitalCity || "not listed"); const region = String(country.region?.value || "not listed");
    let population: number | undefined; let populationYear: string | undefined;
    if (match.capability === "country-population") {
      const populationUrl = new URL(`https://api.worldbank.org/v2/country/${code}/indicator/SP.POP.TOTL`); populationUrl.search = new URLSearchParams({ format: "json", per_page: "8" }).toString();
      const populationPayload = await fetchTrustedJson<[unknown, Array<{ value?: unknown; date?: unknown }> ]>(populationUrl, { allowedHosts: ["api.worldbank.org"], timeoutMs: 6_000 }, fetcher);
      const latest = populationPayload?.[1]?.find((item) => Number.isFinite(Number(item.value))); population = latest ? Number(latest.value) : undefined; populationYear = latest ? String(latest.date) : undefined;
    }
    const roman = isRomanUrdu(context.query, context.preferredLanguage);
    const summary = population !== undefined
      ? roman ? `${name} ki latest available population approximately ${numberText(population, 0)} hai (${populationYear}). Capital ${capital} hai.` : `${name}'s latest available population is approximately ${numberText(population, 0)} (${populationYear}). Its capital is ${capital}.`
      : roman ? `${name} ki capital ${capital} hai aur region ${region} hai.` : `${name}'s capital is ${capital}, and it is in ${region}.`;
    return result(this.definition.id, this.definition.category, match.capability, summary, [{ title: "World Bank Open Data", url: this.definition.homepage }], { code, name, capital, region, incomeLevel: country.incomeLevel?.value, population, populationYear });
  },
  test(fetcher) { return this.execute({ score: 100, capability: "country-population", params: { code: "JP" } }, { query: "Japan population", normalizedQuery: "japan population", preferredLanguage: "english", responseMode: "text" }, fetcher); },
};
