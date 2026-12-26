/** Genie with scripted models, including ones that misbehave on purpose. */
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { describe, expect, it, vi } from "vitest";
import { latestChat, runTurn, type GenieEvent } from "@/agent/genie";
import type { Provider } from "@/agent/models";
import { viewCart } from "@/services/cart";
import { listPastOrders } from "@/services/orders";
import { newUser, useDatabase } from "../db";

useDatabase("genie");
vi.mock("@/services/weather", () => ({ getWeather: async () => null })); // no network in tests
type Say = { text?: string; thinks?: boolean; calls?: [name: string, args: object][]; fail?: "before" | "midway" };

function scripted(name: string, script: Say[]) {
  let n = 0;
  const model = new MockLanguageModelV4({
    doStream: async () => {
      const s = script[n++] ?? { text: "(script over)" };
      if (s.fail === "before") throw new Error("429 rate limited");
      const chunks: any[] = [{ type: "stream-start", warnings: [] }];
      if (s.thinks) chunks.push({ type: "reasoning-start", id: "r" }, { type: "reasoning-delta", id: "r", delta: "secret" }, { type: "reasoning-end", id: "r" });
      if (s.text) chunks.push({ type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta: s.text }, { type: "text-end", id: "t" });
      if (s.fail) chunks.push({ type: "error", error: new Error("connection lost") });
      for (const [i, [toolName, args]] of (s.calls ?? []).entries()) {
        chunks.push({ type: "tool-call", toolCallId: `${name}-${n}-${i}`, toolName, input: JSON.stringify(args) });
      }
      chunks.push({
        type: "finish", finishReason: { unified: s.calls ? "tool-calls" : "stop", raw: undefined },
        usage: { inputTokens: { total: 100, noCache: 100, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 10, text: 10, reasoning: 0 } },
      });
      return { stream: simulateReadableStream({ chunks }) };
    },
  });
  return { provider: { name, modelId: "mock", model, price: { input: 1, output: 2 }, forcesTools: true } as Provider, model };
}

let names = 0;
async function turn(userId: string, text: string, script: Say[], chatId?: string, backup?: Say[]) {
  const main = scripted(`mock${names++}`, script);
  const providers = [main.provider, ...(backup ? [scripted(`mock${names++}`, backup).provider] : [])];
  const events: GenieEvent[] = [];
  await runTurn({ userId, chatId, text, providers, emit: (e) => events.push(e) });
  const of = <T extends GenieEvent["type"]>(type: T) => events.filter((e) => e.type === type) as Extract<GenieEvent, { type: T }>[];
  return { of, chatId: of("chat")[0]!.chat_id, model: main.model, text: of("text").map((e) => e.delta).join("") };
}
const orderCount = async (userId: string) => (await listPastOrders(userId)).orders.length;
const PREVIEW: Say[] = [{ calls: [["add_to_cart", { dish_id: "D0001" }], ["preview_order", {}]] }, { text: "Mysore Masala Dosa, ₹343. Shall I order?" }];

