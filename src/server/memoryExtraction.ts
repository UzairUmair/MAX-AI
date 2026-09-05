export interface ExtractedMemoryCandidate {
  shouldStore: boolean;
  summary?: string;
  tag?: "USER_CHAT" | "SYS_AUTONOMOUS" | "RULE" | "FACT";
  category?: "User Preferences" | "Factual Knowledge" | "System Rules" | "Projects";
  importance?: "CRITICAL" | "HIGH" | "MEDIUM";
}

function compact(value: string): string {
  return String(value || "").replace(/\s+/g, " ").trim().replace(/^[,.;:\-\s]+|[,.;:\-\s]+$/g, "");
}

/** Captures clear durable first-person facts without requiring "yaad rakho". */
export function extractMemoryLocally(userMessage: string): ExtractedMemoryCandidate {
  const original = compact(userMessage);
  const lower = original.toLowerCase();
  if (!original) return { shouldStore: false };

  const explicitMemory = /\b(?:remember|yaad\s+rakh|note\s+kar|save\s+kar|don'?t\s+forget|bhoolna\s+mat)\b/.test(lower);
  const firstPerson = /\b(?:main|mein|maine|mene|mera|meri|mere|mujhe|i|i'm|im|my)\b/.test(lower);
  const educationFact = /\b(?:admission|academy|institute|institution|university|college|school|entry\s+test|test\s+dene|course|program|programme|training|dstp|web\s+development|parhai|study|student)\b/.test(lower);
  const projectFact = /\b(?:project|startup|business|client|build\s+kar|bana\s+raha|kaam\s+kar\s+raha|working\s+on)\b/.test(lower);
  const identityFact = /\b(?:my\s+name\s+is|mera\s+naam|main\s+rehta|i\s+live|main\s+kaam|i\s+work|meri\s+job|my\s+job)\b/.test(lower);
  const preferenceFact = /\b(?:i\s+prefer|mujhe\s+pasand|meri\s+pasand|my\s+favorite|i\s+like|hamesha|always|never)\b/.test(lower);
  const lastingInstruction = /\b(?:rule\s*:|system\s+rule|hamesha\s+ye|always\s+do|never\s+do)\b/.test(lower);
  if (!explicitMemory && !(firstPerson && (educationFact || projectFact || identityFact || preferenceFact)) && !lastingInstruction) {
    return { shouldStore: false };
  }

  const cleaned = compact(original.replace(/^(?:please\s+)?(?:ye\s+)?(?:remember(?:\s+that)?|yaad\s+rakh(?:o|na)?|note\s+kar(?:\s+lo)?|save\s+kar(?:\s+lo)?)\s*/i, ""));
  const category = lastingInstruction ? "System Rules" : projectFact || educationFact ? "Projects" : preferenceFact ? "User Preferences" : "Factual Knowledge";
  return {
    shouldStore: true,
    summary: `${educationFact ? "Education update" : projectFact ? "Project update" : lastingInstruction ? "Standing instruction" : "Personal fact"}: ${cleaned}`.slice(0, 500),
    tag: lastingInstruction ? "RULE" : educationFact || identityFact ? "FACT" : "USER_CHAT",
    category,
    importance: educationFact || identityFact || lastingInstruction ? "HIGH" : "MEDIUM",
  };
}
