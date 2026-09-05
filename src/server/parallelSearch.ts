import { randomUUID } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { withDeadline } from "./deadline";

const PARALLEL_SEARCH_MCP_URL = "https://search.parallel.ai/mcp";
const SEARCH_TIMEOUT_MS = 7_000;

export interface WebSearchSource {
  title: string;
  uri: string;
  publishDate?: string;
}

export interface WebSearchGrounding {
  context: string;
  sources: WebSearchSource[];
  highlights: string[];
  searchId?: string;
}

type ParallelResult = {
  url: string;
  title?: string | null;
  publish_date?: string | null;
  excerpts?: string[];
};

const SEARCH_JUNK = /your browser is (?:deprecated|outdated)|please (?:upgrade|enable javascript|accept cookies)|cookie (?:policy|preferences)|sign in to continue|view cart|skip to (?:content|navigation)|all rights reserved/i;

export function isUsableSearchResult(item: ParallelResult): boolean {
  if (!/^https?:\/\//i.test(item?.url || "")) return false;
  const title = String(item.title || "").trim();
  const excerpts = (item.excerpts || []).join(" ").replace(/\s+/g, " ").trim();
  if (SEARCH_JUNK.test(title) || SEARCH_JUNK.test(excerpts)) return false;
  return title.length >= 3 && excerpts.length >= 30;
}

function cleanExcerpt(value: string): string {
  return String(value || "")
    .replace(/\[([^\]]+)\]\([^\)]+\)/g, "$1")
    .replace(/[#*_`>|]+/g, " ")
    .replace(/\b(?:view cart|login|register|explore zones|hi guest|accept cookies|cookie preferences)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function shouldUseParallelSearch(message: string, groundingEnabled: boolean): boolean {
  const query = (message || "").toLowerCase();
  // "Online" is commonly used as a status word ("system online hai"), so it
  // must not trigger a slow web request unless paired with an explicit action.
  const explicitWebRequest = /\b(search|web|internet|google|instagram|facebook|twitter|youtube|tiktok|reddit)\b/i.test(query);
  const currentInformation = /\b(latest|recent|today|currently|current|news|update|new post|post kiya|post kia|kya post|abhi kya)\b/i.test(query);
  const romanUrduWebRequest = /internet\s+se|web\s+se|online\s+(?:dekh|check)|search\s+(?:karo|kar)|(?:kya|kia)\s+post\s+(?:kiya|kia)/i.test(query);
  return explicitWebRequest || romanUrduWebRequest || (groundingEnabled && currentInformation);
}

export function buildParallelSearchQueries(message: string): string[] {
  const currentYear = new Date().getUTCFullYear();
  const normalized = (message || "")
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/[^\p{L}\p{N}\s.@:/_-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const stopWords = new Set(["mujhe", "batao", "bata", "kya", "kia", "hai", "hain", "ne", "pe", "par", "se", "ke", "ki", "ka", "is", "the", "a", "an", "please", "about"]);
  const keywords = normalized.split(" ").filter((word) => word.length > 1 && !stopWords.has(word.toLowerCase()));
  const primary = keywords.slice(0, 6).join(" ") || normalized.slice(0, 80);
  const queries = [primary];

  if (/instagram/i.test(normalized)) {
    const subject = keywords.filter((word) => !/instagram|post|latest/i.test(word)).slice(0, 4).join(" ");
    queries.push(`site:instagram.com ${subject || "latest"} latest ${currentYear}`.trim());
    queries.push(`${subject || "Instagram"} latest Instagram post ${currentYear}`.trim());
  } else if (/\b(latest|recent|today|news|update)\b/i.test(normalized)) {
    queries.push(`${keywords.filter((word) => !/latest|recent|today|news|update/i.test(word)).slice(0, 5).join(" ")} latest`.trim());
  }
  return [...new Set(queries.filter(Boolean))].slice(0, 3);
}

function extractStructuredResult(result: any): any {
  if (result?.structuredContent && typeof result.structuredContent === "object") return result.structuredContent;
  const text = Array.isArray(result?.content)
    ? result.content.find((item: any) => item?.type === "text" && typeof item.text === "string")?.text
    : undefined;
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

export function canonicalSearchUrl(value: string): string {
  const url = new URL(value); url.hash = "";
  for (const name of [...url.searchParams.keys()]) if (/^(?:utm_|fbclid$|gclid$)/i.test(name)) url.searchParams.delete(name);
  url.searchParams.sort(); return url.toString().replace(/\/$/, "");
}

class ParallelSearchService {
  private client: Client | null = null;
  private transport: StreamableHTTPClientTransport | null = null;
  private connectPromise: Promise<Client> | null = null;
  private readonly sessionId = `max_${randomUUID().replace(/-/g, "")}`;

  private async connect(): Promise<Client> {
    if (this.client) return this.client;
    if (this.connectPromise) return this.connectPromise;
    this.connectPromise = (async () => {
      const client = new Client({ name: "max-personal-ai-search", version: "9.4.2" });
      const transport = new StreamableHTTPClientTransport(new URL(PARALLEL_SEARCH_MCP_URL));
      client.onerror = (error) => console.warn("[MAX Web Search] MCP client notice:", error.message);
      try { await withDeadline(client.connect(transport), 3000, "Web search connection timed out"); }
      catch (error) { void transport.close().catch(() => undefined); throw error; }
      this.client = client;
      this.transport = transport;
      return client;
    })();
    try {
      return await this.connectPromise;
    } catch (error) {
      this.connectPromise = null;
      throw error;
    }
  }

  private async reset(): Promise<void> {
    const transport = this.transport;
    this.client = null;
    this.transport = null;
    this.connectPromise = null;
    if (transport) void transport.close().catch(() => undefined);
  }

  async search(objective: string, modelName: string): Promise<WebSearchGrounding> {
    const started = Date.now();
    const client = await this.connect();
    try {
      const freshnessRequested = /\b(latest|recent|today|currently|current|news|update|instagram|facebook|twitter|tiktok|post)\b/i.test(objective);
      const datedObjective = freshnessRequested
        ? `As of ${new Date().toISOString().slice(0, 10)}, find the newest publicly indexed evidence for: ${objective}. Prefer official accounts and clearly dated sources; do not treat older posts as the latest.`
        : objective;
      const result = await withDeadline(
        client.request({
          method: "tools/call",
          params: {
            name: "web_search",
            arguments: {
              objective: datedObjective.slice(0, 1_500),
              search_queries: buildParallelSearchQueries(objective),
              session_id: this.sessionId,
              model_name: String(modelName || "max-personal-ai").slice(0, 100),
            },
          },
        }, CallToolResultSchema),
        SEARCH_TIMEOUT_MS - (Date.now() - started), "Parallel web search timed out",
      );
      if ((result as any)?.isError) throw new Error("Parallel web search returned an error");
      const parsed = extractStructuredResult(result);
      const results = (Array.isArray(parsed.results) ? parsed.results : []) as ParallelResult[];
      const seenUrls = new Set<string>();
      const usableResults = results.filter((item) => {
        if (!isUsableSearchResult(item)) return false;
        const normalizedUrl = canonicalSearchUrl(item.url);
        if (seenUrls.has(normalizedUrl)) return false;
        seenUrls.add(normalizedUrl);
        return true;
      }).slice(0, 6);
      if (usableResults.length === 0) throw new Error("Parallel web search returned no usable results");

      const context = usableResults.map((item, index) => {
        const excerpts = cleanExcerpt((item.excerpts || []).join("\n")).slice(0, 1_500);
        return `[Web source ${index + 1}] ${item.title || item.url}\nURL: ${item.url}\nPublished: ${item.publish_date || "unknown"}\n${excerpts}`;
      }).join("\n\n").slice(0, 8_000);
      return {
        context,
        searchId: typeof parsed.search_id === "string" ? parsed.search_id : undefined,
        highlights: usableResults.map((item) => cleanExcerpt((item.excerpts || []).join(" ")).slice(0, 420)),
        sources: usableResults.map((item) => ({
          title: item.title || new URL(item.url).hostname,
          uri: item.url,
          publishDate: item.publish_date || undefined,
        })),
      };
    } catch (error) {
      await this.reset();
      throw error;
    }
  }
}

export const parallelSearchService = new ParallelSearchService();