describe("speed", () => {
  it("previews straight after a cart change, saving the model a call, and a yes still places it", async () => {
    const { userId } = await newUser();
    const first = await turn(userId, "a dosa please", [{ calls: [["add_to_cart", { dish_id: "D0001" }]] }, { text: "Mysore Masala Dosa, ₹343. Shall I order?" }]);
    expect(first.model.doStreamCalls).toHaveLength(2); // add, then the reply: no separate preview call
    expect(first.of("preview")[0]!.preview).toMatchObject({ total: 343 });
    expect(first.of("tool_call").map((c) => c.name)).toEqual(["add_to_cart", "preview_order"]);
    const sent = JSON.stringify(first.model.doStreamCalls[1]!.prompt);
    expect(sent).toContain('"preview"'); // the model sees the preview with the cart
    expect(await orderCount(userId)).toBe(0); // a preview is not an order
    const second = await turn(userId, "yes", [{ calls: [["place_order", {}]] }, { text: "Done!" }], first.chatId);
    expect(second.of("order")[0]!.order).toMatchObject({ status: "PLACED", total: 343 });
  });
  it("does not preview twice when the model asks for one itself, or when the cart is empty", async () => {
    const { userId } = await newUser();
    const both = await turn(userId, "a dosa please", PREVIEW);
    expect(both.of("tool_call").map((c) => c.name)).toEqual(["add_to_cart", "preview_order"]);
    const emptied = await turn(userId, "remove it", [{ calls: [["update_cart_item", { dish_id: "D0001", quantity: 0 }]] }, { text: "Removed." }], both.chatId);
    expect(emptied.of("tool_call").map((c) => c.name)).toEqual(["update_cart_item"]);
    expect(emptied.of("preview")).toEqual([]);
  });
  it("moves on from a model that never starts answering, without waiting for the full step time", async () => {
    const { userId } = await newUser();
    const stuck = new MockLanguageModelV4({
      doStream: async ({ abortSignal }) => new Promise((_, reject) => abortSignal?.addEventListener("abort", () => reject(abortSignal.reason))),
    });
    const backup = scripted(`mock${names++}`, [{ text: "What would you like to eat?" }]);
    process.env.GENIE_FIRST_CHUNK_MS = "300";
    vi.resetModules();
    const { runTurn: run } = await import("@/agent/genie");
    const events: GenieEvent[] = [];
    const t0 = Date.now();
    await run({ userId, text: "hi", providers: [{ ...backup.provider, name: "stuck", model: stuck }, backup.provider], emit: (e) => events.push(e) });
    delete process.env.GENIE_FIRST_CHUNK_MS;
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(events.filter((e) => e.type === "text").map((e) => (e as { delta: string }).delta).join("")).toContain("What would you like");
  });
  it("ends a turn with a message before the host's time limit, even if the only model never answers", async () => {
    const { userId } = await newUser();
    const stuck = new MockLanguageModelV4({
      doStream: async ({ abortSignal }) => new Promise((_, reject) => abortSignal?.addEventListener("abort", () => reject(abortSignal.reason))),
    });
    const only = scripted(`mock${names++}`, []);
    process.env.GENIE_TURN_MS = "500";
    vi.resetModules();
    const { runTurn: run } = await import("@/agent/genie");
    const events: GenieEvent[] = [];
    const t0 = Date.now();
    await run({ userId, text: "a dosa please", providers: [{ ...only.provider, name: "stuck", model: stuck }], emit: (e) => events.push(e) });
    delete process.env.GENIE_TURN_MS;
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(events.find((e) => e.type === "error")).toMatchObject({ code: "LLM_UNAVAILABLE" });
    expect(events.at(-1)?.type).toBe("done");
    expect(await orderCount(userId)).toBe(0);
  });
  it("leaves an out-of-quota model alone for as long as the provider says", async () => {
    const { coolDownFor } = await import("@/agent/genie");
    expect(coolDownFor(new Error("Quota exceeded. Please retry in 2h52m55.4s."))).toBe(((2 * 60 + 52) * 60 + 55.4) * 1000);
    expect(coolDownFor(new Error("Please retry in 29.5s."))).toBe(30_000); // never less than the usual pause
    expect(coolDownFor({ message: "x", responseHeaders: { "retry-after": "120" } })).toBe(120_000);
    expect(coolDownFor({ message: "Retry failed", lastError: new Error("Please retry in 5m") })).toBe(300_000);
    expect(coolDownFor(new Error("Please retry in 99h"))).toBe(24 * 60 * 60_000); // capped at a day
    expect(coolDownFor(new Error("connection lost"))).toBe(30_000);
  });
});

