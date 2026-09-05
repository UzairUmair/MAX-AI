import { ContactService, parseContactCreate } from "./contacts";
export class ContactCommandRouter {
  private deletion?: { id: string; name: string; updatedAt: string; expires: number };
  constructor(private contacts: ContactService, private now = Date.now) {}
  route(input: string): { text: string; toolFailed?: boolean } | null {
    const text = input.trim().replace(/^(?:hey\s+)?max[,\s:]*/i, "");
    if (this.deletion && this.deletion.expires < this.now()) this.deletion = undefined;
    if (/^confirm contact delete[.!]?$/i.test(text)) {
      const pending = this.deletion; this.deletion = undefined;
      if (!pending) return { text: "Koi contact deletion pending nahi hai.", toolFailed: true };
      try { this.contacts.remove(pending.id, pending.updatedAt); return { text: `${pending.name} contact book se delete ho gaya.` }; }
      catch { return { text: "Contact badal gaya ya storage unavailable hai. Dobara check karo.", toolFailed: true }; }
    }
    if (/^cancel contact delete[.!]?$/i.test(text)) { this.deletion = undefined; return { text: "Contact deletion cancel kar di." }; }
    const creation = parseContactCreate(text);
    const lookup = text.match(/^(?:find|search|show) contact\s+(.+)$/i) || text.match(/^(.+?) ka (?:number|contact) (?:batao|dikhao)$/i);
    const remove = text.match(/^delete contact\s+(.+)$/i) || text.match(/^(.+?) ka contact delete (?:karo|kerdo|kar do)$/i);
    const mute = text.match(/^(mute|unmute) (?:whatsapp )?alerts (?:for )?(.+)$/i) || text.match(/^(.+?) ke alerts (band|on) (?:karo|kerdo)$/i)?.map((v,i,a) => i === 1 ? (a[2].toLowerCase() === "band" ? "mute" : "unmute") : i === 2 ? a[1] : v);
    const alias = text.match(/^add alias (.+?) (?:to|for) (.+)$/i);
    const list = /^(?:show|list|dikhao) (?:my |mere )?contacts$/i.test(text);
    if (!creation && !lookup && !remove && !mute && !alias && !list) return null;
    this.deletion = undefined;
    try {
      if (creation) { const saved = this.contacts.save(creation); return { text: `${saved.name} contact book mein save ho gaya.` }; }
      if (list) { const contacts = this.contacts.list(); return { text: contacts.length ? contacts.slice(0,20).map(c => `${c.name}: ${c.phone}`).join("\n") + (contacts.length > 20 ? "\nBaqi contacts Comms → Contacts mein hain." : "") : "Contact book abhi khaali hai." }; }
      const name = lookup?.[1] || remove?.[1] || mute?.[2] || alias?.[2] || "";
      const matches = this.contacts.resolve(name);
      if (matches.length !== 1) return { text: matches.length ? `${name} ke multiple contacts hain. Exact full name bolo.` : `${name} contact book mein nahi mila. Comms → Contacts mein naam aur aliases check karo.`, toolFailed: true };
      const contact = matches[0];
      if (remove) { this.deletion = { id: contact.id, name: contact.name, updatedAt: contact.updatedAt, expires: this.now() + 120000 }; return { text: `${contact.name} delete karna hai? Bolo “confirm contact delete”. Cancel ke liye “cancel contact delete”.` }; }
      if (mute || alias) {
        this.contacts.save({ ...contact, ...(mute ? { alerts: mute[1].toLowerCase() !== "mute" } : { aliases: [...contact.aliases, alias![1]] }) }, "", contact.id, contact.updatedAt);
        return { text: `${contact.name} ${mute ? "alert settings" : "aliases"} update ho gaye.` };
      }
      return { text: `${contact.name} ka number ${contact.phone} hai.` };
    } catch (error) { return { text: `Contact operation complete nahi hua: ${error instanceof Error ? error.message : "storage unavailable"}`, toolFailed: true }; }
  }
}
