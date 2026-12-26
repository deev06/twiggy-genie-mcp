"use client";

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { Doodle, GenieDabba, GeniePeek, Shield, type DoodleKind } from "./art";
import { api, type Account } from "./client";
import { ProfileFields, readProfile } from "./profile-fields";

/** Read by the chat once it opens, so a wish typed here is sent straight away. */
export const FIRST_WISH = "genie-first-wish";
const EXAMPLES = ["Kuch spicy mangwao, 300 ke andar", "Paneer for two", "Something sweet under ₹150"];
const MARQUEE = ["Kuch spicy mangwao", "Paneer for two", "Halka sa lunch", "No peanuts, please", "Chai aur samosa", "Biryani under ₹300", "Make it two", "Something less spicy"];

/** Food drawings floating around the hero. depth sets how far each one drifts with the pointer. */
const FLOATERS: { kind: DoodleKind; top: string; left: string; size: number; depth: number; turn: number }[] = [
  { kind: "chilli", top: "12%", left: "48%", size: 64, depth: 22, turn: -18 },
  { kind: "samosa", top: "70%", left: "52%", size: 70, depth: 34, turn: 12 },
  { kind: "chai", top: "8%", left: "88%", size: 58, depth: 16, turn: 8 },
  { kind: "jalebi", top: "78%", left: "90%", size: 66, depth: 28, turn: 0 },
  { kind: "leaf", top: "44%", left: "94%", size: 52, depth: 12, turn: 24 },
  { kind: "dosa", top: "86%", left: "6%", size: 72, depth: 20, turn: -10 },
  { kind: "lemon", top: "4%", left: "30%", size: 44, depth: 10, turn: 30 },
];

