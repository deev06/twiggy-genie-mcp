import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import type { LanguageModel } from "ai";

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

/** Providers from LLM_PROVIDERS, in order, skipping any without a key and model. */
export function configuredProviders(env: NodeJS.ProcessEnv = process.env): Provider[] {
  return (env.LLM_PROVIDERS ?? "gemini,groq").split(",").flatMap((raw) => {
    const name = raw.trim().toLowerCase();
    const prefix = name.toUpperCase();
    const [apiKey, modelId] = [env[`${prefix}_API_KEY`], env[`${prefix}_MODEL`]];
    if (!apiKey || !modelId) return [];
    const [input = 0, output = 0] = (env[`${prefix}_PRICE`] ?? "").split(",").map((n) => Number(n) || 0);
    const baseURL = OPENAI_COMPATIBLE[name];
    if (name !== "gemini" && !baseURL) throw new Error(`Unknown LLM provider "${name}"`);
    const model = name === "gemini" ? createGoogleGenerativeAI({ apiKey })(modelId)
      : createOpenAICompatible({ name, apiKey, baseURL: baseURL!, includeUsage: true })(modelId);
    return [{ name, modelId, model, price: { input, output } }];
  });
}
