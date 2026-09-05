# MAX WhatsApp Web call and microphone validation — 2026-09-04

## Implemented

- WhatsApp Web is the primary outbound call provider.
- It uses Playwright with installed Google Chrome and a dedicated persistent profile under `%APPDATA%\MAX-AI\whatsapp-web\profile`.
- The provider never attaches to the user's ordinary browser profile.
- WhatsApp Desktop automation and its PowerShell adapter have been removed completely.
- Contact selection comes from `ContactService`; the automation navigates with the resolved normalized phone number.
- Messaging remains owned by Baileys and is not routed through browser automation.

## Live selector inspection

The logged-in WhatsApp Web surface exposed these stable accessibility properties:

- Search/contact navigation: textbox `Search or start a new chat`
- Chat list: table `Chat list`
- Voice control: native `button` with `aria-label="Voice call"`
- Same header control group: `Video call`, `Voice call`, `Search`, `Menu`
- Active message composer: textbox with accessible name beginning `Type a message to `

No fixed coordinates or generated CSS class names are used. Diagnostics store only control tags, roles, and accessibility labels; message content is excluded.

## Call truth rules

- Chat navigation alone is never success.
- `CALL_INITIATED` requires invocation followed by a real observable call surface, such as an accessible `End call`/`Hang up` control or a dedicated call page.
- A clicked control without a verified transition returns `CALL_UNVERIFIED` and blocks retry until the user clears call privacy state.
- If no real control is found, the result is `CALL_NOT_STARTED` and sanitized header-control diagnostics are saved.

## Controlled client

- Controlled Web browser: Google Chrome at `C:\Program Files\Google\Chrome\Application\chrome.exe`

## Microphone recovery

- Permission and missing-device failures remain terminal until user action.
- Timeout, abort, network, provider disconnect, and temporary busy failures are recoverable.
- Recovery uses capped exponential backoff (250 ms through 8 seconds) and no longer stops permanently after five attempts.
- Microphone-stream health and STT-provider health are displayed separately.
- The original single 18-second inactivity deadline is preserved across silent recovery.

## Verification

- TypeScript typecheck passed.
- Automated tests cover three-turn voice lifecycle, exact 18-second dormancy, no duplicate transcript submission, Web-only routing, verified-call truth, Baileys messaging, saved-contact-only alerts, and unknown-contact suppression.
- Production build passed.
- Live Web selector inspection passed in the user's already logged-in normal WhatsApp Web tab without invoking a call.
- The dedicated controlled profile launched successfully and currently reports `AUTH_REQUIRED`; it must be linked once before the deliberate call test.
- A real outbound call has not been invoked yet.

## Remaining manual validations

1. Link the dedicated WhatsApp Web window once using WhatsApp Linked Devices.
2. Confirm one deliberate outbound call immediately before invocation.
3. Speak three ordinary turns into the physical microphone, then stay silent for 18 seconds.
4. Send one fresh message from a saved contact to validate the current Baileys cryptographic session and alert path. Startup replay reported undecryptable historical Signal records; no session data was reset.
