import { fetchTrustedJson } from "../fetchJson";
import type { PublicApiAdapter } from "../types";
import { cleanText, isRomanUrdu, result } from "./shared";

function title(query: string): string | undefined {
  return query.match(/(?:book|kitab)\s+(?:called|named|about|on|search|find)?\s*["']?(.+?)["']?\s*(?:dhoondo|find karo|search karo|batao)?$/i)?.[1]?.trim().slice(0, 100);
}

export const booksAdapter: PublicApiAdapter = {
  definition: { id: "open-library-books", name: "Open Library", category: "Books", description: "Book and author search", homepage: "https://openlibrary.org/developers/api", auth: "none", https: true, cors: "yes", enabledByDefault: true, requiresSecret: false, capabilities: ["book-search"], priority: 80, timeoutMs: 6_000, cacheTtlMs: 24 * 60 * 60_000, rateLimitHint: "1 request/second for unidentified clients; responses are cached" },
  match(context) { const query = title(context.query); return query && /\b(book|kitab)\b/i.test(context.normalizedQuery) && /\b(find|search|called|named|about|dhoondo|batao|recommend)\b/i.test(context.normalizedQuery) ? { score: 88, capability: "book-search", params: { query } } : null; },
  async execute(match, context, fetcher) {
    const query = cleanText(match.params.query, 100); if (query.length < 2) throw new Error("Book query is too short");
    const url = new URL("https://openlibrary.org/search.json"); url.search = new URLSearchParams({ q: query, fields: "key,title,author_name,first_publish_year", limit: "3" }).toString();
    type Doc = { key?: unknown; title?: unknown; author_name?: unknown[]; first_publish_year?: unknown };
    const payload = await fetchTrustedJson<{ docs?: Doc[] }>(url, { allowedHosts: ["openlibrary.org"], timeoutMs: 6_000, maxBytes: 128_000, userAgent: "MAX-AI/9.4.2 (personal assistant; low-volume search)" }, fetcher);
    const books = (payload.docs || []).slice(0, 3).map((item) => ({ key: cleanText(item.key, 80), title: cleanText(item.title, 140), author: cleanText(item.author_name?.[0], 100), year: Number(item.first_publish_year) || undefined })).filter((item) => item.title);
    if (!books.length) throw new Error("No matching books were found");
    const top = books[0]; const summary = isRomanUrdu(context.query, context.preferredLanguage) ? `Top Open Library result “${top.title}” hai${top.author ? ` by ${top.author}` : ""}${top.year ? `, first published ${top.year}` : ""}.` : `The top Open Library result is “${top.title}”${top.author ? ` by ${top.author}` : ""}${top.year ? `, first published in ${top.year}` : ""}.`;
    return result(this.definition.id, this.definition.category, match.capability, summary, [{ title: "Open Library", url: this.definition.homepage }], { books });
  },
  test(fetcher) { return this.execute({ score: 100, capability: "book-search", params: { query: "Atomic Habits" } }, { query: "find book Atomic Habits", normalizedQuery: "find book atomic habits", preferredLanguage: "english", responseMode: "text" }, fetcher); },
};
