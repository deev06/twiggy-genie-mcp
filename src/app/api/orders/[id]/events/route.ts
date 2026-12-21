import { setTimeout as sleep } from "node:timers/promises";
import type { OrderOutput } from "@/contract";
import { requireUser, route } from "@/lib/http";
import { sse } from "@/lib/sse";
import { isFinal } from "@/services/lifecycle";
import type { OrderStatus } from "@/db/schema";
import { trackOrder } from "@/services/orders";

export const maxDuration = 120;
const STREAM_FOR_MS = 100_000; // the browser's EventSource reconnects by itself after this

/** Pushes the order each time its status changes, until it is delivered or cancelled. */
export const GET = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const userId = await requireUser(req);
  const { id } = await ctx.params;
  let order = await trackOrder(userId, id); // fails with a normal 404 before the stream opens
  return sse<OrderOutput>(req, async (send, signal) => {
    send(order);
    const end = Date.now() + STREAM_FOR_MS;
    while (!isFinal(order.status as OrderStatus) && Date.now() < end) {
      await sleep(2000, undefined, { signal });
      const next = await trackOrder(userId, id);
      if (next.status !== order.status) send(next);
      order = next;
    }
  });
});
