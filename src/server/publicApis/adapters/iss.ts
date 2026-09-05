import { fetchTrustedJson } from "../fetchJson";
import type { PublicApiAdapter } from "../types";
import { isRomanUrdu, numberText, result } from "./shared";

export const issAdapter: PublicApiAdapter = {
  definition: { id: "where-the-iss", name: "Where the ISS at?", category: "Space", description: "Current ISS position, altitude, and velocity", homepage: "https://wheretheiss.at/w/developer", auth: "none", https: true, cors: "yes", enabledByDefault: true, requiresSecret: false, capabilities: ["iss-position"], priority: 95, timeoutMs: 5_000, cacheTtlMs: 10_000, rateLimitHint: "Approximately one request per second" },
  match: (context) => /\b(iss|international space station)\b.*\b(where|location|position|kahan|kidhar|abhi)\b|\b(where|kahan|kidhar)\b.*\biss\b/i.test(context.normalizedQuery) ? { score: 99, capability: "iss-position", params: {} } : null,
  async execute(match, context, fetcher) {
    const payload = await fetchTrustedJson<Record<string, unknown>>(new URL("https://api.wheretheiss.at/v1/satellites/25544"), { allowedHosts: ["api.wheretheiss.at"], timeoutMs: 5_000, maxBytes: 32_000 }, fetcher);
    const latitude = Number(payload.latitude); const longitude = Number(payload.longitude); const altitude = Number(payload.altitude); const velocity = Number(payload.velocity);
    if (![latitude, longitude, altitude, velocity].every(Number.isFinite)) throw new Error("ISS response was incomplete");
    const summary = isRomanUrdu(context.query, context.preferredLanguage) ? `ISS abhi latitude ${numberText(latitude, 2)}, longitude ${numberText(longitude, 2)} par hai; altitude approximately ${numberText(altitude, 0)} km aur speed ${numberText(velocity, 0)} km/h hai.` : `The ISS is currently at latitude ${numberText(latitude, 2)}, longitude ${numberText(longitude, 2)}, at roughly ${numberText(altitude, 0)} km altitude and ${numberText(velocity, 0)} km/h.`;
    return result(this.definition.id, this.definition.category, match.capability, summary, [{ title: "Where the ISS at?", url: this.definition.homepage }], { latitude, longitude, altitude, velocity, timestamp: payload.timestamp });
  },
  test(fetcher) { return this.execute({ score: 100, capability: "iss-position", params: {} }, { query: "Where is ISS now?", normalizedQuery: "where is iss now", preferredLanguage: "english", responseMode: "text" }, fetcher); },
};
