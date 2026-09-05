const TIME_NOW_BASE_URL = "https://time.now/developer/api/timezone";
const CACHE_TTL_MS = 60_000;
const REQUEST_TIMEOUT_MS = 6_000;
const MAX_CACHE_ENTRIES = 64;

export const DEFAULT_CLOCK_TIMEZONE = "Asia/Karachi";

export interface TrustedTimeSnapshot {
  abbreviation: string;
  datetime: string;
  dayOfWeek: number;
  dayOfYear: number;
  dst: boolean;
  timezone: string;
  unixtime: number;
  utcDatetime: string;
  utcOffset: string;
  weekNumber: number;
  syncedAt: string;
  source: "time.now";
}

type CachedSnapshot = {
  expiresAt: number;
  snapshot: TrustedTimeSnapshot;
};

export function normalizeTimeZone(value: unknown): string {
  const timezone = typeof value === "string" ? value.trim() : "";
  const candidate = timezone || DEFAULT_CLOCK_TIMEZONE;
  if (candidate.length > 80 || !/^[A-Za-z_+-]+(?:\/[A-Za-z0-9_+-]+)+$/.test(candidate)) {
    throw new Error("Invalid IANA timezone. Example: Asia/Karachi");
  }
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: candidate }).format();
  } catch {
    throw new Error("Unknown IANA timezone. Example: Asia/Karachi");
  }
  return candidate;
}

function parseSnapshot(payload: any, expectedTimezone: string): TrustedTimeSnapshot {
  if (
    !payload ||
    payload.timezone !== expectedTimezone ||
    typeof payload.datetime !== "string" ||
    typeof payload.utc_datetime !== "string" ||
    !Number.isFinite(payload.unixtime)
  ) {
    throw new Error("Time.now returned an invalid time response");
  }
  return {
    abbreviation: String(payload.abbreviation || ""),
    datetime: payload.datetime,
    dayOfWeek: Number(payload.day_of_week || 0),
    dayOfYear: Number(payload.day_of_year || 0),
    dst: Boolean(payload.dst),
    timezone: payload.timezone,
    unixtime: Number(payload.unixtime),
    utcDatetime: payload.utc_datetime,
    utcOffset: String(payload.utc_offset || ""),
    weekNumber: Number(payload.week_number || 0),
    syncedAt: new Date().toISOString(),
    source: "time.now",
  };
}

class TimeNowService {
  private cache = new Map<string, CachedSnapshot>();

  async getCurrentTime(timezoneInput: unknown, forceRefresh = false): Promise<TrustedTimeSnapshot> {
    const timezone = normalizeTimeZone(timezoneInput);
    const cached = this.cache.get(timezone);
    if (!forceRefresh && cached && cached.expiresAt > Date.now()) return cached.snapshot;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const timezonePath = timezone.split("/").map(encodeURIComponent).join("/");
      const response = await fetch(`${TIME_NOW_BASE_URL}/${timezonePath}`, {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Time.now request failed (HTTP ${response.status})`);
      const snapshot = parseSnapshot(await response.json(), timezone);
      for (const [key, entry] of this.cache) {
        if (entry.expiresAt <= Date.now()) this.cache.delete(key);
      }
      while (this.cache.size >= MAX_CACHE_ENTRIES && !this.cache.has(timezone)) {
        this.cache.delete(this.cache.keys().next().value!);
      }
      this.cache.set(timezone, { snapshot, expiresAt: Date.now() + CACHE_TTL_MS });
      return snapshot;
    } catch (error) {
      if (cached) return cached.snapshot;
      if (error instanceof Error && error.name === "AbortError") throw new Error("Time.now request timed out");
      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }
}

export const timeNowService = new TimeNowService();
