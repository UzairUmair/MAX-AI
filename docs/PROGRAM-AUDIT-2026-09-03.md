# MAX program audit and WhatsApp follow-up — 2026-09-03

## Confirmed repairs

- Voice chat previously reduced prior context to four messages. It now keeps up to 24 prior messages within a 24,000-character budget; text chat retains up to 40 within 48,000 characters. Current requests are preserved, invalid history is rejected, and orphan assistant messages are removed.
- Completed archived conversations remain available even when more recent turns are pending. Invalid timezone settings no longer crash date-based history queries.
- Browser cache/quota failures no longer block authoritative server state loading or saving. Empty memory arrays stay empty. Invalid cached/state structures fail safely.
- Settings save/reset now await server outcomes rather than displaying unconditional success. Reset no longer clears unrelated origin storage and requires explicit API confirmation. No reset was executed during testing.
- All local API routes have loopback/origin protection. Async Express handlers forward rejections to safe JSON error responses; malformed JSON returns 400, unknown API paths return JSON 404. Added React error boundary for recoverable UI failures.
- WhatsApp contacts other than the trusted owner no longer receive the owner's personal memory bank/custom persona in their AI prompt.
- Speech cancellation preserves ownership of a newer request. Microphone wake ownership follows actual speech activity. Empty or stalled audio fails visibly; partial audio failure does not start a second voice replay. Browser cancellation settles even without browser completion events.
- Search connection/request deadlines cannot hang indefinitely, and URL deduplication preserves meaningful query parameters. Provider cancellation also settles SDK calls that ignore AbortSignal.
- Unconfirmed transport exceptions are recorded as failed, not permanently queued, without automatic retry. An inbound AI reply delivery failure no longer sends a duplicate generic error reply.

## WhatsApp messages, notifications and calls

- Wired both message-status and per-message receipt events. Outbound records advance to DELIVERED/READ only when receipts arrive; late SENT updates cannot downgrade READ. Receipts arriving before the send promise resolves are retained.
- Send acceptance requires a returned message ID and has a bounded wait. Timeout/uncertain delivery is not automatically retried. The transport can still complete after a timeout, so inspect WhatsApp before manually retrying.
- Repeated confirmation can report the updated receipt without sending again. Existing Roman Urdu `han bhij do` and `bhijo kh` parser regression tests continue passing.
- Visual notices no longer wait for the voice modal/microphone to become idle. Spoken previews still wait for a safe gap and remain contact opt-in. Notification polling/claim requests have deadlines and failures surface instead of silently hanging.
- Added incoming-call event notifications, deduplication, DND handling and generic unknown-caller notices. Offline/old/group call events are not replayed. Incoming calls do not become implicit message-reply recipients.
- Added a user-operated desktop-notification permission button in Contacts. In-app alerts work independently of that permission; MAX must stay running/open. Permission was not changed by the audit.
- Added contact-specific WhatsApp chat handoff links for calls, including commands such as `papa ko call karo`. These open a chat, **not a call**. The user must press the call button in the WhatsApp phone/desktop app.
- Installed Baileys 6.7.24 exposes incoming call events/rejection but no implemented outgoing audio/video calling API in MAX. No call was placed or claimed placed. Event wiring was checked against the installed types and [upstream Baileys event definitions](https://github.com/WhiskeySockets/Baileys/blob/master/src/Types/Events.ts).
- The libsignal dependency printed cryptographic session objects in lifecycle diagnostics. Narrow log redaction now removes these objects while retaining generic lifecycle/decryption warnings. Only this audit's two generated raw diagnostic logs were sanitized; authentication/session files were untouched.

## Verification

- 178 tests passed, zero failures, including new context, API boundary, storage failure, provider cancellation, playback race, delivery receipt, call alert and log-redaction regressions.
- TypeScript check passed. Final production build passed. The existing approximately 556 kB voice SDK chunk remains a build-size warning, not a runtime failure.
- Live HTTP checks: health/history 200; unknown API 404 JSON; foreign-origin request 403; malformed chat JSON 400. No test chat was sent to an AI provider and no real WhatsApp message/call was sent.
- Browser smoke checks: Core, WhatsApp, Contacts, Chat History and Settings rendered. Verified the notification permission control, contact call-handoff links and receipt-status labels. The temporary audit browser was closed to avoid consuming the user's notification claims.
- During inspection, the server was not listening on port 3000. Rebuilt and started a hidden background production process. Pairing restored and reported CONNECTED.
- Saved configuration inspection: three contacts, all three with visual alerts enabled, **zero** with spoken previews enabled; global alerts enabled and DND disabled. No contact/privacy settings were changed.

## Remaining acceptance checks and limitations

1. A reconnect produced a `Bad MAC` message-decryption warning. CONNECTED alone does not prove successful receiving. A fresh ordinary incoming message and missed call from another phone are still required. If fresh messages keep failing, the user may need to re-link via QR; existing pairing was deliberately preserved.
2. Actual recipient delivery/read status depends on WhatsApp receipts and recipient connectivity/privacy. Old records cannot be retroactively called delivered without a receipt.
3. To hear alerts, edit the desired contact and enable **Read safe previews aloud**. To receive desktop popups, allow notifications through the browser's user-operated permission flow. The audit browser's permission was denied; this does not establish the permission state of the user's separate Chrome profile.
4. Direct outgoing/answered calls inside MAX, browser-closed alerts, Windows tray operation and hardware/security telemetry remain unimplemented. UI wording must not imply those capabilities exist.
5. Larger previous requests such as a full conversation sidebar/semantic retrieval, arbitrary multi-step commands, newest-video resolution and public multi-user hosting remain as listed in `CONTACTS-HISTORY-UPGRADE-2026-09-03.md`. This reliability audit does not claim those projects are complete or that every possible runtime bug has been eliminated.
