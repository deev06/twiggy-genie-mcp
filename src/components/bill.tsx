"use client";

import { useState } from "react";
import type { CartOutput } from "@/contract";
import { api } from "./client";

export function Bill({ cart, onCart }: { cart: CartOutput | null; onCart: (c: CartOutput) => void }) {
  const [error, setError] = useState("");
  async function change(dish_id: string, quantity: number) {
    setError("");
    try { onCart(await api<CartOutput>("/api/cart", "PATCH", { dish_id, quantity })); }
    catch (e) { setError((e as Error).message); }
  }
  const items = cart?.items ?? [];
  return (
    <section className="bill" aria-live="polite">
      <h2>{cart?.restaurant?.name ?? "Your bill"}</h2>
      {!items.length && <p className="bill-empty">Nothing here yet. Tell Genie what you want and each dish will be written down here.</p>}
      <ul>
        {items.map((i) => (
          <li key={i.dish_id}>
            <span className="dish">{i.name}</span>
            <span className="amount">₹{i.line_total}</span>
            <span className="stepper">
              <button onClick={() => change(i.dish_id, i.quantity - 1)} aria-label={i.quantity === 1 ? `Remove ${i.name}` : `One less ${i.name}`}>−</button>
              <span>{i.quantity}</span>
              <button onClick={() => change(i.dish_id, i.quantity + 1)} aria-label={`One more ${i.name}`}>+</button>
            </span>
            {i.problems.map((p) => <span key={p.message} className="problem">{p.message}</span>)}
          </li>
        ))}
      </ul>
      {error && <p className="problem" role="alert">{error}</p>}
      {items.length > 0 && cart && (
        <dl>
          <div className="total"><dt>Total</dt><dd>₹{cart.total}</dd></div>
          {cart.max_total !== null && <div><dt>Your limit</dt><dd>₹{cart.max_total}</dd></div>}
          <div><dt>Arrives in</dt><dd>{cart.eta_minutes} min</dd></div>
          <div><dt>To</dt><dd>{cart.delivery_address}</dd></div>
        </dl>
      )}
    </section>
  );
}
