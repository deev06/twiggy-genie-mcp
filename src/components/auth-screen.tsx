"use client";

import { useState, type FormEvent } from "react";
import { GenieDabba } from "./art";
import { api, type Account } from "./client";
import { ProfileFields, readProfile } from "./profile-fields";

/** Read by the chat once it opens, so a wish typed here is sent straight away. */
export const FIRST_WISH = "genie-first-wish";
const EXAMPLES = ["Kuch spicy mangwao, 300 ke andar", "Paneer for two", "Something sweet under ₹150"];

/** `invite`: opened from a group order link, so the page offers to join instead of taking a wish. */
export function AuthScreen({ onDone, invite = false }: { onDone: (a: Account) => void; invite?: boolean }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [wish, setWish] = useState("");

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
    <div className="landing">
      <header className="landing-bar">
        <p className="wordmark">Genie <span>by Twiggy</span></p>
        <nav>
          {!invite && <a href="/trick">Try to trick Genie</a>}
          <a href="#account">Log in</a>
        </nav>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <h1>{invite ? "Join the group order." : "Wish for it. We'll pack it."}</h1>
          <p className="hero-lede">
            {invite
              ? "Add your own dishes to your friend's order. Genie checks each one against your diet and allergies, and only the host can place it."
              : "Tell Genie what you are hungry for, in English or Hinglish. He checks every dish against your diet, allergies and budget, and nothing leaves the kitchen until you say yes."}
          </p>
          {invite ? (
            <button className="wish-go" disabled={busy} onClick={() => run("/api/auth/demo")}>{busy ? "Joining…" : "Join as a guest"}</button>
          ) : (<>
          <form className="wish" onSubmit={makeWish}>
            <input value={wish} onChange={(e) => setWish(e.target.value)} maxLength={300} aria-label="What are you hungry for?"
              placeholder="Something spicy under ₹300" />
            <button className="wish-go" disabled={busy}>{busy ? "Packing…" : "Pack my dabba"}</button>
          </form>
          <ul className="wish-examples" aria-label="Examples">
            {EXAMPLES.map((x) => <li key={x}><button type="button" onClick={() => setWish(x)}>{x}</button></li>)}
          </ul>
          </>)}
          <p className="as-guest">You will order as a guest: vegetarian, allergic to peanuts, in Bengaluru, up to ₹500 an order.</p>
        </div>
        <div className="hero-art">
          <GenieDabba className={wish ? "open" : ""} />
        </div>
      </section>

      {!invite && <a className="proof" href="/trick">
        <strong>An outside AI tried 15 trick orders on Genie&apos;s tools. None broke a rule.</strong>
        <span>Allergies, diets and budgets are enforced in code, not left to the AI. Try to trick him yourself.</span>
      </a>}

      <section className="panel account" id="account">
        <form onSubmit={submit}>
          <h2>{mode === "login" ? "Log in" : "Create your account"}</h2>
          {mode === "signup" && <label>Name<input name="name" required maxLength={80} autoComplete="name" /></label>}
          <label>Email<input name="email" type="email" required autoComplete="email" /></label>
          <label>Password<input name="password" type="password" required minLength={mode === "signup" ? 8 : undefined}
            autoComplete={mode === "signup" ? "new-password" : "current-password"} /></label>
          {mode === "signup" && <ProfileFields />}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary wide" disabled={busy}>{mode === "login" ? "Log in" : "Create account"}</button>
        </form>
        <button className="link" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(""); }}>
          {mode === "login" ? "New here? Create an account with your own diet and allergies" : "Already have an account? Log in"}
        </button>
        <button className="link" disabled={busy} onClick={() => run("/api/auth/demo")}>Or just look around as a guest</button>
      </section>
    </div>
  );
}
