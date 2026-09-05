/** ElevenLabs is intentionally limited to Scribe speech-to-text in MAX. */
export class ElevenLabsService {
  public static async testConnection(key: string): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
    const start = Date.now();
    try {
      const response = await fetch("https://api.elevenlabs.io/v1/user", {
        headers: { "xi-api-key": key },
        signal: AbortSignal.timeout(12_000),
      });
      const latencyMs = Date.now() - start;
      if (response.ok) return { ok: true, latencyMs };
      const error = response.status === 401 ? "API key was rejected (HTTP 401)"
        : response.status === 403 ? "API key lacks ElevenLabs Scribe access (HTTP 403)"
          : response.status === 429 ? "ElevenLabs Scribe quota reached (HTTP 429)"
            : `ElevenLabs validation failed (HTTP ${response.status})`;
      return { ok: false, latencyMs, error };
    } catch (error: any) {
      return { ok: false, latencyMs: Date.now() - start, error: error?.message || "Connection failed" };
    }
  }
}
