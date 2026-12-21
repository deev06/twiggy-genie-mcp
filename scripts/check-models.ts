/**
 * Checks that models can stream, call our tools and use the results.
 *   npm run check-models -- gemini:gemini-3.5-flash groq:openai/gpt-oss-120b
 */
import { streamText, type ModelMessage } from "ai";
import { configuredProviders, withoutReasoning } from "../src/agent/models";
import { connectTools } from "../src/agent/tools";
import { closeDb } from "../src/db";
import { createEvalUser, userIdForToken } from "../src/services/auth";

const { token } = await createEvalUser({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" });
const tools = await connectTools((await userIdForToken(token))!);

async function check(spec: string) {
  const [name = "", ...rest] = spec.split(":");
  const [provider] = configuredProviders({ ...process.env, LLM_PROVIDERS: name, [`${name.toUpperCase()}_MODEL`]: rest.join(":") });
  if (!provider) return `${spec}: no API key`;
  const messages: ModelMessage[] = [{ role: "user", content: "Find me a dosa under ₹300. Reply in one line with its name and price." }];
  const start = Date.now();
  const seen: string[] = [];
  let tokens = 0;
  try {
    for (let step = 0; step < 4; step++) {
      const result = streamText({ model: provider.model, messages, tools: tools.forModel(false), maxRetries: 0, abortSignal: AbortSignal.timeout(25_000), onError: () => {} });
      let text = "";
      const calls: { id: string; name: string; input: unknown }[] = [];
      for await (const part of result.stream) {
        if (part.type === "error") throw part.error;
        if (part.type === "abort") throw new Error("timed out");
        if (part.type === "text-delta") text += part.text;
        if (part.type === "tool-call") calls.push({ id: part.toolCallId, name: part.toolName, input: part.input });
      }
      tokens += (await result.usage).totalTokens ?? 0;
      messages.push(...withoutReasoning((await result.response).messages.filter((m) => m.role === "assistant")));
      if (!calls.length) return `${spec}: OK ${Date.now() - start} ms, ${tokens} tokens, ${seen.join(" ")} -> ${text.trim().slice(0, 120)}`;
      for (const c of calls) {
        seen.push(`${c.name}${JSON.stringify(c.input)}`);
        const res = await tools.call(c.name, c.input as Record<string, unknown>);
        messages.push({ role: "tool", content: [{ type: "tool-result", toolCallId: c.id, toolName: c.name, output: { type: "json", value: res.data } }] });
      }
    }
    return `${spec}: never finished, ${seen.join(" ")}`;
  } catch (e) {
    const err = e as Error & { statusCode?: number };
    return `${spec}: FAILED ${err.statusCode ?? ""} ${err.message.slice(0, 260).replace(/\s+/g, " ")}`;
  }
}

await Promise.all(process.argv.slice(2).map(async (s) => console.log(await check(s))));
await tools.close();
await closeDb();
