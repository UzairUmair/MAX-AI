import { fetchTrustedJson } from "../fetchJson";
import type { PublicApiAdapter } from "../types";
import { isRomanUrdu, numberText, result } from "./shared";

const coins: Record<string, string> = { bitcoin: "BTC", btc: "BTC", ethereum: "ETH", ether: "ETH", eth: "ETH", bnb: "BNB", solana: "SOL", sol: "SOL", xrp: "XRP", ripple: "XRP", dogecoin: "DOGE", doge: "DOGE" };
function coin(query: string): string | undefined { return Object.entries(coins).find(([alias]) => new RegExp(`\\b${alias}\\b`, "i").test(query))?.[1]; }

export const cryptoAdapter: PublicApiAdapter = {
  definition: { id: "binance-crypto", name: "Binance Public Market Data", category: "Cryptocurrency", description: "Current public spot ticker prices", homepage: "https://developers.binance.com/en/docs/products/spot/rest-api", auth: "none", https: true, cors: "unknown", enabledByDefault: true, requiresSecret: false, capabilities: ["crypto-price"], priority: 100, timeoutMs: 5_000, cacheTtlMs: 45_000, rateLimitHint: "Binance public market-data request weights apply" },
  match(context) { const symbol = coin(context.normalizedQuery); return symbol && /\b(price|rate|current|kitne|kitna|crypto|bitcoin|btc|ethereum|eth|bnb|solana|xrp|doge)\b/i.test(context.normalizedQuery) ? { score: 98, capability: "crypto-price", params: { symbol } } : null; },
  async execute(match, context, fetcher) {
    const symbol = String(match.params.symbol); if (!Object.values(coins).includes(symbol)) throw new Error("Unsupported cryptocurrency");
    const pair = `${symbol}USDT`; const url = new URL("https://data-api.binance.vision/api/v3/ticker/price"); url.searchParams.set("symbol", pair);
    const payload = await fetchTrustedJson<{ symbol?: unknown; price?: unknown }>(url, { allowedHosts: ["data-api.binance.vision"], timeoutMs: 5_000 }, fetcher);
    const price = Number(payload.price); if (!Number.isFinite(price) || price <= 0 || payload.symbol !== pair) throw new Error("Crypto response was incomplete");
    const summary = isRomanUrdu(context.query, context.preferredLanguage) ? `${symbol} ka current Binance spot price approximately ${numberText(price, price < 1 ? 6 : 2)} USDT hai.` : `${symbol}'s current Binance spot price is approximately ${numberText(price, price < 1 ? 6 : 2)} USDT.`;
    return result(this.definition.id, this.definition.category, match.capability, summary, [{ title: "Binance Public Market Data", url: this.definition.homepage }], { symbol, quote: "USDT", price });
  },
  test(fetcher) { return this.execute({ score: 100, capability: "crypto-price", params: { symbol: "BTC" } }, { query: "Bitcoin price", normalizedQuery: "bitcoin price", preferredLanguage: "english", responseMode: "text" }, fetcher); },
};
