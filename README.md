<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# MAX Personal AI System

MAX is a local-first personal AI Command Center with encrypted provider keys,
ElevenLabs Scribe v2 voice input, durable memory, and low-latency Gemini speech
output.

See [Local WhatsApp Linked Devices](docs/WHATSAPP.md) for the Baileys architecture, QR setup, session storage, and security controls.

## Start MAX

1. Open the project folder in a terminal.
2. Run `npm install` once.
3. Run `npm run dev`.
4. Open `http://127.0.0.1:3000` in Chrome or Edge and allow microphone access.

For a production build, use `npm run build` and then `npm start`.

## API keys and live-model status

Keys entered in **Keys & Models** are encrypted and stored server-side in the gitignored `secrets.local.json`. You can alternatively set the placeholder variables documented in `.env.example`.
An explicitly saved vault key overrides the matching environment variable, which lets the UI replace a stale process-level key deterministically.

Set `MAX_DEBUG=true` only while diagnosing lifecycle latency. It prints concise voice session/STT and Command Center trigger timings without logging API keys or audio contents.

Local MAX binds to `127.0.0.1` by default so LAN devices cannot call key-vault or screen-control routes. A trusted hosted deployment can explicitly set `MAX_BIND_HOST=0.0.0.0` (and should add its own authentication/reverse-proxy controls).

In Google AI Studio, adding or changing `GEMINI_API_KEY` in the Secrets panel does not update an already-running server process. Redeploy or restart the app after changing a secret, then confirm the live-model banner disappears and run **Test Active Engine**.

MAX displays an amber **NO LIVE MODEL CONNECTED** banner whenever it is using its local fallback instead of a provider. Operator identity, memories, engine configuration, tasks, devices, rules, and activity logs are persisted by the server in `data/state.json`; browser storage is only an offline cache.

The browser wake-word detector uses the Web Speech Recognition API. It requires microphone permission, works best in Chrome or Edge, and can be throttled when its tab is inactive.

## Voice & Speech

MAX preserves ElevenLabs Scribe v2 only for Urdu and Roman Urdu microphone
input. Spoken output uses `gemini-3.1-flash-tts-preview` through MAX's same-origin
`/api/tts/stream` endpoint. The server keeps the Gemini key in its AES-256-GCM
encrypted vault and streams 24 kHz mono PCM to a single browser playback owner.

Open **System Config → Gemini Voice Output**, paste a Gemini key, and select
**Connect & Test**. The key is never returned to or stored by browser state.
Choose a Gemini voice and use the English, Hindi, Urdu, Roman Urdu, and mixed
tests. Roman Urdu display text stays unchanged; a local normalizer creates hidden
Urdu-script speech text while preserving names such as YouTube, Gemini, and API.

OS/Web Speech is disabled by default and may be enabled only as an explicit
emergency accessibility fallback. It never plays alongside Gemini audio.
"# MAX-AI" 
"# MAX-AI" 
