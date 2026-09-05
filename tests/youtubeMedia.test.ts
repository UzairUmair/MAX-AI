import assert from "node:assert/strict";
import test from "node:test";
import { parseYouTubeSearchHtml, resolveYouTubeVideo } from "../src/server/youtubeMedia";

test("YouTube resolver selects a real video renderer and never an arbitrary URL", () => {
  const html = String.raw`window.data={\x22videoRenderer\x22:\x7b\x22videoId\x22:\x22AbCdEf123_-\x22,\x22title\x22:\x7b\x22runs\x22:[\x7b\x22text\x22:\x22Generic creator video\x22\x7d]\x7d\x7d};`;
  const result = parseYouTubeSearchHtml(html);
  assert.equal(result?.videoId, "AbCdEf123_-");
  assert.equal(result?.watchUrl, "https://www.youtube.com/watch?v=AbCdEf123_-&autoplay=1");
  assert.equal(parseYouTubeSearchHtml('"videoId":"javascript:"'), null);
});

test("latest YouTube resolution is live-dynamic and bounded", async () => {
  let requested = "";
  const fetchImpl = (async (url: URL | RequestInfo) => {
    requested = String(url);
    return new Response('{"videoRenderer":{"videoId":"ZyXwVu987_-"}}', { status: 200 });
  }) as typeof fetch;
  const result = await resolveYouTubeVideo("Generic Creator latest vlog", { fetchImpl, timeoutMs: 100 });
  assert.equal(result?.videoId, "ZyXwVu987_-");
  assert.match(requested, /search_query=Generic\+Creator\+latest\+vlog/);
  assert.match(requested, /sp=/);
});
