import assert from "node:assert/strict";
import test from "node:test";
import { fetchTrustedJson } from "../src/server/publicApis/fetchJson";
import { PublicApiError } from "../src/server/publicApis/types";

const url = new URL("https://api.example.test/value");
const options = { allowedHosts: ["api.example.test"], timeoutMs: 30, maxBytes: 64 };
const response = (body: string, status = 200, headers: Record<string, string> = {}) => new Response(body, { status, headers: { "content-type": "application/json", ...headers } });

async function rejectsCode(fetcher: typeof fetch, code: PublicApiError["code"]) {
  await assert.rejects(fetchTrustedJson(url, options, fetcher), (error: unknown) => error instanceof PublicApiError && error.code === code);
}

test("trusted JSON fetcher accepts valid bounded JSON", async () => {
  const data = await fetchTrustedJson<{ ok: boolean }>(url, options, async () => response('{"ok":true}') as never);
  assert.equal(data.ok, true);
});

test("trusted JSON fetcher rejects non-allowlisted and insecure URLs", async () => {
  await assert.rejects(fetchTrustedJson(new URL("https://evil.test/value"), options), PublicApiError);
  await assert.rejects(fetchTrustedJson(new URL("http://api.example.test/value"), options), PublicApiError);
});

test("trusted JSON fetcher classifies HTTP, rate-limit, malformed, empty, oversized, network, and timeout failures", async () => {
  await rejectsCode(async () => response("{}", 404) as never, "HTTP_ERROR");
  await rejectsCode(async () => response("{}", 429) as never, "RATE_LIMITED");
  await rejectsCode(async () => response("{}", 500) as never, "HTTP_ERROR");
  await rejectsCode(async () => response("not-json") as never, "INVALID_RESPONSE");
  await rejectsCode(async () => response("") as never, "INVALID_RESPONSE");
  await rejectsCode(async () => response("{}", 200, { "content-length": "1000" }) as never, "RESPONSE_TOO_LARGE");
  await rejectsCode(async () => { throw new Error("offline"); }, "NETWORK_ERROR");
  await rejectsCode(async (_input, init) => new Promise<Response>((_resolve, reject) => init?.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")), { once: true })), "TIMEOUT");
});
