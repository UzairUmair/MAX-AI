import { fetchTrustedJson } from "../fetchJson";
import type { PublicApiAdapter } from "../types";
import { cleanText, geocodeCity, isRomanUrdu, numberText, result } from "./shared";

const weatherLabels: Record<number, string> = { 0: "clear sky", 1: "mostly clear", 2: "partly cloudy", 3: "overcast", 45: "foggy", 48: "foggy", 51: "light drizzle", 61: "rain", 63: "moderate rain", 65: "heavy rain", 80: "rain showers", 95: "thunderstorms" };
const romanWeatherLabels: Record<number, string> = { 0: "aasman saaf hai", 1: "mausam zyada tar saaf hai", 2: "kuch badal hain", 3: "badal chhaye hue hain", 45: "dhund hai", 48: "dhund hai", 51: "halki boonda bandi hai", 61: "barish hai", 63: "darmiyani barish hai", 65: "tez barish hai", 80: "barish ke showers hain", 95: "garaj chamak ka mausam hai" };
// Include common Urdu STT confusions. "mausam" is frequently committed as
// midim/medim/mosim, especially when the user speaks quickly.
const WEATHER_WORDS = "weather|whether|wether|forecast|temperature|mausam|mausum|mosam|mosum|mosim|midim|medim|mousam|garmi|sardi";
const WEATHER_INTENT = new RegExp(`\\b(${WEATHER_WORDS})\\b`, "i");

const fixedLocations: Record<string, { name: string; latitude: number; longitude: number; country: string; timezone: string }> = {
  karachi: { name: "Karachi", latitude: 24.8607, longitude: 67.0011, country: "Pakistan", timezone: "Asia/Karachi" },
};

