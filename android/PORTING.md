# PC → Android contract audit

The inspected PC application is TypeScript/React with an Express/Node backend, local history/state storage, provider routing, browser audio and Windows automation. Existing worktree changes were present before Android work and are left in place.

| PC source/concept | Android implementation | Adaptation |
| --- | --- | --- |
| `src/server/conversationHistory.ts`: pending/completed/failed turns | Room Conversation/Message, MaxViewModel | Local relational storage; recovery, pin, archive, rename, delete |
| `src/types.ts`: MemoryItem | Room Memory | Explicit durable memory separate from chats; no fake cloud sync |
| `src/server/contacts.ts`: Contact, relationship, aliases, phone normalization | Contact, Relationship, normalizePhone, Android contacts importer | International + Pakistani-local normalization; device contacts copied with permission |
| `src/server/providers/types.ts`: ChatProvider, ChatParams, ChatResponse | ModelProvider / ModelMessage / GeminiModel | Coroutine, cancellation and streamed text; configurable model |
| `src/server/capabilities.ts` | ToolRegistry / CapabilityStatus | Truthful Android availability; no model-callable tools advertised |
| `src/voice/voiceSession.ts`: authoritative phases and VoiceIdleDeadline | VoicePhase / AndroidVoiceSessionManager / IdleDeadline | 18 seconds, clamped 15–20; no deadline extension from noise |
| `src/config/ttsDefaults.ts`: Google primary, ElevenLabs fallback, Charon | TtsManager | Native PCM playback; explicit fallback credentials, no browser audio |
| Browser microphone/getUserMedia | AudioRecord 16 kHz mono PCM | One owner, bounded buffer, native lifecycle and foreground service |
| Browser wake detection | Vosk local constrained recognizer | Dormant audio remains local; software wake engine, no DSP claim |
| PC alert/activity concepts | Room ActivityEvent / Android notification channels | Private notification content; no fabricated incoming messages |
| Portable task concepts | Room Task / WorkManager reminder | Deferrable scheduling; no second-by-second polling |
| Windows app/process/PowerShell control | UNAVAILABLE_ON_ANDROID / REQUIRES_PC_CONNECTION | No raw shell execution or Windows paths |
| Windows Baileys / WhatsApp desktop | WhatsAppPlaceholderProvider | UI and status interface only; no transport imported |

## Portable data contract direction

There is no mandatory backend or PC connection. If a companion is introduced, use versioned JSON with stable string IDs, UTC epoch-millisecond timestamps and explicit provider/capability status. Never exchange Keystore ciphertext as a portable secret format; the encryption key is device-bound.

Suggested first shared entities are conversation metadata, messages, explicitly saved memory, contacts with normalized international phone numbers and structured relationships, and task/activity metadata. A future sync provider needs authentication, conflict handling, explicit user consent and deletion propagation; no synchronization is claimed by this version.

## Boundaries

Compose screens receive ViewModel state and platform actions. Provider and database calls stay out of Compose. The ViewModel coordinates local DAO operations and the CommandOrchestrator. The application container supplies one database, settings store, provider stack and voice manager. Android-only services and intents are isolated in the activity/assistant/voice packages.

No PC secrets, personal contact samples, desktop executables, browser automation packages, reference screenshots or PC state files are included in the Android APK.
