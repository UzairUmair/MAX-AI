import React, { useState } from "react";
import { Calculator, FileArchive, FileSearch, Image as ImageIcon, Loader2, Upload } from "lucide-react";
import { GeminiService } from "../../services/geminiService";
import { MemoryItem } from "../../types";

interface MediaMathScreenProps {
  onMemoryAdded: (memory: MemoryItem) => void;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("File read nahi ho saka"));
    reader.onload = () => resolve(String(reader.result || "").split(",")[1] || "");
    reader.readAsDataURL(file);
  });
}

export const MediaMathScreen: React.FC<MediaMathScreenProps> = ({ onMemoryAdded }) => {
  const [expression, setExpression] = useState("");
  const [mathResult, setMathResult] = useState<any>(null);
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<"auto" | "math" | "analyze">("auto");
  const [prompt, setPrompt] = useState("");
  const [mediaResult, setMediaResult] = useState<any>(null);
  const [busy, setBusy] = useState<"math" | "media" | null>(null);
  const [error, setError] = useState("");

  const solve = async (value = expression) => {
    if (!value.trim()) return;
    setBusy("math"); setError("");
    try {
      const response = await GeminiService.solveMath(value);
      setExpression(value);
      setMathResult(response);
      if (response.memoryAdded) onMemoryAdded(response.memoryAdded);
    } catch (err: any) {
      setError(err?.message || "Math solve nahi hua");
    } finally { setBusy(null); }
  };

  const analyze = async () => {
    if (!file) return;
    setBusy("media"); setError(""); setMediaResult(null);
    try {
      const dataBase64 = await fileToBase64(file);
      const response = await GeminiService.analyzeMedia({ fileName: file.name, mimeType: file.type, dataBase64, prompt, mode });
      setMediaResult(response.result);
      if (response.memoryAdded) onMemoryAdded(response.memoryAdded);
    } catch (err: any) {
      setError(err?.message || "File process nahi hui");
    } finally { setBusy(null); }
  };

  return (
    <div className="space-y-6">
      <section className="hud-panel rounded-xl p-5">
        <div className="flex items-center gap-3 border-b border-[#FFC24B]/15 pb-4">
          <Calculator className="h-5 w-5 text-[#FFC24B]" />
          <div><h2 className="font-display font-bold tracking-wider">MATH SOLVER</h2><p className="text-xs text-neutral-500">Typed, equation, LaTeX, simplify, derivative, aur integral</p></div>
        </div>
        <div className="mt-4 flex flex-col gap-3 lg:flex-row">
          <textarea value={expression} onChange={(event) => setExpression(event.target.value)} placeholder="Example: 2*x^2 + 5*x - 3 = 0" rows={3} className="min-h-20 flex-1 rounded border border-[#FFC24B]/20 bg-[#12100C] p-3 font-mono text-sm text-neutral-100 outline-none focus:border-[#FFC24B]" />
          <button onClick={() => solve()} disabled={busy !== null || !expression.trim()} className="hud-btn-primary rounded px-6 py-3 font-mono text-xs font-bold disabled:opacity-40">
            {busy === "math" ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "SOLVE STEP BY STEP"}
          </button>
        </div>
        {mathResult && <div className="mt-4 whitespace-pre-wrap rounded border border-emerald-500/25 bg-emerald-950/15 p-4 text-sm leading-6 text-neutral-200">{mathResult.text}</div>}
      </section>

      <section className="hud-panel rounded-xl p-5">
        <div className="flex items-center gap-3 border-b border-[#FFC24B]/15 pb-4">
          <FileSearch className="h-5 w-5 text-[#FFC24B]" />
          <div><h2 className="font-display font-bold tracking-wider">IMAGE, PDF &amp; ZIP</h2><p className="text-xs text-neutral-500">Image analysis, math OCR, PDF extraction/OCR, aur safe ZIP inspection</p></div>
        </div>
        <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_220px]">
          <label className="flex min-h-28 cursor-pointer items-center justify-center gap-3 rounded border border-dashed border-[#FFC24B]/35 bg-[#12100C] p-4 text-center hover:border-[#FFC24B]">
            <Upload className="h-5 w-5 text-[#FFC24B]" />
            <span className="text-sm text-neutral-300">{file ? file.name : "PNG, JPG, WEBP, PDF ya ZIP choose karein"}</span>
            <input type="file" accept="image/png,image/jpeg,image/webp,application/pdf,.zip" className="hidden" onChange={(event) => setFile(event.target.files?.[0] || null)} />
          </label>
          <div className="space-y-3">
            <select value={mode} onChange={(event) => setMode(event.target.value as typeof mode)} className="w-full rounded border border-[#FFC24B]/20 bg-[#12100C] px-3 py-2 text-xs text-neutral-100">
              <option value="auto">Auto analyze</option><option value="math">Math photo OCR</option><option value="analyze">Image analysis</option>
            </select>
            <button onClick={analyze} disabled={!file || busy !== null} className="hud-btn-primary w-full rounded px-5 py-3 font-mono text-xs font-bold disabled:opacity-40">
              {busy === "media" ? <Loader2 className="mx-auto h-4 w-4 animate-spin" /> : "PROCESS FILE"}
            </button>
          </div>
        </div>
        <input value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="Optional: is image/document ke bare mein kya dekhna hai?" className="mt-3 w-full rounded border border-[#FFC24B]/20 bg-[#12100C] px-3 py-2 text-sm text-neutral-100 outline-none focus:border-[#FFC24B]" />

        {mediaResult && <div className="mt-4 rounded border border-[#FFC24B]/20 bg-[#0D0C09] p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#FFC24B]">
            {mediaResult.kind === "zip" ? <FileArchive className="h-4 w-4" /> : <ImageIcon className="h-4 w-4" />}{mediaResult.kind}
          </div>
          <p className="whitespace-pre-wrap text-sm leading-6 text-neutral-200">{mediaResult.summary || mediaResult.analysis}</p>
          {mediaResult.kind === "math_image" && mediaResult.equation && !mediaResult.ambiguous && <div className="mt-3 rounded border border-amber-500/25 bg-amber-950/20 p-3">
            <p className="mb-2 text-sm">Yeh equation hai na: <span className="font-mono text-amber-300">{mediaResult.equation}</span>?</p>
            <button onClick={() => solve(mediaResult.equation)} className="rounded border border-[#FFC24B] px-3 py-2 text-xs font-bold text-[#FFC24B]">CONFIRM &amp; SOLVE</button>
          </div>}
          {mediaResult.kind === "zip" && <div className="mt-3 max-h-64 overflow-auto rounded bg-black/30 p-3 font-mono text-[11px] text-neutral-400">{(mediaResult.contents || []).map((item: any) => <div key={item.name}>{item.name} — {item.size} bytes</div>)}</div>}
        </div>}
      </section>
      {error && <div className="rounded border border-red-500/30 bg-red-950/25 p-3 text-sm text-red-300">{error}</div>}
      <p className="text-[10px] text-neutral-500">Safety: uploads local temporary folder mein process hoti hain, scripts execute nahi hoti, aur temporary data completion ke baad delete hota hai.</p>
    </div>
  );
};
