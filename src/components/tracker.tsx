"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { OrderOutput } from "@/contract";
import { Home, Kitchen, Scooter } from "./art";
import { api, STATUS_TEXT } from "./client";

const STEPS = ["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"];
const ROAD = "M 40 118 C 100 150, 130 50, 195 82 S 285 118, 318 74";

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
    <section className={`tracker status-${order.status.toLowerCase()}`}>
      <h2>{STATUS_TEXT[order.status]}</h2>
      <p>{order.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")} from {order.restaurant}</p>
      {at >= 0 && <Route order={order} />}
      {at >= 0 && (
        <ol className="progress" aria-label="Progress">
          {STEPS.map((s, i) => <li key={s} className={i <= at ? "reached" : ""} aria-current={i === at ? "step" : undefined}><span>{STATUS_TEXT[s]}</span></li>)}
        </ol>
      )}
      {owner && order.can_cancel && (
        <button className="link" onClick={() => api<OrderOutput>(`/api/orders/${order.order_id}/cancel`, "POST").then(onChange, (e) => setError(e.message))}>Cancel this order</button>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}

/**
 * The dabba's road from the kitchen to the door. The scooter waits at the kitchen until the food is
 * picked up, then moves along the road as the expected arrival time comes closer.
 */
function Route({ order }: { order: OrderOutput }) {
  const road = useRef<SVGPathElement>(null);
  const [now, setNow] = useState(() => Date.now());
  const [point, setPoint] = useState({ x: 60, y: 126 });
  useEffect(() => {
    if (order.status === "DELIVERED" || order.status === "CANCELLED") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [order.status]);

  const arriveAt = new Date(order.arrives_at).getTime();
  const leftAt = new Date(order.timeline.find((t) => t.status === "OUT_FOR_DELIVERY")?.at ?? order.placed_at).getTime();
  const share = order.status === "DELIVERED" ? 0.93
    : order.status === "OUT_FOR_DELIVERY" ? 0.2 + 0.73 * Math.min(1, Math.max(0, (now - leftAt) / Math.max(1, arriveAt - leftAt)))
    : 0.2; // waiting just past the kitchen until the food is picked up
  useLayoutEffect(() => {
    const path = road.current;
    if (!path) return;
    const p = path.getPointAtLength(path.getTotalLength() * share);
    setPoint({ x: p.x, y: p.y });
  }, [share]);
  const seconds = Math.max(0, Math.round((arriveAt - now) / 1000));
  const left = seconds >= 90 ? `${Math.round(seconds / 60)} min` : `${seconds} s`;

  return (
    <div className="route">
      {order.status === "PLACED" && <span className="stamp-ordered" aria-hidden="true">Ordered</span>}
      <svg viewBox="0 30 360 130" role="img" aria-label={`${STATUS_TEXT[order.status]}. ${order.status === "DELIVERED" ? "" : `About ${left} to go.`}`}>
        <path d={ROAD} fill="none" stroke="#c3cecb" strokeWidth="10" strokeLinecap="round" />
        <path d={ROAD} fill="none" stroke="#ffffff" strokeWidth="2" strokeDasharray="6 8" strokeLinecap="round" />
        <path ref={road} d={ROAD} pathLength={1} fill="none" stroke="#0f4a38" strokeWidth="10" strokeLinecap="round"
          strokeDasharray={`${share} 1`} className="road-done" />
        <g transform="translate(30 112) scale(1.3)"><Kitchen cooking={order.status === "PREPARING" || order.status === "ACCEPTED"} /></g>
        <g transform="translate(326 62) scale(1.4)"><Home arrived={order.status === "DELIVERED"} /></g>
        <g className="rider" style={{ transform: `translate(${point.x}px, ${point.y - 20}px)` }}>
          <g transform="scale(1.45)"><Scooter /></g>
        </g>
      </svg>
      {order.status !== "DELIVERED" && <p className="route-eta"><strong>{left}</strong> to your door</p>}
    </div>
  );
}
