import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { getMaxUserDataDirectory } from "./messaging/appData";
export interface SavedProject { id: string; name: string; directory: string }
export class ProjectRegistry {
  private projects: SavedProject[] = [];
  private available = true;
  constructor(private file = path.join(getMaxUserDataDirectory(), "projects.json")) {
    try { if (fs.existsSync(file)) { const saved = JSON.parse(fs.readFileSync(file,"utf8")); if (!Array.isArray(saved) || saved.some(p => !p.id || typeof p.name !== "string" || !path.isAbsolute(p.directory))) throw new Error(); this.projects = saved; } } catch { this.available = false; }
  }
  list() { if (!this.available) throw new Error("PROJECT_STORAGE_UNAVAILABLE"); return structuredClone(this.projects); }
  private commit(next: SavedProject[]) { this.list(); fs.mkdirSync(path.dirname(this.file),{recursive:true}); const temp=`${this.file}.${process.pid}.tmp`; fs.writeFileSync(temp,JSON.stringify(next),{mode:0o600}); fs.renameSync(temp,this.file); this.projects=next; }
  save(name: string, directory: string) {
    if (typeof name !== "string" || !name.trim() || name.length > 100 || typeof directory !== "string" || !path.isAbsolute(directory)) throw new Error("Use a name and an absolute project folder path.");
    const resolved=fs.realpathSync(directory);
    if (!fs.statSync(resolved).isDirectory() || resolved === path.parse(resolved).root) throw new Error("Choose a project folder, not a drive root.");
    if (this.list().some(p=>p.name.toLowerCase()===name.trim().toLowerCase() || p.directory.toLowerCase()===resolved.toLowerCase())) throw new Error("Project name or folder is already registered.");
    const project={id:crypto.randomUUID(),name:name.trim(),directory:resolved}; this.commit([...this.projects,project]); return project;
  }
  remove(id: string) { this.commit(this.projects.filter(p=>p.id!==id)); }
  resolve(name: string) {
    const matches=this.list().filter(p=>p.name.toLowerCase()===name.trim().toLowerCase());
    if (matches.length!==1) throw new Error("Project not found. Register its exact name and folder in Control Center first.");
    const saved=matches[0]; const resolved=fs.realpathSync(saved.directory);
    if (resolved!==saved.directory || !fs.statSync(resolved).isDirectory()) throw new Error("Project folder changed. Review its registration first.");
    return saved;
  }
}
export function projectCommand(input: string) {
  return input.trim().match(/^open (?:project )?(.+?) (?:in|with) (?:vs\s*code|visual studio code)[.!]?$/i)?.[1]
    || input.trim().match(/^(.+?) (?:project )?(?:ko )?(?:vs\s*code|visual studio code) (?:mein|me) (?:kholo|khol do|open karo)[.!]?$/i)?.[1]?.replace(/\s+(?:project|ko)$/i, "") || null;
}
export const projectRegistry = new ProjectRegistry();
