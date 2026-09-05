import { PublicApiError } from "./types";

export async function fetchTrustedJson<T>(
  url: URL,
  options: { allowedHosts: readonly string[]; timeoutMs: number; maxBytes?: number; userAgent?: string },
  fetcher: typeof fetch = fetch,
): Promise<T> {
  if (url.protocol !== "https:" || !options.allowedHosts.includes(url.hostname)) {
    throw new PublicApiError("INVALID_RESPONSE", "Public API endpoint is not allow-listed");
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new DOMException("Public API timed out", "TimeoutError")), options.timeoutMs);
  try {
    const response = await fetcher(url, {
      method: "GET",
      redirect: "error",
      signal: controller.signal,
      headers: { Accept: "application/json", "User-Agent": options.userAgent || "MAX-AI/9.4.2" },
    });
    if (!response.ok) {
      throw new PublicApiError(response.status === 429 ? "RATE_LIMITED" : "HTTP_ERROR", `Public API returned HTTP ${response.status}`, response.status);
    }
    const maxBytes = options.maxBytes || 256_000;
    const declaredLength = Number(response.headers.get("content-length") || 0);
    if (declaredLength > maxBytes) throw new PublicApiError("RESPONSE_TOO_LARGE", "Public API response exceeded the safe size limit");
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.byteLength > maxBytes) throw new PublicApiError("RESPONSE_TOO_LARGE", "Public API response exceeded the safe size limit");
    if (!bytes.byteLength) throw new PublicApiError("INVALID_RESPONSE", "Public API returned an empty response");
    try {
      return JSON.parse(new TextDecoder().decode(bytes)) as T;
    } catch {
      throw new PublicApiError("INVALID_RESPONSE", "Public API returned malformed JSON");
    }
  } catch (error) {
    if (error instanceof PublicApiError) throw error;
    if (controller.signal.aborted) throw new PublicApiError("TIMEOUT", "Public API timed out");
    throw new PublicApiError("NETWORK_ERROR", "Public API could not be reached");
  } finally {
    clearTimeout(timer);
  }
}
