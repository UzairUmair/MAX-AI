import type { PublicApiResult, PublicApiSource } from "../types";

export function isRomanUrdu(query: string, preferred: string): boolean {
  return preferred === "roman-urdu" || /\b(kya|ka|ki|mein|batao|kitne|kitni|abhi|aaj|mujhe|rate|matlab|mosam|mausam)\b/i.test(query);
}

export function cleanText(value: unknown, max = 300): string {
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
}

export function result(provider: string, category: string, capability: string, summary: string, sources: PublicApiSource[], data?: unknown): PublicApiResult {
  return { ok: true, provider, category, capability, summary: cleanText(summary, 700), sources, data, fetchedAt: new Date().toISOString() };
}

export function numberText(value: number, digits = 2): string {
  return new Intl.NumberFormat("en-US", { maximumFractionDigits: digits }).format(value);
}

export const COUNTRY_CODES: Record<string, string> = {
  pakistan: "PK", japan: "JP", germany: "DE", india: "IN", china: "CN", france: "FR", italy: "IT", spain: "ES",
  canada: "CA", australia: "AU", brazil: "BR", argentina: "AR", mexico: "MX", turkey: "TR", turkiye: "TR",
  england: "GB", uk: "GB", "united kingdom": "GB", america: "US", usa: "US", "united states": "US",
  uae: "AE", "saudi arabia": "SA", afghanistan: "AF", bangladesh: "BD", indonesia: "ID", malaysia: "MY",
  singapore: "SG", korea: "KR", "south korea": "KR", russia: "RU", egypt: "EG", nigeria: "NG", kenya: "KE",
};

export function countryCode(input: string): string | undefined {
  const normalized = input.toLowerCase().trim();
  if (/^[a-z]{2}$/.test(normalized)) return normalized.toUpperCase();
  return Object.entries(COUNTRY_CODES).find(([name]) => normalized.includes(name))?.[1];
}

export async function geocodeCity(city: string, fetchJson: <T>(url: URL) => Promise<T>): Promise<{ name: string; latitude: number; longitude: number; country?: string }> {
  const url = new URL("https://geocoding-api.open-meteo.com/v1/search");
  url.search = new URLSearchParams({ name: city.slice(0, 80), count: "1", language: "en", format: "json" }).toString();
  const payload = await fetchJson<{ results?: Array<{ name?: unknown; latitude?: unknown; longitude?: unknown; country?: unknown }> }>(url);
  const item = payload.results?.[0];
  const latitude = Number(item?.latitude);
  const longitude = Number(item?.longitude);
  if (!item || !Number.isFinite(latitude) || latitude < -90 || latitude > 90 || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) throw new Error("Location not found");
  return { name: cleanText(item.name, 80), latitude, longitude, country: cleanText(item.country, 80) || undefined };
}
