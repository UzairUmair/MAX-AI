import assert from "node:assert/strict";
import test from "node:test";
import { publicApiAdapters, publicApiRegistry } from "../src/server/publicApis";
import { currencyAdapter, parseCurrency } from "../src/server/publicApis/adapters/currency";

const context = (query: string, preferredLanguage: "auto" | "english" | "roman-urdu" = "auto") => ({
  query,
  normalizedQuery: query.toLowerCase(),
  preferredLanguage,
  responseMode: "text" as const,
});

test("registry contains a curated, unique, HTTPS-only, keyless initial set", () => {
  assert.ok(publicApiRegistry.length >= 10 && publicApiRegistry.length <= 15);
  assert.equal(new Set(publicApiRegistry.map((item) => item.id)).size, publicApiRegistry.length);
  for (const provider of publicApiRegistry) {
    assert.equal(new URL(provider.homepage).protocol, "https:");
    assert.equal(provider.https, true);
    assert.equal(provider.requiresSecret, false);
    assert.equal(provider.auth, "none");
    assert.ok(provider.timeoutMs > 0 && provider.timeoutMs <= 8_000);
  }
});

test("English and Roman Urdu public-data requests match deterministic adapters", () => {
  const cases = [
    ["weather in Karachi", "open-meteo-weather"],
    ["Karachi ka mausam kya hai", "open-meteo-weather"],
    ["tell me today's whether", "open-meteo-weather"],
    ["aaj ka mausum batao", "open-meteo-weather"],
    ["iar aaj ka midim to batao krachi ka", "open-meteo-weather"],
    ["100 USD to PKR", "frankfurter-currency"],
    ["100 dollar kitne rupees hain", "frankfurter-currency"],
    ["aaj ka dollar ka rate kya hai BKR ke lie", "frankfurter-currency"],
    ["bitcoin price kya hai", "binance-crypto"],
    ["Pakistan ki population batao", "world-bank-country"],
    ["define resilient", "free-dictionary"],
  ] as const;
  for (const [query, id] of cases) {
    const matched = publicApiAdapters.find((adapter) => adapter.match(context(query))?.score! >= 70);
    assert.equal(matched?.definition.id, id, query);
  }
});

test("currency parsing ignores Roman Urdu words and repairs the common BKR/PKR STT error", () => {
  assert.deepEqual(parseCurrency("aaj ka dollar ka rate kya hai BKR ke lie"), { amount: 1, from: "USD", to: "PKR" });
  const match = currencyAdapter.match(context("aaj ka dollar ka rate kya hai BKR ke lie"));
  assert.deepEqual(match?.params, { amount: 1, from: "USD", to: "PKR" });
});

test("local commands, messaging, memory, and math are not claimed by public adapters", () => {
  for (const query of ["open Chrome", "WhatsApp par ammi ko hello bhejo", "remember my birthday is 3 May", "2 + 2", "VS Code kholo"]) {
    assert.equal(publicApiAdapters.some((adapter) => adapter.match(context(query))), false, query);
  }
});
