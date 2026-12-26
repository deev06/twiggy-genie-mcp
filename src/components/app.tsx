"use client";

import { useCallback, useEffect, useState } from "react";
import type { CartOutput, HistoryOutput, OrderOutput } from "@/contract";
import { AuthScreen } from "./auth-screen";
import { Bill } from "./bill";
import { Chat } from "./chat";
import { api, STATUS_TEXT, type Account } from "./client";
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
  // Every order still on its way, each with its own live updates. Delivered ones stay until hidden.
  const [active, setActive] = useState<OrderOutput[]>([]);
  const [news, setNews] = useState<OrderOutput | null>(null); // a status change to announce in the chat
  const [history, setHistory] = useState<OrderOutput[]>([]);
  const [dialog, setDialog] = useState<"profile" | "connect" | null>(null);
  const phone = usePhone();
  const [sheet, setSheet] = useState(false);

  const refreshCart = useCallback(() => { api<CartOutput>("/api/cart").then(setCart, () => {}); }, []);
  const refreshHistory = useCallback(() => {
    api<HistoryOutput>("/api/orders").then(({ orders }) => {
      setHistory(orders);
      const live = orders.filter((o) => !["DELIVERED", "CANCELLED"].includes(o.status));
      setActive((now) => [...live, ...now.filter((o) => !live.some((l) => l.order_id === o.order_id) && o.status === "DELIVERED")]
        .sort((a, b) => b.placed_at.localeCompare(a.placed_at)));
    }, () => {});
  }, []);
  useEffect(() => { refreshCart(); refreshHistory(); }, [refreshCart, refreshHistory]);
  const onPlaced = useCallback((o: OrderOutput) => {
    setActive((now) => [o, ...now.filter((x) => x.order_id !== o.order_id)]);
    refreshHistory();
  }, [refreshHistory]);

  const onStatus = useCallback((next: OrderOutput) => {
    setActive((now) => {
      const prev = now.find((o) => o.order_id === next.order_id);
      if (prev && prev.status !== next.status) setNews(next);
      return next.status === "CANCELLED" ? now.filter((o) => o.order_id !== next.order_id) : now.map((o) => (o.order_id === next.order_id ? next : o));
    });
    setHistory((h) => h.map((o) => (o.order_id === next.order_id ? next : o)));
  }, []);
  const hide = useCallback((id: string) => setActive((now) => now.filter((o) => o.order_id !== id)), []);

  async function logOut() {
    await api("/api/auth/logout", "POST").catch(() => {});
    onAccount(null);
  }

  const { profile } = account;
  const trackers = active.map((o) => <Tracker key={o.order_id} order={o} onChange={onStatus} onClose={() => hide(o.order_id)} />);
  const diet = (
    <button className="diet-summary" onClick={() => setDialog("profile")} title="Edit your profile">
      <VegMark type={profile.diet === "nonveg" ? "nonveg" : profile.diet === "eggetarian" ? "egg" : "veg"} />
      <span>{profile.city}, {DIET_TEXT[profile.diet]}{profile.allergens.length > 0 && `, no ${profile.allergens.join(", ").replaceAll("_", " ")}`}</span>
    </button>
  );
  // On a phone only the chat shows; everything else is in a sheet behind one button that says what matters most.
  const moving = active.find((o) => o.status !== "DELIVERED");
  const sheetLabel = moving ? STATUS_TEXT[moving.status] : cart?.items.length ? `Bill ₹${cart.total}` : "Orders";
  return (
    <div className={`shell${phone ? " phone" : ""}`}>
      <header className="topbar">
        <h1 className="wordmark">Genie <span>by Twiggy</span></h1>
        {!phone && diet}
        {phone ? (
          <button className={`sheet-toggle${moving ? " live" : ""}`} onClick={() => setSheet(true)} aria-expanded={sheet} aria-controls="side">
            {moving && <span className="live-dot" aria-hidden="true" />}{sheetLabel}
          </button>
        ) : (
          <nav>
            <a href="/trick">Try to trick Genie</a>
            <button onClick={() => setDialog("connect")}>Use in Claude</button>
            <button onClick={logOut}>Log out</button>
          </nav>
        )}
      </header>
      <Chat name={account.name} cart={cart} news={news} onCart={setCart} onOrder={onPlaced} onStopped={refreshCart} onTurnEnd={refreshHistory}
        tracker={!phone && trackers.length > 0 && (
          <>
            {trackers.slice(0, MAX_TRACKERS)}
            {trackers.length > MAX_TRACKERS && (
              <p className="more-orders">{trackers.length - MAX_TRACKERS} more {trackers.length - MAX_TRACKERS === 1 ? "order is" : "orders are"} on the way. See Your orders.</p>
            )}
          </>
        )} extras={phone && groupOrders && <GroupStart cart={cart} compact />} />
      {phone && sheet && <div className="sheet-backdrop" onClick={() => setSheet(false)} aria-hidden="true" />}
      <aside id="side" className={`side${sheet ? " open" : ""}`} aria-label="Your order" aria-hidden={phone && !sheet ? true : undefined}>
        {phone && (
          <div className="sheet-head">
            {diet}
            <button className="sheet-close" onClick={() => setSheet(false)} aria-label="Close">✕</button>
          </div>
        )}
        {phone && trackers}
        <Bill cart={cart} onCart={setCart} />
        {groupOrders && <GroupStart cart={cart} />}
        <OrdersPanel orders={history} cart={cart} onCart={setCart} onOrder={(o) => { onPlaced(o); }} />
        {phone && (
          <nav className="sheet-links">
            <a href="/trick">Try to trick Genie</a>
            <button onClick={logOut}>Log out</button>
          </nav>
        )}
      </aside>
      {dialog === "profile" && <ProfileDialog account={account} onClose={() => setDialog(null)}
        onSaved={(a) => { onAccount(a); refreshCart(); setDialog(null); }} />}
      {dialog === "connect" && <ConnectDialog onClose={() => setDialog(null)} />}
    </div>
  );
}

/** Live trackers shown under the chat at once, newest first; more would push the conversation off screen. */
const MAX_TRACKERS = 2;

/** True while the screen is phone-sized. */
function usePhone() {
  const [phone, setPhone] = useState(false);
  useEffect(() => {
    const query = matchMedia("(max-width: 900px)");
    const update = () => setPhone(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return phone;
}

const DIET_TEXT = { veg: "vegetarian", jain: "Jain", eggetarian: "eggetarian", nonveg: "eats everything" };

/** The square-and-dot mark printed on food packs across India. */
export function VegMark({ type }: { type: string }) {
  const label = type === "veg" ? "Vegetarian" : type === "egg" ? "Contains egg" : "Non-vegetarian";
  return <span className={`mark mark-${type}`} role="img" aria-label={label} title={label} />;
}
