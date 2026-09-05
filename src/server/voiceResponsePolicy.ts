export type VoiceAnswerDepth = "brief" | "normal" | "deep";

export function classifyVoiceAnswerDepth(message: string): VoiceAnswerDepth {
  const value = String(message || "").trim().toLowerCase();
  if (/\b(code|example|implement|build|tutorial|guide|explain|detail|deep|compare|debug|fix|architecture|firebase|authentication|api|step by step|kaise bana|samjha)\b/i.test(value)) return "deep";
  if (/\b(weather|mausam|whether|time|date|kya kar|kia kar|how are you|kaise ho|kese ho|status|hello|hi|salam|assalam|thanks|thank you)\b/i.test(value) || value.split(/\s+/).length <= 7) return "brief";
  return "normal";
}

export function voiceAnswerBudget(depth: VoiceAnswerDepth): number {
  return depth === "brief" ? 180 : depth === "normal" ? 900 : 8_192;
}

export function voiceAnswerInstruction(depth: VoiceAnswerDepth): string {
  if (depth === "brief") return "ANSWER DEPTH: BRIEF. Give the direct answer in one or two natural spoken sentences.";
  if (depth === "deep") return "ANSWER DEPTH: DEEP. Explain fully with examples or code as needed; there is no artificial brevity limit.";
  return "ANSWER DEPTH: NORMAL. Give a clear conversational answer with only the detail that is useful.";
}
