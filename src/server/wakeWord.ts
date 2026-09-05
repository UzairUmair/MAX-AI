import path from "path";
import { ChildProcessWithoutNullStreams, spawn } from "child_process";

export interface WakeWordStatus {
  available: boolean;
  running: boolean;
  detectedAt?: string;
  phrase?: string;
  confidence?: number;
  error?: string;
  paused?: boolean;
}

class WakeWordService {
  private child: ChildProcessWithoutNullStreams | null = null;
  private status: WakeWordStatus = { available: process.platform === "win32", running: false };
  private generation = 0;
  private paused = false;

  public getStatus(): WakeWordStatus {
    return { ...this.status };
  }

  public arm(): WakeWordStatus {
    if (this.paused) return { ...this.getStatus(), running: false, paused: true };
    if (process.platform !== "win32") return { ...this.status, available: false, error: "Windows background listener is unavailable on this OS" };
    if (this.child && !this.child.killed) return this.getStatus();
    const generation = ++this.generation;
    const script = path.join(process.cwd(), "scripts", "windows-wake-listener.ps1");
    const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", script], {
      windowsHide: true,
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.child = child;
    this.status = { ...this.status, available: true, running: true, paused: false, error: undefined };
    let buffer = "";
    child.stdout.on("data", (chunk) => {
      buffer += String(chunk);
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || "";
      for (const line of lines.map((item) => item.trim()).filter(Boolean)) {
        if (line === "READY") this.status = { ...this.status, available: true, running: true, paused: false, error: undefined };
        else if (line.startsWith("WAKE|")) {
          const [, confidence, ...phraseParts] = line.split("|");
          // The continuous listener stays alive after emitting WAKE.  Keep
          // running=true so the polling loop sees a fresh detectedAt without
          // needing to respawn the process.
          this.status = { available: true, running: false, detectedAt: new Date().toISOString(), confidence: Number(confidence) || undefined, phrase: phraseParts.join("|") || "hey max" };
          // Release the Windows microphone at detection time, before React
          // opens the HUD and realtime Scribe asks for the same device.
          child.kill();
        } else if (line.startsWith("ERROR|")) {
          this.status = { ...this.status, available: false, running: false, error: line.slice(6) || "Background microphone listener failed" };
        }
      }
    });
    child.stderr.on("data", (chunk) => {
      const error = String(chunk).trim();
      if (error) this.status = { ...this.status, running: false, error };
    });
    child.once("error", (error) => {
      if (generation !== this.generation) return;
      this.child = null;
      this.status = { ...this.status, available: false, running: false, error: error.message };
    });
    child.once("exit", () => {
      if (generation !== this.generation) return;
      this.child = null;
      this.status = { ...this.status, running: false };
    });
    return this.getStatus();
  }

  public disarm(): WakeWordStatus {
    this.generation += 1;
    if (this.child && !this.child.killed) this.child.kill();
    this.child = null;
    this.status = { ...this.status, running: false, paused: this.paused };
    return this.getStatus();
  }

  public async pauseAndWait(timeoutMs = 1_000): Promise<WakeWordStatus> {
    this.paused = true;
    const child = this.child;
    const status = this.disarm();
    if (!child || child.exitCode !== null) return status;
    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(finish, timeoutMs);
      child.once("exit", finish);
      child.once("error", finish);
    });
    return this.getStatus();
  }

  public resume(): WakeWordStatus {
    this.paused = false;
    return this.arm();
  }
}

export const wakeWordService = new WakeWordService();
