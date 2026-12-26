"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import type { GenieEvent } from "@/agent/genie";
import type { CartOutput, OrderOutput } from "@/contract";
import { Doodle, GenieAvatar, Shield, type DoodleKind } from "./art";
import { FIRST_WISH } from "./auth-screen";
import { api, STATUS_TEXT, streamPost } from "./client";
import { speak, stopSpeaking, useListening, type VoiceLang, useVoices, shortName } from "./voice";

type ToolStep = { id: string; name: string; args: unknown; ok?: boolean; data?: any; ms?: number };
type Message = { role: "user" | "genie" | "news"; text: string; steps: ToolStep[]; failed?: boolean; retry?: string };

const blank = (role: Message["role"], text = ""): Message => ({ role, text, steps: [] });

export function Chat({ name, cart, news, onCart, onOrder, onStopped, onTurnEnd, tracker, extras }: {
  name: string; cart: CartOutput | null; news: OrderOutput | null; onCart: (c: CartOutput) => void; onOrder: (o: OrderOutput) => void;
  onStopped: () => void;
  onTurnEnd: () => void; // an order may have been placed or cancelled, so the history is reloaded
  tracker?: ReactNode; // the live order, shown under the conversation
  extras?: ReactNode; // shown next to Voice settings, under the message bar
}) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [chatId, setChatId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewTotal, setPreviewTotal] = useState<number | null>(null); // a preview waiting for a yes
  const [ideas, setIdeas] = useState<{ note: string | null; ideas: string[] } | null>(null);
  const [lang, setLang] = useState<VoiceLang>("en-IN");
  const [speakReplies, setSpeakReplies] = useState(false);
  const spokeLast = useRef(false); // the last message was spoken, so answer aloud and listen again
  const [speaking, setSpeaking] = useState(false);
  const stillSpeaking = useRef(false);
  const turn = useRef<AbortController | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const voice = useListening(lang, (heard) => { spokeLast.current = true; send(heard); });

  useEffect(() => {
    setSpeakReplies(localStorage.getItem("genie-speak") === "1");
    setLang(localStorage.getItem("genie-lang") === "hi-IN" ? "hi-IN" : "en-IN");
    api<{ note: string | null; ideas: string[] }>("/api/suggestions").then(setIdeas, () => {});
  }, []);
  useEffect(() => { localStorage.setItem("genie-speak", speakReplies ? "1" : "0"); if (!speakReplies) stopSpeaking(); }, [speakReplies]);
  useEffect(() => { localStorage.setItem("genie-lang", lang); }, [lang]);
  const voices = useVoices(lang);
  const [voiceURI, setVoiceURI] = useState("");
  useEffect(() => { setVoiceURI(localStorage.getItem(`genie-voice-${lang}`) ?? ""); }, [lang]);
  function chooseVoice(uri: string) {
    setVoiceURI(uri);
    localStorage.setItem(`genie-voice-${lang}`, uri);
    speak(lang === "hi-IN" ? "नमस्ते, आज क्या खाएँगे?" : "Hi, what are we eating today?", lang, undefined, uri);
  }

  useEffect(() => {
    api<{ chat_id: string | null; messages: { role: string; text: string }[] }>("/api/chat").then((c) => {
      setChatId(c.chat_id);
      setMessages((now) => (now.length ? now : c.messages.map((m) => blank(m.role === "user" ? "user" : "genie", m.text))));
      const wish = sessionStorage.getItem(FIRST_WISH); // typed on the landing page before signing in
      if (wish) { sessionStorage.removeItem(FIRST_WISH); send(wish); }
    }, () => {});
  }, []);
  // The tracker under the chat shows every step; the conversation only notes that an order arrived, once.
  useEffect(() => {
    if (news?.status !== "DELIVERED") return;
    const line = `${STATUS_TEXT[news.status]}: ${news.restaurant}`;
    setMessages((m) => (m.some((x) => x.role === "news" && x.text === line && m.indexOf(x) >= m.length - 3) ? m : [...m, blank("news", line)]));
  }, [news]);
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
    const byVoice = spokeLast.current;
    spokeLast.current = false;
    let kept = ""; // text from finished steps, safe from discard_text
    let step = "";
    let failed = false;
    const show = () => { const t = kept + step; reply((m) => ({ ...m, text: t })); };
    const controller = new AbortController();
    turn.current = controller;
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
        else if (e.type === "error") { failed = true; setPreviewTotal(null); reply((m) => ({ ...m, text: e.message, failed: true })); }
      }, controller.signal);
    } catch (e) {
      failed = true;
      if (controller.signal.aborted) {
        setPreviewTotal(null);
        reply((m) => ({ ...m, text: `${(kept + step).trim()}${kept + step ? "\n\n" : ""}Stopped. Nothing was ordered. Say or type it again.`, failed: true }));
        onStopped(); // a dish may have been added before the stop, so the bill is reloaded
      } else {
        // The browser lost the connection (Safari calls it "Load failed"). The server stops when that
        // happens and saves nothing, so sending the same message again is safe.
        reply((m) => ({ ...m, failed: true, retry: text,
          text: "The connection dropped before Genie could answer. Nothing was ordered." }));
        onStopped(); // a dish may have been added before the drop
      }
    }
    turn.current = null;
    setBusy(false);
    onTurnEnd();
    const said = (kept + step).trim();
    // A spoken message gets a spoken answer, then Genie listens again, like a phone call.
    // A typed one is read aloud only if the user turned that on.
    if (said && !failed && (byVoice || speakReplies)) {
      setSpeaking(true);
      stillSpeaking.current = true;
      // The mic is not turned on again afterwards: the user taps it when they want to talk.
      speak(said, lang, () => { stillSpeaking.current = false; setSpeaking(false); }, voiceURI);
    }
  }

  /** Stops whatever Genie is doing: thinking, running tools or talking. */
  function stopGenie() {
    turn.current?.abort();
    stillSpeaking.current = false;
    setSpeaking(false);
    stopSpeaking();
  }
  function submit(e: FormEvent) { e.preventDefault(); send(draft); }

  return (
    <main className="chat">
      <div className="messages">
        {!messages.length && (
          <div className="opening">
            <GenieAvatar className="opening-genie" />
            <h2>What are we eating, {name.split(" ")[0]}?</h2>
            {ideas?.note && <p className="weather">{ideas.note} right now.</p>}
            <ul className="ideas">{(ideas?.ideas ?? []).map((s) => (
              <li key={s}><button onClick={() => send(s)}><Doodle kind={doodleFor(s)} /><span>{s}</span></button></li>
            ))}</ul>
          </div>
        )}
        {messages.map((m, i) => (
          <article key={i} className={`message ${m.role}${m.failed ? " failed" : ""}`}>
            {m.role === "genie" && <GenieAvatar className={`msg-avatar${busy && i === messages.length - 1 ? " working" : ""}`} />}
            <div className="message-body">
            {m.steps.length > 0 && <Trace steps={m.steps} />}
            {m.text ? <p>{m.text.replaceAll("**", "")}</p> : m.role === "genie" && busy && i === messages.length - 1 && <Packing steps={m.steps} />}
            {m.role === "genie" && i === messages.length - 1 && !busy && <Options steps={m.steps} cart={cart} onPick={send} />}
            {m.retry && i === messages.length - 1 && !busy && (
              <button className="secondary retry" onClick={() => send(m.retry!)}>Try again</button>
            )}
            </div>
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
      {tracker && <div className="chat-tracker">{tracker}</div>}
      {voice.error && <p className="error composer-note" role="alert">{voice.error}</p>}
      {voice.listening && <p className="composer-note hint-line" aria-live="polite">Listening. Tap Done when you have finished, or just stop talking. Tap ✕ to cancel if it heard you wrong.</p>}
      <form className={`composer${voice.listening ? " listening" : ""}`} onSubmit={submit}>
        <div className="bar">
          {voice.supported && (
            <button type="button" className={`mic${voice.listening ? " on" : ""}`} disabled={busy}
              onClick={() => (voice.listening ? voice.cancel() : (stopGenie(), voice.start()))}
              aria-label={voice.listening ? "Cancel: discard what was heard" : "Speak your order"} aria-pressed={voice.listening}
              title={voice.listening ? "Cancel" : "Speak"}>
              {voice.listening ? <CancelIcon /> : <MicIcon />}
            </button>
          )}
          <input value={voice.listening ? voice.interim : draft} onChange={(e) => setDraft(e.target.value)} maxLength={1000}
            placeholder={voice.listening ? (lang === "hi-IN" ? "बोलिए…" : "Listening…") : "Something spicy under ₹300"}
            aria-label="Message Genie" readOnly={voice.listening} />
          {busy || speaking
            ? <button type="button" className="send stop" onClick={stopGenie} aria-label="Stop" title="Stop"><StopIcon /></button>
            : voice.listening
              ? <button type="button" className="send done" onClick={voice.done} aria-label="Done, send what I said" title="Done"><TickIcon /></button>
              : <button className="send" disabled={!draft.trim()} aria-label="Send" title="Send"><SendIcon /></button>}
        </div>
      </form>
      <div className="composer-extras">
      <details className="voice-options">
        <summary>Voice settings</summary>
        <label><input type="checkbox" checked={speakReplies} onChange={(e) => setSpeakReplies(e.target.checked)} /> Read replies aloud</label>
        <label>Voice language
          <select value={lang} onChange={(e) => setLang(e.target.value as VoiceLang)}>
            <option value="en-IN">English (India)</option>
            <option value="hi-IN">हिन्दी</option>
          </select>
        </label>
        {voices.length > 0 && (
          <label>Voice
            <select value={voices.some((v) => v.voiceURI === voiceURI) ? voiceURI : ""} onChange={(e) => chooseVoice(e.target.value)}>
              <option value="">Most natural ({shortName(voices[0]!)})</option>
              {voices.map((v) => <option key={v.voiceURI} value={v.voiceURI}>{shortName(v)}</option>)}
            </select>
          </label>
        )}
      </details>
      {extras}
      </div>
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

function CancelIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
      <rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}

/** What Genie did, in plain words. Each line opens to show the exact tool call. */
function Trace({ steps }: { steps: ToolStep[] }) {
  return (
    <ul className="trace">
      {steps.map((s) => (
        <li key={s.id} className={s.ok === undefined ? "running" : s.ok ? "ok" : "blocked"}>
          <details>
            <summary>{s.ok === false && <Shield />}{describe(s)}</summary>
            <pre>{`${s.name}(${JSON.stringify(s.args, null, 2)})${s.ms === undefined ? "" : `\n\n${s.ms} ms\n${JSON.stringify(s.data, null, 2).slice(0, 4000)}`}`}</pre>
          </details>
        </li>
      ))}
    </ul>
  );
}

/** While Genie works: what he is doing right now, with a shimmer. */
function Packing({ steps }: { steps: ToolStep[] }) {
  const last = steps.at(-1);
  const line = !last ? "Reading your wish" : last.ok === undefined ? describe(last) : "Writing your answer";
  return (
    <p className="packing" aria-live="polite">
      <span className="dots" aria-hidden="true"><i /><i /><i /></span>
      <span key={line} className="shimmer">{line}…</span>
    </p>
  );
}

/** A food drawing that matches a suggestion's words. */
function doodleFor(text: string): DoodleKind {
  const t = text.toLowerCase();
  if (/spicy|chilli|tikha|masala/.test(t)) return "chilli";
  if (/sweet|dessert|meetha|jalebi/.test(t)) return "jalebi";
  if (/chai|tea|coffee|breakfast|nashta/.test(t)) return "chai";
  if (/healthy|light|halka|salad|bowl/.test(t)) return "leaf";
  if (/dosa|idli|south/.test(t)) return "dosa";
  if (/snack|samosa|chaat|street/.test(t)) return "samosa";
  if (/thali|lunch|dinner|meal/.test(t)) return "thali";
  return "tiffin";
}

type Found = { dish_id: string; name: string; price: number; veg_type: string; spice_level: number; rating: number; eta_minutes: number; restaurant: string };

/**
 * The other dishes Genie's search found, so the user can see the choice he made and pick another.
 * Picking one asks Genie, so it still goes through the usual preview and yes.
 */
function Options({ steps, cart, onPick }: { steps: ToolStep[]; cart: CartOutput | null; onPick: (text: string) => void }) {
  const search = steps.findLast((s) => s.name === "search_restaurants" && s.ok);
  if (!search) return null;
  const inCart = new Set(cart?.items.map((i) => i.dish_id));
  const seen = new Set<string>();
  const found: Found[] = (search.data.restaurants as { name: string; dishes: Omit<Found, "restaurant">[] }[])
    .flatMap((r) => r.dishes.map((d) => ({ ...d, restaurant: r.name })))
    .filter((d) => !inCart.has(d.dish_id) && !seen.has(`${d.name}|${d.restaurant}`) && seen.add(`${d.name}|${d.restaurant}`))
    .slice(0, 8);
  if (!found.length) return null;
  return (
    <section className="options" aria-label="Other options Genie found">
      <h3>Other options Genie found</h3>
      <ul>
        {found.map((d) => (
          <li key={d.dish_id}>
            <p className="option-name"><span className={`mark mark-${d.veg_type === "veg" ? "veg" : d.veg_type === "egg" ? "egg" : "nonveg"}`} aria-hidden="true" />{d.name}</p>
            <p className="option-where">{d.restaurant}</p>
            <p className="option-facts"><b>₹{d.price}</b><span>{d.spice_level >= 4 ? "Spicy" : d.spice_level <= 2 ? "Mild" : "Medium"} {d.spice_level}/5</span><span>★ {d.rating}</span><span>{d.eta_minutes} min</span></p>
            <button className="secondary" onClick={() => onPick(`I'd like the ${d.name} from ${d.restaurant} instead`)}>Pick this</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SendIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 19V5M5 12l7-7 7 7" />
    </svg>
  );
}
function StopIcon() {
  return <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2.5" fill="currentColor" /></svg>;
}
function TickIcon() {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5l4.5 4.5L19 7" />
    </svg>
  );
}
