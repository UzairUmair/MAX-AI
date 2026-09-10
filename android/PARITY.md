# Windows → Android implementation ledger

Audit baseline: 7 September 2026. This is a work ledger, **not a declaration of full parity**. Windows files are read-only inputs. Android changes stay in this directory. Existing Windows user changes are preserved.

Classification describes the intended platform disposition; implementation gaps remain explicitly pending until tested. Native = IMPLEMENTED_NATIVE_ANDROID; Equivalent = IMPLEMENTED_WITH_ANDROID_EQUIVALENT; PC = REQUIRES_PC_COMPANION; Impossible = NOT_POSSIBLE_ON_ANDROID; WhatsApp = WHATSAPP_UI_ONLY.

## Implementation checkpoint — 8 September 2026

The table below preserves the original audit baseline, not the current completion state. New code now includes:

- Five-provider streaming registry, provider/model/key controls and protocol fixture tests; real account testing remains unperformed.
- Typed local intent routing; paged bilingual memory/contact ranking; bounded device-timezone history recall; explicit contact-name precedence and import selection preview.
- Memory category editing, contact notes, task editing/priority and non-destructive Room migrations through version 4.
- Local task/reminder commands and WorkManager routines with enable/review controls, allowlisted actions, manual runs and actual outcome logs.
- Parallel search and separate multi-query research; execution-time YouTube lookup; visible Android app/dialer/SMS hand-offs and media control requests.
- Selectable Scribe realtime active STT, committed-transcript dispatch, local-only wake detection and separate microphone/output level metering.
- SAF/camera/shared-content analysis for supported formats, bounded extraction, explicit Gemini upload disclosure, local file library/reuse and confirmed deletion.
- Native device-status screen; lifecycle/battery-aware orbital motion and actual-level waveforms; frozen native render tests.
- New-chat navigation race fix and action-retry guard against blindly repeating side effects.

Still pending, and **not platform limitations**: the audited public-API adapter set; exact symbolic-math equivalent; richer persisted tool/provider/attachment message metadata and result cards; full chat regeneration/share controls; comprehensive preference/permission dashboard; configurable international contact normalization; complete app index/cache refresh; remaining motion/list/navigation details. Calendar hand-off and PC companion contract also need further implementation decisions. None of these are silently marked complete.

Provider qualification checkpoint (September 9): Gemini/Groq dynamic catalogs and staged synthetic connection tests, ElevenLabs TTS models/paginated voice search and voice-test controls, Scribe handshake diagnostics, and Google-first speech circuit recovery are implemented. Latest automated validation passes 51 tests per debug/release variant with zero lint errors and 30 warnings. This is NOT live-account or physical-device qualification. Outstanding reliability work includes dedicated ViewModel race regression coverage, full capability-aware attachment/tool routing, and incremental TTS playback. See PROVIDER_QUALIFICATION.md for exact scope and remaining gates.

Release qualification additionally requires connected-device voice, lifecycle, power, permission, accessibility and 60/90/120 Hz profiling, plus user-configured live provider/integration testing. Host tests and APK generation do not prove those outcomes. WhatsApp remains UI-only, with no credentials, sessions, transport, sends or calls.

The historical checkpoint is in `PHASE2_REPORT.md`; latest provider-phase validation and artifact freshness are in `PROVIDER_QUALIFICATION.md`.