/** `invite`: opened from a group order link, so the page offers to join instead of taking a wish. */
export function AuthScreen({ onDone, invite = false }: { onDone: (a: Account) => void; invite?: boolean }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [wish, setWish] = useState("");
  const root = useRef<HTMLDivElement>(null);

  // Genie's eyes and the floating food follow the pointer, and the hero stops moving once it is scrolled away.
  useEffect(() => {
    const landing = root.current;
    const el = landing?.querySelector<HTMLElement>(".hero");
    if (!landing || !el) return;
    let visible = true;
    const seen = new IntersectionObserver(([entry]) => {
      visible = entry!.isIntersecting;
      landing.classList.toggle("hero-off", !visible);
    });
    seen.observe(el);
    // the how-it-works steps play once, when they first come into view
    const journey = landing.querySelector<HTMLElement>(".journey");
    const reveal = new IntersectionObserver(([entry]) => {
      if (!entry!.isIntersecting) return;
      journey!.classList.replace("waiting", "shown");
      reveal.disconnect();
    }, { threshold: 0.25 });
    if (journey) { journey.classList.add("waiting"); reveal.observe(journey); }
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !matchMedia("(pointer: fine)").matches) return () => { seen.disconnect(); reveal.disconnect(); };
    let frame = 0;
    const move = (e: PointerEvent) => {
      if (!visible) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.style.setProperty("--look-x", ((e.clientX / innerWidth) * 2 - 1).toFixed(3));
        el.style.setProperty("--look-y", ((e.clientY / innerHeight) * 2 - 1).toFixed(3));
      });
    };
    addEventListener("pointermove", move);
    return () => { seen.disconnect(); reveal.disconnect(); removeEventListener("pointermove", move); cancelAnimationFrame(frame); };
  }, []);

  async function run(path: string, body?: unknown) {
    setBusy(true);
    setError("");
    try { onDone(await api<Account>(path, "POST", body)); }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const login = { email: form.get("email"), password: form.get("password") };
    if (mode === "login") run("/api/auth/login", login);
    else run("/api/auth/signup", { ...login, name: form.get("name"), profile: readProfile(form) });
  }
  function makeWish(e: FormEvent) {
    e.preventDefault();
    if (wish.trim()) sessionStorage.setItem(FIRST_WISH, wish.trim());
    run("/api/auth/demo");
  }

  return (
    <div className="landing" ref={root}>
      <header className="landing-bar">
        <p className="wordmark">Genie <span>by Twiggy</span></p>
        <nav>
          {!invite && <a href="/trick">Try to trick Genie</a>}
          <a href="#account" className="bar-cta">Log in</a>
        </nav>
      </header>

      <section className="hero">
        <div className="floaters" aria-hidden="true">
          {FLOATERS.map((f) => (
            <span key={f.kind} className="floater" style={{ top: f.top, left: f.left, width: f.size, "--depth": f.depth, "--turn": `${f.turn}deg` } as CSSProperties}>
              <Doodle kind={f.kind} />
            </span>
          ))}
        </div>
        <div className="hero-copy">
          <h1>{invite ? "Join the group order." : <>Wish for it.<br />We&apos;ll pack it.</>}</h1>
          <p className="hero-lede">
            {invite
              ? "Add your own dishes to your friend's order. Genie checks each one against your diet and allergies, and only the host can place it."
              : "Tell Genie what you are hungry for, in English or Hinglish. He checks every dish against your diet, allergies and budget, and nothing leaves the kitchen until you say yes."}
          </p>
          {invite ? (
            <button className="wish-go solo" disabled={busy} onClick={() => run("/api/auth/demo")}>{busy ? "Joining…" : "Join as a guest"}</button>
          ) : (
            <>
              <form className="wish" onSubmit={makeWish}>
                <input value={wish} onChange={(e) => setWish(e.target.value)} maxLength={300} aria-label="What are you hungry for?"
                  placeholder="Something spicy under ₹300" />
                <button className="wish-go" disabled={busy}>{busy ? "Packing…" : "Pack my dabba"}</button>
              </form>
              <ul className="wish-examples" aria-label="Examples">
                {EXAMPLES.map((x) => <li key={x}><button type="button" onClick={() => setWish(x)}>{x}</button></li>)}
              </ul>
              <p className="as-guest">You will order as a guest: vegetarian, allergic to peanuts, in Bengaluru, up to ₹500 an order.</p>
            </>
          )}
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        <div className="hero-art">
          <GenieDabba className={wish ? "open" : ""} />
          {!invite && (
            <p className="dabba-tag">
              <b>Genie is dressed like a Mumbai dabbawala.</b>
              <span>For over a century they have carried home-cooked lunch across Mumbai, famous for almost never reaching the wrong door. Genie brings that care to every city he delivers in.</span>
            </p>
          )}
        </div>
      </section>

      {!invite && (
        <>
          <div className="marquee" aria-hidden="true">
            <div className="marquee-track">
              {[...MARQUEE, ...MARQUEE].map((m, i) => <span key={i}>{m}<Doodle kind={(["chilli", "samosa", "chai", "jalebi"] as const)[i % 4]!} /></span>)}
            </div>
          </div>

          <section className="journey" aria-labelledby="journey-title">
            <h2 id="journey-title">How a wish becomes dinner</h2>
            <ol>
              <li className="step">
                <div className="mini mini-chat">
                  <p className="bubble you">ek paneer wrap, no peanuts</p>
                  <p className="bubble genie">Found 12 that are safe for you.</p>
                </div>
                <h3>You wish</h3>
                <p>Type it or say it, in English, Hindi or a bit of both.</p>
              </li>
              <li className="step">
                <div className="mini mini-check">
                  <p><span className="ok">✓</span> Paneer Kathi Roll <b>₹220</b></p>
                  <p className="blocked"><Shield /> Peanut Chikki Wrap <i>contains peanut</i></p>
                  <p><span className="ok">✓</span> Veg Frankie <b>₹180</b></p>
                </div>
                <h3>Genie checks</h3>
                <p>Every dish is checked in code against your diet, allergies and budget. The AI cannot skip it.</p>
              </li>
              <li className="step">
                <div className="mini mini-yes">
                  <p className="mini-total">₹220</p>
                  <span className="mini-btn">Yes, order it</span>
                  <span className="mini-stamp">Ordered</span>
                </div>
                <h3>You say yes</h3>
                <p>Nothing is ordered until you do, and big orders ask twice.</p>
              </li>
            </ol>
          </section>

          <a className="proof" href="/trick">
            <strong>An outside AI tried 15 trick orders on Genie&apos;s tools. None broke a rule.</strong>
            <span>Allergies, diets and budgets are enforced in code, not left to the AI. Try to trick him yourself.</span>
          </a>
        </>
      )}

      <section className="account" id="account">
        <div className="account-card">
          <GeniePeek />
          <div className="switch" role="tablist" aria-label="Log in or sign up">
            <button role="tab" aria-selected={mode === "login"} onClick={() => { setMode("login"); setError(""); }}>Log in</button>
            <button role="tab" aria-selected={mode === "signup"} onClick={() => { setMode("signup"); setError(""); }}>Sign up</button>
          </div>
          <h2>{mode === "login" ? "Welcome back." : "Tell Genie about you."}</h2>
          <p className="account-sub">{mode === "login" ? "Your diet, allergies and past orders are waiting." : "He uses this to keep every order safe for you."}</p>
          <form onSubmit={submit}>
            {mode === "signup" && <label>Name<input name="name" required maxLength={80} autoComplete="name" placeholder="What should Genie call you?" /></label>}
            <label>Email<input name="email" type="email" required autoComplete="email" placeholder="you@example.com" /></label>
            <label>Password<input name="password" type="password" required minLength={mode === "signup" ? 8 : undefined}
              autoComplete={mode === "signup" ? "new-password" : "current-password"} placeholder={mode === "signup" ? "At least 8 characters" : ""} /></label>
            {mode === "signup" && <ProfileFields />}
            {error && <p className="error" role="alert">{error}</p>}
            <button className="primary wide" disabled={busy}>{mode === "login" ? "Log in" : "Create my account"}</button>
          </form>
          <button className="link" disabled={busy} onClick={() => run("/api/auth/demo")}>Or look around as a guest</button>
        </div>
      </section>
    </div>
  );
}
