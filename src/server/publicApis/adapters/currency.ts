import { fetchTrustedJson } from "../fetchJson";
import type { PublicApiAdapter } from "../types";
import { isRomanUrdu, numberText, result } from "./shared";

const aliases: Record<string, string> = {
  dollar: "USD", dollars: "USD", usd: "USD",
  pkr: "PKR", bkr: "PKR", rupee: "PKR", rupees: "PKR", pakistani: "PKR", pakistan: "PKR",
  euro: "EUR", eur: "EUR", pound: "GBP", pounds: "GBP", gbp: "GBP",
  dirham: "AED", aed: "AED", riyal: "SAR", sar: "SAR", yen: "JPY", jpy: "JPY", inr: "INR",
};

// Roman Urdu contains many three-letter words ("kya", "hai", "aaj"). Only
// accept known currency codes so those words cannot become a bogus USD/KYA pair.
const supportedCodes = new Set([
  "AED", "AUD", "BDT", "CAD", "CHF", "CNY", "EUR", "GBP", "INR", "JPY",
  "PKR", "QAR", "SAR", "SGD", "TRY", "USD",
]);

export function parseCurrency(query: string) {
  const amount = Number(query.match(/\b(\d+(?:\.\d+)?)\b/)?.[1] || 1);
  const words = query.toLowerCase().match(/[a-z]{3,}/g) || [];
  const codes = words
    .map((word) => aliases[word] || (supportedCodes.has(word.toUpperCase()) ? word.toUpperCase() : ""))
    .filter((value, index, all) => Boolean(value) && all.indexOf(value) === index);
  if (codes.length < 2 && /\b(dollar|usd)\b/i.test(query) && /\b(rupee|rupees|pkr)\b/i.test(query)) return { amount, from: "USD", to: "PKR" };
  return { amount, from: codes[0], to: codes[1] };
}

export const currencyAdapter: PublicApiAdapter = {
  definition: { id: "frankfurter-currency", name: "Frankfurter", category: "Finance", description: "Reference exchange rates and currency conversion", homepage: "https://frankfurter.dev/", auth: "none", https: true, cors: "yes", enabledByDefault: true, requiresSecret: false, capabilities: ["currency-conversion"], priority: 100, timeoutMs: 5_000, cacheTtlMs: 10 * 60_000, rateLimitHint: "Public service; cache repeated pairs" },
  match(context) { const parsed = parseCurrency(context.query); return /\b(exchange|currency|convert|rate|dollar|usd|pkr|rupee|rupees|eur|gbp|aed|sar)\b/i.test(context.normalizedQuery) && parsed.from && parsed.to && parsed.from !== parsed.to ? { score: 99, capability: "currency-conversion", params: parsed } : null; },
  async execute(match, context, fetcher) {
    const amount = Number(match.params.amount); const from = String(match.params.from).toUpperCase(); const to = String(match.params.to).toUpperCase();
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1_000_000_000 || !/^[A-Z]{3}$/.test(from) || !/^[A-Z]{3}$/.test(to)) throw new Error("Invalid currency conversion parameters");
    const url = new URL(`https://api.frankfurter.dev/v2/rate/${from}/${to}`);
    const payload = await fetchTrustedJson<{ date?: unknown; base?: unknown; quote?: unknown; rate?: unknown }>(url, { allowedHosts: ["api.frankfurter.dev"], timeoutMs: 5_000 }, fetcher);
    const rate = Number(payload.rate); if (!Number.isFinite(rate) || rate <= 0) throw new Error("Exchange-rate response was incomplete");
    const converted = amount * rate; const roman = isRomanUrdu(context.query, context.preferredLanguage);
    const summary = roman ? `${numberText(amount)} ${from} approximately ${numberText(converted)} ${to} hain. Latest reference rate 1 ${from} = ${numberText(rate, 4)} ${to} hai, date ${String(payload.date || "latest")}.` : `${numberText(amount)} ${from} is approximately ${numberText(converted)} ${to}. The latest reference rate is 1 ${from} = ${numberText(rate, 4)} ${to}, dated ${String(payload.date || "latest")}.`;
    return result(this.definition.id, this.definition.category, match.capability, summary, [{ title: "Frankfurter", url: this.definition.homepage }], { amount, from, to, rate, converted, date: payload.date });
  },
  test(fetcher) { return this.execute({ score: 100, capability: "currency-conversion", params: { amount: 1, from: "USD", to: "PKR" } }, { query: "1 USD to PKR", normalizedQuery: "1 usd to pkr", preferredLanguage: "english", responseMode: "text" }, fetcher); },
};
