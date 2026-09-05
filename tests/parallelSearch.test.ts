import assert from "node:assert/strict";
import test from "node:test";
import { buildParallelSearchQueries, isUsableSearchResult, shouldUseParallelSearch } from "../src/server/parallelSearch";

test("detects explicit and current web-information requests", () => {
  assert.equal(shouldUseParallelSearch("Internet se latest AI news batao", false), true);
  assert.equal(shouldUseParallelSearch("Cristiano Ronaldo ne Instagram pe kya post kia hai", false), true);
  assert.equal(shouldUseParallelSearch("latest weather update", true), true);
});

test("does not add web latency to ordinary conversation", () => {
  assert.equal(shouldUseParallelSearch("kya kar rahe ho", true), false);
  assert.equal(shouldUseParallelSearch("mera naam yaad hai", true), false);
  assert.equal(shouldUseParallelSearch("sirf bolo system online hai", false), false);
  assert.equal(shouldUseParallelSearch("Firebase kaise seekhun?", true), false);
  assert.equal(shouldUseParallelSearch("Latest Firebase update batao", true), true);
});

test("builds concise Instagram-focused queries", () => {
  const queries = buildParallelSearchQueries("Instagram pe Cristiano Ronaldo ne kya post kia hai");
  assert.match(queries[0], /Instagram Cristiano Ronaldo post/i);
  assert.ok(queries.some((query) => query.includes("site:instagram.com")));
});

test("filters browser warnings and accepts useful structured search results", () => {
  assert.equal(isUsableSearchResult({ url: "https://example.com", title: "Your browser is deprecated. Please upgrade.", excerpts: ["Please upgrade your browser to continue reading this page."] }), false);
  assert.equal(isUsableSearchResult({ url: "https://firebase.google.com/docs", title: "Firebase documentation", excerpts: ["Official documentation for Authentication, Firestore, Storage, and Hosting."] }), true);
});
