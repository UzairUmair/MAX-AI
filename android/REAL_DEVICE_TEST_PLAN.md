# Real Android qualification

Every unchecked row is NOT TESTED. Record device model, OS/API, app version/code/build type, UTC time, selected provider/model and sanitized error codes. Do not capture keys or private prompts in logs/screenshots.

## Real provider qualification

- [ ] Save Gemini key through the masked native credential dialog. Refresh live models, select an eligible current ID, run staged connection test and record each phase plus latency. Send a synthetic normal chat and verify streaming completes. Test a deliberately unavailable model ID, then restore the chosen model.
- [ ] Repeat for Groq. Confirm 429 remains RATE_LIMITED, not INVALID_API_KEY. Confirm recovery on the next manual request without deleting keys.
- [ ] Start Gemini model refresh/test and immediately switch to Groq. Delayed Gemini results must not replace Groq state. Switch back and verify per-provider model persistence.
- [ ] Save ElevenLabs key. Test Scribe handshake with no microphone; verify the accepted 16 kHz PCM session configuration. Confirm the socket closes after the test.
- [ ] Refresh ElevenLabs TTS models and voices. Exercise search and multiple pages; save voice identity by ID. Account restrictions must remain visible. Test a manually supplied permitted voice ID.
- [ ] End all active voice sessions, then test Google voice and ElevenLabs voice individually. Confirm actual audible output, correct route and cancellation. A completed AudioTrack write alone is not this test.

## Independent voice pipeline

- [ ] LLM Groq → STT Scribe → TTS Google: speak an English sentence and mixed Urdu-English phrases. Repeat with Gemini as LLM. Verify changing LLM never changes STT/wake/TTS preferences.
- [ ] Phrases: “Hello MAX”, “Mama ko call karo”, “Kal mera schedule kya hai?”, “Ducky Bhai ka latest vlog chalao”, “Memory Bank check karo”. Inspect transcript before any consequential hand-off and cancel the external action during testing.
- [ ] In the debug build, enable simulated Google failure without altering credentials. Generate a normal voice response and confirm ElevenLabs output and fallbackUsed=true. Disable simulation; the next response must restore Google primary.
- [ ] Simulate both speech paths failing: text stays visible and the session must leave SPEAKING safely. Test Google cooldown recovery on a later turn.
- [ ] Google and ElevenLabs separately: MAX output must not become a user transcript or trigger local wake detection. Repeat with speakerphone at several volumes.
- [ ] End Session/Stop during STT connection, active capture, model generation, TTS synthesis and playback. No late transcript, response, audio, or stale status may restart the stopped session.

## Timing and routes

Record measured—not estimated—speech end→commit, commit→LLM start, LLM start→first visible token, text ready→TTS start, TTS start→first audible sound, playback end→LISTENING. Current HTTP speech implementation buffers bounded audio before playing; do not label it first-chunk playback.

- [ ] YouTube playing → activate MAX → listen → speak → end. Confirm transient focus and media recovery policy; no permanent muting.
- [ ] Bluetooth headset and wired headset where available: mic source, output route, focus and wake behavior.
- [ ] Screen off, background, lockscreen, app process death and reboot. Cloud STT must be closed while dormant; local wake only in the explicitly enabled foreground service. No unauthorized auto-resume after reboot.
- [ ] Turn off network during each phase; restore it and retry manually. Local memory/contacts/tasks remain usable, keys/models remain stored.
- [ ] Deny/revoke microphone, contacts and notifications; Android system dialogs and MAX recovery paths remain usable.
- [ ] Groq selected + image/PDF attached: UI must explicitly attribute analysis/upload to Gemini.
- [ ] TalkBack labels, 200% text, RTL layout, reduced motion, battery saver, 60/90/120 Hz traces and sustained battery use.

## Release gate

- [ ] Run all host tests and lint; review warnings rather than suppressing them.
- [ ] Verify intended production/upload certificate, APK/AAB signatures and version codes.
- [ ] Install signed internal-test build and repeat critical provider/voice tests.
- [ ] Complete pending practical features listed in PARITY.md before claiming feature-complete status.

No device connected during the implementation baseline. All physical rows remain unchecked until actually performed.
