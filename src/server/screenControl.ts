import fs from "fs";
import path from "path";
import { AsyncLocalStorage } from "node:async_hooks";
import { execFileSync, spawn } from "child_process";
import { GoogleGenAI } from "@google/genai";
import { interpretVoiceCommand, VoiceCommandInterpretation } from "./voiceCommand";
import { GEMINI_DEFAULT_MODEL } from "./providers/geminiModels";
import { projectRegistry, projectCommand } from "./projectRegistry";
import { resolveYouTubeVideo } from "./youtubeMedia";

export type ScreenActionPath = "fast" | "vision" | "safety";

export interface ScreenActionResult {
  matched: boolean;
  ok: boolean;
  reply?: string;
  action?: string;
  path?: ScreenActionPath;
  requiresConfirmation?: boolean;
  confirmationId?: string;
  error?: string;
  screenshotPath?: string;
  dryRun?: boolean;
}

interface VisionPlan {
  action: "click" | "double_click" | "type" | "key_press" | "scroll" | "none";
  x?: number;
  y?: number;
  text?: string;
  key?: string;
  direction?: "up" | "down";
  confidence?: number;
  reason?: string;
}

interface PendingAction {
  scope: string;
  id: string;
  description: string;
  execute: () => Promise<ScreenActionResult>;
  createdAt: number;
}

interface InstalledApp {
  name: string;
  normalizedName: string;
  shortcutPath: string;
}

interface YouTubeMediaContext {
  watchUrl: string;
  title?: string;
  updatedAt: number;
}

/** A confirmation such as "yes, song play karo" refers to the media MAX
 * just opened; it is not a search for a song literally named "yes". */
export function isYouTubeMediaFollowup(query: string): boolean {
  const remainder = normalizeCommand(query)
    .replace(/\b(?:yes|yeah|yep|han|haan|ha|ji|theek|ok|okay|please|song|gaana|gana|music|video|play|chalao|chalaun|karo|kar do|kholo|open)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return remainder.length === 0;
}

const DATA_DIR = path.join(process.cwd(), "data");
const SCREENSHOT_DIR = path.join(DATA_DIR, "screenshots");
const ACTION_LOG_FILE = path.join(DATA_DIR, "screen-actions.jsonl");

function normalizeCommand(input: string): string {
  return (input || "")
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/(.)\1{2,}/g, "$1$1")
    .replace(/\s+/g, " ")
    .trim();
}

function phraseMatches(input: string, variants: string[]): boolean {
  return variants.some((variant) => input.includes(normalizeCommand(variant)));
}

export function canExecuteDirectScreenAction(input: string): boolean {
  const normalized = normalizeCommand(input);
  if (!normalized) return false;
  const isNegated = /\b(?:don\s*t|do not|never|mat|nahi|nahin)\b|مت\s+|نہیں/u.test(normalized);
  const isInformationalQuestion = /\b(?:how|why|what|when|where)\s+(?:do|does|did|can|could|would|to|is|are|i)\b|\b(?:kaise|kyun|kab|kahan)\b|کیسے|کیوں|کب|کہاں/u.test(normalized);
  const words = normalized.split(/\s+/).filter(Boolean);
  // Real screen commands (e.g. "open chrome", "YouTube pe latest video chalao") are up to 10-12 words.
  // Longer conversational sentences (>12 words) must not be treated as screen commands.
  if (words.length > 12) return false;
  return !isNegated && !isInformationalQuestion;
}

function textSimilarity(left: string, right: string): number {
  if (left === right) return 1;
  const row = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i++) {
    let diagonal = row[0];
    row[0] = i;
    for (let j = 1; j <= right.length; j++) {
      const previous = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, diagonal + (left[i - 1] === right[j - 1] ? 0 : 1));
      diagonal = previous;
    }
  }
  return 1 - row[right.length] / Math.max(left.length, right.length, 1);
}

function normalizeAppName(input: string): string {
  const aliases: Array<[RegExp, string]> = [
    [/\b(?:v\s*s|vs)\s*(?:code|coat|cold|cord|court)\b|\bvscode\b/g, "visual studio code"],
    [/(?:وی|پی)\s*(?:ایس|اس)(?:\s*(?:ایس|اس))?\s*(?:کوڈ|کوٹ)|ویس\s*(?:کوڈ|کوٹ)|ویژول\s*اسٹوڈیو\s*(?:کوڈ|کوٹ)/g, "visual studio code"],
    [/گوگل\s*کروم|کروم/g, "google chrome"],
    [/واٹس\s*ایپ/g, "whatsapp"],
    [/سپوٹیفائی/g, "spotify"],
    [/نوٹ\s*پیڈ/g, "notepad"],
    [/کیلکولیٹر/g, "calculator"],
    [/پاور\s*پوائنٹ/g, "powerpoint"],
    [/مائیکروسافٹ\s*ورڈ|ورڈ/g, "word"],
    [/مائیکروسافٹ\s*ایکسل|ایکسل/g, "excel"],
    [/پینٹ/g, "paint"],
  ];
  return aliases.reduce((value, [pattern, replacement]) => value.replace(pattern, replacement), normalizeCommand(input))
    .replace(/\b(app|application|desktop)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function runProcess(file: string, args: string[], env?: NodeJS.ProcessEnv, detached = false): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(file, args, {
      windowsHide: true,
      detached,
      stdio: detached ? "ignore" : "pipe",
      env: env || process.env,
    });
    child.once("error", reject);
    if (detached) {
      child.unref();
      resolve();
      return;
    }
    let stderr = "";
    child.stderr?.on("data", (chunk) => { stderr += String(chunk); });
    child.once("exit", (code) => code === 0 ? resolve() : reject(new Error(stderr.trim() || `${file} exited with code ${code}`)));
  });
}

