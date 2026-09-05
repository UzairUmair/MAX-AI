import React, { useEffect, useState } from "react";
import type { SavedProject } from "../../server/projectRegistry";
export function ProjectSettings() {
  const [projects,setProjects]=useState<SavedProject[]>([]); const [name,setName]=useState(""); const [directory,setDirectory]=useState(""); const [error,setError]=useState(""); const [busy,setBusy]=useState(false);
  const refresh=async()=>{ const r=await fetch("/api/projects"); if(!r.ok) throw new Error("Registry unavailable"); setProjects((await r.json()).projects); };
  useEffect(()=>{void refresh().catch(e=>setError(e.message));},[]);
  const save=async(e:React.FormEvent)=>{e.preventDefault();setBusy(true);setError("");try{const r=await fetch("/api/projects",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name,directory})}); if(!r.ok) throw new Error((await r.json()).error);await refresh();setName("");setDirectory("");}catch(e){setError(e instanceof Error?e.message:"Save failed");}finally{setBusy(false);}};
  const remove=async(id:string)=>{setBusy(true);try{const r=await fetch(`/api/projects/${encodeURIComponent(id)}`,{method:"DELETE"});if(!r.ok)throw new Error("Could not remove registration");await refresh();}catch(e){setError(e instanceof Error?e.message:"Update failed");}finally{setBusy(false);}};
  return <section className="hud-panel p-5 rounded-xl space-y-3"><h3 className="font-display font-bold text-[#FFC24B]">SAVED VS CODE PROJECTS</h3><p className="text-xs text-neutral-400">Register a folder once, then say “open project My App in VS Code”. Only these exact folders are opened; MAX does not scan your drives. Removing a registration never deletes project files.</p>
    {error&&<p role="alert" className="text-red-300 text-sm">{error}</p>}
    <form onSubmit={save} className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] gap-3 items-end"><label className="text-xs">Project name<input required maxLength={100} className="contact-input" value={name} onChange={e=>setName(e.target.value)}/></label><label className="text-xs">Full folder path<input required placeholder="F:\Projects\My App" className="contact-input" value={directory} onChange={e=>setDirectory(e.target.value)}/></label><button disabled={busy} className="hud-btn p-2 rounded">Register folder</button></form>
    {projects.map(p=><div key={p.id} className="flex flex-wrap justify-between gap-2 border-t border-[#FFC24B]/15 pt-3"><div className="min-w-0"><p className="text-sm text-[#FFC24B]">{p.name}</p><p className="text-xs text-neutral-400 break-all">{p.directory}</p></div><button disabled={busy} className="hud-btn p-2 text-xs" onClick={()=>void remove(p.id)}>Remove registration</button></div>)}
  </section>;
}
