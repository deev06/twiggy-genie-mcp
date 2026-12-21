import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel, ModelMessage } from "ai";

export type Provider = {
  name: string;
  modelId: string;
  model: LanguageModel;
  /** US dollars per million tokens, from <NAME>_PRICE="input,output". */
  price: { input: number; output: number };
};

const OPENAI_COMPATIBLE: Record<string, string> = {
  meta: "https://api.meta.ai/v1",
  groq: "https://api.groq.com/openai/v1",
  openrouter: "https://openrouter.ai/api/v1",
};

/** Providers from LLM_PROVIDERS, in order, skipping any without a key. <NAME>_MODEL may list several models. */
export function configuredProviders(env: NodeJS.ProcessEnv = process.env): Provider[] {
  return (env.LLM_PROVIDERS ?? "gemini,groq").split(",").flatMap((raw) => {
    const name = raw.trim().toLowerCase();
    const prefix = name.toUpperCase();
    const apiKey = env[`${prefix}_API_KEY`];
    const modelIds = (env[`${prefix}_MODEL`] ?? "").split(",").map((m) => m.trim()).filter(Boolean);
    if (!apiKey) return [];
    const [input = 0, output = 0] = (env[`${prefix}_PRICE`] ?? "").split(",").map((n) => Number(n) || 0);
    const baseURL = OPENAI_COMPATIBLE[name];
    if (name !== "gemini" && !baseURL) throw new Error(`Unknown LLM provider "${name}"`);
    const connect = name === "gemini" ? createGoogleGenerativeAI({ apiKey })
      : createOpenAICompatible({ name, apiKey, baseURL: baseURL!, includeUsage: true });
    return modelIds.map((modelId) => ({ name, modelId, model: connect(modelId), price: { input, output } }));
  });
}

/** Drops a model's private reasoning. Some providers reject it in history, which would break switching mid-chat. */
export function withoutReasoning(messages: ModelMessage[]): ModelMessage[] {
  return messages.map((m) => (m.role === "assistant" && typeof m.content !== "string"
    ? { ...m, content: m.content.filter((p) => p.type !== "reasoning") } : m));
}
