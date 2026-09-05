# MAX AI upgrade checkpoint — 3 September 2026

This is an incremental repair of the existing repository, not a replacement project. The four attached master requests are broader than this completed implementation pass. Remaining work is explicitly listed below.

## Implemented

### Persistent conversation history

- Valid user turns are recorded before request processing. Completion updates the same record to completed/failed; interrupted requests remain pending instead of disappearing.
- Voice, text and explicitly configured/trusted owner WhatsApp conversations share the desktop archive. Other WhatsApp senders have separate scopes and cannot retrieve the desktop archive.
- Consecutive turns within 30 minutes receive a conversation ID/title. Opening the voice modal restores up to 15 recent archived turns without overwriting a new active turn.
- Comms → Chat History supports topic search, source/date filters, pagination, individual-turn deletion, conversation deletion, today's deletion and all-history deletion. Deletes require confirmation and preserve Memory Bank facts.
- Deleted history is removed from the service's recovery backup too. This is application-level deletion, not forensic disk erasure or deletion of third-party/OS backups.
- Recall recognizes yesterday/kal, parso, relative days/weeks, last month, named calendar dates and ISO dates. Retrieved excerpts are injected as historical data, not instructions. Missing matches and unavailable storage are distinguished.
- Corrupt history fails closed and preserves the original file. A failed save produces a visible chat warning.
- Normalized searchable text is cached in memory. A 10,000-record fixture passes scoped search/pagination checks under a two-second assertion.

History location: `%APPDATA%/MAX-AI/history/turns.json`. It is local JSON, **not encrypted**. It relies on the Windows account's existing file access controls. Raw microphone recordings are not added to this archive. Old conversations that were never saved cannot be recovered by this change.

### Contact book and WhatsApp commands

- Comms → Contacts provides add/edit/delete/search, aliases, relationships, notes, favorites, WhatsApp enablement, alert enablement and an explicit voice-preview checkbox.
- The contact file uses the existing server AES-256-GCM vault encryption, atomic writes, backup, duplicate-phone rejection and optimistic edit/delete conflict checks. Preserve the existing vault master key when moving the installation.
- International numbers are required by default. Selecting Pakistan explicitly permits `03…` normalization to `+92…`.
- Name/alias matches precede relationship matching. Ambiguous names are not guessed. Add the observed transcription alias `sbhan` to the intended Subhaan contact; do not rely on unsafe fuzzy recipient guessing.
- Voice commands support saving a named number, listing/finding contacts, adding an alias, muting/unmuting alerts and contact deletion with its own explicit confirmation phrase.
- The screenshot phrase `WhatsApp ph sbhan ko message bhijo kh main phnch gaya hon` preserves the dictated body. A natural `Hey Max Subhaan ko message kero ke ...` can also prepare a WhatsApp draft without saying WhatsApp explicitly.
- `han bhij do` / `haan bhej do` confirmation variants use the existing pending draft instead of falling through to a general chatbot. Negative/qualified/quoted confirmations cannot authorize sending; overlapping confirmations cannot send twice.
- Existing Memory Bank contact resolution remains a fallback only when no central contact matches. Disabling WhatsApp on a matching central contact cannot be bypassed through that fallback.
- WhatsApp voice/video calls remain unsupported and are reported honestly.

Contact location: `%APPDATA%/MAX-AI/contacts/contacts.enc.json`. No real contact was added and no actual WhatsApp message was sent during this pass.

### Incoming WhatsApp alerts

- A separate observer receives eligible incoming events before the AI auto-reply authorization gate. This does not enable AI replies or grant unknown senders command access.
- Saved contacts can show an in-app notice; reading safe previews aloud is separately opt-in per contact. Groups, self messages, unknown contacts and old reconnect messages are not announced.
- Local filtering suppresses common OTP/password/PIN/bank/card patterns and runs of digits, including spaced and Urdu digits, before cloud speech. This is conservative heuristic filtering, not a guarantee that arbitrary sensitive prose can always be recognized.
- DND/global enablement, persisted event dedupe, bounded alert retention, two-minute freshness and atomic cross-tab claims are implemented.
- Spoken notices use the existing single speech owner and wait for a voice-turn boundary. A new active speech task prevents the notice from interrupting it. Visual notices remain available.
- `usko reply karo ke ...` can prepare a reply only when one recent claimed sender is unambiguous; actual sending still requires confirmation.
- **MAX must remain open.** There is no Windows tray/background notification service or browser-closed speech implementation. Sanitized alert previews are stored locally in `%APPDATA%/MAX-AI/whatsapp/alerts.json` and are not encrypted by this pass.

### Command Centre, projects and capability reporting

