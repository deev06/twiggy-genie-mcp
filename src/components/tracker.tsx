"use client";

import { useEffect, useState } from "react";
import type { OrderOutput } from "@/contract";
import { Scooter } from "./art";
import { api, STATUS_TEXT } from "./client";

const STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"] as const;
const SHORT: Record<string, string> = { PLACED: "Placed", ACCEPTED: "Accepted", PREPARING: "Cooking", OUT_FOR_DELIVERY: "On the way", DELIVERED: "Delivered" };

/**
 * The order's timeline: five stops, with Genie's scooter at the current one. On the way, the scooter
 * moves toward the door as the expected arrival time comes closer.
 * `owner` is false for a group member who is not the host: they see the status but cannot cancel.
 */
export function Tracker({ order, onChange, onClose, owner = true }: {
  order: OrderOutput; onChange: (o: OrderOutput) => void; onClose?: () => void; owner?: boolean;
}) {
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const final = order.status === "DELIVERED" || order.status === "CANCELLED";
  useEffect(() => {
    if (!owner || final) return; // members follow by refreshing the group
    const source = new EventSource(`/api/orders/${order.order_id}/events`);
    source.onmessage = (e) => onChange(JSON.parse(e.data));
    return () => source.close();
  }, [order.order_id, owner, final, onChange]);
  useEffect(() => {
    if (final) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [final]);

  const at = STEPS.indexOf(order.status as (typeof STEPS)[number]);
  const arriveAt = new Date(order.arrives_at).getTime();
  const leftAt = new Date(order.timeline.find((t) => t.status === "OUT_FOR_DELIVERY")?.at ?? order.placed_at).getTime();
  const onTheWay = order.status === "OUT_FOR_DELIVERY";
  const ride = onTheWay ? 0.85 * Math.min(1, Math.max(0, (now - leftAt) / Math.max(1, arriveAt - leftAt))) : 0;
  const position = at < 0 ? 0 : (at + ride) / (STEPS.length - 1); // 0 at the first stop, 1 at the door

  return (
    <section className={`tracker status-${order.status.toLowerCase()}`} aria-live="polite">
      <header className="tracker-head">
        <div>
          <h2>{STATUS_TEXT[order.status]}</h2>
          <p>{order.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")} from {order.restaurant}</p>
        </div>
        {!final && <p className="tracker-eta"><strong>~{order.eta_minutes} min</strong><small>sped up for the demo</small></p>}
        {final && onClose && <button className="tracker-close" onClick={onClose} aria-label="Hide this order">✕</button>}
      </header>
      {at >= 0 && (
        <div className="timeline" style={{ "--pos": position } as React.CSSProperties}>
          <div className="rail"><div className="rail-done" /></div>
          <div className="pin"><Scooter moving={onTheWay} /></div>
          <ol>
            {STEPS.map((s, i) => (
              <li key={s} className={i < at ? "done" : i === at ? "now" : ""} aria-current={i === at ? "step" : undefined}>
                <span className="stop" aria-hidden="true" />
                <span className="stop-label">{SHORT[s]}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {owner && order.can_cancel && (
        <button className="link" onClick={() => api<OrderOutput>(`/api/orders/${order.order_id}/cancel`, "POST").then(onChange, (e) => setError(e.message))}>Cancel this order</button>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
