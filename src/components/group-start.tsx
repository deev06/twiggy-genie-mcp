"use client";

import { useEffect, useState } from "react";
import type { CartOutput } from "@/contract";
import { api } from "./client";

type Mine = { code: string; status: "open" | "placed" | "cancelled"; restaurant: string }[];

/**
 * Starts a group order from the restaurant in the bill, and lists groups still open.
 * `compact` is the one-line link under the message bar on phones.
 */
export function GroupStart({ cart, compact = false }: { cart: CartOutput | null; compact?: boolean }) {
  const [mine, setMine] = useState<Mine>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<Mine>("/api/groups").then(setMine, () => {}); }, []);

  async function start(restaurant_id: string) {
    setBusy(true); setError("");
    try { window.location.href = `/group/${(await api<{ code: string }>("/api/groups", "POST", { restaurant_id })).code}`; }
    catch (e) { setError((e as Error).message); setBusy(false); }
  }
  const open = mine.filter((g) => g.status === "open");
  const restaurant = cart?.restaurant;

  if (compact) {
    if (restaurant) return <button className="group-link" disabled={busy} onClick={() => start(restaurant.restaurant_id)}><PeopleIcon />Group order</button>;
    if (open[0]) return <a className="group-link" href={`/group/${open[0].code}`}><PeopleIcon />Open group order</a>;
    return null;
  }
  if (!restaurant && !open.length) return null;
  return (
    <section className="group-start">
      <div className="group-start-head"><span className="group-icon"><PeopleIcon /></span><h2>Ordering for friends too?</h2></div>
      {restaurant && (
        <>
          <p>Start a group order from <b>{restaurant.name}</b> and share the link. Everyone adds their own dishes, each checked against their own diet and allergies.</p>
          <button className="primary wide" disabled={busy} onClick={() => start(restaurant.restaurant_id)}>{busy ? "Starting…" : "Start a group order"}</button>
        </>
      )}
      {open.length > 0 && (
        <p className="muted">Open group orders: {open.map((g, i) => (
          <span key={g.code}>{i > 0 && ", "}<a href={`/group/${g.code}`}>{g.restaurant}</a></span>
        ))}</p>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

function PeopleIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="9" cy="8" r="3.2" /><path d="M3 19c.6-3.4 3-5 6-5s5.4 1.6 6 5" /><circle cx="17" cy="9" r="2.6" /><path d="M16.5 14.2c2.4.2 4 1.6 4.5 4.3" />
    </svg>
  );
}
