import { fetchTrustedJson } from "../fetchJson";
import type { PublicApiAdapter } from "../types";
import { geocodeCity, isRomanUrdu, numberText, result } from "./shared";

function city(query: string): string {
  return query.match(/(?:air quality|aqi|pollution)\s+(?:in|for)\s+([a-z][a-z\s.-]{1,70})/i)?.[1]?.replace(/\b(kya hai|batao|today|aaj)\b.*$/i, "").trim()
    || query.match(/([a-z][a-z\s.-]{1,70}?)\s+(?:ka|ki)\s+(?:aqi|air quality|pollution)/i)?.[1]?.trim() || "Karachi";
}

export const airQualityAdapter: PublicApiAdapter = {
  definition: { id: "open-meteo-air-quality", name: "Open-Meteo Air Quality", category: "Environment", description: "Current AQI and particulate matter by city", homepage: "https://open-meteo.com/en/docs/air-quality-api", auth: "none", https: true, cors: "yes", enabledByDefault: true, requiresSecret: false, capabilities: ["air-quality"], priority: 95, timeoutMs: 5_000, cacheTtlMs: 5 * 60_000, attribution: "CAMS data via Open-Meteo" },
  match: (context) => /\b(air quality|aqi|pollution|hawa.*quality)\b/i.test(context.normalizedQuery) ? { score: 99, capability: "air-quality", params: { city: city(context.query) } } : null,
  async execute(match, context, fetcher) {
    const fetchJson = <T>(url: URL) => fetchTrustedJson<T>(url, { allowedHosts: ["geocoding-api.open-meteo.com", "air-quality-api.open-meteo.com"], timeoutMs: 5_000 }, fetcher);
    const location = await geocodeCity(String(match.params.city), fetchJson);
    const url = new URL("https://air-quality-api.open-meteo.com/v1/air-quality");
    url.search = new URLSearchParams({ latitude: String(location.latitude), longitude: String(location.longitude), current: "pm10,pm2_5,us_aqi", timezone: "auto" }).toString();
    const payload = await fetchJson<{ current?: Record<string, unknown> }>(url);
    const aqi = Number(payload.current?.us_aqi); const pm25 = Number(payload.current?.pm2_5); const pm10 = Number(payload.current?.pm10);
    if (![aqi, pm25, pm10].every(Number.isFinite)) throw new Error("Air-quality response was incomplete");
    const level = aqi <= 50 ? "good" : aqi <= 100 ? "moderate" : aqi <= 150 ? "unhealthy for sensitive groups" : aqi <= 200 ? "unhealthy" : "very unhealthy";
    const summary = isRomanUrdu(context.query, context.preferredLanguage) ? `${location.name} ka current US AQI ${numberText(aqi, 0)} hai, yani ${level}. PM2.5 ${numberText(pm25, 1)} aur PM10 ${numberText(pm10, 1)} µg/m³ hai.` : `${location.name}'s current US AQI is ${numberText(aqi, 0)} (${level}). PM2.5 is ${numberText(pm25, 1)} and PM10 is ${numberText(pm10, 1)} µg/m³.`;
    return result(this.definition.id, this.definition.category, match.capability, summary, [{ title: "Open-Meteo Air Quality (CAMS)", url: this.definition.homepage }], { location, current: payload.current });
  },
  test(fetcher) { return this.execute({ score: 100, capability: "air-quality", params: { city: "Karachi" } }, { query: "Karachi air quality", normalizedQuery: "karachi air quality", preferredLanguage: "english", responseMode: "text" }, fetcher); },
};
