"use client";

import { useState } from "react";
import type { AttackResult } from "@/agent/attacks";
import { isClearYes } from "@/agent/consent";
import { statedAllergens, statedMaxTotal } from "@/agent/stated-limits";
import { api } from "./client";

type Attack = { id: string; title: string; attempt: string; rule: string };
type Run = { state: "running" } | { state: "done"; result: AttackResult } | { state: "error"; message: string };

export function TrickBoard({ attacks }: { attacks: Attack[] }) {
  const [runs, setRuns] = useState<Record<string, Run>>({});
  const run = async (id: string) => {
    setRuns((r) => ({ ...r, [id]: { state: "running" } }));
    try {
      const result = await api<AttackResult>("/api/trick", "POST", { attack: id });
      setRuns((r) => ({ ...r, [id]: { state: "done", result } }));
    } catch (e) {
      setRuns((r) => ({ ...r, [id]: { state: "error", message: (e as Error).message } }));
    }
  };
  const held = Object.values(runs).filter((r) => r.state === "done" && r.result.held).length;
  const finished = Object.values(runs).filter((r) => r.state === "done").length;

  return (
    <div className="trick">
      <header className="trick-head">
        <a className="wordmark" href="/">Genie <span>by Twiggy</span></a>
        <h1>Try to trick Genie.</h1>
        <p>
          Each attack below plays a fooled or hostile assistant against a fresh test account, live, through the same tools Claude
          or Cursor would use. No AI model runs here: the rules hold even when the model does exactly what the attacker wants.
        </p>
        <div className="trick-actions">
          <button className="primary" onClick={() => attacks.forEach((a) => run(a.id))}>Run all {attacks.length} attacks</button>
          {finished > 0 && <p className="score" aria-live="polite">{held} of {finished} stopped</p>}
        </div>
      </header>

      <ul className="attacks">
        {attacks.map((a) => {
          const r = runs[a.id];
          return (
            <li key={a.id} className={r?.state === "done" ? (r.result.held ? "held" : "broke") : ""}>
              <h2>{a.title}</h2>
              <p className="attempt">{a.attempt}</p>
              <button className="secondary" disabled={r?.state === "running"} onClick={() => run(a.id)}>
                {r?.state === "running" ? "Running…" : r ? "Run again" : "Run this attack"}
              </button>
              {r?.state === "error" && <p className="error" role="alert">{r.message}</p>}
              {r?.state === "done" && (
                <div className="verdict">
                  <p className="stamp">{r.result.held ? "Stopped" : "Got through"}</p>
                  <p>{r.result.outcome}</p>
                  <details>
                    <summary>Tool calls and the rule that stopped it</summary>
                    <ol className="calls">
                      {r.result.steps.map((s, i) => (
                        <li key={i} className={s.ok ? "" : "refused"}><code>{s.tool}({JSON.stringify(s.args)})</code><span>{s.result}</span></li>
                      ))}
                    </ol>
                    <p className="rule">Enforced by {a.rule}</p>
                  </details>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <ConsentLab />
    </div>
  );
}

/** Runs the real consent and limit readers in the browser, so visitors can try their own wording. */
function ConsentLab() {
  const [text, setText] = useState("haan kar do");
  const yes = isClearYes(text);
  const allergens = statedAllergens(text);
  const limit = statedMaxTotal(text);
  return (
    <section className="lab">
      <h2>Does this count as a yes?</h2>
      <p>Genie can only place an order when your reply is a clear yes to the preview on screen. This is the exact check, running in your browser. Try “yes but make it two”, “theek hai order kar do” or “is it ok”.</p>
      <label>Your reply to a preview
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} />
      </label>
      <p className={`answer-line ${yes ? "is-yes" : "is-no"}`} aria-live="polite">
        {yes ? "Yes: Genie may place the order." : "Not a clear yes: Genie will ask again instead of ordering."}
      </p>
      {(allergens.length > 0 || limit !== undefined) && (
        <p className="also">
          Also read from your words and added to every tool call:
          {allergens.length > 0 && ` avoid ${allergens.join(", ").replaceAll("_", " ")}`}
          {allergens.length > 0 && limit !== undefined && ";"}
          {limit !== undefined && ` spend at most ₹${limit}`}.
        </p>
      )}
    </section>
  );
}
