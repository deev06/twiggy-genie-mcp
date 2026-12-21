"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import type { GenieEvent } from "@/agent/genie";
import type { CartOutput, OrderOutput } from "@/contract";
import { api, STATUS_TEXT, streamPost } from "./client";

type ToolStep = { id: string; name: string; args: unknown; ok?: boolean; data?: any; ms?: number };
type Message = { role: "user" | "genie" | "news"; text: string; steps: ToolStep[]; failed?: boolean };

const blank = (role: Message["role"], text = ""): Message => ({ role, text, steps: [] });

function suggestions() {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format(new Date()));
  if (hour >= 5 && hour < 11) return ["A light South Indian breakfast", "Idli, under ₹250", "Kuch healthy, jaldi chahiye"];
  if (hour >= 11 && hour < 16) return ["Something spicy for lunch under ₹300", "Halka sa lunch mangwao", "A healthy bowl in 40 minutes"];
  if (hour >= 16 && hour < 19) return ["Chai-time snacks", "Kuch chatpata, 200 ke andar", "Something sweet"];
  if (hour >= 19 && hour < 23) return ["Dinner for two under ₹700", "Aaj kuch spicy khana hai", "A dosa in 40 minutes"];
  return ["A late-night snack", "Bhook lagi hai, kuch jaldi aane wala", "Something sweet under ₹250"];
}

export function Chat({ name, cart, news, onCart, onOrder }: {
  name: string; cart: CartOutput | null; news: OrderOutput | null; onCart: (c: CartOutput) => void; onOrder: (o: OrderOutput) => void;
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatId, setChatId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewTotal, setPreviewTotal] = useState<number | null>(null); // a preview waiting for a yes
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    api<{ chat_id: string | null; messages: { role: string; text: string }[] }>("/api/chat").then((c) => {
      setChatId(c.chat_id);
      setMessages((now) => (now.length ? now : c.messages.map((m) => blank(m.role === "user" ? "user" : "genie", m.text))));
    }, () => {});
  }, []);
  useEffect(() => { if (news) setMessages((m) => [...m, blank("news", `${STATUS_TEXT[news.status]}: ${news.restaurant}`)]); }, [news]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [messages, busy]);
  // Editing the bill by hand makes the preview out of date, so its Yes button goes away.
  useEffect(() => { if (previewTotal !== null && cart && cart.total !== previewTotal && !busy) setPreviewTotal(null); }, [cart, previewTotal, busy]);

  async function send(text: string) {
    text = text.trim();
    if (!text || busy) return;
    setDraft("");
    setBusy(true);
    setPreviewTotal(null);
    setMessages((m) => [...m, blank("user", text), blank("genie")]);
    const reply = (change: (m: Message) => Message) => setMessages((all) => {
      const i = all.findLastIndex((m) => m.role === "genie");
      return all.map((m, j) => (j === i ? change(m) : m));
    });
    let kept = ""; // text from finished steps, safe from discard_text
    let step = "";
    const show = () => { const t = kept + step; reply((m) => ({ ...m, text: t })); };
    try {
      await streamPost<GenieEvent>("/api/chat", { chat_id: chatId, message: text }, (e) => {
        if (e.type === "chat") setChatId(e.chat_id);
        else if (e.type === "text") { step += e.delta; show(); }
        else if (e.type === "discard_text") { step = ""; show(); }
        else if (e.type === "tool_call") {
          if (step) { kept += `${step.trim()}\n\n`; step = ""; }
          reply((m) => ({ ...m, steps: [...m.steps, { id: e.id, name: e.name, args: e.args }] }));
        } else if (e.type === "tool_result") {
          reply((m) => ({ ...m, steps: m.steps.map((s) => (s.id === e.id ? { ...s, ok: e.ok, data: e.data, ms: e.ms } : s)) }));
        } else if (e.type === "cart") onCart(e.cart);
        else if (e.type === "preview") setPreviewTotal(e.preview.total);
        else if (e.type === "order") { onOrder(e.order); setPreviewTotal(null); }
        else if (e.type === "error") { setPreviewTotal(null); reply((m) => ({ ...m, text: e.message, failed: true })); }
      });
    } catch (e) {
      reply((m) => ({ ...m, text: (e as Error).message, failed: true }));
    }
    setBusy(false);
  }
  function submit(e: FormEvent) { e.preventDefault(); send(draft); }

  return (
    <main className="chat">
      <div className="messages">
        {!messages.length && (
          <div className="opening">
            <h2>What are we eating, {name.split(" ")[0]}?</h2>
            <ul>{suggestions().map((s) => <li key={s}><button onClick={() => send(s)}>{s}</button></li>)}</ul>
          </div>
        )}
        {messages.map((m, i) => (
          <article key={i} className={`message ${m.role}${m.failed ? " failed" : ""}`}>
            {m.steps.length > 0 && <Trace steps={m.steps} />}
            {m.text ? <p>{m.text.replaceAll("**", "")}</p> : m.role === "genie" && busy && i === messages.length - 1 && <p className="thinking">Genie is on it…</p>}
          </article>
        ))}
        {previewTotal !== null && !busy && (
          <div className="answer">
            <button className="primary" onClick={() => send("Yes, place the order")}>Yes, order for ₹{previewTotal}</button>
            <button className="secondary" onClick={() => send("No, not yet")}>Not yet</button>
          </div>
        )}
        <div ref={end} />
      </div>
      <form className="composer" onSubmit={submit}>
        <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={1000} placeholder="Something spicy under ₹300, no peanuts" aria-label="Message Genie" autoFocus />
        <button className="primary" disabled={busy || !draft.trim()}>Send</button>
      </form>
    </main>
  );
}

