# Provider reliability phase — working report

Status: DEVELOPMENT_BUILD. Live account tests and physical audio qualification have not been performed by this run. Synthetic fixtures are not live-provider verification.

## Starting checkpoint

Re-ran `gradlew test lint :app:assembleDebug :app:assembleRelease :app:bundleRelease` before modifying source. The 29 debug tests passed. The wider `test` target also ran 29 release-variant tests; two UI tests failed because their generic test activity existed only in the debug test manifest. Baseline lint/builds passed separately (`.tools/provider-baseline-builds.log`). The tests now render through the real manifest-declared MainActivity; no test activity was added to production.

## Warning classification

Original 35 lint warnings:

| Classification | Count | Disposition |
|---|---:|---|
| SECURITY / COMPATIBILITY | 1 | Explicit legacy `fullBackupContent=false` added alongside disabled backup and modern extraction rules. |
| LOCALIZATION | 4 | Assistant overlay literals/placeholders moved to Android string resources. This does not claim complete app localization. |
| DEPENDENCY_FRESHNESS | 21 | Retained for deliberate compatibility review; no mass upgrades. |
| STYLE | 7 | Modifier convention and KTX suggestions; no demonstrated runtime failure. |
| COMPATIBILITY | 2 | Adaptive monochrome icon and redundant v26 folder reviewed separately. |
| PERFORMANCE | 0 | No lint warning is a substitute for actual profiling. |
| DEPRECATION | 0 lint | Compiler deprecations tracked separately; mirrored volume icon corrected. |

## Architecture implemented in this phase

- Gemini/Groq live catalog requests with Gemini pagination, bounded response sizes, stable model identifiers and unknown advanced capabilities represented as unknown rather than invented.
- Gemini list filtering requires generateContent and excludes specialized outputs. Groq list filtering excludes known non-chat families; listing alone does not prove advanced capability support. Manual model IDs remain possible.
- Synthetic-only staged connection testing: configuration, catalog authentication, selected-model existence, tiny inference, terminal streaming, elapsed latency and normalized errors. No personal context is included.
- Provider-test cancellation/request generations prevent late results from overwriting the selected provider. Last manual-test metadata is persisted as historical information, not continuous health.
- Gemini streaming requires STOP completion; central network handling preserves authentication, access, model, rate-limit, quota, DNS, timeout and malformed-response distinctions without exposing raw provider error text.
- Scribe handshake checks accepted PCM 16 kHz mono configuration; partial text remains display-only. Handshake testing opens/closes a socket without recording or sending audio. STT status is separate from TTS health.
- Google-first TTS has bounded cooldown/recovery and same-text ElevenLabs fallback, structured results, empty/invalid PCM rejection, a debug-only simulation switch, and no timer-driven provider polling. Both output providers retain the same AudioTrack/session owner.
- ElevenLabs TTS model listing filters can_do_text_to_speech. Voice search supports has_more and next_page_token. Manual voice IDs remain available for account-specific limitations.

HTTP ElevenLabs streaming currently collects bounded PCM before playback. This is not a claim of first-chunk audible streaming latency. Physical self-echo, routing, audio focus and latency measurements remain required.

## Live qualification record

| Provider | Protocol fixtures | Real account | Selected account model | Catalog used by tests | Real latency |
|---|---|---|---|---|---|
| Gemini | PASS | NOT CONFIGURED for this run | Not inspected | MOCKED | NOT MEASURED |
| Groq | PASS | NOT CONFIGURED for this run | Not inspected | MOCKED | NOT MEASURED |
| ElevenLabs Scribe | PASS | NOT CONFIGURED for this run | scribe_v2_realtime protocol | MOCKED handshake | NOT MEASURED |
| Google TTS | Failover logic PASS; live synthesis NOT TESTED | NOT CONFIGURED for this run | Existing primary configuration retained | No live discovery claimed | NOT MEASURED |
| ElevenLabs TTS | Failover/catalog fixtures PASS; live synthesis NOT TESTED | NOT CONFIGURED for this run | User-selected ID | MOCKED | NOT MEASURED |

The user was asked to connect a USB-debugging device and enter keys directly in secure app Settings. No keys were requested in chat or retrieved from Windows MAX.

## A–DD qualification checkpoint — September 9, 2026

This is an interim development checkpoint, not completion of every requested qualification gate.

