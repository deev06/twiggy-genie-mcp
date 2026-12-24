"use client";

import { useEffect, useState } from "react";
import type { CartOutput } from "@/contract";
import { api } from "./client";

type Mine = { code: string; status: "open" | "placed"; restaurant: string }[];

/** Starts a group order from the restaurant in the bill, and lists groups still open. */
export function GroupStart({ cart }: { cart: CartOutput | null }) {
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
  if (!cart?.restaurant && !open.length) return null;
  return (
    <section className="group-start">
      {cart?.restaurant && (
        <button className="secondary" disabled={busy} onClick={() => start(cart.restaurant!.restaurant_id)}>
          Order with friends from {cart.restaurant.name}
        </button>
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
