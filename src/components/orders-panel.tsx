"use client";

import { useEffect, useRef, useState } from "react";
import type { CartOutput, OrderOutput, PlaceOutput } from "@/contract";
import type { ReorderResult } from "@/services/reorder";
import { api, STATUS_TEXT } from "./client";

const when = (iso: string) => new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
}).format(new Date(iso));

/** Past orders, each with an "Order again" button that refills the bill and asks for a yes. */
export function OrdersPanel({ orders, cart, onCart, onOrder }: {
  orders: OrderOutput[]; cart: CartOutput | null; onCart: (c: CartOutput) => void; onOrder: (o: OrderOutput) => void;
}) {
  const [again, setAgain] = useState<(ReorderResult & { from: string }) | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [second, setSecond] = useState<PlaceOutput | null>(null); // asked again above ₹2,000 or the budget
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const card = useRef<HTMLElement>(null);
  useEffect(() => { card.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [again]);

  async function orderAgain(order: OrderOutput) {
    if (cart?.items.length && !window.confirm("This replaces what is in your bill now. Continue?")) return;
    setBusy(order.order_id); setError(""); setSecond(null);
    try {
      const result = await api<ReorderResult>(`/api/orders/${order.order_id}/reorder`, "POST");
      setAgain({ ...result, from: order.restaurant });
      onCart(result.cart);
    } catch (e) { setError((e as Error).message); }
    setBusy(null);
  }

  async function place(confirmation_id: string) {
    setBusy("place"); setError("");
    try {
      const result = await api<PlaceOutput>("/api/orders", "POST", { confirmation_id });
      if (result.placed) {
        setAgain(null); setSecond(null);
        onOrder(result.order!);
        onCart(await api<CartOutput>("/api/cart"));
      } else setSecond(result);
    } catch (e) {
      setError(`${(e as Error).message} Tap Order again to start over.`);
      setAgain(null); setSecond(null);
    }
    setBusy(null);
  }

  return (
    <>
      {again && (
        <section className="again" aria-live="polite" ref={card}>
          <h2>{again.preview ? `Order again from ${again.from}?` : "Nothing could be added"}</h2>
          {again.skipped.map((s) => <p key={s.name} className="problem">Left out {s.name}: {s.reason}</p>)}
          {again.preview && !second && (
            <>
              <p>{again.preview.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</p>
              <p>₹{again.preview.total}, about {again.preview.eta_minutes} minutes, to {again.preview.delivery_address}</p>
              <div className="answer">
                <button className="primary" disabled={busy !== null} onClick={() => place(again.preview!.confirmation_id)}>Yes, order for ₹{again.preview.total}</button>
                <button className="secondary" onClick={() => setAgain(null)}>Not now</button>
              </div>
            </>
          )}
          {second && (
            <>
              <p className="problem">{second.message.replace(/ Ask the user again.*$/, "").replaceAll("the user's", "your")}</p>
              <div className="answer">
                <button className="primary" disabled={busy !== null} onClick={() => place(second.confirmation_id!)}>Yes, I'm sure: ₹{second.total}</button>
                <button className="secondary" onClick={() => { setAgain(null); setSecond(null); }}>Cancel</button>
              </div>
            </>
          )}
          {!again.preview && <button className="link" onClick={() => setAgain(null)}>Close</button>}
        </section>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {orders.length > 0 && (
        <section className="history">
          <h2>Your orders</h2>
          <ul>
            {(showAll ? orders : orders.slice(0, 3)).map((o) => (
              <li key={o.order_id} className={o.status === "CANCELLED" ? "cancelled" : undefined}>
                <div className="history-line"><strong>{o.restaurant}</strong><span>₹{o.total}</span></div>
                <p>{o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</p>
                <div className="history-line">
                  <span className="muted">
                    {when(o.placed_at)}, {o.status === "CANCELLED" ? <strong className="cancel-tag">cancelled, not charged</strong> : STATUS_TEXT[o.status]?.toLowerCase()}
                  </span>
                  <button className="link" disabled={busy !== null} onClick={() => orderAgain(o)}>
                    {busy === o.order_id ? "Adding…" : "Order again"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {orders.length > 3 && (
            <button className="link more" onClick={() => setShowAll(!showAll)}>{showAll ? "Show fewer" : `Show ${orders.length - 3} more`}</button>
          )}
        </section>
      )}
    </>
  );
}
