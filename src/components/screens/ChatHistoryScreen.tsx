import React, { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import type { HistoryTurn } from "../../server/conversationHistory";

export function ChatHistoryScreen() {
  const [query, setQuery] = useState("");
  const [source, setSource] = useState("");
  const [offset, setOffset] = useState(0);
  const [from, setFrom] = useState("");
  const [through, setThrough] = useState("");
  const [data, setData] = useState<{ total: number; turns: HistoryTurn[] }>({ total: 0, turns: [] });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true); setError("");
      try {
        const params = new URLSearchParams({ q: query, offset: String(offset) });
        if (source) params.set("source", source);
        if (from) params.set("from", new Date(`${from}T00:00:00`).toISOString());
        if (through) { const end = new Date(`${through}T00:00:00`); end.setDate(end.getDate() + 1); params.set("to", end.toISOString()); }
        const response = await fetch(`/api/history?${params}`, { signal: controller.signal });
        if (!response.ok) throw new Error("History could not be loaded. Existing records have not been deleted.");
        setData(await response.json());
      } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "History unavailable"); }
      finally { if (!controller.signal.aborted) setLoading(false); }
    }, 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [query, source, from, through, offset, refresh]);

  const deleteSelection = async (selection: "today" | "all" | "conversation", conversationId?: string) => {
    if (!confirm(`Permanently delete ${selection === "conversation" ? "this conversation" : selection === "today" ? "today's conversations (Karachi time)" : "all saved conversations"}? Memory Bank facts will remain.`)) return;
    try {
      const r = await fetch("/api/history/delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ selection, conversationId, confirm: true }) });
      if (!r.ok) throw new Error("History deletion failed."); setOffset(0); setRefresh(v => v + 1);
    } catch(e) { setError(e instanceof Error ? e.message : "Delete failed"); }
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this conversation turn from saved history? This does not delete Memory Bank facts.")) return;
    try {
      const response = await fetch(`/api/history/${encodeURIComponent(id)}`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirm: true }) });
      if (!response.ok) throw new Error("Could not delete this history record.");
      setRefresh((value) => value + 1);
    } catch (e) { setError(e instanceof Error ? e.message : "Delete failed"); }
  };
  return <section className="hud-panel p-5 rounded-xl space-y-4">
    <h2 className="text-[#FFC24B] font-mono font-bold">CHAT HISTORY</h2>
    <div className="flex flex-wrap gap-3 text-xs"><label>Source <select className="bg-black border border-[#FFC24B]/30 p-2 rounded" value={source} onChange={e => { setSource(e.target.value); setOffset(0); }}><option value="">All</option><option value="voice">Voice</option><option value="text">Text</option><option value="whatsapp">Owner WhatsApp</option></select></label><button className="hud-btn p-2" onClick={() => void deleteSelection("today")}>Delete today</button><button className="text-red-300 p-2" onClick={() => void deleteSelection("all")}>Delete all history</button></div>
    <p className="text-neutral-400 text-xs">Saved on this Windows account. Voice and text conversations share this archive; permanent facts remain in Memory Bank. Recording starts with this upgrade—older unsaved turns cannot be recovered.</p>
    <input aria-label="Search chat history" value={query} onChange={(e) => { setQuery(e.target.value); setOffset(0); }} placeholder="Search saved conversations…" className="w-full rounded border border-[#FFC24B]/30 bg-black/30 px-3 py-2 text-neutral-100"/>
    <div className="flex flex-wrap gap-3 text-xs text-neutral-400"><label>From <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); setOffset(0); }} className="ml-2 bg-black/30 border border-[#FFC24B]/30 rounded p-2"/></label><label>Through <input type="date" value={through} onChange={(e) => { setThrough(e.target.value); setOffset(0); }} className="ml-2 bg-black/30 border border-[#FFC24B]/30 rounded p-2"/></label></div>
    {error && <p role="alert" className="text-red-300">{error}</p>}
    {loading && <p role="status" className="text-[#FFC24B] text-xs">Loading history…</p>}
    {!loading && !error && !data.turns.length && <p className="text-neutral-400 text-sm">{query ? "No matching conversation found." : "No conversations recorded yet."}</p>}
    {data.turns.map((turn) => <article key={turn.id} className="border border-[#FFC24B]/20 rounded-lg p-4 space-y-2 min-w-0 [overflow-wrap:anywhere]">
      <div className="flex flex-wrap justify-between gap-2"><h3 className="text-sm text-neutral-200 break-words">{turn.title || turn.user.slice(0,80)}</h3><button className="text-xs text-red-300" onClick={() => void deleteSelection("conversation", turn.conversationId || turn.id)}>Delete conversation</button></div>
      <div className="flex flex-wrap gap-2 justify-between text-xs text-neutral-500"><span>{new Date(turn.timestamp).toLocaleString()} · {turn.source} · {turn.model || turn.provider || turn.status}</span><button onClick={() => void remove(turn.id)} className="text-red-300">Delete</button></div>
      <p className="whitespace-pre-wrap text-[#FFC24B] text-sm">{turn.user}</p>
      <div className={`text-sm overflow-x-auto [&_pre]:whitespace-pre-wrap [&_pre]:bg-black/30 [&_pre]:p-3 [&_pre]:rounded [&_a]:text-[#FFC24B] [&_p]:my-2 ${turn.status === "failed" ? "text-red-300" : "text-neutral-200"}`}><ReactMarkdown>{turn.assistant}</ReactMarkdown></div>
    </article>)}
    <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-400"><button className="hud-btn p-2" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 30))}>Previous</button><span>{data.total} matching turns</span><button className="hud-btn p-2" disabled={offset + 30 >= data.total} onClick={() => setOffset(offset + 30)}>Next</button><button className="hud-btn p-2" onClick={() => setRefresh((value) => value + 1)}>Refresh</button></div>
  </section>;
}
