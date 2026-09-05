# MAX upgrade checkpoint — 2 September 2026

This is a tested repair checkpoint, **not completion of the entire 190-section master upgrade**. Existing application and provider integrations were preserved. No replacement application, cloud deployment, new installer, or contact scraping was created.

## Implemented and verified

### Memory

- The screenshot question `achha mujhe batao to mere bare main kya jante ho` did not match the old narrow profile aliases. Its generic words were discarded and zero records reached the prompt. Profile and explicit Memory Bank queries now retrieve a bounded set of saved facts.
- ASCII-only normalization erased native Urdu/Hindi records. Search now retains Unicode letters and vowel marks.
- Provider context distinguishes `FOUND`, `NO_MATCH`, and `EMPTY`, includes actual saved/selected counts, and marks records as data rather than instructions. Corrupted durable state produces `MEMORY_SERVICE_ERROR`, not an invented empty bank.
- Full stale browser state could replace memories added by another client/tool. Memory saves now perform a three-way merge and reject conflicting edits. Unsaved newer React edits are preserved while reconciling successful responses.
- State persistence commits in memory only after the disk write succeeds; the preceding valid file is retained as `data/state.json.bak`. A corrupt original is not overwritten automatically.
- Live request using the screenshot wording: real Gemini response, `simulated=false`, 13 saved records / 8 selected, 411 response characters, approximately 9.12 seconds. This measured AI request latency is **not WhatsApp delivery latency**. Subsequent user edits may change the count.

### WhatsApp

- Every send previously performed `onWhatsApp()` before sending, even when replying to an authenticated incoming sender. Verification now has a bounded one-hour/session cache, concurrent lookup sharing, and an eight-second pre-send lookup deadline. A timed-out verification never triggers a background send.
- Authenticated incoming sender metadata primes the recipient directory, avoiding another verification round trip for replies. Session changes invalidate cached/in-flight authorization assumptions.
- Optional read receipts and composing/paused presence updates no longer block AI processing or reply queues.
- Successful manual sends expose lookup/send/total timings; UI says send accepted, not delivered/read. No automatic resend was added, avoiding duplicates after an uncertain transport failure.
- English explicit WhatsApp sends now reach the direct confirmation router. Contact lookup no longer matches `Ali` inside `Khalid`; multiple matching numbers require clarification instead of choosing the first.
- A real linked session had `registered=false` but a valid `creds.me` identity. The old restore check therefore reported no saved session. Detection now follows the installed Baileys login prerequisites. Production restarts reconnected the existing account without QR; status became `CONNECTED`, `sessionStored=true`.
- No real WhatsApp message was sent by the agent during these tests. End-to-end delivery time, delivered receipts, and read receipts remain unverified.

### Voice

- Replaced fixed 15-second idle timeout with a setting defaulting to 18 seconds (5–120 seconds), under Settings → System & Voice.
- Idle close is suspended during mic initialization, speech detection, transcription, AI/tool processing, and TTS. It rearms when ready/idle or listening, not while a request is active.
- Existing single playback owner, Gemini output, ElevenLabs Scribe input, wake-word setup and hands-free restart logic were retained.
- Lifecycle guards are unit-tested; real microphone timing, interruption behavior, and audible output were not end-to-end tested in this pass.

### Chat history

- Added one server-owned desktop voice/text history service, separate from Memory Bank, at `%APPDATA%/MAX-AI/history/turns.json`.
- Chat responses and tool responses are recorded with source, timestamp, request ID, provider/model and result status. Request-ID duplicates are not stored twice.
- Empty client conversation history can recover recent saved turns. Explicit English/Roman Urdu history queries can retrieve a date/topic window and inject bounded evidence into the real model. Such queries do not accidentally request current weather/web search.
- Comms → Chat History supports text search, date bounds, pagination and confirmed single-turn deletion. Unknown remote origins cannot access history, desktop chat or state endpoints.
- Verified a real `2 + 2` response persisted, appeared in the UI, and was readable from a newly instantiated service. Removed that synthetic history entry and the exact math-test memory produced by the existing math tool afterward; no user-created record was deleted. The preceding state remains recoverable from the state backup.
- Historical turns lost before this feature cannot be reconstructed. WhatsApp has its existing transmission history; unified cross-interface long-term history, conversation rename/archive/summary/export and a large-history indexed database are not complete.

