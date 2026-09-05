const PROVIDER_ENV_NAMES: Record<string, string> = {
  gemini: "GEMINI_API_KEY",
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  groq: "GROQ_API_KEY",
  xai: "XAI_API_KEY",
  elevenlabs: "ELEVENLABS_API_KEY",
};

export function getProviderEnvKey(provider: string): string | undefined {
  const name = PROVIDER_ENV_NAMES[provider.toLowerCase()];
  return name ? process.env[name] : undefined;
}

export function getMasterSecretEnv(): string | undefined {
  return process.env.MAX_MASTER_SECRET;
}

export function getAppUrlEnv(): string | undefined {
  return process.env.APP_URL;
}

export function getPortEnv(): number {
  const parsed = Number(process.env.PORT || 3000);
  return Number.isInteger(parsed) && parsed > 0 && parsed < 65536 ? parsed : 3000;
}

export function getBindHostEnv(): string {
  const configured = process.env.MAX_BIND_HOST?.trim();
  if (configured) return configured;
  const appUrl = getAppUrlEnv();
  return appUrl && !appUrl.startsWith("MY_") ? "0.0.0.0" : "127.0.0.1";
}
