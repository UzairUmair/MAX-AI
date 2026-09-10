# MAX Android implementation and validation report

This is a native Android development build, not a claim that the entire product is ready for public release. Hardware-dependent acceptance items remain unverified. No Windows/PC application source was edited for this port.

## Deliverables and architecture (A–N)

| Requested area | Result |
| --- | --- |
| A. Project structure | Separate `android/` Gradle project, one application module with core/data/voice/assistant/ui packages. See README. |
| B. Languages/tooling | Kotlin 2.2.10, Compose / Material 3, coroutines/Flow, Gradle Kotlin DSL, AGP 8.13.2, Room, DataStore, OkHttp, WorkManager, Android Keystore. |
| C. PC behavior ported | Local history and retry states, explicit memory, contact relationships/aliases, tasks/activity, model abstraction, Google → ElevenLabs speech route, authoritative voice phases and 18-second inactivity contract. |
| D. PC-only behavior | PowerShell/process/filesystem/Windows app control unavailable; future PC companion is explicit. No desktop provider or automation packages copied. |
| E. UI | Home, Chats, Chat detail, Command Center, Activity, Settings, Memory, Contacts, Live Voice, WhatsApp placeholder, Tasks/Reminders, Privacy and browser search. Routines/images/companion pages explain future availability. |
| F. Design system | Near-black surfaces, warm gold, semantic status colors, borders, rounded cards, reusable spacing/shapes/type/motion, native Canvas orb; no screenshot backgrounds. |
| G. Navigation | One stable five-destination system; nested screens and back navigation; navigation rail on wide windows. |
| H. Database | Room schema v1 exported; separate Memory/Conversation/Message/Contact/ActivityEvent/Task tables; cascading conversation deletion; bounded queries; no destructive migration fallback. DataStore for settings. |
| I. Voice architecture | One AudioRecord/session owner, bounded PCM capture, separate STT/model/TTS, native AudioTrack, audio focus, coroutine cancellation and shared state/notification flow. |
| J. Wake word | Bundled Vosk English model, local constrained “hey max” grammar, exact final phrase and confidence threshold; Android-reported media playback suppresses wake. Software detector, not DSP. |
| K. Assistant role | Optional RoleManager/system settings flow; actual role checked. No silent selection. |
| L. VoiceInteractionService | Declared with system binding permission, session and recognition services. Recognition adapter shares the same microphone owner. Platform metadata parsing is covered by a host test; actual binding/session appearance requires a device. |
| M. FGS fallback | Explicit visible-app startup, microphone/media-playback types, contextual permission, non-sticky service, persistent notification, stop action. Runtime permission/start restrictions caught and reported. |
| N. Online notification | Waking/listening/transcribing/thinking/speaking use “MAX • ONLINE”. Dormant/wake-ready/recovery/error do not claim online. State comes from the voice manager; stopped services remove their notification. |

## Runtime behavior and remaining limits (O–X)

| Requested area | Implementation / test status |
| --- | --- |
| O. Facebook / another app | Selected-assistant activation is wired to the official assistant session. Non-default fallback can update the notification and run voice without illegally forcing an activity to the foreground. **Actual cross-app wake: NOT RUN.** Wake is intentionally suppressed during Android-reported media playback, including foreground social video. |
| P. Screen off | No promise of universal availability; no permanent CPU wake lock. OEM/Doze behavior **NOT RUN**. |
| Q. Reboot | BootReceiver can post a manual-resume notice for opted-in users with notification permission. It never starts microphone capture. Reboot test **NOT RUN**. |
| R. Battery | No dormant cloud STT/network loop; optional software wake uses local CPU; no idle orb animation. Physical battery/idle profiling **NOT RUN**. |
| S. Android versions/devices | minSdk 26, compile/target 36; ARM64/x86_64. Host Robolectric API 35 tests and 412×915 dp rendering. Physical devices/emulators: none attached. Host reports hardware virtualization disabled. Other APIs, low-memory phones, foldables/tablets and 60/120 Hz devices **NOT RUN**. |
| T. WhatsApp | Full placeholder screen with status, capability rows, recent-conversation/summary/reply layouts and health card. Runtime uses empty state. Samples exist only in Compose Preview. |
| U. No WhatsApp logic | Confirmed: no Baileys, QR/auth/session/cookie, transport, messaging, calling, receiving or browser automation added to Android. Unsupported actions show an explanation only. |
| V. Permissions | INTERNET / ACCESS_NETWORK_STATE; contextual RECORD_AUDIO, READ_CONTACTS and POST_NOTIFICATIONS; foreground-service base/microphone/media-playback; RECEIVE_BOOT_COMPLETED. Camera uses an external camera intent, so no direct CAMERA permission is requested. No overlay, broad storage, direct call, SMS-send or accessibility permission. |
| W. Security | AES-GCM encrypted provider credentials with Android Keystore; native password entry excluded from saved UI state; no keys/transcript logs; cleartext networking disabled; private app storage and backup/transfer exclusions. Room database uses Android storage protection, not separate SQL encryption. Live on-device Keystore test **NOT RUN**. |
| X. Performance | Native vector rendering and bounded lazy lists; no frame-rate or “24/7 optimized” claim. Host screenshots reviewed. Device startup, CPU/memory, jank, battery, baseline profiles and macrobenchmarks **NOT RUN**. |

## Build and tests (Y–Z)

Final validation completed September 7, 2026. Gradle reported `BUILD SUCCESSFUL` for the combined acceptance command in 4m 38s.