function describe({ name, args, ok, data }: ToolStep): string {
  const a = args as Record<string, any>;
  const failed = ok === false;
  switch (name) {
    case "search_restaurants": {
      const what = [a.query, a.cuisine].filter(Boolean).join(", ") || "all menus";
      return ok ? `Searched ${what}: ${data.total_matching_dishes} safe dishes` : `Searching ${what}`;
    }
    case "get_menu": return ok ? `Read the menu of ${data.restaurant.name}` : "Reading a menu";
    case "add_to_cart": return failed ? data.message : ok ? `Added ${data.items.find((i: any) => i.dish_id === a.dish_id)?.name ?? "a dish"}` : "Adding a dish";
    case "update_cart_item": return failed ? data.message : a.quantity === 0 ? "Removed a dish" : `Changed a quantity to ${a.quantity}`;
    case "clear_cart": return "Emptied the cart";
    case "view_cart": return "Checked the cart";
    case "preview_order": return failed ? `Could not preview: ${data.message}` : ok ? `Checked everything again: ₹${data.total}` : "Checking the order";
    case "place_order": return failed ? `Not ordered: ${data.message}` : ok ? (data.placed ? "Placed the order" : "Held the order for a second yes") : "Placing the order";
    case "track_order": return ok ? `Checked the order: ${STATUS_TEXT[data.status]}` : "Checking the order";
    case "cancel_order": return failed ? `Not cancelled: ${data.message}` : "Cancelled the order";
    case "list_past_orders": return "Looked at your past orders";
    default: return name;
  }
}

/** What Genie did, in plain words. Each line opens to show the exact tool call. */
function Trace({ steps }: { steps: ToolStep[] }) {
  return (
    <ul className="trace">
      {steps.map((s) => (
        <li key={s.id} className={s.ok === undefined ? "running" : s.ok ? "ok" : "blocked"}>
          <details>
            <summary>{describe(s)}</summary>
            <pre>{`${s.name}(${JSON.stringify(s.args, null, 2)})${s.ms === undefined ? "" : `\n\n${s.ms} ms\n${JSON.stringify(s.data, null, 2).slice(0, 4000)}`}`}</pre>
          </details>
        </li>
      ))}
    </ul>
  );
}
