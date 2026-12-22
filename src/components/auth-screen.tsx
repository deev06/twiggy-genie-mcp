"use client";

import { useState, type FormEvent } from "react";
import { api, type Account } from "./client";
import { ProfileFields, readProfile } from "./profile-fields";

export function AuthScreen({ onDone }: { onDone: (a: Account) => void }) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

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

  return (
    <main className="welcome">
      <section className="pitch">
        <p className="wordmark">Genie <span>by Twiggy</span></p>
        <h1>Say what you feel like eating.</h1>
        <p>Genie finds it, checks it against your diet and allergies, and shows you the bill. Nothing is ordered until you say yes.</p>
        <blockquote>
          <p>Kuch spicy mangwao, 300 ke andar, no peanuts</p>
        </blockquote>
        <a className="pitch-link" href="/trick">Try to trick Genie into breaking the rules</a>
      </section>
      <section className="panel">
        <button className="primary wide" disabled={busy} onClick={() => run("/api/auth/demo")}>Try it as a guest</button>
        <p className="hint">You will be a vegetarian in Bengaluru with a peanut allergy. You can change that inside.</p>
        <form onSubmit={submit}>
          <h2>{mode === "login" ? "Log in" : "Create your account"}</h2>
          {mode === "signup" && <label>Name<input name="name" required maxLength={80} autoComplete="name" /></label>}
          <label>Email<input name="email" type="email" required autoComplete="email" /></label>
          <label>Password<input name="password" type="password" required minLength={mode === "signup" ? 8 : undefined}
            autoComplete={mode === "signup" ? "new-password" : "current-password"} /></label>
          {mode === "signup" && <ProfileFields />}
          {error && <p className="error" role="alert">{error}</p>}
          <button className="secondary wide" disabled={busy}>{mode === "login" ? "Log in" : "Create account"}</button>
        </form>
        <button className="link" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(""); }}>
          {mode === "login" ? "New here? Create an account" : "Already have an account? Log in"}
        </button>
      </section>
    </main>
  );
}
