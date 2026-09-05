export type PublicApiAuthType = "none" | "apiKey" | "bearer" | "oauth" | "unknown";
export type PublicApiHealthState = "healthy" | "degraded" | "cooldown" | "disabled";

export interface PublicApiDefinition {
  id: string;
  name: string;
  category: string;
  description: string;
  homepage: string;
  auth: PublicApiAuthType;
  https: true;
  cors: "yes" | "no" | "unknown";
  enabledByDefault: boolean;
  requiresSecret: boolean;
  capabilities: string[];
  priority: number;
  timeoutMs: number;
  cacheTtlMs: number;
  rateLimitHint?: string;
  attribution?: string;
}

export interface PublicApiSource {
  title: string;
  url: string;
}

export interface PublicApiResult {
  ok: boolean;
  provider: string;
  category: string;
  capability: string;
  summary: string;
  data?: unknown;
  sources: PublicApiSource[];
  cached?: boolean;
  fetchedAt: string;
  error?: { code: string; message: string };
}

export interface PublicApiRequestContext {
  query: string;
  normalizedQuery: string;
  preferredLanguage: "auto" | "english" | "roman-urdu";
  responseMode: "voice" | "text";
}

export interface PublicApiMatch {
  score: number;
  capability: string;
  params: Record<string, string | number | boolean>;
}

export interface PublicApiAdapter {
  definition: PublicApiDefinition;
  match(context: PublicApiRequestContext): PublicApiMatch | null;
  execute(match: PublicApiMatch, context: PublicApiRequestContext, fetcher?: typeof fetch): Promise<PublicApiResult>;
  test(fetcher?: typeof fetch): Promise<PublicApiResult>;
}

export interface PublicApiRouteResult {
  handled: boolean;
  matched: boolean;
  confidence?: number;
  result?: PublicApiResult;
  attempts?: Array<{ provider: string; capability: string; latencyMs: number; errorCode?: string; cached?: boolean }>;
}

export class PublicApiError extends Error {
  constructor(
    public readonly code: "TIMEOUT" | "HTTP_ERROR" | "RATE_LIMITED" | "INVALID_RESPONSE" | "RESPONSE_TOO_LARGE" | "NETWORK_ERROR",
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "PublicApiError";
  }
}
