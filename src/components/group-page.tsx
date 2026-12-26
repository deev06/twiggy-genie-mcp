"use client";

import { useCallback, useEffect, useState } from "react";
import { GenieDabba } from "./art";
import type { OrderOutput } from "@/contract";
import type { GroupView } from "@/services/groups";
import { VegMark } from "./app";
import { AuthScreen } from "./auth-screen";
import { api, type Account } from "./client";
import { Tracker } from "./tracker";

type Preview = { confirmation_id: string; total: number; second_confirmation_reasons: string[]; group: GroupView };
type Placed = { placed: boolean; confirmation_id?: string; message: string; total: number; group: GroupView };

/** Opens a group from its invite link: sign in if needed, join, then add dishes together. */
export function GroupPage({ code }: { code: string }) {
  const [account, setAccount] = useState<Account | null | undefined>(undefined);
  useEffect(() => { api<Account>("/api/profile").then(setAccount, () => setAccount(null)); }, []);
  if (account === undefined) return <main className="loading" aria-busy="true">Opening the group order…</main>;
  if (!account) return <AuthScreen onDone={setAccount} invite />;
  return <Group code={code} account={account} />;
}

function Group({ code, account }: { code: string; account: Account }) {
  const [group, setGroup] = useState<GroupView | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<{ id: string; total: number; second: string | null } | null>(null);
  const [copied, setCopied] = useState(false);
  const [profile, setProfile] = useState(account.profile);
  // a dish that would take this person over their own budget, and what the budget would need to be
  const [over, setOver] = useState<{ dish_id: string; quantity: number; name: string; need: number } | null>(null);

  const refresh = useCallback(() => api<GroupView>(`/api/groups/${code}`).then(setGroup, () => {}), [code]);
  useEffect(() => {
    api<GroupView>(`/api/groups/${code}/join`, "POST").then(setGroup, (e) => setError((e as Error).message));
  }, [code]);
  useEffect(() => { // everyone sees each other's dishes appear
    const timer = setInterval(() => { if (!document.hidden) refresh(); }, 4000);
    return () => clearInterval(timer);
  }, [refresh]);
  // once the order is placed (or the group closes), an earlier "could not add" no longer applies
  const status = group?.status;
  useEffect(() => { setError(""); setOver(null); }, [status]);

  async function act<T>(run: () => Promise<T>, then?: (t: T) => void) {
    setBusy(true); setError("");
    try { const t = await run(); then?.(t); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  async function setItem(dish_id: string, quantity: number, member_id?: string) {
    setBusy(true); setError(""); setOver(null);
    try {
      setGroup(await api<GroupView>(`/api/groups/${code}/items`, "PUT", { dish_id, quantity, member_id }));
      setPreview(null);
    } catch (e) {
      const dish = group?.menu.find((d) => d.dish_id === dish_id);
      const mine = group?.members.find((m) => m.is_you);
      if ((e as { code?: string }).code === "OVER_BUDGET" && dish && mine) {
        const rest = mine.items.filter((i) => i.dish_id !== dish_id).reduce((sum, i) => sum + i.line_total, 0);
        setOver({ dish_id, quantity, name: dish.name, need: rest + dish.price * quantity });
      } else setError((e as Error).message);
    }
    setBusy(false);
  }
  // Only a person tapping this can raise their budget. Genie and MCP clients cannot change a profile, so the hard limit holds for them.
  const raiseBudget = (o: NonNullable<typeof over>) => act(async () => {
    const updated = await api<Account>("/api/profile", "PUT", { ...profile, budget: o.need });
    setProfile(updated.profile);
  }, () => setItem(o.dish_id, o.quantity));
  const backToSolo = () => act(() => api(`/api/groups/${code}/cancel`, "POST"), () => { window.location.href = "/"; });
  const review = () => act(() => api<Preview>(`/api/groups/${code}/preview`, "POST"), (p) => {
    setGroup(p.group); setPreview({ id: p.confirmation_id, total: p.total, second: null });
  });
  const place = (id: string) => act(() => api<Placed>(`/api/groups/${code}/place`, "POST", { confirmation_id: id }), (r) => {
    setGroup(r.group);
    setPreview(r.placed ? null : { id: r.confirmation_id!, total: r.total, second: r.message.replace(/^Not ordered yet\. /, "") });
  });

  if (!group) {
    return (
      <main className="group-shell">
        <p className={error ? "error" : "loading"} role={error ? "alert" : undefined}>{error || "Joining…"}</p>
        {error && <a href="/">Back to Genie</a>}
      </main>
    );
  }

  const link = typeof window === "undefined" ? "" : `${window.location.origin}/group/${group.code}`;
  const me = group.members.find((m) => m.is_you)!;
  const open = group.status === "open";
  const blockedCount = group.menu.filter((d) => !d.orderable).length;
  const hasProblems = group.members.some((m) => m.items.some((i) => i.problems.length));
  const mineQty = (dishId: string) => me.items.find((i) => i.dish_id === dishId)?.quantity ?? 0;
  const alone = group.members.length === 1;
  const overCard = over && (
    <section className="over-budget" role="alert">
      <h3>That goes over your budget</h3>
      <p>{over.quantity} × {over.name} makes your share ₹{over.need}, and your budget is ₹{profile.budget} per order.</p>
      <div className="answer">
        <button className="primary" disabled={busy} onClick={() => raiseBudget(over)}>Raise my budget to ₹{over.need} and add it</button>
        <button className="secondary" onClick={() => setOver(null)}>Keep my budget</button>
      </div>
      <p className="muted">This changes the budget in your profile. Genie can never raise it for you.</p>
    </section>
  );

  return (
    <div className="group-shell">
      <header className="topbar">
        <a className="wordmark" href="/">Genie <span>by Twiggy</span></a>
        <span className="group-code">Group {group.code}</span>
      </header>
      <main className={`group-main${open ? "" : " closed"}`}>
        <section className="group-head">
          <h1>{group.restaurant.name}</h1>
          <p>{group.restaurant.cuisine}. Ordered by {group.host_name}, delivered to {group.delivery_address}.</p>
          {group.ask_your_name && open && (
            <form className="your-name" onSubmit={(e) => {
              e.preventDefault();
              const name = new FormData(e.currentTarget).get("name");
              act(() => api<GroupView>(`/api/groups/${code}/name`, "PUT", { name }), setGroup);
            }}>
              <label>What should the group call you?<input name="name" required maxLength={30} autoComplete="given-name" placeholder="Your first name" /></label>
              <button disabled={busy}>Save name</button>
            </form>
          )}
          {open && group.is_host && alone && (
            <p className="solo-way">Changed your mind? <button className="link" disabled={busy} onClick={backToSolo}>Order just for me instead</button></p>
          )}
          {open && (
            <div className="invite">
              <input readOnly value={link} aria-label="Invite link" onFocus={(e) => e.target.select()} />
              <button className="secondary" onClick={() => navigator.clipboard.writeText(link).then(() => setCopied(true))}>
                {copied ? "Copied" : "Copy invite link"}
              </button>
            </div>
          )}
          {account.profile.allergens.length > 0 && open && (
            <label className="severe">
              <input type="checkbox" checked={me.shares_allergens} disabled={busy}
                onChange={(e) => act(() => api<GroupView>(`/api/groups/${code}/allergens`, "PUT", { share: e.target.checked }), setGroup)} />
              My {account.profile.allergens.join(", ").replaceAll("_", " ")} allergy is severe: keep it out of everyone&apos;s dishes
            </label>
          )}
          {group.shared_allergens.length > 0 && (
            <p className="shared">No one can order dishes with {group.shared_allergens.join(", ").replaceAll("_", " ")} in this group.</p>
          )}
        </section>

        {open && (
          <section className="group-menu" aria-label="Menu">
            <h2>Add your dishes</h2>
            <p className="muted">Checked against your own diet and allergies{group.shared_allergens.length ? " and the group's" : ""}{profile.budget ? `, and your budget of ₹${profile.budget}` : ""}.</p>
            {overCard}
            <ul>
              {group.menu.filter((d) => d.orderable).map((d) => (
                <li key={d.dish_id}>
                  <VegMark type={d.veg_type === "nonveg" ? "nonveg" : d.veg_type === "egg" ? "egg" : "veg"} />
                  <span className="dish">{d.name}</span>
                  <span className="amount">₹{d.price}</span>
                  {mineQty(d.dish_id)
                    ? <span className="stepper">
                        <button disabled={busy} onClick={() => setItem(d.dish_id, mineQty(d.dish_id) - 1)} aria-label={`One less ${d.name}`}>−</button>
                        <span>{mineQty(d.dish_id)}</span>
                        <button disabled={busy} onClick={() => setItem(d.dish_id, mineQty(d.dish_id) + 1)} aria-label={`One more ${d.name}`}>+</button>
                      </span>
                    : <button className="link" disabled={busy} onClick={() => setItem(d.dish_id, 1)}>Add</button>}
                </li>
              ))}
            </ul>
            {blockedCount > 0 && (
              <details>
                <summary>{blockedCount} dishes you can&apos;t have here</summary>
                <ul>{group.menu.filter((d) => !d.orderable).map((d) => (
                  <li key={d.dish_id}><span className="dish">{d.name}</span><span className="problem">{d.blocked_reasons[0]}</span></li>
                ))}</ul>
              </details>
            )}
          </section>
        )}

        <aside className="group-side">
          {group.order && <Tracker order={group.order} owner={group.is_host} onChange={(o: OrderOutput) => setGroup({ ...group, order: o })} />}
          <section className="bill group-bill" aria-live="polite">
            <h2>Who&apos;s having what</h2>
            {group.members.map((m) => (
              <div key={m.member_id} className="person">
                <h3>{m.name}{m.is_you ? " (you)" : ""}{m.is_host ? ", host" : ""}<span>₹{m.subtotal}</span></h3>
                {!m.items.length && <p className="bill-empty">Nothing yet.</p>}
                <ul>
                  {m.items.map((i) => (
                    <li key={i.dish_id}>
                      <span className="dish">{i.quantity} × {i.name}</span>
                      <span className="amount">₹{i.line_total}</span>
                      {open && group.is_host && !m.is_you && (
                        <button className="link" disabled={busy} onClick={() => setItem(i.dish_id, 0, m.member_id)} aria-label={`Remove ${m.name}'s ${i.name}`}>Remove</button>
                      )}
                      {i.problems.map((p) => <span key={p} className="problem">{p}</span>)}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            <dl>
              <div className="total"><dt>Total</dt><dd>₹{group.total}</dd></div>
              {group.eta_minutes !== null && <div><dt>Arrives in</dt><dd>{group.eta_minutes} min</dd></div>}
            </dl>
          </section>

          {open && group.is_host && (
            preview
              ? <section className="again" aria-live="polite">
                  <h2>{preview.second ? "Are you sure?" : `Order for everyone, ₹${preview.total}?`}</h2>
                  {preview.second && <p className="problem">{preview.second}</p>}
                  <p>Delivered to {group.delivery_address}, in about {group.eta_minutes} minutes.</p>
                  <div className="answer">
                    <button className="primary" disabled={busy} onClick={() => place(preview.id)}>
                      {preview.second ? `Yes, I'm sure: ₹${preview.total}` : `Yes, order for ₹${preview.total}`}
                    </button>
                    <button className="secondary" onClick={() => setPreview(null)}>Not yet</button>
                  </div>
                </section>
              : <button className="primary review" disabled={busy || !group.total || hasProblems} onClick={review}>
                  {hasProblems ? "Remove the blocked dishes first" : "Review and place the order"}
                </button>
          )}
          {open && !group.is_host && <p className="muted">{group.host_name} places the order when everyone has added their dishes.</p>}
          {error && <p className="error" role="alert">{error}</p>}
        </aside>

        {!open && (
          <section className="group-done" aria-label={group.status === "placed" ? "Order placed" : "Group closed"}>
            <GenieDabba className="open" />
            <h2>{group.status === "placed" ? `One dabba, ${group.members.length} ${group.members.length === 1 ? "person" : "people"}.` : "This group order is closed."}</h2>
            <p>{group.status === "placed"
              ? `${[...group.members].sort((a, b) => Number(b.is_you) - Number(a.is_you)).map((m) => m.is_you ? "You" : m.name).join(", ").replace(/, ([^,]*)$/, " and $1")}, packed together and on the way to ${group.delivery_address}.`
              : `${group.host_name} went back to ordering alone.`}</p>
            <a className="secondary" href="/">Back to Genie</a>
          </section>
        )}
      </main>
    </div>
  );
}
