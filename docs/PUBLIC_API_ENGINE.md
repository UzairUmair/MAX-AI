# MAX Public API Engine

MAX now has a curated, deterministic public-data layer between local commands and cloud AI:

```text
voice/text input
  -> clock / WhatsApp / screen / memory / math
  -> MAX Public API Router
  -> Parallel web search (when needed)
  -> configured LLM provider
```

The router handles only high-confidence structured requests. It does not claim application-opening, WhatsApp, memory, or math commands. When a matching adapter fails, MAX continues to the existing web-search/LLM path instead of inventing an answer.

## Initial verified registry

| Adapter | Capability | Authentication | Cache TTL |
| --- | --- | --- | --- |
| Open-Meteo Weather | Current weather | None | 3 minutes |
| Open-Meteo Air Quality | Current AQI | None | 10 minutes |
| Frankfurter | Currency conversion | None | 10 minutes |
| Binance public market data | Cryptocurrency price | None | 45 seconds |
| World Bank Open Data | Country, capital, population | None | 24 hours |
| Free Dictionary API | English definitions | None | 24 hours |
| Dog CEO | Random dog image | None | No cache |
| Cat Facts | Random cat fact | None | No cache |
| Where the ISS at? | ISS position | None | 10 seconds |
| GitHub Status | GitHub service status | None | 60 seconds |
| Open Library | Book search | None | 30 minutes |
| Nager.Date | Public holidays | None | 24 hours |
| JokeAPI | Safe jokes | None | No cache |

The initial set deliberately uses no secret-bearing APIs. REST Countries v5, CoinGecko, and other services that now require credentials were not silently added as “free/no-key” integrations. Datamuse and unreliable HTTP-only endpoints were also excluded. Nager.Date documents that Islamic holidays based on moon sightings are not supplied, and MAX includes that limitation in relevant responses.

## Server endpoints

- `GET /api/public-apis` — registry, enable state, and health metadata.
- `GET /api/public-apis/health` — the same safe health snapshot for diagnostics.
- `POST /api/public-apis/:id/test` — rate-limited fixed health test for a registered adapter.

These routes never accept an arbitrary upstream URL and never return credentials or raw upstream error bodies.

## Configuration

The Keys & Models screen contains a **MAX Public API Engine** section. It provides:

- one global engine toggle;
- one toggle per provider;
- live provider tests;
- sanitized health, latency, and cooldown status;
- clear `NO KEY REQUIRED` labels for the initial registry.

Settings persist through the existing server-owned application state. Existing installations receive a one-time, non-destructive configuration migration.

## Reliability and security

- HTTPS and a fixed hostname allowlist are mandatory.
- Redirects are rejected.
- Response size is bounded before JSON parsing.
- Every request has an abort timeout.
- Malformed, empty, oversized, 4xx, 5xx, 429, network, and timeout responses are classified.
- Repeated failures open a per-provider cooldown circuit.
- A bounded in-memory TTL cache reduces latency and upstream load.
- Debug logs contain provider IDs, capability, latency, and error codes only.
- User text is converted into validated parameters; it is never used as an arbitrary URL.

## Adding another adapter

1. Create a `PublicApiAdapter` under `src/server/publicApis/adapters`.
2. Define a narrow, deterministic `match()` function and validated parameters.
3. Call `fetchTrustedJson()` with an exact HTTPS hostname allowlist, timeout, and response limit.
4. Validate the upstream response shape before formatting it.
5. Return concise English and Roman Urdu summaries plus source links.
6. Register it once in `src/server/publicApis/registry.ts`.
7. Add intent, malformed-response, timeout, cache, and fallback tests.

Never add a secret to browser code. If a future adapter needs a key, store it in the existing encrypted server vault and expose only configured/not-configured status to the UI.

## Verification commands

```powershell
npm run lint
npm test
npm run build
```

For a running development server, open `http://127.0.0.1:3000`, visit **Keys & Models**, and use the adapter `TEST` buttons. Typical chat checks are:

- `Karachi ka mausam kya hai?`
- `100 dollar kitne PKR hain?`
- `Bitcoin price kya hai?`
- `Pakistan ki population batao.`
- `Define resilient.`

