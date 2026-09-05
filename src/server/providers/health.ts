import type { ProviderId } from "../../types";
import type { ClassifiedProviderError, ProviderErrorCode } from "./errors";

export type ProviderHealthState = "HEALTHY" | "DEGRADED" | "RATE_LIMITED" | "QUOTA_EXHAUSTED" | "AUTH_ERROR" | "PERMISSION_DENIED" | "MODEL_UNAVAILABLE" | "TEMPORARILY_UNAVAILABLE" | "OFFLINE";

export interface ProviderHealthSnapshot {
  provider: ProviderId;
  state: ProviderHealthState;
  available: boolean;
  consecutiveFailures: number;
  cooldownUntil?: string;
  lastErrorCode?: ProviderErrorCode;
  lastSuccessAt?: string;
  lastFailureAt?: string;
  lastLatencyMs?: number;
  lastModelUsed?: string;
}

interface InternalHealth extends Omit<ProviderHealthSnapshot, "cooldownUntil" | "available"> {
  cooldownUntilMs?: number;
}

export class ProviderHealthRegistry {
  private readonly states = new Map<ProviderId, InternalHealth>();

  public reset(provider: ProviderId): void {
    this.states.delete(provider);
  }

  public recordSuccess(provider: ProviderId, latencyMs: number, modelUsed?: string): void {
    this.states.set(provider, {
      provider,
      state: "HEALTHY",
      consecutiveFailures: 0,
      lastSuccessAt: new Date().toISOString(),
      lastLatencyMs: latencyMs,
      lastModelUsed: modelUsed,
    });
  }

  public recordFailure(provider: ProviderId, error: ClassifiedProviderError): void {
    const prior = this.states.get(provider);
    const failures = (prior?.consecutiveFailures || 0) + 1;
    let state: ProviderHealthState = "DEGRADED";
    let cooldownMs = 0;
    if (error.code === "AUTH_ERROR") {
      state = "AUTH_ERROR";
      cooldownMs = 24 * 60 * 60 * 1_000;
    } else if (error.code === "PERMISSION_DENIED") {
      state = "PERMISSION_DENIED";
      cooldownMs = 24 * 60 * 60 * 1_000;
    } else if (error.code === "QUOTA_EXHAUSTED") {
      state = "QUOTA_EXHAUSTED";
      cooldownMs = 15 * 60 * 1_000;
    } else if (error.code === "RATE_LIMITED") {
      state = "RATE_LIMITED";
      cooldownMs = Math.max(5_000, error.retryAfterMs || 60_000);
    } else if (error.code === "MODEL_UNAVAILABLE") {
      state = "MODEL_UNAVAILABLE";
      cooldownMs = 5 * 60_000;
    } else if (["TIMEOUT", "SERVER_ERROR", "MALFORMED_RESPONSE"].includes(error.code) && failures >= 2) {
      state = "TEMPORARILY_UNAVAILABLE";
      cooldownMs = 30_000;
    } else if (error.code === "NETWORK_ERROR" && failures >= 2) {
      state = "OFFLINE";
      cooldownMs = 30_000;
    }
    this.states.set(provider, {
      provider,
      state,
      consecutiveFailures: failures,
      cooldownUntilMs: cooldownMs ? Date.now() + cooldownMs : undefined,
      lastErrorCode: error.code,
      lastFailureAt: new Date().toISOString(),
      lastSuccessAt: prior?.lastSuccessAt,
      lastLatencyMs: prior?.lastLatencyMs,
      lastModelUsed: prior?.lastModelUsed,
    });
  }

  public isAvailable(provider: ProviderId): boolean {
    const current = this.states.get(provider);
    if (!current?.cooldownUntilMs) return true;
    if (current.cooldownUntilMs <= Date.now()) {
      current.cooldownUntilMs = undefined;
      current.state = "DEGRADED";
      return true;
    }
    return false;
  }

  public snapshot(provider: ProviderId): ProviderHealthSnapshot {
    const current = this.states.get(provider) || { provider, state: "DEGRADED" as const, consecutiveFailures: 0 };
    const available = this.isAvailable(provider);
    return {
      provider,
      state: current.state,
      available,
      consecutiveFailures: current.consecutiveFailures,
      cooldownUntil: current.cooldownUntilMs ? new Date(current.cooldownUntilMs).toISOString() : undefined,
      lastErrorCode: current.lastErrorCode,
      lastSuccessAt: current.lastSuccessAt,
      lastFailureAt: current.lastFailureAt,
      lastLatencyMs: current.lastLatencyMs,
      lastModelUsed: current.lastModelUsed,
    };
  }
}
