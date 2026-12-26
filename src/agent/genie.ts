import { and, asc, desc, eq } from "drizzle-orm";
import { streamText, type ModelMessage, type ToolSet } from "ai";
import type { CartOutput, OrderOutput, PlaceOutput, PreviewOutput } from "@/contract";
import { getDb } from "@/db";
import { chats, messages } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/ids";
import { getProfile } from "@/services/auth";
import { viewCart } from "@/services/cart";
import { getWeather } from "@/services/weather";
import { isClearYes } from "./consent";
import { costOf, recordSpend, withinBudget } from "./spend";
import { configuredProviders, withoutReasoning, type Provider } from "./models";
import { systemPrompt, type Pending } from "./prompt";
import { statedAllergens, statedMaxTotal } from "./stated-limits";
import { connectTools, guardArgs, type Limits, type ToolResult } from "./tools";

export type Usage = { input_tokens: number; output_tokens: number; cost_usd: number; tool_calls: number; latency_ms: number; models: string[] };
export type GenieEvent =
  | { type: "chat"; chat_id: string }
  | { type: "text"; delta: string }
  | { type: "discard_text" } // a provider failed part-way; the text of this step will be sent again
  | { type: "tool_call"; id: string; name: string; args: unknown }
  | { type: "tool_result"; id: string; name: string; ok: boolean; data: any; ms: number }
  | { type: "cart"; cart: CartOutput }
  | { type: "preview"; preview: PreviewOutput | (PlaceOutput & { confirmation_id: string }) }
  | { type: "order"; order: OrderOutput }
  | { type: "done"; usage: Usage }
  | { type: "error"; code: string; message: string };

type TurnMeta = { pending: Pending | null; placed: boolean; usage: Usage };
type StoredTurn = { role: "user" | "assistant" | "tool"; content: unknown; meta: unknown };

const MAX_STEPS = 10;
const STEP_TIMEOUT_MS = 40_000;
const FIRST_CHUNK_MS = Number(process.env.GENIE_FIRST_CHUNK_MS) || 15_000; // a model that has not started by then is stuck: try the next
// The chat route may run for 120 s (maxDuration), and the host cuts the reply off mid-sentence after that.
// A turn stops calling models after this long, so it always ends with a proper message instead.
const TURN_MS = Number(process.env.GENIE_TURN_MS) || 100_000;
const FULL_TURNS = 3; // older turns keep their text but drop tool data, to save tokens
const MAX_TURNS = 15;
const COOL_DOWN_MS = 30_000;
const MAX_COOL_DOWN_MS = 24 * 60 * 60_000;
const CART_CHANGES = new Set(["add_to_cart", "update_cart_item", "clear_cart"]);
const coolingDown = new Map<string, number>();
/** Stream parts that show the model is actually answering (the start markers come before it says anything). */
const ANSWERING = new Set(["text-delta", "reasoning-start", "reasoning-delta", "tool-input-start", "tool-call", "finish-step", "error"]);

async function openChat(userId: string, chatId?: string) {
  if (chatId) {
    const [chat] = await getDb().select().from(chats).where(and(eq(chats.id, chatId), eq(chats.userId, userId)));
    if (!chat) throw new AppError("NOT_FOUND", "Chat not found.");
    return chatId;
  }
  const id = newId("cht");
  await getDb().insert(chats).values({ id, userId });
  return id;
}

/** A turn is stored as one "user" row, then one "assistant" row holding every message the turn produced. */
function toModelMessages(rows: StoredTurn[]): ModelMessage[] {
  const recent = rows.slice(-MAX_TURNS * 2);
  return recent.flatMap((row, i): ModelMessage[] => {
    if (row.role === "user") return [{ role: "user", content: row.content as string }];
    const produced = row.content as ModelMessage[];
    if (recent.length - i <= FULL_TURNS * 2) return produced;
    const text = textOf(produced);
    return text ? [{ role: "assistant", content: text }] : [];
  });
}

export function textOf(produced: ModelMessage[]) {
  return produced.filter((m) => m.role === "assistant").flatMap((m) =>
    typeof m.content === "string" ? [m.content] : m.content.flatMap((p) => (p.type === "text" ? [p.text] : []))).join("\n").trim();
}

