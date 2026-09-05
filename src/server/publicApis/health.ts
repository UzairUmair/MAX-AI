import type { PublicApiHealthState } from "./types";

interface InternalHealth {
  state: PublicApiHealthState;
  consecutiveFailures: number;
  lastSuccess?: string;
  lastFailure?: string;
  cooldownUntilMs?: number;
  latencyMs?: number;
  lastErrorCode?: string;
}

export interface PublicApiHealthSnapshot extends Omit<InternalHealth, "cooldownUntilMs"> {
  id: string;
  available: boolean;
  cooldownUntil?: string;
}

export class PublicApiHealthRegistry {
  private readonly state = new Map<string, InternalHealth>();
  constructor(private readonly now = () => Date.now()) {}

  public recordSuccess(id: string, latencyMs: number): void {
    this.state.set(id, { state: "healthy", consecutiveFailures: 0, lastSuccess: new Date(this.now()).toISOString(), latencyMs });
  }

  public recordFailure(id: string, code: string, latencyMs: number): void {
    const previous = this.state.get(id);
    const failures = (previous?.consecutiveFailures || 0) + 1;
    const shouldCool = failures >= 3 || code === "RATE_LIMITED";
    this.state.set(id, {
      state: shouldCool ? "cooldown" : "degraded",
      consecutiveFailures: failures,
      lastSuccess: previous?.lastSuccess,
      lastFailure: new Date(this.now()).toISOString(),
      cooldownUntilMs: shouldCool ? this.now() + (code === "RATE_LIMITED" ? 60_000 : 120_000) : undefined,
      latencyMs,
      lastErrorCode: code,
    });
  }

  public isAvailable(id: string): boolean {
    const current = this.state.get(id);
    if (!current?.cooldownUntilMs) return true;
    if (current.cooldownUntilMs <= this.now()) {
      current.cooldownUntilMs = undefined;
      current.state = "degraded";
      return true;
    }
    return false;
  }

  public snapshot(id: string, enabled = true): PublicApiHealthSnapshot {
    if (!enabled) return { id, state: "disabled", available: false, consecutiveFailures: 0 };
    const current = this.state.get(id) || { state: "degraded" as const, consecutiveFailures: 0 };
    return {
      id,
      state: current.state,
      available: this.isAvailable(id),
      consecutiveFailures: current.consecutiveFailures,
      lastSuccess: current.lastSuccess,
      lastFailure: current.lastFailure,
      cooldownUntil: current.cooldownUntilMs ? new Date(current.cooldownUntilMs).toISOString() : undefined,
      latencyMs: current.latencyMs,
      lastErrorCode: current.lastErrorCode,
    };
  }
}