function cityFromQuery(query: string): string {
  const clean = query
    .replace(/[^\p{L}\p{N}\s.-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Known Pakistani & major international cities for instant reliable extraction
  const knownCities: Record<string, string> = {
    karachi: "Karachi", krachi: "Karachi", karaci: "Karachi", karchi: "Karachi",
    lahore: "Lahore", islamabad: "Islamabad", rawalpindi: "Rawalpindi", peshawar: "Peshawar", quetta: "Quetta",
  };
  const additionalCities = [
    "faisalabad", "multan", "hyderabad", "sialkot", "gujranwala", "abbottabad",
    "murree", "gwadar", "sukkur", "bahawalpur", "gilgit", "skardu", "muzaffarabad",
    "london", "dubai", "new york", "tokyo", "paris", "toronto", "istanbul",
    "delhi", "mumbai", "riyadh", "doha", "jeddah", "singapore", "sydney",
  ];
  const lower = clean.toLowerCase();
  for (const [spoken, city] of Object.entries(knownCities)) {
    if (new RegExp(`\\b${spoken}\\b`, "i").test(lower)) return city;
  }
  for (const city of additionalCities) {
    if (new RegExp(`\\b${city}\\b`, "i").test(lower)) {
      return city.split(" ").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");
    }
  }

  const patterns = [
    new RegExp(`(?:${WEATHER_WORDS})\\s+(?:in|for|of|mein|ka|ki)\\s+([a-z][a-z\\s.-]{1,40})`, "i"),
    new RegExp(`([a-z][a-z\\s.-]{1,40}?)\\s+(?:ka|ki|ke|mein)\\s+(?:${WEATHER_WORDS})`, "i"),
    /(?:in|for)\s+([a-z][a-z\s.-]{1,40})/i,
  ];
  for (const pattern of patterns) {
    const match = clean.match(pattern)?.[1]
      ?.replace(/\b(kya hai|batao|batayein|today|aaj|hai|kya|bata sakte ho|bata do|bata|hain|ab|abhi)\b.*$/i, "")
      ?.trim();
    if (match && match.length > 2 && !/^(api|open|meteo|weather|mausam|aaj)$/i.test(match)) {
      return match;
    }
  }
  return "Karachi";
}

export const weatherAdapter: PublicApiAdapter = {
  definition: { id: "open-meteo-weather", name: "Open-Meteo Weather", category: "Weather", description: "Current weather and temperature by city", homepage: "https://open-meteo.com/en/docs", auth: "none", https: true, cors: "yes", enabledByDefault: true, requiresSecret: false, capabilities: ["current-weather"], priority: 100, timeoutMs: 5_000, cacheTtlMs: 3 * 60_000, attribution: "Weather data by Open-Meteo" },
  match: (context) => WEATHER_INTENT.test(context.normalizedQuery) ? { score: 98, capability: "current-weather", params: { city: cityFromQuery(context.query) } } : null,
  async execute(match, context, fetcher) {
    const fetchJson = <T>(url: URL) => fetchTrustedJson<T>(url, { allowedHosts: ["geocoding-api.open-meteo.com", "api.open-meteo.com"], timeoutMs: 5_000 }, fetcher);
    const requestedCity = String(match.params.city || "Karachi").trim();
    // Karachi is MAX's saved home city. Keeping its coordinates locally avoids
    // an unnecessary geocoding round trip and still works if geocoding is down.
    const location = fixedLocations[requestedCity.toLowerCase()] || await geocodeCity(requestedCity, fetchJson);
    const url = new URL("https://api.open-meteo.com/v1/forecast");
    url.search = new URLSearchParams({
      latitude: String(location.latitude),
      longitude: String(location.longitude),
      current: "temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,precipitation",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max",
      forecast_days: "1",
      timezone: "timezone" in location && typeof location.timezone === "string" ? location.timezone : "auto",
    }).toString();
    const payload = await fetchJson<{ current?: Record<string, unknown>; daily?: Record<string, unknown>; current_units?: Record<string, string> }>(url);
    const current = payload.current;
    const temperature = Number(current?.temperature_2m); const humidity = Number(current?.relative_humidity_2m); const wind = Number(current?.wind_speed_10m); const apparent = Number(current?.apparent_temperature); const code = Number(current?.weather_code);
    if (![temperature, humidity, wind].every(Number.isFinite)) throw new Error("Weather response was incomplete");
    const condition = weatherLabels[code] || "weather conditions available";
    const roman = isRomanUrdu(context.query, context.preferredLanguage);
    const daily = payload.daily;
    const max = Number(Array.isArray(daily?.temperature_2m_max) ? daily.temperature_2m_max[0] : NaN);
    const min = Number(Array.isArray(daily?.temperature_2m_min) ? daily.temperature_2m_min[0] : NaN);
    const rainChance = Number(Array.isArray(daily?.precipitation_probability_max) ? daily.precipitation_probability_max[0] : NaN);
    const dailyRoman = Number.isFinite(max) && Number.isFinite(min)
      ? ` Aaj maximum ${numberText(max, 1)}°C aur minimum ${numberText(min, 1)}°C rehne ka imkaan hai${Number.isFinite(rainChance) ? `; barish ka chance ${numberText(rainChance, 0)}% hai` : ""}.`
      : "";
    const dailyEnglish = Number.isFinite(max) && Number.isFinite(min)
      ? ` Today's high is ${numberText(max, 1)}°C and low is ${numberText(min, 1)}°C${Number.isFinite(rainChance) ? `, with a ${numberText(rainChance, 0)}% chance of rain` : ""}.`
      : "";
    const conciseVoiceRoman = `${location.name} mein abhi ${numberText(temperature, 1)}°C hai aur ${romanWeatherLabels[code] || "mausam ki live maloomat mil gayi hai"}.${Number.isFinite(max) && Number.isFinite(min) ? ` Aaj high ${numberText(max, 1)}°C, low ${numberText(min, 1)}°C${Number.isFinite(rainChance) ? ` aur barish ka chance ${numberText(rainChance, 0)}% hai` : " hai"}.` : ""}`;
    const conciseVoiceEnglish = `${location.name} is ${numberText(temperature, 1)}°C with ${condition}.${Number.isFinite(max) && Number.isFinite(min) ? ` Today's high is ${numberText(max, 1)}°C, low ${numberText(min, 1)}°C${Number.isFinite(rainChance) ? `, with a ${numberText(rainChance, 0)}% chance of rain` : ""}.` : ""}`;
    const summary = context.responseMode === "voice"
      ? (roman ? conciseVoiceRoman : conciseVoiceEnglish)
      : roman
      ? `${location.name} mein abhi ${numberText(temperature, 1)}°C hai aur ${romanWeatherLabels[code] || "mausam ki live maloomat mil gayi hai"}. Humidity ${numberText(humidity, 0)}%, hawa ${numberText(wind, 1)} km/h, aur feel-like ${numberText(apparent, 1)}°C hai.${dailyRoman}`
      : `${location.name} is currently ${numberText(temperature, 1)}°C with ${condition}. Humidity is ${numberText(humidity, 0)}% and wind is ${numberText(wind, 1)} km/h; it feels like ${numberText(apparent, 1)}°C.${dailyEnglish}`;
    return result(this.definition.id, this.definition.category, match.capability, summary, [{ title: "Open-Meteo", url: this.definition.homepage }], { location, current, daily });
  },
  test(fetcher) { return this.execute({ score: 100, capability: "current-weather", params: { city: "Karachi" } }, { query: "weather in Karachi", normalizedQuery: "weather in karachi", preferredLanguage: "english", responseMode: "text" }, fetcher); },
};