/** Allergens hold for the whole chat. A spending limit holds until an order is placed or a new one is stated. */
export function limitsFrom(rows: Pick<StoredTurn, "role" | "content" | "meta">[], text: string): Limits {
  const avoid = new Set(statedAllergens(text));
  let maxTotal: number | undefined;
  for (const row of rows) {
    if (row.role === "user") {
      for (const a of statedAllergens(row.content as string)) avoid.add(a);
      maxTotal = statedMaxTotal(row.content as string) ?? maxTotal;
    } else if ((row.meta as TurnMeta | null)?.placed) maxTotal = undefined;
  }
  return { avoidAllergens: [...avoid].sort(), maxTotal: statedMaxTotal(text) ?? maxTotal };
}

const pick = (tools: ToolSet, name: string): ToolSet => (tools[name] ? { [name]: tools[name] } : tools);

type Step = { text: string; calls: { id: string; name: string; input: Record<string, unknown> }[]; messages: ModelMessage[] };

/** One model call. Moves to the next provider on failure; the conversation so far carries over. */
async function runStep(
  providers: Provider[], request: { system: string; messages: ModelMessage[]; tools: ToolSet; forceTool?: string; deadline: number },
  usage: Usage, emit: (e: GenieEvent) => void, signal?: AbortSignal,
): Promise<Step> {
  const label = (p: Provider) => `${p.name}:${p.modelId}`;
  const affordable = (await Promise.all(providers.map(async (p) => ((await withinBudget(p)) ? p : null)))).filter((p) => p !== null);
  const ready = affordable.filter((p) => (coolingDown.get(label(p)) ?? 0) < Date.now());
  let lastError: unknown;
  const order = ready.length ? ready : affordable;
  for (const [i, provider] of order.entries()) {
    const left = request.deadline - Date.now();
    if (left <= 0) throw new Error("The turn ran out of time", { cause: lastError });
    let text = "";
    const last = i === order.length - 1;
    const stalled = new AbortController();
    // The last model has nothing to fall back on, so it gets the full step time.
    const watchdog = last ? undefined : setTimeout(() => stalled.abort(new Error("Model did not start answering")), FIRST_CHUNK_MS);
    try {
      const result = streamText({
        model: provider.model, instructions: request.system, messages: request.messages, temperature: 0.2,
        providerOptions: provider.options,
        // Some providers (Meta) refuse a forced tool. Offering only that tool has the same effect.
        tools: request.forceTool && !provider.forcesTools ? pick(request.tools, request.forceTool) : request.tools,
        toolChoice: request.forceTool && provider.forcesTools ? { type: "tool", toolName: request.forceTool } : "auto",
        // With another model to fall back on, moving on at once is faster than waiting to retry this one.
        maxRetries: last ? 1 : 0, maxOutputTokens: 2000,
        abortSignal: AbortSignal.any([AbortSignal.timeout(Math.min(STEP_TIMEOUT_MS, left)), stalled.signal, ...(signal ? [signal] : [])]),
        onError: () => {}, // errors are thrown from the stream below
      });
      const calls: Step["calls"] = [];
      for await (const part of result.stream) {
        if (ANSWERING.has(part.type)) clearTimeout(watchdog);
        if (part.type === "text-delta") { text += part.text; emit({ type: "text", delta: part.text }); }
        else if (part.type === "tool-call") calls.push({ id: part.toolCallId, name: part.toolName, input: (part.input ?? {}) as Record<string, unknown> });
        else if (part.type === "error") throw part.error;
        else if (part.type === "abort") throw new Error("Model call timed out");
      }
      if (!text.trim() && !calls.length) throw new Error("Model returned nothing");
      const [tokens, response] = await Promise.all([result.usage, result.response]);
      const [input, output] = [tokens.inputTokens ?? 0, tokens.outputTokens ?? 0];
      usage.input_tokens += input;
      usage.output_tokens += output;
      const cost = costOf(provider, input, output);
      usage.cost_usd += cost;
      // If spending cannot be recorded, the budget check also fails, so the paid provider stops being used.
      await recordSpend(provider, cost).catch((e) => console.error("could not record AI spend", e));
      if (!usage.models.includes(label(provider))) usage.models.push(label(provider));
      return { text, calls, messages: withoutReasoning(response.messages.filter((m) => m.role === "assistant")) };
    } catch (e) {
      // A failed or stopped call can still be billed, so count what was sent, roughly (4 characters a token).
      await recordSpend(provider, costOf(provider, (JSON.stringify(request.messages).length + request.system.length) / 4, 0)).catch(() => {});
      if (signal?.aborted) throw e;
      lastError = e;
      coolingDown.set(label(provider), Date.now() + coolDownFor(e));
      console.error(`model ${label(provider)} failed:`, e instanceof Error ? e.message : e);
      if (text) emit({ type: "discard_text" });
    } finally {
      clearTimeout(watchdog);
    }
  }
  throw new Error("Every model provider failed", { cause: lastError });
}

