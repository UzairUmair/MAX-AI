# Voice and compact settings repair

## Confirmed root cause

The previous debug APK's `assets/model-en-us` contained only README and uuid. The recognition weights were absent. The Vosk model AAR was replaced with the complete official small English 0.15 model, with a new extraction directory/version marker. This fixes the missing-data failure, not a claim that all OEM wake behavior is qualified. A regression test opens the acoustic model, graph, configuration and i-vector assets.

Model: https://alphacephei.com/vosk/models, Apache 2.0. Archive SHA-256 is recorded alongside the assets; LICENSE is bundled.

## Interface and behavior

- Provider test result: one green PASS or red FAIL strip. The result is independent of catalog refresh status and invalidated by credential/model/provider changes. All five chat adapters expose a synthetic connection test.
- Speech diagnostic details are no longer dumped into the screen; results use the same compact strip. Scribe's test qualifies its handshake, not microphone transcription.
- Home/voice orb toggles the live session; accessible click labels indicate start/stop.
- Voice navigation bar is hidden and controls are full-width to prevent word splitting on narrow screens. Back navigation remains available.
- PC-style 80 ms rising sine click is preloaded, with a settings toggle. Touch drags do not trigger it. Silent mode and active microphone sessions suppress it to avoid disruptive feedback/self-echo. This is touch feedback, not a claim that every accessibility or hardware-key action emits a tone.
- Microphone/focus failures have more specific recovery messages. No credentials or transcripts are logged.

## Fewer keys, honest public services

Parallel and YouTube API requests/key prompts were removed from Android. WhatsApp stays UI-only. Existing encrypted credentials are not erased by this change.

Wikipedia public API supplies bounded, linked knowledge results without another key. Optional summarization uses the selected model. This is encyclopedia retrieval, not full-web research. YouTube requests open a search for user selection, without claiming verified latest uploads or autoplay. This is a selected key-free service from the public API ecosystem, NOT integration of the entire public-apis directory.

Sources: https://github.com/public-apis/public-apis and https://en.wikipedia.org/w/api.php?action=help&modules=query%2Bsearch

Chat and speech still require credentials for the providers the user chooses. Gemini can share one key across its chat/transcription/speech paths; ElevenLabs has its own speech key. A Groq + Google speech + ElevenLabs configuration necessarily involves three provider credentials; keys are not interchangeable.

## Android 16 and validation limits

Microphone foreground service declarations and user-visible startup remain in place; no background permission bypass or auto-microphone-on-boot was added. Android assistant selection is an OS-controlled role, not a switch MAX can grant itself.

Reference: https://developer.android.com/develop/background-work/services/fgs/restrictions-bg-start

Validation checkpoint, 2026-09-10:

- Full Gradle test/lint/debug APK/release APK/release bundle run: BUILD SUCCESSFUL (`.tools/repair-final-green2.log`).
- 56 tests per variant, 112 executions, zero failures/errors. Compact UI tests restore onboarding state after execution and preserve the Activity intent during navigation.
- Lint: 0 errors, 30 warnings. Warnings are not represented as a clean zero-warning result.
- Android 16 Google APIs x86_64 emulator boots; debug APK installs and launches. Orb opens the microphone permission prompt, then the voice screen. Narrow-screen screenshot inspected at `.tools/max-api36-voice.png`; no AndroidRuntime Java crash recorded during this smoke check. Emulator has no audio input enabled and no provider credentials.
- Physical phone did not appear in `adb devices`; only emulator-5554 was available. Live provider responses, speech recognition/output, acoustic Hey MAX accuracy and OEM background behavior remain unqualified. A service-start attempt from adb was correctly rejected because the service is not exported; no permission bypass was used.

Installable test artifact: `app/build/outputs/apk/debug/app-debug.apk` (~84 MB). Release APK is unsigned and requires production signing; the release bundle is not a directly installable APK. No live account secrets were copied or requested.