function firstExisting(candidates: string[]): string | undefined {
  return candidates.find((candidate) => candidate && fs.existsSync(candidate));
}

class ScreenControlService {
  private readonly actionScope = new AsyncLocalStorage<string>();
  private pending = new Map<string, PendingAction>();
  private stoppedGeneration = 0;
  private executableCache = new Map<string, string>();
  private installedApps: InstalledApp[] = [];
  private commandRequests = new Map<string, { createdAt: number; result: Promise<ScreenActionResult> }>();
  private currentYouTubeMedia?: YouTubeMediaContext;

  private pruneTransientState(now = Date.now()): void {
    for (const [id, item] of this.pending) {
      if (now - item.createdAt > 5 * 60_000) this.pending.delete(id);
    }
    for (const [id, entry] of this.commandRequests) {
      if (now - entry.createdAt > 120_000) this.commandRequests.delete(id);
    }
    if (this.currentYouTubeMedia && now - this.currentYouTubeMedia.updatedAt > 30 * 60_000) this.currentYouTubeMedia = undefined;
    while (this.pending.size >= 100) this.pending.delete(this.pending.keys().next().value!);
    while (this.commandRequests.size >= 512) this.commandRequests.delete(this.commandRequests.keys().next().value!);
  }

  constructor() {
    this.refreshInstalledApps();
  }

