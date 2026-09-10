# MAX Android

A separate native Kotlin / Jetpack Compose application. The Windows/PC sources, data and provider credentials are not imported or modified.

## Build and install

Open this `android` directory in Android Studio, or use JDK 17+ and an Android SDK with platform 36 and build tools 35.0.0:

```powershell
.\gradlew.bat :app:assembleDebug
adb install -r app\build\outputs\apk\debug\app-debug.apk
```

Set `sdk.dir` in an untracked `local.properties`, or configure `ANDROID_HOME`. The Gradle wrapper is included. Do not check in `local.properties`, `.tools`, signing keys, or provider credentials.

```powershell
.\gradlew.bat :app:testDebugUnitTest :app:lintDebug :app:assembleRelease :app:bundleRelease
.\gradlew.bat :app:connectedDebugAndroidTest
```

The last command requires an attached Android device or emulator. Release APK/AAB output is **unsigned**; production signing and package ownership must be configured before distribution. The development application ID is `ai.max.assistant`, overridable with `-PmaxApplicationId=your.owned.package`.

Host tests use Robolectric Android API 35. Robolectric 4.16 has a native-runtime URL decoding issue with spaces in Windows Maven-cache paths. If encountered, supply `-ProbolectricDependencyDir=<space-free-path-to-the-cached-android-all-jar-directory>`. An existing Windows short path works. This workaround affects tests only; Android builds and runtime use normal paths.

## First use

1. Skip or complete the optional welcome flow. Local screens require no account.
2. Add a Gemini key through Settings → AI & Models. The native password dialog writes directly to the Keystore-backed vault. The key never enters Compose or saved UI state.
3. Test the chat connection. A saved key alone is not reported as a verified connection.
4. Start text chat, create memories, import contacts, or add tasks.
5. Tap the microphone and grant microphone access to start an active voice session. Active recorded speech is sent to Gemini. Generated speech uses Gemini `gemini-3.1-flash-tts-preview` / Charon; an explicitly configured ElevenLabs voice and key provide fallback.
6. Optionally select MAX as the Android default assistant and enable Always Ready from the visible app. No microphone service starts automatically on first launch or boot.

## Implemented screens

Home, Chats, Chat detail, Command Center, Activity, Settings, Memory, Contacts, Tasks/Reminders, Live Voice, Privacy, and the WhatsApp UI placeholder. Five primary destinations remain consistent: Home, Chats, Center, Activity, Settings. Wider windows use a navigation rail. Insets and keyboard space come from Android, not reference screenshot dimensions.

WhatsApp contains a status card, future capability chips, empty recent-conversation layout, summary/reply cards, actions and health card. Runtime always says **Coming soon / Not configured**. Every unsupported WhatsApp action only explains its future availability. No WhatsApp messaging, calls, QR linking, sessions, network transport, Baileys, or credentials exist in this project. Sample conversations appear only in Compose previews.

## Architecture

One Gradle application module is organized into packages to avoid excessive modules:

```text
app/src/main/java/ai/max/assistant/
  MainActivity.kt          Contextual permissions, role flow, SAF, native intents
  MaxApplication.kt       Lazy application-scoped dependency container
  MaxViewModel.kt          Saved state, UI operations, bounded reactive queries
  core/                   Domain contracts, capabilities, providers, secure vault
  data/                   Room entities/DAO, DataStore preferences
  voice/                  Single audio/session owner, Vosk local wake detector
  assistant/              Official assistant services, microphone FGS, boot notice
  ui/                     Shared MAX tokens/components and Compose screens
```

Room is version 1 with an exported schema. Conversations and messages are relational with cascading deletion. Durable memories are separate and saved only explicitly. Queries are bounded; lists provide Load more where appropriate. No destructive migration fallback or main-thread database access is enabled. Future schema revisions must provide explicit migrations.

Chat completion persists pending/completed/failed states, streams text to the UI, and marks interrupted requests retryable after process recreation. Network operations use a single OkHttp stack with deadlines and cancellation through response-body reads. Connectivity is observed using Android callbacks rather than polling.

## Voice lifecycle

`AndroidVoiceSessionManager` owns the session job, microphone, wake detector, active capture, speech output, audio focus and timeout. UI and notifications consume its same `StateFlow`.

```text
Explicit start ────────────────────────┐
                                      ↓
WAKE_READY → accepted "hey max" → LISTENING → TRANSCRIBING → THINKING
    ↑                                                        ↓
    └─ inactivity / continuous disabled ← LISTENING ← SPEAKING
```

Without Always Ready, inactivity returns to DORMANT and the service ends. The 18-second deadline starts when the microphone is recording and listening. Noise or unsuccessful transcription does not extend it. Real completed speech resets it. TTS synthesis and playback happen with the microphone released; there is no overlapping recorder or playback owner. Losing audio focus stops the session. Cancellation releases AudioRecord, AudioTrack, recognizer and focus.

Dormant detection uses Vosk 0.3.75 with its small English model, a constrained `hey max` / unknown grammar, final phrase matching and minimum per-word confidence 0.88. No dormant audio is uploaded. This is software speech-based keyword spotting, **not a hardware DSP hotword service**. It consumes more battery than a dedicated keyword engine; battery use and false-positive performance are not certified. Android-reported media playback suppresses wake events, which also means hands-free wake intentionally does not work during reported Facebook/YouTube/media playback. TV/audio from other devices still requires false-wake testing.

`VoiceInteractionService` observes opted-in activation and calls the official `VoiceInteractionSession`, which can appear above the foreground app when MAX is selected as assistant. The service is lightweight until opt-in. A non-default-assistant foreground-service wake updates the notification and starts voice without forcing a background activity launch; the user can open controls from the notification.

The required Android `RecognitionService` adapter delegates one-shot recognition to the same voice manager, reports busy when its microphone is already owned, and implements stop/cancel without starting a competing recorder. Assistant metadata passes the Android platform parser in host tests; this is not a claim of tested system binding on a physical phone.

The foreground service starts from a user-visible flow, declares microphone/media playback types and is non-sticky. Boot only offers a manual-resume notification when notification permission is available. No SYSTEM_ALERT_WINDOW, accessibility automation, permanent CPU wake lock, silent restart or continuous cloud STT is used. Screen-off and OEM behavior require physical-device validation.

## Deliberate limitations

- AI provider integration is implemented but has not been exercised with a live account in this work session. Credentials must be entered on Android.
- Active STT is bounded-batch Gemini transcription; it is not live partial streaming transcription. The UI shows the recognized transcript after the recording segment completes.
- Research uses ordinary model answers, with no claimed web grounding. Web Search opens the device browser.
- Text attachments are capped and placed in an editable draft. PDF/image extraction and image generation are not implemented. Camera uses the user's camera app and stores one private-cache photo.
- Calls/SMS open the Android dialer/composer, leaving final dispatch to the user. WhatsApp never launches an external app or sends anything.
- Reminders use deferrable WorkManager jobs, not exact alarms. Routines/PC companion/Calendar/image generation are labeled unavailable or coming later.
- Full interface translation, baseline profiles, macrobenchmarks, multilingual speech tuning, device battery/false-wake testing, and public release signing remain release work.

See [VALIDATION.md](VALIDATION.md) for measured results and the manual test matrix, [PORTING.md](PORTING.md) for PC contract mapping, and [THIRD_PARTY.md](THIRD_PARTY.md) for wake-engine selection notes.
