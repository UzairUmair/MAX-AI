export interface YouTubeResolution {
  videoId: string;
  title?: string;
  watchUrl: string;
}

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

function decodeHexEscapes(input: string): string {
  return input.replace(/\\x([0-9a-f]{2})/gi, (_match, hex: string) => String.fromCharCode(Number.parseInt(hex, 16)));
}

export function parseYouTubeSearchHtml(html: string): YouTubeResolution | null {
  const decoded = decodeHexEscapes(String(html || ""));
  const renderer = /"videoRenderer"\s*:\s*\{\s*"videoId"\s*:\s*"([A-Za-z0-9_-]{11})"/.exec(decoded);
  const fallback = /"videoId"\s*:\s*"([A-Za-z0-9_-]{11})"/.exec(decoded);
  const videoId = renderer?.[1] || fallback?.[1];
  if (!videoId || !VIDEO_ID.test(videoId)) return null;
  const start = Math.max(0, (renderer?.index ?? fallback?.index ?? 0));
  const nearby = decoded.slice(start, start + 5000);
  const title = /"title"\s*:\s*\{[^}]*?"text"\s*:\s*"([^"\\]{1,200})"/.exec(nearby)?.[1]
    || /"title"\s*:\s*\{[^}]*?"simpleText"\s*:\s*"([^"\\]{1,200})"/.exec(nearby)?.[1];
  return { videoId, title, watchUrl: `https://www.youtube.com/watch?v=${videoId}&autoplay=1` };
}

export async function resolveYouTubeVideo(query: string, options: { fetchImpl?: typeof fetch; timeoutMs?: number } = {}): Promise<YouTubeResolution | null> {
  const cleaned = String(query || "").replace(/[\r\n\0]/g, " ").replace(/\s+/g, " ").trim().slice(0, 180);
  if (!cleaned) return null;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);
  try {
    const newest = /\b(?:latest|newest)\b/i.test(cleaned);
    const url = new URL("https://www.youtube.com/results");
    url.searchParams.set("search_query", cleaned);
    if (newest) url.searchParams.set("sp", "CAI%3D");
    const response = await (options.fetchImpl || fetch)(url, {
      signal: controller.signal,
      headers: { "Accept-Language": "en-US,en;q=0.8", "User-Agent": "Mozilla/5.0 MAXLocalMediaResolver/1.0" },
    });
    if (!response.ok) return null;
    const html = await response.text();
    if (html.length > 5_000_000) return null;
    return parseYouTubeSearchHtml(html);
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}
