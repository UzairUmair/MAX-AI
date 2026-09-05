/** Session-scoped, bounded recipient verification. No message text is cached.
 * Concurrent sends share one lookup; a timed-out lookup never triggers a send. */
export class RecipientDirectory {
  private readonly known = new Map<string, { jid: string; expires: number }>();
  private readonly pending = new Map<string, Promise<string | null>>();
  private generation = 0;

  constructor(private readonly ttlMs = 60 * 60_000, private readonly limit = 1000, private readonly timeoutMs = 8000) {}

  remember(phone: string, jid: string): void {
    this.known.delete(phone);
    this.known.set(phone, { jid, expires: Date.now() + this.ttlMs });
    while (this.known.size > this.limit) this.known.delete(this.known.keys().next().value!);
  }

  clear(): void {
    this.generation += 1;
    this.known.clear();
    this.pending.clear();
  }

  async resolve(phone: string, lookup: () => Promise<string | null>): Promise<{ jid: string | null; cached: boolean }> {
    const cached = this.known.get(phone);
    if (cached && cached.expires > Date.now()) return { jid: cached.jid, cached: true };
    this.known.delete(phone);
    let pending = this.pending.get(phone);
    if (!pending) {
      const generation = this.generation;
      let timer: ReturnType<typeof setTimeout>;
      pending = Promise.race([
        Promise.resolve().then(lookup),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("RECIPIENT_LOOKUP_TIMEOUT")), this.timeoutMs);
        }),
      ]).then((jid) => {
        if (jid && generation === this.generation) this.remember(phone, jid);
        return jid;
      }).finally(() => {
        clearTimeout(timer);
        if (this.pending.get(phone) === pending) this.pending.delete(phone);
      });
      this.pending.set(phone, pending);
    }
    return { jid: await pending, cached: false };
  }
}
