import OpenAI from "openai";
import { ChatProvider, ChatParams, ChatResponse, ModelListing, requireProviderText, validateProviderCredential } from "./types";

export class OpenAIProvider implements ChatProvider {
  public id = "openai" as const;

  public listModels(): ModelListing[] {
    return [
      {
        id: "gpt-5.6-terra",
        name: "OpenAI GPT-5.6 Terra",
        provider: "openai",
        tier: "FRONTIER FLAGSHIP OMNI",
        description: "Versatile flagship intelligence spanning high-cadence code, complex reasoning, and structured execution.",
      },
      {
        id: "gpt-5.6-luna",
        name: "OpenAI GPT-5.6 Luna",
        provider: "openai",
        tier: "FAST COMPACT OMNI",
        description: "Ultra-fast, cost-efficient model optimized for low-latency operational commands.",
      },
      {
        id: "gpt-5.4-mini",
        name: "OpenAI GPT-5.4 Mini",
        provider: "openai",
        tier: "DEEP REASONING & STEM",
        description: "Specialized reasoning model with internalized chain-of-thought for technical problem-solving.",
      },
    ];
  }

  public async testConnection(key: string): Promise<{ ok: boolean; latencyMs: number; error?: string }> {
    return validateProviderCredential("https://api.openai.com/v1/models?limit=1", {
      Authorization: `Bearer ${key}`,
    });
  }

  public async chat(params: ChatParams, apiKey: string): Promise<ChatResponse> {
    const client = new OpenAI({ apiKey, timeout: params.responseMode === "voice" ? 18_000 : 30_000, maxRetries: 0 });
    const targetModel = params.model || "gpt-5.6-terra";
    const completion = await client.responses.create({
      model: targetModel,
      instructions: params.system,
      input: params.messages.map((message) => ({ role: message.role, content: message.content })),
      reasoning: { effort: params.reasoningLevel === "HIGH" ? "high" : params.reasoningLevel === "LOW" ? "low" : "none" },
      max_output_tokens: params.maxOutputTokens,
    }, { signal: params.signal });
    const text = requireProviderText(completion.output_text, "OpenAI");
    return { text, modelUsed: targetModel };
  }
}

export const openAIProvider = new OpenAIProvider();