| Windows feature / actual source | Current PC implementation | Android baseline | Disposition / action required |
|---|---|---|---|
| Chat, persona, streaming, history (`server.ts` chatHandler, `App.tsx`) | Real provider requests and persisted turns | Room conversations, streaming, stop, retry, pin/archive/delete | Native: extend metadata, regeneration and tools |
| Gemini/OpenAI/Groq/Anthropic/xAI (`server/providers/*`, router) | Five providers, deadlines, health, bounded fallback | Gemini only | Equivalent: registry, secure credentials, provider-specific models and tests |
| Provider keys/models/diagnostics (`KeysModelsScreen`, `/api/keys`, `/api/models`) | Key store and live tests | Keystore Google/ElevenLabs, Gemini test | Native: all provider tests/health/model controls |
| Durable memory (`memoryExtraction`, `memoryRelevance`, MemoryBankScreen) | Categories, tags, importance, pins, bilingual concept + lexical rank; not vector search | CRUD, last 30 context only | Native: categories/ranking/explicit save commands, migrations |
| Conversation recall (`conversationHistory`, `chatContext`) | Bounded date/topic recall with calendar ranges | Recent chat context only | Native: deterministic device-timezone date/topic search |
| Contacts (`contacts`, `contactCommands`, ContactsScreen) | Names, phones, aliases, relations, disambiguation, encrypted PC persistence | Room CRUD, basic imports | Native: selection preview, richer records, deterministic resolution |
| Native calls/SMS | PC transport differs | Dialer/SMS intents | Equivalent: central resolver + prepared composer; never report actual call/send |
| WhatsApp transport, QR, reconnect, owner commands, replies, calls, alerts (`messaging`, `whatsappCommand`, call adapters) | Actual PC-specific transport and accessibility code | Coming Soon UI, no transport | WhatsApp: retain complete placeholder UI; no backend or connected animation |
| Live voice (`AudioVoiceModal`, `voice/*`) | Browser audio, realtime Scribe token route, turn state, interruption | Single AudioRecord owner, batch Gemini STT, AudioTrack | Equivalent: realtime streaming and live levels; preserve single ownership |
| Dual TTS (`tts/*`, VoiceSpeechSettings) | Google primary, ElevenLabs fallback, voices, normalization, speed/settings | Same-text Google→Eleven fallback | Equivalent: voice refresh/test, model, fallback controls |
| Local wake / session timeout (`wakeWord`, wakeDetection) | Desktop wake infrastructure and 18-second activity logic | Vosk local wake, 18-second deadline, explicit FGS | Native: regression test; real-device qualification remains required |
| Default assistant / other-app wake | Desktop architecture not portable | VoiceInteractionService/Session/RecognitionService and opt-in role | Equivalent: preserve privacy and OS foreground restrictions |
| Web grounding/research (`parallelSearch`) | Parallel MCP search, bounded sources and citations | External browser search | Equivalent: real search retrieval and distinct multi-query research |
| YouTube (`youtubeMedia`, screenControl) | Execution-time HTML result resolution; browser controls | Missing | Equivalent: dynamic video/creator resolution + safe deep link; no hardcoded videos |
| Media play/pause/stop/volume (`screenControl`, voiceCommand) | Windows browser/OS action execution | Missing | Equivalent: legitimate Android media controls; cannot guarantee another app obeys |
| App launch/search (`screenControl`, installed app registry) | Installed executable resolution, explicit app names | Missing | Equivalent: launchable-package index and refresh; no shell |
| Projects/VS Code (`projectRegistry`, ProjectSettings) | PC folder registry and VS Code launcher | Truthful unavailable screen | PC: explicit companion contract, no fabricated connection |
| Screen click/type/scroll/screenshot/close processes (`screenControl`) | Windows capture/vision/action safety confirmations/emergency stop | No unrestricted control | PC/Impossible: desktop process operations require PC; no hidden Android accessibility control |
| Media/math (`mediaMath`, `python/math_solver.py`, `media_processor.py`, MediaMathScreen) | SymPy algebra/calculus, PDF/text/ZIP inspection, image OCR/analysis | Text picker; capture only | Equivalent: bounded SAF extraction/vision/math; identify unsupported exact symbolic operations honestly |
| Image analysis (`/api/gemini/analyze-image`) | Gemini vision, real uploaded bytes | Not connected | Equivalent: selected/captured image analysis; image generation has no audited PC generation route |
| Share/clipboard | Browser/native PC interaction | Text share/copy | Native: content-URI share for images/PDF and explicit clipboard actions |
| Tasks (`HubScreen`, types, App state) | Persistent task CRUD/status/priority | Room CRUD, deferrable reminders | Native: edit/priority/date parser and command integration |
| Automations (`AutomationRulesScreen`) | Persisted rule definitions and **dry-run only**, UI explicitly says no scheduler/executor | Placeholder | Native: real WorkManager schedule/manual run for allowlisted safe actions; no arbitrary code |
| Calendar | No calendar read/create route found in server route inventory | Missing | Equivalent: user-operated calendar integration; don't fabricate saved events |
| Activity (`ActivityPulseScreen`, action logs) | Real and persisted activity/status | Room actual local events | Native: ensure tool/provider/file/automation events and bounded filtering |
| Devices (`DeviceFleetScreen`, telemetry route) | Local PC telemetry real; fleet ping is UI timeout, not verified remote transport | PC placeholder | Native local battery/storage/network/version; PC for real remote fleet |
| Public APIs (`publicApis/registry` and adapters) | Weather, air quality, currency, crypto, country, dictionary, dog, cat, ISS, GitHub status, books, holidays, jokes; health/cache/provider switches | Missing | Equivalent: port configured live adapters, errors/citations and settings |
| Time (`clockIntent`, `timeNow`) | Time query with configurable timezone | Device greeting only | Native: device-local time/date and deterministic relative dates |
| Proactive pulse (`/api/gemini/proactive-pulse`, ProactiveBanner) | Model-generated suggestions from state | Missing | Equivalent: explicit safe WorkManager routine; no unsolicited cloud mic |
| General/persona/language/settings (`SettingsScreen`, types) | Persistent user config and voice/search preferences | Basic DataStore settings | Native: portable preferences, permission dashboard, channels/privacy |
| Notifications/alerts | Web message toast/voice/DND; WhatsApp specific | Assistant/tasks/system channels | Native: tasks/reminders/automations channels; WhatsApp disabled |
| Account/root/fleet badges in PC UI | Not evidence of Android auth or remote privilege | No fictional account/privilege data | Native local profile only; no fake auth/sync/security level |
| Orb/motion (`NeuralCoreCanvas`, supplied references) | PC canvas, browser state | Static idle orb, active pulse | Native: state mapping, orbital system, levels, lifecycle/battery/reduced-motion policy |

## Validation gates

- Existing first-phase build/test results in VALIDATION.md are historical, not results for these new changes.
- Physical-device voice, background lifecycle, OEM restrictions and 60/90/120 Hz profiling need a connected device. Never substitute JVM tests for those results.
- Each pending practical feature above must be completed or documented as an actual platform limitation before a full-parity claim.
