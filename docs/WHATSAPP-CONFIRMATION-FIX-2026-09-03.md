# WhatsApp voice confirmation repair

The screenshot transcript `han bhij do` missed the exact `bhej do` matcher and fell through to the conversational model. The later `Haan bhej do` matched. This was command recognition, not a demonstrated missing WhatsApp permission.

- Added anchored confirmation phrases for common Roman Urdu spelling/spacing, English and Urdu/Hindi scripts. No fuzzy matching is used to authorize sends.
- Short unclear confirmation-like replies keep the draft and ask locally for clarification instead of asking the model to invent a permission explanation. Negative/qualified/unrelated replies never authorize sending.
- Only one draft is pending. A new parsed request supersedes the previous draft, including when the new contact cannot be resolved. Drafts still expire after two minutes.
- Consume the draft before awaiting transport. Concurrent/repeated confirmations cannot resend it or resurrect an older draft. A short-lived last-attempt result reports status without retrying; ordinary post-send `Okay` remains conversational.
- Failed/thrown transport results stay local, do not expose raw errors and advise checking the chat before another attempt. A successful send acknowledgement is not represented as verified delivery/read receipt.

Validation: 137 automated tests passed, TypeScript check passed, production build passed. Tests use stub transports; no real outbound WhatsApp message was sent. Actual microphone transcription and recipient delivery are not verified by these tests. Incoming notification/spoken alerts remain pending and are not part of this repair.

## Follow-up: message body parsing

The next screenshot used `WhatsApp ph sbhan ko message bhijo kh main phnch gaya hon`. The body parser recognized `bhejo ke` but not `bhijo kh`, incorrectly claiming the message was missing. It now accepts bounded Roman Urdu verb/connective variants, including `bhij do`, `bhejdo`, `karo`, `kero` and `kh`. Command prefixes are parsed separately from the original body; no spelling correction is applied to dictated message content. Delimiter removal respects word boundaries, so `Kevin` is not truncated as `ke`.

An unmatched contact such as `sbhan` is not silently guessed as `Subhaan`. The response acknowledges the captured text and asks for the exact saved contact spelling or an international number. Missing/negative instructions do not become actionable drafts. Five additional regression tests cover these cases (142 total tests).