- Explicit open/close Command Centre and open Contacts/History commands navigate MAX locally rather than sending Alt+F4 to an arbitrary focused window.
- Control Center → Screen Control now includes Saved VS Code Projects. Register an exact name and existing absolute folder, then say `open project My App in VS Code`.
- Only explicitly registered folders are opened; drive roots and duplicate registrations are rejected. Removing registration never deletes project files. Launching uses executable arguments, not interpolated shell commands.
- Model prompts receive actual app capability metadata and instructions not to confuse a connected app with a standalone chatbot or invent a completed action.
- Existing Gemini speech output, ElevenLabs Scribe input, single playback ownership, wake listener and 18-second idle behavior were retained.

### UI repair

- Header, both navigation rows and page content use the same centered container. Navigation wraps; active borders do not change item dimensions.
- Wake, Talk and operator controls remain visible at mobile widths. Keyboard focus styles and accessible labels were improved.
- Gemini voice key controls, test controls and diagnostics have responsive containment. Contact aliases preserve multiword input.
- Chat history wraps long content and pagination controls. Project controls fit mobile layouts.
- Hard-coded dashboard CPU/RAM/latency/health and fleet network measurements no longer claim to be real telemetry. The legacy directory is labeled as saved labels, separate from operational WhatsApp contacts.
- Screen action dry runs are labeled as dry runs; a failed confirmation request clears the busy state without automatically retrying an action.

## Verification

- `npm test`: 157 tests passed, 0 failed. Includes parser/confirmation, contact persistence/conflicts, scoped history/corruption/backup deletion, notification policy/dedupe, project allowlisting and existing provider/voice regressions.
- `npm run lint`: TypeScript check passed.
- `npm run build`: client and production server build passed. The existing approximately 556 kB voice SDK chunk still emits Vite's size warning; it is not a build failure.
- Browser checks covered all six primary sections at 390, 1280 and 1920 pixel widths and Settings at 1280×720, 1366×768, 1440×900, 1600×900, 1920×1080, 2560×1440 and 390×844. No page-level horizontal overflow was observed. Settings, contact and project controls were inspected on the narrow layout.
- Contact alias input was exercised without submitting or saving a real contact.
- Production health, contact and history endpoints respond. MAX runs on loopback port 3000. WhatsApp restored the saved pairing and reports CONNECTED.
- One Baileys `Bad MAC` decryption warning appeared during a reconnect even though connection status remained CONNECTED. Pairing/session data was deliberately not deleted. A real incoming-message test is needed to determine whether this was an old session message or a continuing receive problem.
- Microphone recognition timing, audible pronunciation, real incoming spoken alerts and actual recipient delivery were **not** end-to-end verified during this pass. No human recipient was used as a test target. Unit tests use fake transports/dry runs; the action audit may contain labeled dry-run records.

## Still outstanding from the larger master requests

1. General-purpose, verified newest-video creator resolution and direct YouTube playback. The existing YouTube route opens a search result/homepage; it must not be described as verified latest-video playback.
2. Rich ChatGPT-style conversation sidebar, explicit selection/resumption of an arbitrary conversation, semantic/vector retrieval, automatically generated conversation summaries, archive export and a scalable transactional history database. Current recall is lexical/date-based and uses bounded excerpts; the JSON store rewrites its file on each save.
3. Full compositional multi-step commands, comprehensive natural-language contact edits/import/merge workflows and arbitrary flexible intent parsing. Supported deterministic forms and the CRUD UI should not be advertised as universal understanding.
4. Native Windows tray/background operation and OS notification integration. Browser-closed alerts, WhatsApp calls and hardware telemetry are not implemented.
5. Public multi-user hosting/security hardening. These new endpoints are local-access guarded; this pass does not make the application safe to expose publicly or turn Windows-account storage into multi-tenant storage.
6. Real-device voice/notification/WhatsApp delivery acceptance tests, including repeated conversations, incoming privacy-sensitive messages, DND and pronunciation/latency measurements.

## Suggested user acceptance sequence

1. Refresh MAX. Open Comms → Contacts, save the intended recipient with the verified number, and add transcription aliases such as `sbhan`.
2. Enable Message alerts and, only if desired, Read safe previews aloud for that contact. Keep MAX open.
3. Say a message command, verify the read-back recipient and exact text, then say `haan bhej do`. Check WhatsApp itself for delivery; transport acceptance is not proof of recipient delivery/read status.
4. Ask `kal humne Firebase ke bare mein kya baat ki thi` after there is a corresponding saved conversation. Use Comms → Chat History to verify the actual records.
5. Register a non-sensitive project folder in Control Center and test its exact saved name. No project folder is registered automatically.
