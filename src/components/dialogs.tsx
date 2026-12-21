"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { api, type Account } from "./client";
import { ProfileFields, readProfile } from "./profile-fields";

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={title}>
      <header><h2>{title}</h2><button onClick={() => ref.current?.close()} aria-label="Close">Close</button></header>
      {children}
    </dialog>
  );
}

export function ProfileDialog({ account, onClose, onSaved }: { account: Account; onClose: () => void; onSaved: (a: Account) => void }) {
  const [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    try { onSaved(await api<Account>("/api/profile", "PUT", readProfile(new FormData(e.currentTarget)))); }
    catch (err) { setError((err as Error).message); }
  }
  return (
    <Dialog title="Your profile" onClose={onClose}>
      <form onSubmit={submit}>
        <ProfileFields profile={account.profile} />
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary wide">Save profile</button>
      </form>
    </Dialog>
  );
}

export function ConnectDialog({ onClose }: { onClose: () => void }) {
  const [token, setToken] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const url = `${window.location.origin}/mcp`;
  const config = JSON.stringify({
    mcpServers: { twiggy: { command: "npx", args: ["-y", "mcp-remote", url, "--header", `Authorization: Bearer ${token}`] } },
  }, null, 2);
  return (
    <Dialog title="Order from Claude or Cursor" onClose={onClose}>
      <p>Any assistant that supports MCP can order from Twiggy for you. Your diet and allergies are still checked by Twiggy.</p>
      <p>Server address: <code>{url}</code></p>
      {token ? (
        <>
          <p>Add this to your Claude Desktop config, then restart Claude. The token is shown only once and lasts 90 days. Anyone who has it can order as you.</p>
          <pre>{config}</pre>
          <button className="primary wide" onClick={() => navigator.clipboard.writeText(config).then(() => setCopied(true), () => setError("Could not copy. Select the text above instead."))}>
            {copied ? "Copied" : "Copy config"}
          </button>
        </>
      ) : (
        <button className="primary wide" onClick={() => api<{ token: string }>("/api/token", "POST").then((r) => setToken(r.token), (e) => setError(e.message))}>Create a token</button>
      )}
      {error && <p className="error" role="alert">{error}</p>}
    </Dialog>
  );
}
