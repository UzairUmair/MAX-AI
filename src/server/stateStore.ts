import fs from "fs";
import path from "path";
import { ActivityLog, AutomationRule, DeviceNode, MemoryItem, ModelEngineConfig, OperatorProfile, SystemTask } from "../types";

export interface PersistentAppState {
  memories: MemoryItem[];
  operator: OperatorProfile;
  config: ModelEngineConfig;
  tasks: SystemTask[];
  devices: DeviceNode[];
  rules: AutomationRule[];
  activityLogs: ActivityLog[];
  updatedAt: string;
}

const DATA_DIR = path.join(process.cwd(), "data");
const STATE_FILE = path.join(DATA_DIR, "state.json");

export class StateStore {
  private state: PersistentAppState | null = null;
  private loadError = false;

  constructor(private readonly file = STATE_FILE) {
    this.load();
  }

  private load(): void {
    try {
      if (fs.existsSync(this.file)) {
        const parsed = JSON.parse(fs.readFileSync(this.file, "utf8"));
        if (!parsed || !Array.isArray(parsed.memories) || parsed.memories.some((m: any) => !m || typeof m.id !== "string" || typeof m.content !== "string") || !parsed.config || typeof parsed.config !== "object" || Array.isArray(parsed.config) || !parsed.operator || typeof parsed.operator !== "object" || Array.isArray(parsed.operator)) throw new Error("INVALID_STATE");
        for (const key of ["tasks", "devices", "rules", "activityLogs"]) {
          if (parsed[key] !== undefined && (!Array.isArray(parsed[key]) || parsed[key].some((item: unknown) => !item || typeof item !== "object"))) throw new Error("INVALID_STATE");
        }
        this.state = parsed;
      }
    } catch {
      console.warn("[StateStore] Could not load durable app state; file preserved. Check storage or recover the backup.");
      this.state = null;
      this.loadError = true;
    }
  }

  private persist(next: PersistentAppState): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tempFile = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(tempFile, JSON.stringify(next, null, 2), { encoding: "utf8", mode: 0o600 });
    if (fs.existsSync(this.file)) fs.copyFileSync(this.file, `${this.file}.bak`);
    fs.renameSync(tempFile, this.file);
  }

  public get(): PersistentAppState | null {
    return this.state ? structuredClone(this.state) : null;
  }

  public isAvailable(): boolean { return !this.loadError; }

  public set(next: Omit<PersistentAppState, "updatedAt"> | PersistentAppState): PersistentAppState {
    if (this.loadError) throw new Error("MEMORY_SERVICE_ERROR: saved state could not be loaded; refusing to overwrite it.");
    const committed = {
      ...next,
      updatedAt: new Date().toISOString(),
    };
    this.persist(committed);
    this.state = committed;
    return this.get()!;
  }

  public clear(): void {
    this.state = null;
    if (fs.existsSync(this.file)) fs.unlinkSync(this.file);
    this.loadError = false;
  }
}

export const stateStore = new StateStore();
