import Anthropic from "@anthropic-ai/sdk";
import { ChatProvider, ChatParams, ChatResponse, ModelListing, requireProviderText, validateProviderCredential } from "./types";

export class AnthropicProvider implements ChatProvider {
  public id = "anthropic" as const;

  public listModels(): ModelListing[] {
    return [
      {
        id: "claude-opus-4-8",
        name: "Anthropic Claude Opus 4.8",
        provider: "anthropic",
        tier: "FRONTIER HYBRID REASONING",
        description: "Anthropic's most intelligent model with configurable extended thinking and exceptional technical depth.",
      },
      {
        id: "claude-sonnet-4-6",
        name: "Anthropic Claude Sonnet 4.6",
        provider: "anthropic",
        tier: "HIGH-INTELLECT ANALYSIS",
        description: "Benchmark-leading intelligence for sophisticated reasoning, coding, and strategic analysis.",
      },
      {
        id: "claude-haiku-4-5",
        name: "Anthropic Claude Haiku 4.5",
        provider: "anthropic",
        tier: "RAPID REFLEX CORE",
        description: "Blazing fast inference speed tailored for quick HUD feedback and rapid task execution.",
      },
    ];
  }

  public async testConnection(key: string): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
    return validateProviderCredential("https://api.anthropic.com/v1/models?limit=1", {
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    });
  }

  public async chat(params: ChatParams, apiKey: string): Promise<ChatResponse> {
    const client = new Anthropic({ apiKey, timeout: params.responseMode === "voice" ? 18_000 : 30_000, maxRetries: 0 });
    const targetModel = params.model || "claude-sonnet-4-6";

    const messages = params.messages.map((m) => ({
      role: (m.role === "assistant" ? "assistant" : "user") as "assistant" | "user",
      content: m.content,
    }));

    const response = await client.messages.create({
      model: targetModel,
      max_tokens: params.maxOutputTokens || 2048,
      system: params.system,
      messages,
    }, { signal: params.signal });

    const block = response.content[0];
    const text = requireProviderText(block && block.type === "text" ? block.text : "", "Anthropic");
    return { text, modelUsed: targetModel };
  }
}

export const anthropicProvider = new AnthropicProvider();
