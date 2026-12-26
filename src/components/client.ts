import type { getAccount } from "@/services/auth";

export type Account = Awaited<ReturnType<typeof getAccount>>;

export async function api<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method, headers: body ? { "Content-Type": "application/json" } : undefined, body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error?.message ?? "Twiggy could not be reached. Check your connection and try again."), { code: data.error?.code as string | undefined });
  return data as T;
}

/** Reads a Server-Sent Events reply to a POST, which EventSource cannot do. */
export async function streamPost<T>(path: string, body: unknown, onEvent: (event: T) => void, signal?: AbortSignal) {
  const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error?.message ?? "Genie could not be reached. Try again.");
  }
  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    const events = buffer.split("\n\n");
    buffer = events.pop()!;
    for (const e of events) if (e.startsWith("data: ")) onEvent(JSON.parse(e.slice(6)));
  }
}

export const STATUS_TEXT: Record<string, string> = {
  PLACED: "Order placed", ACCEPTED: "Restaurant accepted", PREPARING: "Being cooked", OUT_FOR_DELIVERY: "On the way",
  DELIVERED: "Delivered", CANCELLED: "Cancelled",
};
