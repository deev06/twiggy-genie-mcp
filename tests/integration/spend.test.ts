/** The budget on paid AI providers: once it is used up, Genie carries on with the free ones. */
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { describe, expect, it, vi } from "vitest";
import { runTurn, type GenieEvent } from "@/agent/genie";
import { configuredProviders, type Provider } from "@/agent/models";
import { recordSpend, spentSoFar, withinBudget } from "@/agent/spend";
import { newUser, useDatabase } from "../db";

useDatabase("spend");
vi.mock("@/services/weather", () => ({ getWeather: async () => null }));

function model(reply: string) {
  return new MockLanguageModelV4({
    doStream: async () => ({
      stream: simulateReadableStream({ chunks: [
        { type: "stream-start", warnings: [] },
        { type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: reply }, { type: "text-end", id: "t" },
        { type: "finish", finishReason: { unified: "stop", raw: undefined },
          usage: { inputTokens: { total: 10_000, noCache: 10_000, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1000, text: 1000, reasoning: 0 } } },
      ] as any }),
    }),
  });
}
let n = 0;
const paid = (budgetUsd: number, price = { input: 1.25, output: 4.25 }): Provider =>
  ({ name: `paid${n++}`, modelId: "m", model: model("from the paid model"), price, budgetUsd });
const free = (): Provider => ({ name: "free", modelId: "m", model: model("from the free model"), price: { input: 0, output: 0 } });

async function say(providers: Provider[]) {
  const { userId } = await newUser();
  const events: GenieEvent[] = [];
  await runTurn({ userId, text: "hello", providers, emit: (e) => events.push(e) });
  return events.filter((e) => e.type === "text").map((e) => (e as any).delta).join("");
}

describe("paid provider budget", () => {
  it("counts what each reply costs", async () => {
    const p = paid(25);
    expect(await say([p, free()])).toBe("from the paid model");
    expect(await spentSoFar(p.name)).toBeCloseTo((10_000 * 1.25 + 1000 * 4.25) / 1e6, 8); // $0.01675
  });
  it("switches to the free provider once the budget is used up", async () => {
    const p = paid(0.03);
    expect(await say([p, free()])).toBe("from the paid model");
    expect(await say([p, free()])).toBe("from the paid model"); // $0.0335 now, over $0.03
    expect(await say([p, free()])).toBe("from the free model");
    expect(await withinBudget(p)).toBe(false);
  });
  it("never uses a paid provider whose price is unknown, since its cost cannot be counted", async () => {
    expect(await say([paid(25, { input: 0, output: 0 }), free()])).toBe("from the free model");
  });
  it("adds up spending from replies running at the same time", async () => {
    const p = paid(25);
    await Promise.all(Array.from({ length: 10 }, () => recordSpend(p, 0.5)));
    expect(await spentSoFar(p.name)).toBeCloseTo(5, 8);
  });
  it("reads the budget from the environment, and treats an unreadable one as $0", () => {
    const env = { NODE_ENV: "test" as const, LLM_PROVIDERS: "meta,groq", META_API_KEY: "k", META_MODEL: "muse-spark-1.3", META_PRICE: "1.25,4.25", GROQ_API_KEY: "k", GROQ_MODEL: "g" };
    const [meta, groq] = configuredProviders({ ...env, META_BUDGET_USD: "25" });
    expect(meta).toMatchObject({ name: "meta", budgetUsd: 25, price: { input: 1.25, output: 4.25 } });
    expect(groq!.budgetUsd).toBeUndefined();
    expect(configuredProviders({ ...env, META_BUDGET_USD: "lots" })[0]!.budgetUsd).toBe(0);
  });
});
