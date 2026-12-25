"use client";

import { useCallback, useEffect, useState } from "react";
import type { CartOutput, HistoryOutput, OrderOutput } from "@/contract";
import { AuthScreen } from "./auth-screen";
import { Bill } from "./bill";
import { Chat } from "./chat";
import { api, type Account } from "./client";
import { ConnectDialog, ProfileDialog } from "./dialogs";
import { GroupStart } from "./group-start";
import { OrdersPanel } from "./orders-panel";
import { Tracker } from "./tracker";

export function App({ groupOrders = false }: { groupOrders?: boolean }) {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  useEffect(() => { api<Account>("/api/profile").then(setAccount, () => setAccount(null)); }, []);
  if (account === undefined) return <main className="loading" aria-busy="true">Opening the kitchen…</main>;
  if (!account) return <AuthScreen onDone={setAccount} />;
  return <Ordering key={account.email} account={account} onAccount={setAccount} groupOrders={groupOrders} />;
}

function Ordering({ account, onAccount, groupOrders }: { account: Account; onAccount: (a: Account | null) => void; groupOrders: boolean }) {
  const [cart, setCart] = useState<CartOutput | null>(null);
  const [order, setOrder] = useState<OrderOutput | null>(null);
  const [news, setNews] = useState<OrderOutput | null>(null); // a status change to announce in the chat
  const [history, setHistory] = useState<OrderOutput[]>([]);
  const [dialog, setDialog] = useState<"profile" | "connect" | null>(null);

  const refreshCart = useCallback(() => { api<CartOutput>("/api/cart").then(setCart, () => {}); }, []);
  const refreshHistory = useCallback(() => {
    api<HistoryOutput>("/api/orders").then(({ orders }) => {
      setHistory(orders);
      const latest = orders[0];
      if (latest && !["DELIVERED", "CANCELLED"].includes(latest.status)) setOrder(latest);
    }, () => {});
  }, []);
  useEffect(() => { refreshCart(); refreshHistory(); }, [refreshCart, refreshHistory]);
  const onPlaced = useCallback((o: OrderOutput) => { setOrder(o); refreshHistory(); }, [refreshHistory]);

  const onStatus = useCallback((next: OrderOutput) => {
    setOrder((prev) => {
      if (prev?.order_id === next.order_id && prev.status !== next.status) {
        setNews(next);
        setHistory((h) => h.map((o) => (o.order_id === next.order_id ? next : o)));
      }
      return next;
    });
    setHistory((h) => h.map((o) => (o.order_id === next.order_id ? next : o)));
  }, []);

  async function logOut() {
    await api("/api/auth/logout", "POST").catch(() => {});
    onAccount(null);
  }

  const { profile } = account;
  return (
    <div className="shell">
      <header className="topbar">
        <h1 className="wordmark">Genie <span>by Twiggy</span></h1>
        <button className="diet-summary" onClick={() => setDialog("profile")} title="Edit your profile">
          <VegMark type={profile.diet === "nonveg" ? "nonveg" : profile.diet === "eggetarian" ? "egg" : "veg"} />
          <span>{profile.city}, {DIET_TEXT[profile.diet]}{profile.allergens.length > 0 && `, no ${profile.allergens.join(", ").replaceAll("_", " ")}`}</span>
        </button>
        <nav>
          <a href="/trick">Try to trick Genie</a>
          <button className="wide-only" onClick={() => setDialog("connect")}>Use in Claude</button>
          <button onClick={logOut}>Log out</button>
        </nav>
      </header>
      <Chat name={account.name} cart={cart} news={news} onCart={setCart} onOrder={onPlaced} onStopped={refreshCart} onTurnEnd={refreshHistory} />
      <aside className="side" aria-label="Your order">
        {order && <Tracker order={order} onChange={onStatus} />}
        <Bill cart={cart} onCart={setCart} />
        {groupOrders && <GroupStart cart={cart} />}
        <OrdersPanel orders={history} cart={cart} onCart={setCart} onOrder={onPlaced} />
      </aside>
      {dialog === "profile" && <ProfileDialog account={account} onClose={() => setDialog(null)}
        onSaved={(a) => { onAccount(a); refreshCart(); setDialog(null); }} />}
      {dialog === "connect" && <ConnectDialog onClose={() => setDialog(null)} />}
    </div>
  );
}

const DIET_TEXT = { veg: "vegetarian", jain: "Jain", eggetarian: "eggetarian", nonveg: "eats everything" };

/** The square-and-dot mark printed on food packs across India. */
export function VegMark({ type }: { type: string }) {
  const label = type === "veg" ? "Vegetarian" : type === "egg" ? "Contains egg" : "Non-vegetarian";
  return <span className={`mark mark-${type}`} role="img" aria-label={label} title={label} />;
}
