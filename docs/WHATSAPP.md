# MAX AI Local WhatsApp

MAX uses a local-first WhatsApp Linked Devices connection powered by `@whiskeysockets/baileys`. It does not use the Meta WhatsApp Cloud API, Graph API, a webhook, a VPS, or a hosted MAX relay.

> Baileys is an unofficial WhatsApp Web integration and is not affiliated with or endorsed by WhatsApp or Meta. Use it only for personal communication and follow WhatsApp's terms. MAX does not include bulk messaging, scraping, anti-ban, or spam features.

## Architecture

```text
MAX React UI
  -> local Express service (127.0.0.1 by default)
  -> MessagingProvider interface
  -> BaileysWhatsAppProvider singleton
  -> WhatsApp Linked Devices
```

Incoming text follows this path:

```text
WhatsApp -> Baileys -> local security policy -> existing MAX model/memory/persona pipeline -> Baileys -> WhatsApp
```

Baileys is isolated behind `MessagingProvider`. MAX core and React components do not import Baileys, making a future Android provider possible without rewriting the assistant pipeline.

## Connect

1. Open MAX.
2. Go to **Comms**.
3. Click **Connect WhatsApp**.
4. Open WhatsApp on the phone.
5. Open **Linked Devices**.
6. Tap **Link a Device**.
7. Scan MAX's QR code.
8. Wait for **CONNECTED**.
9. Enter an international recipient number and send a test message.

The QR is the real short-lived value emitted by Baileys. MAX refreshes it when WhatsApp emits a replacement; it does not create fake QR codes or extra sockets.

## Session storage

On Windows, WhatsApp state is stored per OS user at:

```text
%APPDATA%\MAX-AI\whatsapp\auth\
```

Settings and the bounded local transmission log are stored alongside it. The React app never receives Signal credentials or session files. Only safe status fields and the temporary QR representation are returned. Do not copy or commit this directory.

## Reconnect and logout

- A saved session reconnects automatically when MAX starts.
- Temporary network loss uses bounded exponential backoff.
- **Reconnect** closes a stale socket while preserving auth.
- **Disconnect** closes the socket while preserving auth.
- **Logout** logs out, closes the socket, and removes the local auth directory. A new QR is required afterward.
- The service is a process-wide singleton to prevent duplicate sockets during Vite development reloads.

## Security defaults

- Local MAX HTTP binding remains `127.0.0.1` by default.
- Self-sent messages, status broadcasts, empty/system messages, and duplicate message IDs are ignored.
- Group messages are always ignored in this release.
- Unknown contacts are disabled by default.
- Windows device controls are reachable only from an explicitly trusted number.
- Device-action confirmations are isolated per sender and cannot approve another conversation's pending action.
- Unknown-contact chat, if explicitly enabled, has no private-memory or custom owner-prompt context.
- WhatsApp HTTP routes require a loopback socket and local Host header, reject foreign browser origins, and disable caching. They remain local-only even if other MAX APIs are deliberately bound to a LAN interface.
- Per-sender processing is ordered, and rapid automated replies are bounded.
- Session keys, QR contents, and credentials are never logged.

Auth files are sensitive local files, not encrypted browser data. They inherit the Windows user's AppData access controls; keep the Windows account and device protected. An opaque WhatsApp LID is never treated as a trusted phone number; messages without a phone-number mapping are ignored safely.

Set the trusted owner in **Comms**, or optionally use:

```env
MAX_WHATSAPP_OWNER_NUMBER="+923001234567"
MAX_WHATSAPP_ALLOWED_NUMBERS="+923001234567,+923111234567"
```

These values are authorization phone numbers, not API keys. UI settings override the initial environment defaults after they are saved.

## Settings

Safe defaults are:

- Enable integration: on
- Auto reconnect: on
- AI auto reply: on
- Trusted owner commands: on, but effective only after a trusted number is configured
- Unknown contacts: off
- Group chats: ignored
- Typing indicator: on
- Mark read: off

## Troubleshooting

- **No QR:** confirm internet access, click Disconnect then Connect, and check the local server log for a safe connection error.
- **QR expired:** wait for the replacement QR emitted by WhatsApp.
- **Logged out:** the phone revoked the linked device; connect again and scan a new QR.
- **Message not sent:** confirm CONNECTED status and use an international number such as `+923001234567`.
- **No AI reply:** confirm the sender is trusted (or explicitly enable unknown-contact chat) and that a MAX AI provider is configured.

## Windows packaging

The current repository is a Vite React application with a local Express server and does not yet contain Electron/Tauri installer or system-tray packaging. Baileys and its runtime dependencies are included in `package-lock.json`. The server production bundle treats installed Node packages as external runtime dependencies, so a future installer must package those dependencies (or bundle them) before clean-machine installation can be claimed.

Closing the browser tab does not stop the local Node service. Stopping MAX's server does stop WhatsApp. No new Windows startup registration or tray application is installed by this migration.

## Verification

Verified on the local production server: startup without a registered session, real QR generation from the Comms Connect button, repeated Connect preserving the same pending QR, disconnect, removal of unpaired auth on logout, invalid-recipient rejection, and HTTP 403 for a foreign Origin. Automated tests cover self/group/duplicate suppression, trusted and unknown sender policy, per-sender ordering, reply rate limits, cancellation of stale replies, and conversation-scoped device confirmations.

Actual phone pairing, registered-session restoration, live message delivery, incoming AI replies, and recovery of a paired account after network loss require a phone QR scan and are not yet verified. Installer/clean-machine testing is unavailable because this repository has no installer target.