| Item | Result |
|---|---|
| A. Starting checkpoint | 29 debug tests passed; release variant exposed two test-host issues, now fixed. |
| B. New test count | 51 unique test cases, each passing in debug and release (102 executions, 22 more unique cases than baseline). |
| C. Lint | 0 errors / 30 warnings, reduced from 35; classification above. |
| D–F. Gemini architecture / discovery / test | Shared registry, captured model selection, paginated models API, generateContent filtering, synthetic inference and terminal streaming stages. Fixture verified. |
| G. Gemini real account | NOT TESTED. No configured account used in this run. |
| H–J. Groq architecture / discovery / test | Shared registry with OpenAI-compatible SSE; active catalog excludes known non-chat families; staged synthetic inference/streaming. Fixture verified. Unknown advanced capabilities remain unknown. |
| K. Groq real account | NOT TESTED. |
| L. Scribe architecture | One voice-session owner; 16 kHz PCM handshake validation, partial versus committed transcript separation, normalized errors, bounded deadlines, no-audio handshake test. |
| M. Scribe physical-device result | NOT TESTED. ADB lists no devices. |
| N. Google TTS | Remains primary independent of selected LLM; synthetic failover tests do not prove real synthesis. |
| O. ElevenLabs fallback | Same normalized text, bounded PCM buffering and common playback owner. |
| P. ElevenLabs models | Dynamic API; can_do_text_to_speech filter fixture passes. |
| Q. ElevenLabs voices | Search and continuation-token pagination fixtures pass; missing continuation token rejected; manual IDs retained. |
| R. Fallback | Primary success, disabled fallback, same-text both-failure, cancellation tests pass. Cancelled health now clears synthesizing status. |
| S. Recovery | Two failures open cooldown; next eligible request retries primary; fixture recovery passes. |
| T. Security | Credentials remain in secure vault; fixed-host header authentication; no raw provider bodies in error messages. No PC credential inspection. |
| U. Provider switching | Registry protocol routing fixtures pass. Generation checks now cover status reads and model/key invalidation; dedicated asynchronous ViewModel race regression remains pending. |
| V. Chat streaming | Five adapter fixtures, Gemini terminal STOP enforcement and truncated stream failure tests pass. Live stream cancellation/latency still need qualification. |
| W. Voice routing | Scribe framing and failover logic fixture tests pass. Diagnostic cancellation joins the shared owner before returning. Hardware focus/routing/self-echo NOT TESTED. |
| X. Parity gaps | See PARITY.md. Additional reliability gaps: capability-aware attachment/tool routing, richer common streaming events, incremental audible TTS streaming, exhaustive settings/race tests. |
| Y. Debug APK | Built successfully: app/build/outputs/apk/debug/app-debug.apk (41,121,041 bytes). |
| Z. Release APK | Built successfully: app/build/outputs/apk/release/app-release-unsigned.apk (22,628,339 bytes). Unsigned, not store-ready. |
| AA. AAB | Built successfully: app/build/outputs/bundle/release/app-release.aab (11,649,352 bytes). No production signing configured by this run. |
| BB. Signing | Optional all-or-none environment signing configuration and version overrides implemented; owner-controlled key creation/backup and Play validation documented in RELEASE_SIGNING.md. No production key generated. |
| CC. Physical tests | REAL_DEVICE_TEST_PLAN.md: microphone permissions, committed dispatch, Roman Urdu, audio focus/headset/BT, interruptions, background/lifecycle, echo, recovery, performance, accessibility, account catalogs and latency. |
| DD. Status | DEVELOPMENT_BUILD. Automated gates green; real-provider/device qualification and remaining implementation gaps are open. WhatsApp strictly UI-only. |

Final command for this checkpoint: `gradlew test lint :app:assembleDebug :app:assembleRelease :app:bundleRelease` with the local Robolectric dependency-directory property. Evidence: `.tools/provider-validation3.log`, BUILD SUCCESSFUL in 5m 43s; both variant XML test reports and lint XML.

SHA-256:

- Debug APK: `31DB4E60C1C8BD0475D298F24FD4E520311EDA8672494091381B0A0A743D326B`
- Unsigned release APK: `63962DF25B2C88735D614BA067C9BB5FD78794EE0B7C2626136351122B5C46E6`
- Release AAB: `7140D4E1A2457A63FA9B0E57110A1CD8AA416F0C8CC13A0183D20BDB2E99A1C2`

## Sources

[Gemini models API](https://ai.google.dev/api/models), [Groq models](https://console.groq.com/docs/models), [ElevenLabs models](https://elevenlabs.io/docs/api-reference/models/list), [ElevenLabs paginated voices](https://elevenlabs.io/docs/api-reference/voices/search), [Scribe realtime](https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime), [ElevenLabs HTTP TTS streaming](https://elevenlabs.io/docs/api-reference/text-to-speech/stream).
