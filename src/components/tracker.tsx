"use client";

import { useEffect, useState } from "react";
import type { OrderOutput } from "@/contract";
import { api, STATUS_TEXT } from "./client";

const STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];

/** `owner` is false for a group member who is not the host: they see the status but cannot cancel. */
export function Tracker({ order, onChange, owner = true }: { order: OrderOutput; onChange: (o: OrderOutput) => void; owner?: boolean }) {
  const [error, setError] = useState("");
  const done = !owner || order.status === "DELIVERED" || order.status === "CANCELLED"; // members follow by refreshing the group
  useEffect(() => {
    if (done) return;
    const source = new EventSource(`/api/orders/${order.order_id}/events`);
    source.onmessage = (e) => onChange(JSON.parse(e.data));
    return () => source.close();
  }, [order.order_id, done, onChange]);

  const at = STEPS.indexOf(order.status);
  return (
    <section className="tracker">
      <h2>{STATUS_TEXT[order.status]}</h2>
      <p>{order.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")} from {order.restaurant}</p>
      {at >= 0 && (
        <ol>{STEPS.map((s, i) => <li key={s} className={i <= at ? "reached" : ""} aria-current={i === at ? "step" : undefined}>{STATUS_TEXT[s]}</li>)}</ol>
      )}
      {owner && order.can_cancel && (
        <button className="link" onClick={() => api<OrderOutput>(`/api/orders/${order.order_id}/cancel`, "POST").then(onChange, (e) => setError(e.message))}>Cancel this order</button>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
