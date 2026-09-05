import type { ProviderId } from "../../types";
import { classifyProviderError, type ClassifiedProviderError } from "./errors";
import { ProviderHealthRegistry } from "./health";
import type { ChatParams, ChatProvider, ChatResponse } from "./types";

export interface ProviderAttempt {
  provider: ProviderId;
  requestedModel?: string;
  attempt?: number;
  errorCode?: string;
  latencyMs: number;
  skipped?: boolean;
}

async function retryDelay(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) throw signal.reason || new DOMException("Aborted", "AbortError");
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => { signal?.removeEventListener("abort", onAbort); resolve(); }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason || new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export interface RoutedChatResponse extends ChatResponse {
  providerUsed: ProviderId;
  requestedProvider: ProviderId;
  requestedModel?: string;
  actualModel?: string;
  fallbackUsed: boolean;
  latencyMs: number;
  requestId: string;
  attempts: ProviderAttempt[];
}

export class ProviderRouterError extends Error {
  constructor(
    public readonly classified: ClassifiedProviderError,
    public readonly attempts: ProviderAttempt[],
  ) {
    super(classified.publicMessage);
    this.name = "ProviderRouterError";
  }
}

export interface ProviderRouterOptions {
  providers: Partial<Record<ProviderId, ChatProvider>>;
  getKey(provider: ProviderId): string | undefined;
  health: ProviderHealthRegistry;
  priority?: ProviderId[];
}

function abortAfter(parent: AbortSignal | undefined, timeoutMs: number): { signal: AbortSignal; cleanup(): void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException("Provider request timed out", "TimeoutError")), timeoutMs);
  const onAbort = () => controller.abort(parent?.reason);
  if (parent?.aborted) onAbort(); else parent?.addEventListener("abort", onAbort, { once: true });
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      parent?.removeEventListener("abort", onAbort);
    },
  };
}

/** Enforce cancellation even when an SDK ignores its signal. */
function awaitWithAbort<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(signal.reason || new DOMException("Aborted", "AbortError"));
    if (signal.aborted) onAbort(); else signal.addEventListener("abort", onAbort, { once: true });
    operation.then(value => { signal.removeEventListener("abort", onAbort); resolve(value); }, error => { signal.removeEventListener("abort", onAbort); reject(error); });
  });
}

export class ProviderRouter {
  private readonly inFlight = new Map<string, Promise<RoutedChatResponse>>();
  private readonly priority: ProviderId[];

  constructor(private readonly options: ProviderRouterOptions) {
    this.priority = options.priority || ["gemini", "openai", "groq", "anthropic", "xai"];
  }

  public execute(input: {
    selectedProvider: ProviderId;
    selectedModel?: string;
    params: Omit<ChatParams, "model">;
    requestId: string;
  }): Promise<RoutedChatResponse> {
    const existing = this.inFlight.get(input.requestId);
    if (existing) return existing;
    const operation = this.run(input).finally(() => this.inFlight.delete(input.requestId));
    this.inFlight.set(input.requestId, operation);
    return operation;
  }

