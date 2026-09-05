export interface ChatFailureDetails {
  status?: number;
  errorCode?: string;
  quotaLimited?: boolean;
  providerAttempts?: unknown[];
}

export class ChatRequestError extends Error implements ChatFailureDetails {
  status?: number;
  errorCode?: string;
  quotaLimited?: boolean;
  providerAttempts?: unknown[];

  constructor(message: string, details: ChatFailureDetails = {}) {
    super(message);
    this.name = "ChatRequestError";
    Object.assign(this, details);
  }
}

export function formatChatFailureForUser(error: unknown): string {
  const failure = error as ChatFailureDetails & { message?: string };
  const code = String(failure?.errorCode || "").toUpperCase();

  if (failure?.quotaLimited || code === "QUOTA_EXHAUSTED") {
    return "AI provider ki quota filhaal khatam hai, isliye jawab generate nahi ho saka. Keys & Models mein kisi working provider ko test karke dobara try karein.";
  }
  if (code === "RATE_LIMITED") return "AI provider par temporary rate limit lagi hai. Chand seconds baad dobara try karein.";
  if (code === "AUTH_INVALID" || code === "AUTH_ERROR") return "Selected AI provider ki API key accept nahi hui. Keys & Models mein key dobara test karein.";
  if (code === "TIMEOUT") return "AI provider ne waqt par jawab nahi diya. Request safely stop kar di gayi; dobara try karein.";
  return failure?.message?.trim() || "AI provider is request ka jawab nahi de saka. Keys & Models mein provider status check karke dobara try karein.";
}
