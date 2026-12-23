/**
 * "Order again": puts a past order's dishes back in the cart and previews it. Every dish goes through
 * addToCart, so the same safety checks run as for a new order; anything no longer allowed is skipped
 * with the reason. It never places the order: the user still has to say yes to the preview.
 */
import { and, eq } from "drizzle-orm";
import type { CartOutput, PreviewOutput } from "@/contract";
import { getDb } from "@/db";
import { orderItems, orders } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { addToCart, clearCart } from "./cart";
import { previewOrder } from "./orders";

export type ReorderResult = {
  preview: PreviewOutput | null;
  cart: CartOutput;
  skipped: { name: string; reason: string }[];
};

export async function reorder(userId: string, orderId: string): Promise<ReorderResult> {
  const [order] = await getDb().select().from(orders).where(and(eq(orders.id, orderId), eq(orders.userId, userId)));
  if (!order) throw new AppError("NOT_FOUND", `There is no order ${orderId}.`);
  const items = await getDb().select().from(orderItems).where(eq(orderItems.orderId, orderId)).orderBy(orderItems.dishId);

  let cart = await clearCart(userId);
  const skipped: ReorderResult["skipped"] = [];
  for (const item of items) {
    try {
      cart = await addToCart(userId, { dish_id: item.dishId, quantity: item.quantity });
    } catch (e) {
      if (!(e instanceof AppError)) throw e;
      skipped.push({ name: item.name, reason: e.message.replace(/ It was not added\.$/, "") });
    }
  }
  // Prices may have changed since, so the preview shows today's total.
  return { preview: cart.items.length ? await previewOrder(userId) : null, cart, skipped };
}