  public refreshInstalledApps(): number {
    const roots = [
      path.join(process.env.ProgramData || "C:\\ProgramData", "Microsoft", "Windows", "Start Menu", "Programs"),
      path.join(process.env.APPDATA || "", "Microsoft", "Windows", "Start Menu", "Programs"),
      path.join(process.env.PUBLIC || "C:\\Users\\Public", "Desktop"),
      path.join(process.env.USERPROFILE || "", "Desktop"),
    ].filter(Boolean);
    const discovered: InstalledApp[] = [];
    const visit = (directory: string, depth = 0) => {
      if (depth > 8 || !fs.existsSync(directory)) return;
      try {
        for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
          const itemPath = path.join(directory, entry.name);
          if (entry.isDirectory()) visit(itemPath, depth + 1);
          else if (/\.(lnk|appref-ms)$/i.test(entry.name)) {
            const name = entry.name.replace(/\.(lnk|appref-ms)$/i, "").trim();
            if (name && !/uninstall|remove|help|documentation|readme/i.test(name)) discovered.push({ name, normalizedName: normalizeAppName(name), shortcutPath: itemPath });
          }
        }
      } catch {
        // Ignore inaccessible Start Menu folders.
      }
    };
    roots.forEach((root) => visit(root));
    const unique = new Map(discovered.map((app) => [`${app.normalizedName}|${app.shortcutPath.toLowerCase()}`, app]));
    this.installedApps = [...unique.values()];
    return this.installedApps.length;
  }

  private findInstalledApp(requestedName: string): { app?: InstalledApp; confidence: number; ambiguous?: boolean } {
    const query = normalizeAppName(requestedName);
    if (!query || /^(app|application|koi bhi|any)$/.test(query)) return { confidence: 0 };
    const ranked = this.installedApps
      .map((app) => {
        const exact = app.normalizedName === query ? 1 : 0;
        const containment = app.normalizedName.includes(query) || query.includes(app.normalizedName) ? 0.92 : 0;
        const tokens = query.split(" ").filter(Boolean);
        const tokenCoverage = tokens.length ? tokens.filter((token) => app.normalizedName.includes(token)).length / tokens.length : 0;
        const similarity = textSimilarity(query, app.normalizedName);
        return { app, score: Math.max(exact, containment, similarity, tokenCoverage * 0.88) };
      })
      .sort((left, right) => right.score - left.score);
    const best = ranked[0];
    const second = ranked[1];
    if (!best || best.score < 0.68) return { confidence: best?.score || 0 };
    if (second && best.score < 0.92 && best.score - second.score < 0.05 && best.app.normalizedName !== second.app.normalizedName) return { confidence: best.score, ambiguous: true };
    return { app: best.app, confidence: best.score };
  }

  private extractGenericAppRequest(normalized: string): string | undefined {
    const words = normalized.split(/\s+/).filter(Boolean);
    if (words.length > 4) return undefined;
    const patterns = [
      /^(?:please\s+)?(?:open|launch|start)\s+(.+)$/,
      /^(.+?)\s+(?:khol\s*do|kholo|kholna|chalao|chala do|open karo)$/,
      /^(?:اوپن|کھولو|چلاؤ|چلاو)\s+(.+)$/u,
      /^(.+?)\s+(?:کھولو|کھول\s*دو|چلاؤ|چلاو|اوپن\s*کرو)$/u,
      /^(?:میکس\s+|یار\s+|براہ\s*مہربانی\s+|پلیز\s+|ذرا\s+)*(.+?)(?:\s+کو|\s+کی\s+(?:ایپ|ونڈو))?\s+(?:اوپن|کھول|کھولو|کھول\s*دو|چلا|چلاؤ|شروع)(?:\s+کرو|\s+کر\s*دو|\s+کردو)?$/u,
      /^(?:اوپن|کھولو|کھول|چلاؤ|چلاو|شروع)\s+(?:کرو\s+|کر\s*دو\s+)?(.+)$/u,
    ];
    for (const pattern of patterns) {
      const match = normalized.match(pattern);
      if (match?.[1]) {
        const candidate = match[1].trim();
        if (candidate.length <= 25 && candidate.split(/\s+/).length <= 3) return candidate;
      }
    }
    return undefined;
  }

  private resolveExecutable(action: string, candidates: string[]): string | undefined {
    const cached = this.executableCache.get(action);
    if (cached && fs.existsSync(cached)) return cached;
    const direct = firstExisting(candidates);
    if (direct) {
      this.executableCache.set(action, direct);
      return direct;
    }
    const commandName = action === "open_vscode" ? "code" : action === "open_chrome" ? "chrome" : action === "open_spotify" ? "spotify" : undefined;
    if (!commandName) return undefined;
    try {
      const resolved = execFileSync("where.exe", [commandName], { encoding: "utf8", windowsHide: true })
        .split(/\r?\n/)
        .map((item) => item.trim())
        .filter(Boolean)
        .flatMap((item) => action === "open_vscode" && /[\\/]bin[\\/]code(?:\.cmd)?$/i.test(item)
          ? [path.resolve(path.dirname(item), "..", "Code.exe"), item]
          : [item])
        .find((item) => fs.existsSync(item) && !/\.cmd$/i.test(item));
      if (resolved) this.executableCache.set(action, resolved);
      return resolved;
    } catch {
      return undefined;
    }
  }

  private log(entry: Record<string, unknown>): void {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.appendFileSync(ACTION_LOG_FILE, `${JSON.stringify({ timestamp: new Date().toISOString(), ...entry })}\n`, "utf8");
  }

  private debugVoiceCommand(parsed: VoiceCommandInterpretation, result?: ScreenActionResult, startedAt = Date.now()): void {
    if (process.env.MAX_DEBUG !== "true") return;
    console.info("[MAX Voice Command]", {
      rawTranscript: parsed.rawTranscript,
      normalizedTranscript: parsed.normalizedTranscript,
      detectedLanguage: /\b(?:kholo|karo|chalao|kam|barhao|pe)\b/i.test(parsed.normalizedTranscript) ? "roman-urdu/mixed" : "english",
      detectedIntent: parsed.intent,
      extractedEntity: parsed.extractedEntity,
      matchedEntity: parsed.matchedEntity?.label,
      confidence: parsed.confidence,
      executionResult: result ? { ok: result.ok, action: result.action, path: result.path } : undefined,
      totalLatencyMs: Date.now() - startedAt,
    });
  }

  public getRecentActions(limit = 50): any[] {
    try {
      if (!fs.existsSync(ACTION_LOG_FILE)) return [];
      return fs.readFileSync(ACTION_LOG_FILE, "utf8").trim().split(/\r?\n/).filter(Boolean).slice(-limit).reverse().map((line) => JSON.parse(line));
    } catch {
      return [];
    }
  }

  public getStatus() {
    return {
      platform: process.platform,
      supported: process.platform === "win32",
      fastPathReady: process.platform === "win32",
      visionReady: process.platform === "win32",
      pendingConfirmations: this.pending.size,
      emergencyStopGeneration: this.stoppedGeneration,
      installedAppsIndexed: this.installedApps.length,
    };
  }

  public emergencyStop(): ScreenActionResult {
    this.stoppedGeneration += 1;
    this.pending.clear();
    this.log({ action: "emergency_stop", path: "safety", ok: true });
    return { matched: true, ok: true, action: "emergency_stop", path: "safety", reply: "Emergency stop active — tamam pending screen actions rok di gayi hain." };
  }

  private createConfirmation(description: string, execute: () => Promise<ScreenActionResult>): ScreenActionResult {
    this.pruneTransientState();
    const id = `confirm-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    this.pending.set(id, { id, description, execute, createdAt: Date.now(), scope: this.actionScope.getStore() || "local" });
    this.log({ action: description, path: "safety", ok: false, confirmationId: id, status: "awaiting_confirmation" });
    return {
      matched: true,
      ok: false,
      action: description,
      path: "safety",
      requiresConfirmation: true,
      confirmationId: id,
      reply: `${description} se unsaved kaam ya external data affect ho sakta hai. Confirm karun?`,
    };
  }

  public async confirm(id: string): Promise<ScreenActionResult> {
    const pending = this.pending.get(id);
    if (pending && pending.scope !== (this.actionScope.getStore() || "local")) {
      return { matched: true, ok: false, path: "safety", error: "Confirmation belongs to another conversation" };
    }
    if (!pending || Date.now() - pending.createdAt > 5 * 60_000) {
      this.pending.delete(id);
      return { matched: true, ok: false, path: "safety", error: "Confirmation expired", reply: "Confirmation expire ho gayi — command dobara bolo." };
    }
    this.pending.delete(id);
    return pending.execute();
  }

  private async openTarget(target: string, action: string, reply: string, dryRun: boolean): Promise<ScreenActionResult> {
    if (!dryRun) await runProcess("explorer.exe", [target], process.env, true);
    this.log({ action, target, path: "fast", ok: true, dryRun });
    return { matched: true, ok: true, action, path: "fast", reply, dryRun };
  }

  private async playYouTubeVideo(target: string, title: string | undefined, dryRun: boolean, action = "play_youtube_video"): Promise<ScreenActionResult> {
    const chrome = this.resolveExecutable("play_youtube_video", [
      path.join(process.env.ProgramFiles || "", "Google", "Chrome", "Application", "chrome.exe"),
      path.join(process.env["ProgramFiles(x86)"] || "", "Google", "Chrome", "Application", "chrome.exe"),
      path.join(process.env.LOCALAPPDATA || "", "Google", "Chrome", "Application", "chrome.exe"),
    ]);
    if (!dryRun) {
      // Launch the real Chrome executable with the direct watch URL. This is
      // more reliable than handing a URL to Explorer, which can route through
      // another browser or preserve a tab without applying the autoplay flag.
      if (chrome) await runProcess(chrome, ["--new-tab", "--autoplay-policy=no-user-gesture-required", target], process.env, true);
      else await runProcess("explorer.exe", [target], process.env, true);
    }
    this.log({ action, target, browser: chrome ? "chrome" : "default", path: "fast", ok: true, dryRun });
    const label = title ? ` “${title}”` : "";
    return { matched: true, ok: true, action, path: "fast", dryRun,
      reply: `YouTube video${label} Chrome mein play karne ke liye khol di hai.` };
  }

  private async launchExecutable(candidates: string[], fallbackUrl: string | undefined, action: string, reply: string, dryRun: boolean): Promise<ScreenActionResult> {
    const executable = this.resolveExecutable(action, candidates);
    if (!dryRun) {
      if (executable) await runProcess(executable, [], process.env, true);
      else if (fallbackUrl) await runProcess("explorer.exe", [fallbackUrl], process.env, true);
      else throw new Error(`${action} is not installed or could not be found`);
    }
    this.log({ action, resolved: executable ? "installed_app" : fallbackUrl ? "web_fallback" : "not_found", path: "fast", ok: Boolean(executable || fallbackUrl), dryRun });
    return executable || fallbackUrl
      ? { matched: true, ok: true, action, path: "fast", reply, dryRun }
      : { matched: true, ok: false, action, path: "fast", error: `${action} not found`, reply: `${action} is computer par nahi mila.` };
  }

  private async captureScreenshot(): Promise<{ filePath: string; width: number; height: number }> {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    const filePath = path.join(SCREENSHOT_DIR, `max-screen-${new Date().toISOString().replace(/[:.]/g, "-")}.jpg`);
    const script = [
      "Add-Type -AssemblyName System.Windows.Forms",
      "Add-Type -AssemblyName System.Drawing",
      "$bounds=[System.Windows.Forms.SystemInformation]::VirtualScreen",
      "$full=New-Object System.Drawing.Bitmap($bounds.Width,$bounds.Height)",
      "$graphics=[System.Drawing.Graphics]::FromImage($full)",
      "$graphics.CopyFromScreen($bounds.Left,$bounds.Top,0,0,$full.Size)",
      "$small=New-Object System.Drawing.Bitmap(1280,720)",
      "$scaled=[System.Drawing.Graphics]::FromImage($small)",
      "$scaled.DrawImage($full,0,0,1280,720)",
      "$small.Save($env:MAX_SCREENSHOT_PATH,[System.Drawing.Imaging.ImageFormat]::Jpeg)",
      "$scaled.Dispose();$graphics.Dispose();$small.Dispose();$full.Dispose()",
      "Write-Output ($bounds.Width.ToString() + ',' + $bounds.Height.ToString())",
    ].join(";");
    let dimensions = "";
    await new Promise<void>((resolve, reject) => {
      const child = spawn("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], {
        windowsHide: true,
        env: { ...process.env, MAX_SCREENSHOT_PATH: filePath },
      });
      let stderr = "";
      child.stdout.on("data", (chunk) => { dimensions += String(chunk); });
      child.stderr.on("data", (chunk) => { stderr += String(chunk); });
      child.once("error", reject);
      child.once("exit", (code) => code === 0 ? resolve() : reject(new Error(stderr.trim() || `Screenshot capture failed (${code})`)));
    });
    const [width, height] = dimensions.trim().split(",").map(Number);
    return { filePath, width: width || 1280, height: height || 720 };
  }

  private async executeVisionPlan(plan: VisionPlan, dimensions: { width: number; height: number }, expectedGeneration: number): Promise<ScreenActionResult> {
    if (expectedGeneration !== this.stoppedGeneration) throw new Error("Automation stopped");
    const x = Math.max(0, Math.min(dimensions.width - 1, Math.round((Number(plan.x) || 0) * dimensions.width / 1280)));
    const y = Math.max(0, Math.min(dimensions.height - 1, Math.round((Number(plan.y) || 0) * dimensions.height / 720)));
    let script = "";
    const env = { ...process.env };
    if (plan.action === "click" || plan.action === "double_click") {
      env.MAX_CLICK_X = String(x);
      env.MAX_CLICK_Y = String(y);
      env.MAX_CLICK_COUNT = plan.action === "double_click" ? "2" : "1";
      script = "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class MaxMouse { [DllImport(\"user32.dll\")] public static extern bool SetCursorPos(int X,int Y); [DllImport(\"user32.dll\")] public static extern void mouse_event(uint f,uint dx,uint dy,uint data,UIntPtr extra); }';[MaxMouse]::SetCursorPos([int]$env:MAX_CLICK_X,[int]$env:MAX_CLICK_Y)|Out-Null;1..([int]$env:MAX_CLICK_COUNT)|ForEach-Object{[MaxMouse]::mouse_event(2,0,0,0,[UIntPtr]::Zero);[MaxMouse]::mouse_event(4,0,0,0,[UIntPtr]::Zero);Start-Sleep -Milliseconds 100}";
    } else if (plan.action === "key_press") {
      const allowed: Record<string, string> = { escape: "{ESC}", enter: "{ENTER}", tab: "{TAB}", up: "{UP}", down: "{DOWN}", left: "{LEFT}", right: "{RIGHT}" };
      const key = allowed[String(plan.key || "").toLowerCase()];
      if (!key) throw new Error("Vision requested a disallowed key");
      env.MAX_SEND_KEY = key;
      script = "Add-Type -AssemblyName System.Windows.Forms;[System.Windows.Forms.SendKeys]::SendWait($env:MAX_SEND_KEY)";
    } else if (plan.action === "scroll") {
      env.MAX_WHEEL_DELTA = plan.direction === "up" ? "720" : "-720";
      script = "Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public class MaxWheel { [DllImport(\"user32.dll\")] public static extern void mouse_event(uint f,uint dx,uint dy,int data,UIntPtr extra); }';[MaxWheel]::mouse_event(2048,0,0,[int]$env:MAX_WHEEL_DELTA,[UIntPtr]::Zero)";
    } else if (plan.action === "type") {
      env.MAX_TYPE_TEXT = String(plan.text || "").slice(0, 2000);
      script = "Add-Type -AssemblyName System.Windows.Forms;$old=Get-Clipboard -Raw -ErrorAction SilentlyContinue;Set-Clipboard -Value $env:MAX_TYPE_TEXT;[System.Windows.Forms.SendKeys]::SendWait('^v');Start-Sleep -Milliseconds 150;if($null-ne $old){Set-Clipboard -Value $old}";
    } else {
      return { matched: true, ok: false, path: "vision", action: "none", error: plan.reason || "No safe screen action found", reply: "Screen par safe target nahi mila." };
    }
    await runProcess("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script], env);
    this.log({ action: plan.action, path: "vision", ok: true, confidence: plan.confidence, x, y });
    return { matched: true, ok: true, action: plan.action, path: "vision", reply: "Screen action complete ho gaya." };
  }

  private async runVision(command: string, apiKey: string | undefined, dryRun: boolean): Promise<ScreenActionResult> {
    if (!apiKey) return { matched: true, ok: false, path: "vision", error: "Gemini key required", reply: "Screen dekhne ke liye Gemini vision key configure karo." };
    if (dryRun) return { matched: true, ok: true, path: "vision", action: "vision_plan", reply: "Vision fallback route matched.", dryRun: true };
    const generation = this.stoppedGeneration;
    const capture = await this.captureScreenshot();
    if (generation !== this.stoppedGeneration) throw new Error("Automation stopped");
    const imageBase64 = fs.readFileSync(capture.filePath).toString("base64");
    const ai = new GoogleGenAI({ apiKey, httpOptions: { timeout: 20_000 } });
    const response = await ai.models.generateContent({
      model: GEMINI_DEFAULT_MODEL,
      contents: [{ parts: [
        { inlineData: { mimeType: "image/jpeg", data: imageBase64 } },
        { text: `User screen instruction: ${command}\nReturn JSON only with action (click|double_click|type|key_press|scroll|none), x and y in the 1280x720 image when applicable, text/key/direction when applicable, confidence 0-1, and reason. Choose only one bounded UI action. Never propose shell commands, deletion, purchases, sending messages, passwords, or security changes.` },
      ] }],
      config: { responseMimeType: "application/json" },
    });
    const plan = JSON.parse(String(response.text || "{}").replace(/^```json\s*|\s*```$/g, "")) as VisionPlan;
    const risky = plan.action === "type" || /(delete|remove|send|email|message|buy|purchase|pay|password|security|settings|band karo|bhejo|kharid)/i.test(command);
    const execute = () => this.executeVisionPlan(plan, capture, generation);
    if (risky) return this.createConfirmation(`Vision action: ${plan.action}`, execute);
    return execute();
  }

  private async routeResolvedVoiceCommand(parsed: VoiceCommandInterpretation, dryRun: boolean): Promise<ScreenActionResult | null> {
    const entity = parsed.matchedEntity;
    if (parsed.intent === "UNKNOWN") return null;
    if (parsed.intent === "VOLUME") {
      if (!parsed.direction) return { matched: true, ok: false, action: "adjust_volume", path: "fast", reply: "Volume kam karun ya barhaun?" };
      if (!dryRun) {
        const keyCode = parsed.direction === "down" ? 174 : 175;
        const script = `Add-Type -AssemblyName System.Windows.Forms;1..2|ForEach-Object{[System.Windows.Forms.SendKeys]::SendWait([char]${keyCode});Start-Sleep -Milliseconds 80}`;
        await runProcess("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", script]);
      }
      const result = { matched: true, ok: true, action: `volume_${parsed.direction}`, path: "fast" as const, reply: parsed.direction === "down" ? "Volume thora kam kar diya." : "Volume thora barha diya.", dryRun };
      this.log({ action: result.action, path: "fast", ok: true, confidence: parsed.confidence, dryRun });
      return result;
    }
    if (!entity || parsed.confidence < 0.85) return null;

    if (parsed.intent === "SEARCH") {
      const query = String(parsed.query || "").trim();
      if (!query) return { matched: true, ok: false, action: "search", path: "fast", reply: `${entity.label} par kya search karun?` };
      if (entity.id === "youtube" && !dryRun) {
        this.pruneTransientState();
        if (this.currentYouTubeMedia && isYouTubeMediaFollowup(query)) {
          return this.playYouTubeVideo(this.currentYouTubeMedia.watchUrl, this.currentYouTubeMedia.title, false, "resume_youtube_media");
        }
        const resolved = await resolveYouTubeVideo(query);
        if (resolved) {
          this.currentYouTubeMedia = { watchUrl: resolved.watchUrl, title: resolved.title, updatedAt: Date.now() };
          return this.playYouTubeVideo(resolved.watchUrl, resolved.title, false);
        }
      }
      const target = entity.id === "youtube"
        ? `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`
        : `https://www.google.com/search?q=${encodeURIComponent(query)}`;
      return this.openTarget(target, `search_${entity.id}`, `${entity.label} par “${query}” search kar diya!`, dryRun);
    }

    if (parsed.intent === "CLOSE_APP") {
      if (entity.id === "command-center") return { matched: true, ok: false, path: "safety", reply: "Command Center ko MAX ki local app se close karo. Main kisi aur focused window ko band nahi karunga." };
      if (entity.id === "chrome") {
        return this.createConfirmation(`${entity.label} band karna`, async () => {
          if (!dryRun) await runProcess("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Add-Type -AssemblyName System.Windows.Forms;[System.Windows.Forms.SendKeys]::SendWait('%{F4}')"]);
          return { matched: true, ok: true, action: `close_${entity.id}`, path: "fast", reply: `${entity.label} band kar diya.`, dryRun };
        });
      }
      return { matched: true, ok: false, action: `close_${entity.id}`, path: "safety", reply: `${entity.label} safely close karne ke liye confirmation chahiye.` };
    }

    if (entity.id === "youtube") return this.openTarget("https://www.youtube.com", "open_youtube", "YouTube khol diya!", dryRun);
    if (entity.id === "google") return this.openTarget("https://www.google.com", "open_google", "Google khol diya!", dryRun);
    if (entity.id === "whatsapp") return this.launchExecutable([
      path.join(process.env.LOCALAPPDATA || "", "WhatsApp", "WhatsApp.exe"),
      path.join(process.env.LOCALAPPDATA || "", "Packages", "5319275A.WhatsAppDesktop_cv1g1gvanyjgm", "LocalCache", "Roaming", "WhatsApp", "WhatsApp.exe"),
    ], "https://web.whatsapp.com", "open_whatsapp", "WhatsApp khol diya!", dryRun);
    if (entity.id === "spotify") return this.launchExecutable([
      path.join(process.env.APPDATA || "", "Spotify", "Spotify.exe"),
    ], "https://open.spotify.com", "open_spotify", "Spotify chala diya!", dryRun);
    if (entity.id === "vscode") return this.launchExecutable([
      path.join(process.env.LOCALAPPDATA || "", "Programs", "Microsoft VS Code", "Code.exe"),
      path.join(process.env.ProgramFiles || "", "Microsoft VS Code", "Code.exe"),
    ], undefined, "open_vscode", "VS Code chalu ho gaya!", dryRun);
    if (entity.id === "chrome") return this.launchExecutable([
      path.join(process.env.ProgramFiles || "", "Google", "Chrome", "Application", "chrome.exe"),
      path.join(process.env["ProgramFiles(x86)"] || "", "Google", "Chrome", "Application", "chrome.exe"),
      path.join(process.env.LOCALAPPDATA || "", "Google", "Chrome", "Application", "chrome.exe"),
    ], "https://www.google.com", "open_chrome", "Chrome khol diya!", dryRun);
    if (entity.id === "settings") return this.openTarget("ms-settings:", "open_settings", "Windows Settings khol di!", dryRun);
    if (entity.id === "downloads") return this.openTarget(path.join(process.env.USERPROFILE || "", "Downloads"), "open_downloads", "Downloads folder khol diya!", dryRun);
    if (entity.id === "calculator") return this.launchExecutable([
      path.join(process.env.WINDIR || "C:\\Windows", "System32", "calc.exe"),
    ], undefined, "open_calculator", "Calculator khol diya!", dryRun);
    return null;
  }

  public route(command: string, options: { apiKey?: string; dryRun?: boolean; requestId?: string; scope?: string } = {}): Promise<ScreenActionResult> {
    const scope = options.scope || "local";
    const execute = () => this.actionScope.run(scope, () => this.routeInternal(command, options));
    const requestId = options.requestId ? `${scope}:${options.requestId.trim()}` : "";
    if (!requestId) return execute();
    const now = Date.now();
    this.pruneTransientState(now);
    const existing = this.commandRequests.get(requestId);
    if (existing) return existing.result;
    const result = execute();
    this.commandRequests.set(requestId, { createdAt: now, result });
    return result;
  }

  private async routeInternal(command: string, options: { apiKey?: string; dryRun?: boolean } = {}): Promise<ScreenActionResult> {
    const startedAt = Date.now();
    const normalized = normalizeCommand(command);
    const dryRun = Boolean(options.dryRun);
    if (!normalized) return { matched: false, ok: false };
    const canExecuteDirectAction = canExecuteDirectScreenAction(normalized);
    const projectName = projectCommand(command);
    if (projectName) {
      try {
        const project = projectRegistry.resolve(projectName);
        const executable = this.resolveExecutable("open_vscode", [path.join(process.env.LOCALAPPDATA || "", "Programs", "Microsoft VS Code", "Code.exe"), path.join(process.env.ProgramFiles || "", "Microsoft VS Code", "Code.exe")]);
        if (!executable) return { matched: true, ok: false, path: "fast", reply: "VS Code executable nahi mila. Pehle VS Code install karo." };
        if (!dryRun) await runProcess(executable, ["--reuse-window", project.directory], process.env, true);
        this.log({ action: "open_project", projectId: project.id, path: "fast", ok: true, dryRun });
        return { matched: true, ok: true, action: "open_project", path: "fast", dryRun, reply: dryRun ? `${project.name} project launch ready.` : `${project.name} folder ke liye VS Code launch request bhej di.` };
      } catch { return { matched: true, ok: false, path: "fast", reply: "Exact project name ya folder nahi mila. Control Center mein project register karo; main poori drive scan nahi karunga." }; }
    }
    const scopedPending = [...this.pending.values()].filter((item) => item.scope === (this.actionScope.getStore() || "local"));
    if (scopedPending.length > 0 && phraseMatches(normalized, ["yes", "confirm", "haan", "han", "kar do", "theek hai kar do", "ہاں", "کر دو"])) {
      const latest = scopedPending.sort((left, right) => right.createdAt - left.createdAt)[0];
      return this.confirm(latest.id);
    }
    if (scopedPending.length > 0 && phraseMatches(normalized, ["no", "cancel", "nahi", "rehne do", "mat karo", "نہیں", "رہنے دو"])) {
      for (const item of scopedPending) this.pending.delete(item.id);
      this.log({ action: "cancel_pending", path: "safety", ok: true });
      return { matched: true, ok: true, action: "cancel_pending", path: "safety", reply: "Theek hai, action cancel kar diya." };
    }
    if (phraseMatches(normalized, ["emergency stop", "automation stop", "sab rok do", "screen control band karo", "ایمرجنسی سٹاپ", "سب روک دو"])) return this.emergencyStop();
    if (canExecuteDirectAction) {
      const parsedVoiceCommand = interpretVoiceCommand(command);
      const resolvedVoiceCommand = await this.routeResolvedVoiceCommand(parsedVoiceCommand, dryRun);
      this.debugVoiceCommand(parsedVoiceCommand, resolvedVoiceCommand || undefined, startedAt);
      if (resolvedVoiceCommand) return resolvedVoiceCommand;
    }
    if (canExecuteDirectAction && phraseMatches(normalized, ["open youtube", "youtube khol do", "youtube kholo", "youtube chalao", "یوٹیوب کھولو"])) return this.openTarget("https://www.youtube.com", "open_youtube", "YouTube khol diya!", dryRun);
    if (canExecuteDirectAction && phraseMatches(normalized, ["open whatsapp", "whatsapp khol do", "whatsapp kholo", "واٹس ایپ کھولو"])) return this.launchExecutable([
      path.join(process.env.LOCALAPPDATA || "", "WhatsApp", "WhatsApp.exe"),
      path.join(process.env.LOCALAPPDATA || "", "Packages", "5319275A.WhatsAppDesktop_cv1g1gvanyjgm", "LocalCache", "Roaming", "WhatsApp", "WhatsApp.exe"),
    ], "https://web.whatsapp.com", "open_whatsapp", "WhatsApp khol diya!", dryRun);
    if (canExecuteDirectAction && phraseMatches(normalized, ["open spotify", "spotify chalao", "spotify khol do", "spotify kholo", "سپوٹیفائی کھولو"])) return this.launchExecutable([
      path.join(process.env.APPDATA || "", "Spotify", "Spotify.exe"),
    ], "https://open.spotify.com", "open_spotify", "Spotify chala diya!", dryRun);
    const mentionsVsCode = /\b(?:(?:v\s*s|vs)\s*(?:code|coat|cold|cord|court)|vscode|visual\s+studio(?:\s+code)?)\b/i.test(normalized)
      || /(?:وی|پی)\s*(?:ایس|اس)(?:\s*(?:ایس|اس))?\s*(?:کوڈ|کوٹ)|ویس\s*(?:کوڈ|کوٹ)|ویژول\s*اسٹوڈیو(?:\s*(?:کوڈ|کوٹ))?/u.test(normalized);
    const hasOpenIntent = /\b(?:open|launch|start|run|khol|kholo|chala|chalao)\b/i.test(normalized)
      || /اوپن|کھول|چلا|چلاؤ|شروع|لگا/u.test(normalized);
    if (canExecuteDirectAction && ((mentionsVsCode && hasOpenIntent) || phraseMatches(normalized, ["open vs code", "open visual studio code", "vs code khol do", "code chalao", "visual studio code kholo", "وی ایس کوڈ کھولو", "وی ایس کوڈ کو کھولو", "وی ایس کوڈ اوپن کرو", "وی ایس کوڈ کو اوپن کرو", "اوپن وی ایس کوڈ", "ویژول اسٹوڈیو کوڈ کھولو", "اوپن ویژول اسٹوڈیو کوڈ"]))) return this.launchExecutable([
      path.join(process.env.LOCALAPPDATA || "", "Programs", "Microsoft VS Code", "Code.exe"),
      path.join(process.env.ProgramFiles || "", "Microsoft VS Code", "Code.exe"),
    ], undefined, "open_vscode", "VS Code chalu ho gaya!", dryRun);
    if (canExecuteDirectAction && phraseMatches(normalized, ["open chrome", "chrome khol do", "chrome kholo", "کروم کھولو"])) return this.launchExecutable([
      path.join(process.env.ProgramFiles || "", "Google", "Chrome", "Application", "chrome.exe"),
      path.join(process.env["ProgramFiles(x86)"] || "", "Google", "Chrome", "Application", "chrome.exe"),
      path.join(process.env.LOCALAPPDATA || "", "Google", "Chrome", "Application", "chrome.exe"),
    ], "https://www.google.com", "open_chrome", "Chrome khol diya!", dryRun);
    if (canExecuteDirectAction && phraseMatches(normalized, ["open file explorer", "file explorer khol do", "explorer kholo", "فائل ایکسپلورر کھولو"])) {
      if (!dryRun) await runProcess("explorer.exe", [], process.env, true);
      this.log({ action: "open_file_explorer", path: "fast", ok: true, dryRun });
      return { matched: true, ok: true, action: "open_file_explorer", path: "fast", reply: "File Explorer khol diya!", dryRun };
    }
    if (canExecuteDirectAction && phraseMatches(normalized, ["take a screenshot", "screenshot lo", "screen shot lo", "screenshot le lo", "سکرین شاٹ لو"])) {
      if (dryRun) return { matched: true, ok: true, action: "take_screenshot", path: "fast", reply: "Screenshot command ready.", dryRun: true };
      const shot = await this.captureScreenshot();
      this.log({ action: "take_screenshot", path: "fast", ok: true, filePath: shot.filePath });
      return { matched: true, ok: true, action: "take_screenshot", path: "fast", reply: "Screenshot save kar diya!", screenshotPath: shot.filePath };
    }
    if (canExecuteDirectAction && phraseMatches(normalized, ["close browser", "browser band karo", "chrome band karo", "براؤزر بند کرو"])) {
      return this.createConfirmation("Active browser close karna", async () => {
        if (!dryRun) await runProcess("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Add-Type -AssemblyName System.Windows.Forms;[System.Windows.Forms.SendKeys]::SendWait('%{F4}')"]);
        this.log({ action: "close_active_browser", path: "fast", ok: true, dryRun });
        return { matched: true, ok: true, action: "close_active_browser", path: "fast", reply: "Active browser band kar diya.", dryRun };
      });
    }
    const genericAppName = canExecuteDirectAction ? this.extractGenericAppRequest(normalized) : undefined;
    if (genericAppName) {
      const match = this.findInstalledApp(genericAppName);
      if (match.app) {
        if (!dryRun) await runProcess("explorer.exe", [match.app.shortcutPath], process.env, true);
        this.log({ action: "open_installed_app", appName: match.app.name, path: "fast", ok: true, confidence: match.confidence, dryRun });
        return { matched: true, ok: true, action: "open_installed_app", path: "fast", reply: `${match.app.name} khol diya!`, dryRun };
      }
    }
    if (canExecuteDirectAction && /\b(?:delete|remove|erase|format|send|email|message|purchase|buy|pay|bhejo|kharido)\b|حذف|ڈیلیٹ|بھیجو|خریدو/u.test(normalized)) {
      return { matched: true, ok: false, path: "safety", requiresConfirmation: true, reply: "Yeh sensitive action hai. MAX arbitrary delete, send, purchase, ya security command directly execute nahi karega." };
    }
    const screenRelated = canExecuteDirectAction && /\b(?:click|double click|scroll|press|type)\b|کلک|اسکرول|دباؤ|ٹائپ/u.test(normalized);
    if (screenRelated) return this.runVision(command, options.apiKey, dryRun);
    return { matched: false, ok: false };
  }
}

export const screenControlService = new ScreenControlService();
