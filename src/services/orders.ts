import { and, count, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import type { HistoryOutput, OrderOutput, PlaceOutput, PreviewOutput } from "@/contract";
import { getDb, type Tx } from "@/db";
import { confirmations, dishes, groupMembers, groups, orderEvents, orderItems, orders, restaurants, type Order } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/ids";
import { getProfile } from "./auth";
import { cartEta, cartHash, cartView, clearCart, lineProblems, loadCart, lockCart, type LoadedCart } from "./cart";
import { checkDish, orderLimit, overLimitError, secondConfirmationReasons } from "./guardrails";
import { canCancel, isFinal, reached, schedule } from "./lifecycle";

const CONFIRMATION_MINUTES = 10;

/** Every rule is checked again here, because the profile, menu or restaurant may have changed. */
function assertOrderable(loaded: LoadedCart) {
  const { cart, lines, total } = loaded;
  if (!lines.length) throw new AppError("CART_EMPTY", "The cart is empty.", "Add a dish first.");
  const problems = lines.flatMap((l) => lineProblems(loaded, l.dish).map((b) => b.message));
  if (problems.length) throw new AppError("CART_BLOCKED", problems.join(" "), "Remove these dishes with update_cart_item, then preview again.");
  const limit = orderLimit(loaded.profile.budget, cart.maxTotal);
  if (limit && total > limit.amount) throw overLimitError(total, limit, "totals");
}

export async function insertConfirmation(tx: Tx, values: { userId: string; cartHash: string; total: number; stage: 1 | 2; groupId?: string }) {
  const id = newId("cnf");
  const expiresAt = new Date(Date.now() + CONFIRMATION_MINUTES * 60_000);
  await tx.insert(confirmations).values({ id, expiresAt, ...values });
  return { confirmation_id: id, expires_at: expiresAt.toISOString() };
}

async function issueConfirmation(tx: Tx, userId: string, loaded: LoadedCart, stage: 1 | 2) {
  return insertConfirmation(tx, { userId, cartHash: cartHash(loaded), total: loaded.total, stage });
}

export async function previewOrder(userId: string): Promise<PreviewOutput> {
  return getDb().transaction(async (tx) => {
    await lockCart(tx, userId);
    const loaded = await loadCart(tx, userId);
    assertOrderable(loaded);
    return {
      ...cartView(loaded),
      ...(await issueConfirmation(tx, userId, loaded, 1)),
      second_confirmation_reasons: secondConfirmationReasons(loaded.total),
      next_step: "Show the user the items, total, address and ETA. Call place_order only after they say yes.",
    };
  });
}

/**
 * Spends the id in one atomic update, so of two simultaneous calls only one can win. A group's id only
 * places that group, and a cart's id only places a cart.
 */
export async function consumeConfirmation(tx: Tx, userId: string, id: string, groupId?: string) {
  const mine = and(eq(confirmations.id, id), eq(confirmations.userId, userId),
    groupId ? eq(confirmations.groupId, groupId) : isNull(confirmations.groupId));
  const [spent] = await tx.update(confirmations).set({ usedAt: new Date() })
    .where(and(mine, isNull(confirmations.usedAt), gt(confirmations.expiresAt, new Date()))).returning();
  if (spent) return spent;
  const [found] = await tx.select().from(confirmations).where(mine);
  const retry = "Call preview_order, show the user the result and wait for a yes.";
  if (!found) throw new AppError("CONFIRMATION_INVALID", "That confirmation id is not valid.", retry);
  if (found.usedAt) throw new AppError("CONFIRMATION_USED", "That confirmation id was already used.", "Check track_order before ordering again.");
  throw new AppError("CONFIRMATION_EXPIRED", "That confirmation id has expired.", retry);
}

export async function placeOrder(userId: string, confirmationId: string): Promise<PlaceOutput> {
  return getDb().transaction(async (tx) => {
    await lockCart(tx, userId);
    const confirmation = await consumeConfirmation(tx, userId, confirmationId);
    const loaded = await loadCart(tx, userId);
    assertOrderable(loaded);
    if (cartHash(loaded) !== confirmation.cartHash) {
      throw new AppError("CART_CHANGED", "The cart or address changed after the preview.", "Call preview_order again and show the user the new version.");
    }
    const reasons = secondConfirmationReasons(loaded.total);
    if (reasons.length && confirmation.stage === 1) {
      return {
        placed: false, status: "reconfirmation_required", total: loaded.total,
        message: `Not ordered yet. ${reasons.join(" ")} Ask the user again, and use the new confirmation_id only if they clearly say yes.`,
        ...(await issueConfirmation(tx, userId, loaded, 2)),
      };
    }

    const { prep, eta } = cartEta(loaded)!;
    const [order] = await tx.insert(orders).values({
      id: newId("ord"), userId, restaurantId: loaded.restaurant!.id, confirmationId, status: "PLACED", total: loaded.total,
      address: cartView(loaded).delivery_address, prepMinutes: prep, etaMinutes: eta, placedAt: new Date(),
    }).returning();
    await tx.insert(orderItems).values(loaded.lines.map(({ dish, quantity }) => ({
      orderId: order!.id, dishId: dish.id, name: dish.name, price: dish.price, quantity,
    })));
    await tx.insert(orderEvents).values({ orderId: order!.id, status: "PLACED", at: order!.placedAt });
    await clearCart(userId, tx);
    return {
      placed: true, status: "placed", total: order!.total,
      message: `Order placed. It should arrive in about ${eta} minutes.`,
      order: (await views(tx, [order!]))[0],
    };
  });
}

/** Saves any statuses the simulator has reached since the last look. */
export async function advance(tx: Tx, order: Order, now = new Date()): Promise<Order> {
  if (isFinal(order.status)) return order;
  const steps = reached(order, now);
  const latest = steps.at(-1)!;
  if (latest.status === order.status) return order;
  // The status guard means an order cancelled by another request stays cancelled.
  const [updated] = await tx.update(orders).set({ status: latest.status })
    .where(and(eq(orders.id, order.id), eq(orders.status, order.status))).returning();
  if (!updated) return (await tx.select().from(orders).where(eq(orders.id, order.id)))[0]!;
  await tx.insert(orderEvents).values(steps.map((s) => ({ orderId: order.id, ...s }))).onConflictDoNothing();
  return updated;
}

export async function views(tx: Tx, list: Order[]): Promise<OrderOutput[]> {
  if (!list.length) return [];
  const ids = list.map((o) => o.id);
  // One after another: a transaction has a single connection.
  const items = await tx.select().from(orderItems).where(inArray(orderItems.orderId, ids)).orderBy(orderItems.dishId);
  const events = await tx.select().from(orderEvents).where(inArray(orderEvents.orderId, ids)).orderBy(orderEvents.at);
  const names = await tx.select({ id: restaurants.id, name: restaurants.name }).from(restaurants)
    .where(inArray(restaurants.id, list.map((o) => o.restaurantId)));
  const shared = await tx.select({ orderId: groups.orderId, code: groups.code, people: count(groupMembers.userId) }).from(groups)
    .innerJoin(groupMembers, eq(groupMembers.groupId, groups.id)).where(inArray(groups.orderId, ids)).groupBy(groups.id);
  return list.map((o) => ({
    order_id: o.id, status: o.status, restaurant_id: o.restaurantId, restaurant: names.find((n) => n.id === o.restaurantId)!.name,
    items: items.filter((i) => i.orderId === o.id).map((i) => ({ dish_id: i.dishId, name: i.name, quantity: i.quantity, price: i.price })),
    total: o.total, delivery_address: o.address, eta_minutes: o.etaMinutes, placed_at: o.placedAt.toISOString(),
    arrives_at: schedule(o).at(-1)!.at.toISOString(),
    can_cancel: canCancel(o.status),
    timeline: events.filter((e) => e.orderId === o.id).map((e) => ({ status: e.status, at: e.at.toISOString() })),
    group: ((g) => (g ? { code: g.code, people: g.people } : null))(shared.find((g) => g.orderId === o.id)),
  }));
}

export async function trackOrder(userId: string, orderId?: string): Promise<OrderOutput> {
  return getDb().transaction(async (tx) => {
    const [order] = await tx.select().from(orders)
      .where(and(eq(orders.userId, userId), orderId ? eq(orders.id, orderId) : undefined)).orderBy(desc(orders.placedAt)).limit(1);
    if (!order) throw new AppError("NOT_FOUND", orderId ? `There is no order ${orderId}.` : "This user has no orders yet.");
    return (await views(tx, [await advance(tx, order)]))[0]!;
  });
}

export async function cancelOrder(userId: string, orderId: string): Promise<OrderOutput> {
  // Not thrown inside the transaction: that would undo the status that advance() just saved.
  const { order, cancelled } = await getDb().transaction(async (tx) => {
    const [found] = await tx.select().from(orders).where(and(eq(orders.userId, userId), eq(orders.id, orderId))).for("update");
    if (!found) throw new AppError("NOT_FOUND", `There is no order ${orderId}.`);
    const current = await advance(tx, found);
    if (!canCancel(current.status)) return { order: (await views(tx, [current]))[0]!, cancelled: false };
    const [updated] = await tx.update(orders).set({ status: "CANCELLED" }).where(eq(orders.id, orderId)).returning();
    await tx.insert(orderEvents).values({ orderId, status: "CANCELLED", at: new Date() });
    return { order: (await views(tx, [updated!]))[0]!, cancelled: true };
  });
  if (!cancelled) throw new AppError("CANNOT_CANCEL", `The order is already ${order.status}, so it cannot be cancelled.`);
  return order;
}

export async function listPastOrders(userId: string, restaurantName?: string, limit = 5): Promise<HistoryOutput> {
  return getDb().transaction(async (tx) => {
    const profile = await getProfile(userId, tx);
    const recent = await tx.select().from(orders).where(eq(orders.userId, userId)).orderBy(desc(orders.placedAt)).limit(100);
    for (const [i, order] of recent.entries()) recent[i] = await advance(tx, order);
    const needle = restaurantName?.trim().toLowerCase();
    const all = (await views(tx, recent)).filter((o) => !needle || o.restaurant.toLowerCase().includes(needle));

    const counts = new Map<string, { times: number; quantity: number }>();
    for (const o of all.filter((o) => o.status !== "CANCELLED")) {
      for (const item of o.items) {
        // Orders run newest first, so the quantity kept is the most recent one.
        const seen = counts.get(item.dish_id);
        counts.set(item.dish_id, { times: (seen?.times ?? 0) + 1, quantity: seen?.quantity ?? item.quantity });
      }
    }
    const top = [...counts].sort((a, b) => b[1].times - a[1].times).slice(0, 5);
    const rows = top.length
      ? await tx.select({ dish: dishes, restaurant: restaurants }).from(dishes)
          .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id)).where(inArray(dishes.id, top.map(([dishId]) => dishId)))
      : [];
    return {
      orders: all.slice(0, limit),
      usual: top.map(([dishId, { times, quantity }]) => {
        const { dish, restaurant } = rows.find((r) => r.dish.id === dishId)!;
        return {
          dish_id: dishId, name: dish.name, restaurant_id: restaurant.id, restaurant: restaurant.name,
          times_ordered: times, usual_quantity: quantity, orderable: !checkDish(profile, [], dish, restaurant).length,
        };
      }),
    };
  });
}
