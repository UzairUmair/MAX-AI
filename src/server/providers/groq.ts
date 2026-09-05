import OpenAI from "openai";
import { ChatProvider, ChatParams, ChatResponse, ModelListing, requireProviderText, validateProviderCredential } from "./types";

export class GroqProvider implements ChatProvider {
  public id = "groq" as const;

  public listModels(): ModelListing[] {
    return [
      {
        id: "openai/gpt-oss-120b",
        name: "Groq GPT-OSS 120B",
        provider: "groq",
        tier: "HYPER-SPEED INFERENCE (300+ T/s)",
        description: "Powered by Groq LPUs for near-instant 300+ tokens/sec throughput and high intelligence.",
      },
      {
        id: "openai/gpt-oss-20b",
        name: "Groq GPT-OSS 20B",
        provider: "groq",
        tier: "SUB-SECOND BURST (<50ms TTFT)",
        description: "Extreme low latency model for instant voice transcripts and rapid tactical status checks.",
      },
      {
        id: "qwen/qwen3.6-27b",
        name: "Groq Qwen 3.6 27B",
        provider: "groq",
        tier: "MOE EXPERT ROUTING",
        description: "Mixture-of-Experts engine with 32k context for rapid multi-factor analysis.",
      },
    ];
  }

  public async testConnection(key: string): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
    return validateProviderCredential("https://api.groq.com/openai/v1/models", {
      Authorization: `Bearer ${key}`,
    });
  }

  public async chat(params: ChatParams, apiKey: string): Promise<ChatResponse> {
    const client = new OpenAI({
      apiKey,
      baseURL: "https://api.groq.com/openai/v1",
      timeout: params.responseMode === "voice" ? 18_000 : 30_000,
      maxRetries: 0,
    });
    const targetModel = params.model || "openai/gpt-oss-120b";

    const messages: OpenAI.ChatCompletionMessageParam[] = [
      { role: "system", content: params.system },
      ...params.messages.map((m) => ({
        role: (m.role === "assistant" ? "assistant" : "user") as "assistant" | "user",
        content: m.content,
      })),
    ];

    const completion = await client.chat.completions.create({
      model: targetModel,
      messages,
      temperature: 0.7,
      max_tokens: params.maxOutputTokens,
    }, { signal: params.signal });

    const text = requireProviderText(completion.choices[0]?.message?.content, "Groq");
    return { text, modelUsed: targetModel };
  }
}

export const groqProvider = new GroqProvider();
