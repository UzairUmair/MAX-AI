import { BoundedTtlCache } from "./cache";
import { PublicApiHealthRegistry } from "./health";
import { publicApiAdapters } from "./registry";
import { PublicApiError, type PublicApiAdapter, type PublicApiRequestContext, type PublicApiResult, type PublicApiRouteResult } from "./types";

export interface PublicApiRouterOptions {
  adapters?: PublicApiAdapter[];
  cache?: BoundedTtlCache<PublicApiResult>;
  health?: PublicApiHealthRegistry;
  fetcher?: typeof fetch;
  debug?: boolean;
}

function stableParams(params: Record<string, string | number | boolean>): string {
  return Object.keys(params).sort().map((key) => `${key}=${String(params[key])}`).join("&");
}

export class PublicApiRouter {
  public readonly health: PublicApiHealthRegistry;
  private readonly adapters: PublicApiAdapter[];
  private readonly cache: BoundedTtlCache<PublicApiResult>;
  private readonly fetcher?: typeof fetch;
  private readonly debug: boolean;

  constructor(options: PublicApiRouterOptions = {}) {
    this.adapters = options.adapters || publicApiAdapters;
    this.cache = options.cache || new BoundedTtlCache<PublicApiResult>(256);
    this.health = options.health || new PublicApiHealthRegistry();
    this.fetcher = options.fetcher;
    this.debug = options.debug || false;
  }

  public async route(context: PublicApiRequestContext, config?: { enabled?: boolean; providers?: Record<string, boolean> }): Promise<PublicApiRouteResult> {
    if (config?.enabled === false) return { handled: false, matched: false };
    const matches = this.adapters
      .filter((adapter) => Object.prototype.hasOwnProperty.call(config?.providers || {}, adapter.definition.id)
        ? config?.providers?.[adapter.definition.id] !== false
        : adapter.definition.enabledByDefault)
      .map((adapter) => ({ adapter, match: adapter.match(context) }))
      .filter((item): item is { adapter: PublicApiAdapter; match: NonNullable<ReturnType<PublicApiAdapter["match"]>> } => Boolean(item.match && item.match.score >= 70))
      .sort((a, b) => b.match.score - a.match.score || b.adapter.definition.priority - a.adapter.definition.priority);
    if (!matches.length) return { handled: false, matched: false };
    const capability = matches[0].match.capability;
    const attempts: NonNullable<PublicApiRouteResult["attempts"]> = [];
    for (const candidate of matches.filter((item) => item.match.capability === capability)) {
      const id = candidate.adapter.definition.id;
      if (!this.health.isAvailable(id)) {
        attempts.push({ provider: id, capability, latencyMs: 0, errorCode: "COOLDOWN" });
        continue;
      }
      const cacheKey = `${id}:${capability}:${stableParams(candidate.match.params)}`;
      const cached = this.cache.get(cacheKey);
      if (cached) {
        attempts.push({ provider: id, capability, latencyMs: 0, cached: true });
        return { handled: true, matched: true, confidence: candidate.match.score / 100, result: { ...cached, cached: true }, attempts };
      }
      const startedAt = Date.now();
      try {
        const value = await candidate.adapter.execute(candidate.match, context, this.fetcher);
        const latencyMs = Date.now() - startedAt;
        this.health.recordSuccess(id, latencyMs);
        attempts.push({ provider: id, capability, latencyMs, cached: false });
        if (value.ok && candidate.adapter.definition.cacheTtlMs > 0) this.cache.set(cacheKey, value, candidate.adapter.definition.cacheTtlMs);
        if (this.debug) console.info("[MAX Public API] success", { provider: id, capability, latencyMs, cached: false });
        return { handled: true, matched: true, confidence: candidate.match.score / 100, result: value, attempts };
      } catch (error) {
        const latencyMs = Date.now() - startedAt;
        const code = error instanceof PublicApiError ? error.code : "INVALID_RESPONSE";
        this.health.recordFailure(id, code, latencyMs);
        attempts.push({ provider: id, capability, latencyMs, errorCode: code });
        if (this.debug) console.warn("[MAX Public API] failure", { provider: id, capability, latencyMs, errorCode: code });
      }
    }
    return { handled: false, matched: true, confidence: matches[0].match.score / 100, attempts };
  }

  public async test(id: string): Promise<PublicApiResult> {
    const adapter = this.adapters.find((item) => item.definition.id === id);
    if (!adapter) throw new Error("Unknown public API adapter");
    const startedAt = Date.now();
    try {
      const response = await adapter.test(this.fetcher);
      this.health.recordSuccess(id, Date.now() - startedAt);
      return response;
    } catch (error) {
      const code = error instanceof PublicApiError ? error.code : "INVALID_RESPONSE";
      this.health.recordFailure(id, code, Date.now() - startedAt);
      throw new Error(code);
    }
  }
}