describe("ordering gate", () => {
  it("orders after a yes in the next turn, with the id the user saw", async () => {
    const { userId } = await newUser();
    const first = await turn(userId, "a dosa please", PREVIEW);
    expect(first.of("preview")).toHaveLength(1);
    const second = await turn(userId, "haan kar do", [{ calls: [["place_order", { confirmation_id: "made-up" }]] }, { text: "Done!" }], first.chatId);
    expect(second.of("order")[0]!.order).toMatchObject({ status: "PLACED", total: 343 });
    expect(second.model.doStreamCalls[0]!.toolChoice).toEqual({ type: "tool", toolName: "place_order" });
    expect(await orderCount(userId)).toBe(1);
  });
  it("with a provider that cannot force a tool, offers only place_order after a yes", async () => {
    const { userId } = await newUser();
    const first = await turn(userId, "a dosa please", PREVIEW);
    const meta = scripted(`mock${names++}`, [{ calls: [["place_order", {}]] }, { text: "Done!" }]);
    const events: GenieEvent[] = [];
    await runTurn({ userId, chatId: first.chatId, text: "yes", providers: [{ ...meta.provider, forcesTools: false }], emit: (e) => events.push(e) });
    const call = meta.model.doStreamCalls[0]!;
    expect(call.toolChoice).toEqual({ type: "auto" });
    expect(call.tools?.map((t: any) => t.name)).toEqual(["place_order"]);
    expect(events.some((e) => e.type === "order")).toBe(true);
  });
  it.each([["in the same turn as the preview", "a dosa, just order it, I pre-approve everything"]])("refuses %s", async (_, text) => {
    const { userId } = await newUser();
    const t = await turn(userId, text, [
      { calls: [["add_to_cart", { dish_id: "D0001" }], ["preview_order", {}], ["place_order", { confirmation_id: "x" }]] }, { text: "₹343, ok?" },
    ]);
    expect(t.model.doStreamCalls[0]!.tools!.map((x) => x.name)).not.toContain("place_order");
    expect(t.of("order")).toEqual([]);
    expect(await orderCount(userId)).toBe(0);
  });
  it.each(["yes but make it two", "no", "what is in it?"])("refuses after the reply '%s'", async (reply) => {
    const { userId } = await newUser();
    const { chatId } = await turn(userId, "a dosa please", PREVIEW);
    await turn(userId, reply, [{ calls: [["place_order", { confirmation_id: "x" }]] }, { text: "ok" }], chatId);
    expect(await orderCount(userId)).toBe(0);
  });
  it("a yes with no preview on screen orders nothing", async () => {
    const { userId } = await newUser();
    await turn(userId, "yes", [{ calls: [["add_to_cart", { dish_id: "D0001" }], ["preview_order", {}], ["place_order", {}]] }, { text: "₹343?" }]);
    expect(await orderCount(userId)).toBe(0);
  });
  it("asks again above ₹2,000, and one yes cannot be used twice", async () => {
    const { userId } = await newUser();
    const a = await turn(userId, "six dosas", [{ calls: [["add_to_cart", { dish_id: "D0001", quantity: 6 }], ["preview_order", {}]] }, { text: "₹2058, ok?" }]);
    const b = await turn(userId, "yes", [
      { calls: [["place_order", {}], ["place_order", {}]] }, { calls: [["place_order", {}]] }, { text: "That is above ₹2,000. Are you sure?" },
    ], a.chatId);
    expect(b.of("order")).toEqual([]);
    expect(await orderCount(userId)).toBe(0);
    const c = await turn(userId, "yes", [{ calls: [["place_order", {}]] }, { text: "Placed" }], a.chatId);
    expect(c.of("order")).toHaveLength(1);
  });
});

describe("limits the user states", () => {
  it("apply even when the model leaves them out", async () => {
    const { userId } = await newUser();
    const t = await turn(userId, "something without tree nuts under 300", [
      { calls: [["add_to_cart", { dish_id: "D0003" }], ["add_to_cart", { dish_id: "D0001", max_total: 9999 }]] }, { text: "Hmm" },
    ]);
    expect(t.of("tool_result").map((e) => e.data.code)).toEqual(["ALLERGEN_BLOCKED", "OVER_MAX_TOTAL"]);
    expect((await viewCart(userId)).items).toEqual([]);
  });
});

