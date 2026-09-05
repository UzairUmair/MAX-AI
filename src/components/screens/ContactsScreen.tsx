import React, { useEffect, useState } from "react";
import type { Contact, ContactInput } from "../../server/contacts";

const empty: ContactInput = { name: "", phone: "", aliases: [], relationship: "other", notes: "", alerts: true, voiceAlerts: null, whatsappEnabled: true };
export function ContactsScreen({ onMessage }: { onMessage?: (name: string) => void }) {
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [draft, setDraft] = useState<ContactInput>({ ...empty });
  const [editing, setEditing] = useState<Contact>();
  const [query, setQuery] = useState("");
  const [country, setCountry] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [notificationPermission,setNotificationPermission]=useState(typeof Notification === "undefined" ? "unsupported" : Notification.permission);
  const enableDesktopAlerts=async()=>{
    if(typeof Notification === "undefined")return;
    try {setNotificationPermission(await Notification.requestPermission());}catch{setError("Desktop notifications are unavailable. In-app alerts still work.");}
  };
  const [alerts, setAlerts] = useState({ enabled: true, dnd: false, speakSavedContacts: true, incomingCalls: true });
  useEffect(() => { fetch("/api/message-alerts").then(r => r.ok ? r.json() : Promise.reject()).then(d => setAlerts({ enabled: d.enabled, dnd: d.dnd, speakSavedContacts: d.speakSavedContacts, incomingCalls: d.incomingCalls })).catch(() => setError("Message alert settings unavailable.")); }, []);
  const updateAlerts = async (next: typeof alerts) => {
    try { const r = await fetch("/api/message-alerts/settings", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(next) }); if (!r.ok) throw new Error(); setAlerts(next); }
    catch { setError("Alert settings were not saved."); }
  };
  const refresh = async () => {
    const response = await fetch("/api/contacts"); const data = await response.json();
    if (!response.ok) throw new Error(data.error); setContacts(data.contacts);
  };
  useEffect(() => { void refresh().catch(e => setError(e.message)); }, []);
  const save = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError("");
    try {
      const response = await fetch("/api/contacts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contact: draft, country, id: editing?.id, expectedUpdatedAt: editing?.updatedAt }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error);
      await refresh(); window.dispatchEvent(new Event("max-contacts-changed")); setEditing(undefined); setDraft({ ...empty });
    } catch(e) { setError(e instanceof Error ? e.message : "Save failed"); } finally { setBusy(false); }
  };
  const remove = async (contact: Contact) => {
    if (!confirm(`Delete ${contact.name} from the contact book?`)) return;
    setBusy(true);
    try {
      const response = await fetch(`/api/contacts/${encodeURIComponent(contact.id)}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: true, expectedUpdatedAt: contact.updatedAt }) });
      if (!response.ok) throw new Error("Delete failed. Refresh and try again."); await refresh(); window.dispatchEvent(new Event("max-contacts-changed"));
      if (editing?.id === contact.id) { setEditing(undefined); setDraft({ ...empty }); }
    } catch(e) { setError(e instanceof Error ? e.message : "Delete failed"); } finally { setBusy(false); }
  };
  return <section className="hud-panel rounded-xl p-5 space-y-5">
    <h2 className="text-[#FFC24B] font-mono font-bold">CONTACT BOOK</h2>
    <p className="text-xs text-neutral-400">Encrypted local contacts. Names and aliases are used by WhatsApp voice commands. Ambiguous names always need clarification.</p>
    {error && <p role="alert" className="text-red-300">{error}</p>}
    <div className="flex flex-wrap items-center gap-3 text-xs"><button disabled={notificationPermission!=="default"} className="hud-btn p-2" onClick={()=>void enableDesktopAlerts()}>Enable desktop notifications</button><span>Desktop permission: {notificationPermission}. MAX must stay open. If blocked, allow notifications in browser site settings.</span></div>
    <p className="text-xs text-neutral-400">Incoming call alerts appear in MAX. Calls must be answered or placed in WhatsApp itself; this connection does not carry call audio/video.</p>
    <div className="flex flex-wrap gap-4 text-sm"><label><input type="checkbox" checked={alerts.enabled} onChange={e => void updateAlerts({ ...alerts, enabled: e.target.checked })}/> Saved-contact alerts</label><label><input type="checkbox" checked={alerts.dnd} onChange={e => void updateAlerts({ ...alerts, dnd: e.target.checked })}/> Do not disturb</label><p className="w-full text-xs text-neutral-400">MAX must remain open for spoken alerts. Safe previews wait until the current voice turn finishes. Security codes are not read aloud. Unknown contacts are not announced.</p></div>
    <div className="flex flex-wrap gap-4 text-xs">
      <label><input type="checkbox" checked={alerts.speakSavedContacts} onChange={e => void updateAlerts({ ...alerts, speakSavedContacts: e.target.checked })}/> Speak saved-contact messages by default</label>
      <label><input type="checkbox" checked={alerts.incomingCalls} onChange={e => void updateAlerts({ ...alerts, incomingCalls: e.target.checked })}/> Incoming saved-contact call alerts</label>
      <p className="w-full text-neutral-400">New contacts inherit the global voice setting. Existing disabled voice preferences stay disabled; choose “Use global setting” to opt them in. Unknown callers, unknown messages and groups never create MAX alerts.</p>
    </div>
    <form onSubmit={save} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
      <label>Name<input required maxLength={100} className="contact-input" value={draft.name} onChange={e => setDraft({ ...draft, name: e.target.value })}/></label>
      <label>Phone<input required className="contact-input" placeholder="+92…" value={draft.phone} onChange={e => setDraft({ ...draft, phone: e.target.value })}/></label>
      <label>Number format<select className="contact-input" value={country} onChange={e => setCountry(e.target.value)}><option value="">International (+country code)</option><option value="PK">Pakistan (03… accepted)</option></select></label>
      <label>Relationship<select className="contact-input" value={draft.relationship} onChange={e => setDraft({ ...draft, relationship: e.target.value })}>{["other", "brother", "sister", "mother", "father", "friend", "office"].map(r => <option key={r}>{r}</option>)}</select></label>
      <label>Aliases (comma separated)<input className="contact-input" value={draft.aliases?.join(",")} onChange={e => setDraft({ ...draft, aliases: e.target.value.split(",") })}/></label>
      <label>Notes<input maxLength={2000} className="contact-input" value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })}/></label>
      <div className="flex flex-wrap gap-4 sm:col-span-2">{(["favorite", "whatsappEnabled", "alerts"] as const).map(key => <label key={key} className="flex gap-2 items-center text-xs"><input type="checkbox" checked={!!draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.checked })}/>{({ favorite: "Favorite", whatsappEnabled: "WhatsApp enabled", alerts: "Message alerts" })[key]}</label>)}<label className="text-xs">Read safe previews aloud<select className="contact-input" value={draft.voiceAlerts == null ? "inherit" : String(draft.voiceAlerts)} onChange={e => setDraft({ ...draft, voiceAlerts: e.target.value === "inherit" ? null : e.target.value === "true" })}><option value="inherit">Use global setting</option><option value="true">Always enabled</option><option value="false">Disabled (explicit override)</option></select></label></div>
      <div className="flex gap-3"><button disabled={busy} className="hud-btn-primary p-2 rounded">{editing ? "Save changes" : "Add contact"}</button>{editing && <button type="button" className="hud-btn p-2" onClick={() => { setEditing(undefined); setDraft({ ...empty }); }}>Cancel edit</button>}</div>
    </form>
    <input aria-label="Search contacts" placeholder="Search names, aliases or numbers…" className="contact-input" value={query} onChange={e => setQuery(e.target.value)}/>
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{contacts.filter(c => `${c.name} ${c.phone} ${c.aliases.join(" ")}`.toLowerCase().includes(query.toLowerCase())).map(c => <article key={c.id} className="border border-[#FFC24B]/20 rounded-lg p-4 min-w-0">
      <h3 className="text-[#FFC24B] break-words">{c.favorite ? "★ " : ""}{c.name}</h3><p className="text-sm text-neutral-300">{c.phone}</p><p className="text-xs text-neutral-400 break-words">{c.aliases.join(" · ")}</p>
      <div className="flex flex-wrap gap-3 mt-3"><button disabled={busy} className="hud-btn p-2" onClick={() => { setEditing(c); setDraft({ ...c }); }}>Edit</button><button disabled={!c.whatsappEnabled || !onMessage} className="hud-btn p-2" onClick={() => onMessage?.(c.name)}>Message</button><a className="hud-btn p-2 text-xs" href={`https://wa.me/${c.phone.replace(/\D/g,"")}`} target="_blank" rel="noopener noreferrer">Open WhatsApp to call</a><button disabled={busy} className="text-red-300 text-xs" onClick={() => void remove(c)}>Delete</button></div>
    </article>)}</div>
    {!contacts.length && <p className="text-neutral-400 text-sm">No contacts saved yet.</p>}
  </section>;
}