  private async run(input: {
    selectedProvider: ProviderId;
    selectedModel?: string;
    params: Omit<ChatParams, "model">;
    requestId: string;
  }): Promise<RoutedChatResponse> {
    const startedAt = Date.now();
    const attempts: ProviderAttempt[] = [];
    const candidates = [input.selectedProvider, ...this.priority.filter((id) => id !== input.selectedProvider)]
      .filter((id, index, all) => all.indexOf(id) === index)
      .filter((id) => Boolean(this.options.providers[id]) && Boolean(this.options.getKey(id)));
    let lastError = classifyProviderError(new Error("No configured provider is available"));
    const debug = process.env.MAX_DEBUG === "true";
    if (debug) console.info(`[MAX][request] started id=${input.requestId} selected=${input.selectedProvider}`);

    for (const providerId of candidates) {
      if (input.params.signal?.aborted) throw new ProviderRouterError(classifyProviderError(input.params.signal.reason || new DOMException("Aborted", "AbortError")), attempts);
      if (!this.options.health.isAvailable(providerId)) {
        attempts.push({ provider: providerId, requestedModel: providerId === input.selectedProvider ? input.selectedModel : undefined, latencyMs: 0, skipped: true });
        continue;
      }
      const provider = this.options.providers[providerId]!;
      const key = this.options.getKey(providerId)!;
      const requestedModel = providerId === input.selectedProvider ? input.selectedModel : undefined;
      // Gemini can take a few seconds to establish a fresh free-tier request.
      // Allow its in-provider model fallback to finish while the client retains
      // its own cancellation control.
      const timeoutMs = input.params.responseMode === "voice" ? 15_000 : 35_000;
      // Gemini already advances across confirmed models internally. Retrying
      // the whole provider here would multiply one logical turn into several
      // free-tier requests before secondary-provider failover.
      const maxAttempts = provider.handlesModelFallback ? 1 : input.params.responseMode === "voice" ? 1 : 2;
      for (let attemptNumber = 1; attemptNumber <= maxAttempts; attemptNumber++) {
        const attemptStarted = Date.now();
        const deadline = abortAfter(input.params.signal, timeoutMs);
        let shouldRetry = false;
        try {
          if (debug) console.info(`[MAX][provider] attempting id=${input.requestId} provider=${providerId} attempt=${attemptNumber}`);
          const response = await awaitWithAbort(provider.chat({ ...input.params, model: requestedModel, signal: deadline.signal }, key), deadline.signal);
          const latencyMs = Date.now() - attemptStarted;
          this.options.health.recordSuccess(providerId, latencyMs, response.modelUsed);
          attempts.push({ provider: providerId, requestedModel, attempt: attemptNumber, latencyMs });
          if (debug) console.info(`[MAX][provider] success id=${input.requestId} provider=${providerId} latency=${latencyMs}ms model=${response.modelUsed || "unknown"}`);
          return {
            ...response,
            providerUsed: providerId,
            requestedProvider: input.selectedProvider,
            requestedModel: input.selectedModel,
            actualModel: response.modelUsed,
            fallbackUsed: providerId !== input.selectedProvider
              || Boolean(response.modelFallbackUsed)
              || (Boolean(input.selectedModel) && response.modelUsed !== input.selectedModel),
            latencyMs: Date.now() - startedAt,
            requestId: input.requestId,
            attempts,
          };
        } catch (error) {
          const effectiveError = deadline.signal.aborted && !input.params.signal?.aborted
            ? new DOMException("Provider request timed out", "TimeoutError")
            : error;
          const classified = classifyProviderError(effectiveError);
          lastError = classified;
          attempts.push({ provider: providerId, requestedModel, attempt: attemptNumber, errorCode: classified.code, latencyMs: Date.now() - attemptStarted });
          const transientRetry = ["TIMEOUT", "NETWORK_ERROR", "SERVER_ERROR", "MALFORMED_RESPONSE"].includes(classified.code)
            || (classified.code === "RATE_LIMITED"
              && classified.retryAfterMs !== undefined
              && classified.retryAfterMs <= 1_500);
          shouldRetry = attemptNumber < maxAttempts && transientRetry && !input.params.signal?.aborted;
          if (!shouldRetry && !["INVALID_REQUEST", "CONTEXT_LENGTH_EXCEEDED", "SAFETY_REJECTION", "CANCELLED"].includes(classified.code)) {
            this.options.health.recordFailure(providerId, classified);
          }
          if (debug) console.warn(`[MAX][provider] failure id=${input.requestId} provider=${providerId} category=${classified.code} retry=${shouldRetry}`);
          if (!shouldRetry && !classified.failoverAllowed) throw new ProviderRouterError(classified, attempts);
        } finally {
          deadline.cleanup();
        }
        if (shouldRetry) {
          await retryDelay(350 * attemptNumber + Math.floor(Math.random() * 150), input.params.signal);
          continue;
        }
        break;
      }
    }
    throw new ProviderRouterError(lastError, attempts);
  }
}