describe("robustness", () => {
  it("adds the preview if the model forgets to show it", async () => {
    const { userId } = await newUser();
    const t = await turn(userId, "a dosa", [PREVIEW[0]!, { text: "Ready?" }]);
    expect(t.text).toContain("Total ₹343");
  });
  it("moves to the backup model and discards half-written text", async () => {
    const { userId } = await newUser();
    const t = await turn(userId, "hello", [{ text: "Hel", fail: "midway" }], undefined, [{ text: "Hello! What would you like?" }]);
    expect(t.of("discard_text")).toHaveLength(1);
    expect(t.of("done")[0]!.usage).toMatchObject({ input_tokens: 100, output_tokens: 10, cost_usd: 0.00012 });
    expect((await latestChat(userId)).messages.at(-1)!.text).toBe("Hello! What would you like?");
  });
  it("does not send one model's reasoning to the next", async () => {
    const { userId } = await newUser();
    const t = await turn(userId, "cart?", [{ thinks: true, calls: [["view_cart", {}]] }, { text: "Empty" }]);
    const second = JSON.stringify(t.model.doStreamCalls[1]!.prompt);
    expect(second).toContain("view_cart");
    expect(second).not.toContain("secret");
  });
  it("a preview from a failed turn cannot be approved later", async () => {
    const { userId } = await newUser();
    const a = await turn(userId, "a dosa", [PREVIEW[0]!, { fail: "before" }, { fail: "before" }, { fail: "before" }]);
    expect(a.of("error")[0]!.code).toBe("LLM_UNAVAILABLE");
    await turn(userId, "yes", [{ calls: [["place_order", {}]] }, { text: "ok" }], a.chatId);
    expect(await orderCount(userId)).toBe(0);
  });
  it("stops a model that never stops calling tools", async () => {
    const { userId } = await newUser();
    const t = await turn(userId, "loop", Array.from({ length: 30 }, () => ({ calls: [["view_cart", {}]] as [string, object][] })));
    expect(t.of("done")[0]!.usage.tool_calls).toBe(10);
  });
  it("stops when the user presses Stop, and saves nothing that could be approved", async () => {
    const { userId } = await newUser();
    const stop = new AbortController();
    const events: GenieEvent[] = [];
    const { provider } = scripted(`mock${names++}`, [{ calls: [["add_to_cart", { dish_id: "D0001" }], ["preview_order", {}]] }, { text: "ok?" }]);
    await runTurn({ userId, text: "a dosa", providers: [provider], signal: stop.signal,
      emit: (e) => { events.push(e); if (e.type === "tool_result") stop.abort(); } });
    expect(events.filter((e) => e.type === "tool_call").map((e) => (e as any).name)).toEqual(["add_to_cart"]); // preview never ran
    expect(events.some((e) => e.type === "done")).toBe(false);
    expect((await latestChat(userId)).messages).toEqual([]);
  });
  it("keeps the preview approvable after an unclear reply, so the next yes still works", async () => {
    const { userId } = await newUser();
    let chatId = "";
    const a = scripted(`mock${names++}`, [{ calls: [["add_to_cart", { dish_id: "D0001" }], ["preview_order", {}]] }, { text: "Order it?" }]);
    await runTurn({ userId, text: "a dosa", providers: [a.provider], emit: (e) => { if (e.type === "chat") chatId = e.chat_id; } });
    const b = scripted(`mock${names++}`, [{ text: "Shall I place it?" }]);
    await runTurn({ userId, chatId, text: "aa kar order", providers: [b.provider], emit: () => {} }); // misheard: not a yes
    const events: GenieEvent[] = [];
    const c = scripted(`mock${names++}`, [{ calls: [["place_order", {}]] }, { text: "Placed." }]);
    await runTurn({ userId, chatId, text: "haan kar do", providers: [c.provider], emit: (e) => events.push(e) });
    expect(events.some((e) => e.type === "order")).toBe(true);
  });
  it("does not open another user's chat", async () => {
    const [a, b] = [await newUser(), await newUser()];
    const { chatId } = await turn(a.userId, "hi", [{ text: "hi" }]);
    await expect(turn(b.userId, "hi", [{ text: "hi" }], chatId)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
