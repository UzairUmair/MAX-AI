/** libsignal's console diagnostics can include session key objects. Keep
 * lifecycle/error visibility without writing cryptographic records to disk. */
export function safeSignalLog(args: unknown[]): unknown[] {
  if (typeof args[0] !== "string") return args;
  if (/^(?:Closing (?:open )?session|Opening session:|Removing old closed session:|Session already closed|Decrypted message with closed session|V1 session storage migration error: registrationId|Unhandled bucket type \(for naming\):)/.test(args[0])) return ["[WhatsApp Signal] Session lifecycle event; cryptographic details redacted."];
  if (/^(?:Session error:|Failed to decrypt message with any known session)/.test(args[0])) return ["[WhatsApp Signal] Message decryption failed. Re-link WhatsApp if fresh saved-contact messages remain silent."];
  return args;
}
let installed = false;
let decryptionFailures = 0;
let lastDecryptionFailureAt: number | undefined;
let lastDiagnosticLogAt = 0;
let lastLifecycleLogAt = 0;
export function getSignalDiagnostics() { return { decryptionFailures, lastDecryptionFailureAt }; }
export function installSignalLogRedaction(): void {
  if(installed)return;installed=true;
  for(const level of ["log","info","warn","error"] as const){
    const original=console[level].bind(console);
    console[level]=(...args:unknown[])=>{
      const isDecryptionFailure = typeof args[0] === "string" && /^(?:Session error:|Failed to decrypt message with any known session)/.test(args[0]);
      if (isDecryptionFailure) {
        decryptionFailures += 1; lastDecryptionFailureAt = Date.now();
        if (lastDecryptionFailureAt - lastDiagnosticLogAt < 15_000) return;
        lastDiagnosticLogAt = lastDecryptionFailureAt;
      }
      const safeArgs = safeSignalLog(args);
      if (safeArgs[0] === "[WhatsApp Signal] Session lifecycle event; cryptographic details redacted.") {
        const now = Date.now();
        if (now - lastLifecycleLogAt < 15_000) return;
        lastLifecycleLogAt = now;
      }
      original(...safeArgs);
    };
  }
}