| Validation | Result |
| --- | --- |
| Kotlin compilation / debug APK | PASS |
| JVM + Robolectric tests | PASS — 14 tests, 7 suites, zero failures |
| Host Compose navigation/rendering | PASS — main destinations plus Contacts/Memory and WhatsApp runtime assertions |
| Android assistant metadata parser | PASS — session/recognition declarations accepted by API-35 platform parser |
| Debug lint | PASS — 0 errors, 33 warnings (primarily dependency updates, style/localization and deprecations) |
| R8 release build / vital lint | PASS |
| Release Android App Bundle | PASS — unsigned |
| Instrumentation test APK compilation | PASS |
| Connected instrumentation execution | NOT RUN — no device/emulator attached |
| Debug APK signature verification | PASS — apksigner exit 0 |
| Release 16 KB ZIP alignment | PASS — zipalign exit 0 |
| Native ELF LOAD-segment alignment | PASS — all eight bundled ARM64/x86_64 libraries use 16,384-byte minimum alignment; not a device execution test |

| Artifact | Bytes | Size | Location |
| --- | ---: | ---: | --- |
| Installable debug APK | 40,945,877 | 39.05 MiB | `app/build/outputs/apk/debug/app-debug.apk` |
| Unsigned optimized release APK | 22,544,651 | 21.50 MiB | `app/build/outputs/apk/release/app-release-unsigned.apk` |
| Unsigned release AAB | 11,395,928 | 10.87 MiB | `app/build/outputs/bundle/release/app-release.aab` |

Debug APK SHA-256: `26B6218C45271C923B9B0FFADBE9A2810E774EC76D595591A1BD1E492F4722A2`.

Reports: `app/build/reports/tests/testDebugUnitTest/index.html`, `app/build/reports/lint-results-debug.html`, and rendered screenshots under `app/build/reports/screenshots/`. Screenshots cover Home, Chats, Center, Contacts, Memory, Activity, Settings and the WhatsApp empty runtime. These are host renders of real Compose components, not the supplied reference images.

Host coverage includes contact normalization, exact/confident wake acceptance and media suppression, inactivity timing, notification state, capability truthfulness, model failure/cancellation, disabled memory privacy, ViewModel failure persistence, Room database reopen/recovery/cascade, main navigation, WhatsApp runtime state, and Android assistant metadata parsing.

Host UI rendering is not equivalent to an emulator, physical microphone, service start, battery profile, or live cloud-provider test. The instrumentation test APK is built for subsequent connected-device execution.

Earlier validation found and fixed an API-26 theme attribute issue. A Robolectric Windows Maven-cache path issue was worked around through its supported dependency-directory option. A PixelCopy-based host screenshot capture timed out; native Android view drawing now produces the host screenshots. These test-runner issues are not represented as device passes.

## Android/OEM limitations and public-release work (AA–BB)

- Connect a real Android phone and validate microphone permission, active capture/transcription, speaker/headphone/Bluetooth routing, audio focus loss and end-session cleanup.
- Select MAX as default assistant and validate role visibility, actual service binding, the session overlay and the recognition adapter under Android restrictions.
- Run the cross-app matrix: MAX, Facebook without/with video, Chrome, YouTube, screen locked, battery saver, network loss, headphones and Bluetooth. Document the intentional media-playback suppression.
- Measure false acceptance/rejection with accents, TV, music, fan noise, keyboard and unrelated speech; tune or replace the software wake engine based on measurements. No near-zero false-wake claim has been established.
- Exercise explicit Always Ready enable/stop, process kill, permission revocation, OEM battery suspension and reboot. Confirm no duplicate microphone owners or stale notifications on hardware.
- Test oldest supported Android, Android 12+, Android 14+, and current stable device releases; review target-SDK/toolchain updates before Play submission.
- Validate 130%/150% font scale, tablets/foldables, IME, rotation and TalkBack on device. The code uses scalable layouts but those combinations are not certified by the current screenshots.
- Live provider credentials/quota tests, STT/TTS latency and multilingual accuracy still need to run. Active transcription currently arrives after a bounded recording segment, not as partial live text.
- PDF/image extraction, native image generation, richer provider selection, Calendar sync, reusable automation execution and PC companion are future work, with truthful unavailable states today.
- Final app ID ownership, production signing, backup/privacy review, dependency update audit, third-party notice screen and distribution requirements remain before public release. Release artifacts are unsigned.

## Manual device acceptance record

| Check | Status |
| --- | --- |
| Install and cold/warm launch on hardware | NOT RUN |
| REAL DEVICE MIC TEST | NOT RUN |
| Live Gemini STT/chat/TTS and ElevenLabs fallback | NOT RUN |
| Hey MAX while Facebook foreground | NOT RUN |
| Ordinary-noise false-wake matrix | NOT RUN |
| Active follow-up and 18-second return to wake-ready | NOT RUN on hardware; deadline logic PASS on host |
| Default assistant selection and system session appearance | NOT RUN on hardware |
| Notification/microphone lifecycle synchronization | NOT RUN on hardware; title mapping PASS on host |
| Screen-off, Doze, reboot, OEM battery restrictions | NOT RUN |
| Battery, CPU, RAM, startup and jank profiling | NOT RUN |
| Room reopen and conversation deletion | PASS on host |
| Device process-death restoration | NOT RUN |
| On-device encrypted credential recreation | NOT RUN; instrumentation test supplied |