/**
 * How long to leave a failed model alone. A provider that is out of quota says when it will be back
 * ("Please retry in 2h52m55s", or a Retry-After header). Trying it again before then only adds seconds to every reply.
 */
export function coolDownFor(error: unknown): number {
  const e = error as { message?: string; responseHeaders?: Record<string, string>; lastError?: unknown };
  const inner = e?.lastError ? coolDownFor(e.lastError) : 0;
  const header = Number(e?.responseHeaders?.["retry-after"]);
  const m = /retry in (?:(\d+)h)?(?:(\d+)m)?(?:([\d.]+)s)?/i.exec(e?.message ?? "");
  const said = m && (m[1] || m[2] || m[3]) ? ((Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0)) * 60 + Number(m[3] ?? 0)) * 1000 : 0;
  return Math.min(MAX_COOL_DOWN_MS, Math.max(COOL_DOWN_MS, inner, Number.isFinite(header) ? header * 1000 : 0, said));
}

/** Runs one user turn and reports progress through `emit`. */
export async function runTurn(o: {
  userId: string; chatId?: string; text: string; emit: (e: GenieEvent) => void; providers?: Provider[]; signal?: AbortSignal;
}) {
  const { userId, text } = o;
  const started = Date.now();
  const providers = o.providers ?? configuredProviders();
  if (!providers.length) {
    o.emit({ type: "error", code: "LLM_UNAVAILABLE", message: "Genie is not connected to a language model yet. Ordering through MCP still works." });
    return;
  }
  const db = getDb();
  const chatId = await openChat(userId, o.chatId);
  o.emit({ type: "chat", chat_id: chatId });

  const history: StoredTurn[] = await db.select().from(messages).where(eq(messages.chatId, chatId)).orderBy(asc(messages.id));
  const lastMeta = history.at(-1)?.role === "assistant" ? (history.at(-1)!.meta as TurnMeta) : null;
  const waiting = lastMeta?.pending && new Date(lastMeta.pending.expires_at) > new Date() ? lastMeta.pending : null;
  const confirmed = waiting !== null && isClearYes(text);
  let approved = confirmed ? waiting : null; // spent on first use
  const limits = limitsFrom(history, text);

  const usage: Usage = { input_tokens: 0, output_tokens: 0, cost_usd: 0, tool_calls: 0, latency_ms: 0, models: [] };
  const produced: ModelMessage[] = [];
  // A preview the user has not answered yet stays approvable until the cart changes or it expires.
  // Without this, one unclear reply ("aa kar order", misheard) would make every later yes fail.
  let pending: Pending | null = confirmed ? null : waiting;
  let previewShown: PreviewOutput | null = null;
  let placed = false;
  const tools = await connectTools(userId);

  const say = (message: string) => {
    o.emit({ type: "text", delta: message });
    produced.push({ role: "assistant", content: message });
  };

  try {
    const [profile, cart] = await Promise.all([getProfile(userId), viewCart(userId)]);
    const weather = await getWeather(profile.city);
    const system = systemPrompt({ profile, cart, pending: waiting, confirmed, weather });
    const base: ModelMessage[] = [...toModelMessages(history), { role: "user", content: text }];

    for (let step = 0; ; step++) {
      if (step === MAX_STEPS) { say("Sorry, I could not finish that. Could you tell me a little more simply what you would like?"); break; }
      const result = await runStep(providers, {
        system, messages: [...base, ...produced], tools: tools.forModel(approved !== null),
        forceTool: approved && step === 0 ? "place_order" : undefined, deadline: started + TURN_MS,
      }, usage, o.emit, o.signal);
      produced.push(...result.messages);
      if (!result.calls.length) break;

      const outputs: { type: "tool-result"; toolCallId: string; toolName: string; output: { type: "json"; value: any } }[] = [];
      let changedCart: (typeof outputs)[number] | null = null;
      for (const call of result.calls) { // in order: later calls often depend on earlier ones
        if (o.signal?.aborted) throw new Error("Stopped by the user");
        const guarded = guardArgs(call.name, call.input, limits, approved);
        const args = "args" in guarded ? guarded.args : call.input;
        o.emit({ type: "tool_call", id: call.id, name: call.name, args });
        const t0 = Date.now();
        const res: ToolResult = "refusal" in guarded ? { ok: false, data: guarded.refusal } : await tools.call(call.name, args);
        usage.tool_calls++;
        o.emit({ type: "tool_result", id: call.id, name: call.name, ok: res.ok, data: res.data, ms: Date.now() - t0 });

        if (call.name === "place_order") approved = null;
        if (res.ok && CART_CHANGES.has(call.name)) { pending = null; previewShown = null; o.emit({ type: "cart", cart: res.data }); }
        if (res.ok && call.name === "preview_order") {
          previewShown = res.data as PreviewOutput;
          pending = { confirmation_id: res.data.confirmation_id, expires_at: res.data.expires_at, total: res.data.total, second: false };
          o.emit({ type: "preview", preview: res.data });
        }
        if (res.ok && call.name === "place_order") {
          const place = res.data as PlaceOutput;
          if (place.placed) {
            placed = true;
            o.emit({ type: "order", order: place.order! });
            o.emit({ type: "cart", cart: await viewCart(userId) });
          } else {
            pending = { confirmation_id: place.confirmation_id!, expires_at: place.expires_at!, total: place.total, second: true };
            o.emit({ type: "preview", preview: place as PlaceOutput & { confirmation_id: string } });
          }
        }
        outputs.push({
          type: "tool-result" as const, toolCallId: call.id, toolName: call.name,
          output: { type: "json" as const, value: res.ok ? res.data : { error: res.data } },
        });
        if (res.ok && CART_CHANGES.has(call.name)) changedCart = outputs.at(-1)!;
        if (call.name === "preview_order") changedCart = null; // the model previewed itself
      }
      // Every cart change is followed by a preview, so code runs it straight away instead of waiting a model call for it.
      // It is the same preview_order the model would call, through the same MCP tool and checks.
      if (changedCart && (changedCart.output.value as CartOutput).items?.length) {
        const id = `auto-preview-${step}`;
        o.emit({ type: "tool_call", id, name: "preview_order", args: {} });
        const t0 = Date.now();
        const res = await tools.call("preview_order", {});
        usage.tool_calls++;
        o.emit({ type: "tool_result", id, name: "preview_order", ok: res.ok, data: res.data, ms: Date.now() - t0 });
        if (res.ok) {
          previewShown = res.data as PreviewOutput;
          pending = { confirmation_id: res.data.confirmation_id, expires_at: res.data.expires_at, total: res.data.total, second: false };
          o.emit({ type: "preview", preview: res.data });
          changedCart.output.value = { ...changedCart.output.value, preview: res.data };
        } else {
          changedCart.output.value = { ...changedCart.output.value, preview_error: res.data };
        }
      }
      produced.push({ role: "tool", content: outputs });
    }

    // The user must see what they are agreeing to, even if the model forgot to say it.
    if (previewShown && !textOf(produced).replaceAll(",", "").includes(String(previewShown.total))) say(`\n\n${describePreview(previewShown)}`);
  } catch (e) {
    if (o.signal?.aborted) return;
    console.error("turn failed", e);
    pending = null; // the user may not have seen the preview, so it must not be approvable
    const message = placed ? "Your order was placed, but I had trouble writing a reply. You can track it below."
      : "Sorry, I am having trouble thinking right now. Nothing was ordered. Please try again in a minute.";
    produced.splice(0, produced.length, { role: "assistant", content: message });
    o.emit({ type: "error", code: "LLM_UNAVAILABLE", message });
  } finally {
    await tools.close();
  }

  usage.latency_ms = Date.now() - started;
  const meta: TurnMeta = { pending, placed, usage };
  await db.insert(messages).values([
    { chatId, role: "user", content: text },
    { chatId, role: "assistant", content: produced, meta },
  ]);
  o.emit({ type: "done", usage });
}

function describePreview(p: PreviewOutput) {
  const items = p.items.map((i) => `${i.quantity} × ${i.name} (₹${i.line_total})`).join("\n");
  return `${items}\nFrom ${p.restaurant?.name}\nTotal ₹${p.total}, about ${p.eta_minutes} minutes\nTo ${p.delivery_address}\n\nShall I place this order?`;
}

/** The latest chat, for restoring the page after a reload. */
export async function latestChat(userId: string) {
  const db = getDb();
  const [chat] = await db.select().from(chats).where(eq(chats.userId, userId)).orderBy(desc(chats.createdAt)).limit(1);
  if (!chat) return { chat_id: null, messages: [] };
  const rows = await db.select().from(messages).where(eq(messages.chatId, chat.id)).orderBy(asc(messages.id));
  return {
    chat_id: chat.id,
    messages: rows.map((r) => ({ role: r.role, text: r.role === "user" ? (r.content as string) : textOf(r.content as ModelMessage[]) })).filter((m) => m.text),
  };
}