### Navigation

- Six primary sections: Core, Comms, Memory, Control Center, Automations, Settings.
- Existing screen identifiers remain mapped to child pages. AI & Models is under Settings; History is under Comms; Device Fleet and Math & Media are under Control Center.
- Existing black/gold design preserved. Header now wraps instead of squeezing ten tabs between branding and actions.
- Browser checks verified navigation, connected WhatsApp status, history entry rendering and the 18-second settings control. No desktop OS settings were changed.

## Validation

- `npm run lint`: passed.
- `npm test`: 130 tests passed at this checkpoint; includes screenshot memory queries, Unicode, concurrent memory merging, corruption protection, history/date filtering/scope separation, recipient caching/timeouts, receipt/presence latency isolation, and QR-session restore detection.
- `npm run build`: passed. Existing ~556 kB voice SDK chunk warning remains.
- Real provider memory request: passed, with actual provider/model metadata.
- Real saved WhatsApp session restart: passed without QR.
- Foreign-origin history request: HTTP 403.
- Real WhatsApp message delivery, live microphone/TTS experience and installer: not tested/not delivered.

## Important files

Memory: `src/server/memoryRelevance.ts`, `src/server/stateStore.ts`, `src/utils/mergeMemories.ts`, `src/services/geminiService.ts`, `src/App.tsx`, `server.ts`.

WhatsApp: `src/server/messaging/recipientDirectory.ts`, `providers/baileysWhatsAppProvider.ts`, `whatsappService.ts`, `types.ts`, `localAccess.ts`, `src/server/whatsappCommand.ts`, `src/components/screens/CommsScreen.tsx`.

Voice: `src/voice/voiceSession.ts`, `src/components/AudioVoiceModal.tsx`, `src/components/settings/VoiceSpeechSettings.tsx`, `src/data/initialData.ts`, `src/types.ts`.

History/navigation: `src/server/conversationHistory.ts`, `src/components/screens/ChatHistoryScreen.tsx`, `src/config/navigation.ts`, `src/components/Header.tsx`.

Regression suites: `memoryRelevance`, `memorySync`, `recipientDirectory`, `whatsappCommand`, `whatsappService`, `whatsappRestore`, `voiceSession`, `conversationHistory` tests.

## Remaining master-upgrade work

Not implemented or claimed complete in this checkpoint:

- Full central CommandOrchestrator/ToolRegistry and uniform authorization across every legacy route.
- Dedicated Contact Book CRUD, alias/relationship migration, natural-language contact creation/editing, import/export, and conflict workflow.
- Incoming-message alerts, OTP/security-message privacy policy, spoken contact alerts, durable reply context.
- Long-term cross-interface history, conversation management, large-history indexing and full per-user migration of legacy repo-owned state/vault files.
- Actual latest-YouTube-video resolution/playback (the existing path searches YouTube), project registry and safe named VS Code workspace resolution.
- Full voice end-to-end performance measurements, reconnect/watchdog/error recovery matrix and user microphone tests.
- Real host telemetry replacement for existing dashboard placeholder indicators.
- Electron/Tauri wrapper, tray lifecycle, autostart, signed Windows installer and clean-machine testing. The current artifact remains a Node/Vite production build, not a packaged Windows installer.

## Manual verification

1. Refresh an old MAX tab with Ctrl+F5; old bundles cannot save without the new memory merge baseline.
2. Ask “mere bare mein kya jante ho?” and compare with your Memory Bank. Missing facts must not be invented.
3. Under Comms confirm CONNECTED. Send a message to a recipient **you choose**; check the timing shown and verify receipt on their phone. Do not resend blindly after an uncertain error.
4. Open Comms → Chat History after a new voice/text turn, then refresh/restart and confirm it remains.
5. Settings → System & Voice shows 18 seconds by default. Test a long spoken answer and a slow tool call; the window should remain open until the operation ends and the ready idle window expires.
