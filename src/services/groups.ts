/**
 * Group orders, behind FEATURE_GROUP_ORDERS=on. Friends join by invite code and each adds their own
 * dishes. Every dish is checked against the person who added it (their diet and allergies), plus any
 * allergy a member marked as severe, which then applies to the whole group. Food goes to the host,
 * and only the host can place it, through the same preview, yes and second-yes steps as a cart.
 */
import { createHash, randomInt } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import type { OrderOutput, PlaceOutput } from "@/contract";
import { getDb, type Tx } from "@/db";
import {
  dishes, groupItems, groupMembers, groups, orderEvents, orderItems, orders, profiles, restaurants, users,
  type Dish, type Group, type Profile, type Restaurant,
} from "@/db/schema";
import { AppError } from "@/lib/errors";
import { newId } from "@/lib/ids";
import { travelMinutes } from "@/lib/geo";
import { checkDish, secondConfirmationReasons } from "./guardrails";
import { advance, consumeConfirmation, insertConfirmation, views } from "./orders";

export const groupOrdersEnabled = () => ["on", "true", "1"].includes((process.env.FEATURE_GROUP_ORDERS ?? "").toLowerCase());
const MAX_MEMBERS = 12;
const MAX_QUANTITY = 20;
const CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O or 1/I/L, which people misread

type Member = { userId: string; name: string; sharesAllergens: boolean; profile: Profile; isGuest: boolean; named: boolean };
type Line = { userId: string; dish: Dish; quantity: number };
type Loaded = { group: Group; restaurant: Restaurant; host: Member; members: Member[]; lines: Line[]; shared: string[] };

export type GroupView = {
  code: string; status: Group["status"]; is_host: boolean;
  /** A guest who has not said what to call them yet, so the page asks. */
  ask_your_name: boolean;
  restaurant: { restaurant_id: string; name: string; cuisine: string };
  host_name: string; delivery_address: string;
  /** Allergies someone marked as severe: no dish in the group may contain them. */
  shared_allergens: string[];
  members: {
    member_id: string; name: string; is_you: boolean; is_host: boolean; shares_allergens: boolean; subtotal: number;
    items: { dish_id: string; name: string; quantity: number; price: number; line_total: number; problems: string[] }[];
  }[];
  total: number; eta_minutes: number | null;
  /** The restaurant's dishes, marked for the person looking: what they may add, and why not. */
  menu: { dish_id: string; name: string; price: number; veg_type: string; spice_level: number; orderable: boolean; blocked_reasons: string[] }[];
  order: OrderOutput | null;
};

function enabled() {
  if (!groupOrdersEnabled()) throw new AppError("NOT_FOUND", "Group orders are not available.");
}

/** Locks the group row, so edits, previews and placing happen one at a time. */
async function load(tx: Tx, code: string, lock = false): Promise<Loaded> {
  const query = tx.select().from(groups).where(eq(groups.code, code.trim().toUpperCase()));
  const [group] = lock ? await query.for("update") : await query;
  if (!group) throw new AppError("NOT_FOUND", "There is no group with that code.");
  const [restaurant] = await tx.select().from(restaurants).where(eq(restaurants.id, group.restaurantId));
  const memberRows = await tx.select({ m: groupMembers, name: users.name, email: users.email, profile: profiles }).from(groupMembers)
    .innerJoin(users, eq(users.id, groupMembers.userId)).innerJoin(profiles, eq(profiles.userId, groupMembers.userId))
    .where(eq(groupMembers.groupId, group.id)).orderBy(asc(groupMembers.joinedAt));
  const members = memberRows.map(({ m, name, email, profile }) => ({
    userId: m.userId, name: m.displayName ?? name, sharesAllergens: m.sharesAllergens, profile,
    isGuest: email.endsWith("@guest.invalid"), named: m.displayName !== null,
  }));
  const lineRows = await tx.select({ item: groupItems, dish: dishes }).from(groupItems)
    .innerJoin(dishes, eq(dishes.id, groupItems.dishId)).where(eq(groupItems.groupId, group.id)).orderBy(asc(groupItems.dishId));
  const host = members.find((m) => m.userId === group.hostUserId)!;
  const shared = [...new Set(members.filter((m) => m.sharesAllergens).flatMap((m) => m.profile.allergens))].sort();
  return { group, restaurant: restaurant!, host, members, shared,
    lines: lineRows.map(({ item, dish }) => ({ userId: item.userId, dish, quantity: item.quantity })) };
}

function memberOf(loaded: Loaded, userId: string) {
  const member = loaded.members.find((m) => m.userId === userId);
  if (!member) throw new AppError("NOT_FOUND", "There is no group with that code."); // the same answer as a wrong code
  return member;
}

function assertOpen(loaded: Loaded) {
  if (loaded.group.status === "cancelled") throw new AppError("GROUP_CLOSED", "The host went back to ordering alone, so this group order is closed.");
  if (loaded.group.status !== "open") throw new AppError("GROUP_CLOSED", "This group order has already been placed.");
}

/** Why `member` may not have `dish` here: their own diet and allergies, the group's severe ones, and the host's city. */
function problems(loaded: Loaded, member: Member, dish: Dish) {
  return checkDish({ ...member.profile, city: loaded.host.profile.city }, loaded.shared, dish, loaded.restaurant).map((b) => b.message);
}

const totalOf = (lines: Line[]) => lines.reduce((sum, l) => sum + l.dish.price * l.quantity, 0);
const addressOf = (host: Member) => `${host.profile.address}, ${host.profile.city}`;
const etaOf = ({ lines, restaurant, host }: Loaded) =>
  lines.length ? Math.max(...lines.map((l) => l.dish.prepMinutes)) + travelMinutes(restaurant, host.profile) : null;

/** Everything a yes covers: who orders what at which price, everyone's diet and allergies, and the address. */
function groupHash({ lines, members, shared, host }: Loaded) {
  return createHash("sha256").update(JSON.stringify([
    lines.map((l) => [l.userId, l.dish.id, l.quantity, l.dish.price]),
    members.map((m) => [m.userId, m.profile.diet, [...m.profile.allergens].sort(), m.sharesAllergens]),
    shared, host.profile.address, host.profile.city, host.profile.lat, host.profile.lng,
  ])).digest("hex");
}

async function view(tx: Tx, loaded: Loaded, userId: string): Promise<GroupView> {
  const me = memberOf(loaded, userId);
  const named = new Map<string, string>();
  for (const m of loaded.members) { // two guests are both called "Guest", so number repeats
    const seen = [...named.values()].filter((n) => n === m.name || n.startsWith(`${m.name} `)).length;
    named.set(m.userId, seen ? `${m.name} ${seen + 1}` : m.name);
  }
  const menu = await tx.select().from(dishes).where(eq(dishes.restaurantId, loaded.restaurant.id)).orderBy(asc(dishes.id));
  let order: OrderOutput | null = null;
  if (loaded.group.orderId) {
    const [row] = await tx.select().from(orders).where(eq(orders.id, loaded.group.orderId));
    order = (await views(tx, [await advance(tx, row!)]))[0]!;
  }
  return {
    code: loaded.group.code, status: loaded.group.status, is_host: userId === loaded.group.hostUserId,
    ask_your_name: me.isGuest && !me.named,
    restaurant: { restaurant_id: loaded.restaurant.id, name: loaded.restaurant.name, cuisine: loaded.restaurant.cuisine },
    host_name: named.get(loaded.host.userId)!, delivery_address: addressOf(loaded.host), shared_allergens: loaded.shared,
    members: loaded.members.map((m) => {
      const mine = loaded.lines.filter((l) => l.userId === m.userId);
      return {
        member_id: m.userId, name: named.get(m.userId)!, is_you: m.userId === userId, is_host: m.userId === loaded.group.hostUserId,
        shares_allergens: m.sharesAllergens, subtotal: totalOf(mine),
        items: mine.map((l) => ({
          dish_id: l.dish.id, name: l.dish.name, quantity: l.quantity, price: l.dish.price,
          line_total: l.dish.price * l.quantity, problems: problems(loaded, m, l.dish),
        })),
      };
    }),
    total: totalOf(loaded.lines), eta_minutes: etaOf(loaded),
    menu: menu.map((d) => {
      const blocked = problems(loaded, me, d);
      return { dish_id: d.id, name: d.name, price: d.price, veg_type: d.vegType, spice_level: d.spiceLevel, orderable: !blocked.length, blocked_reasons: blocked };
    }),
    order,
  };
}

async function newCode(tx: Tx) {
  for (;;) {
    const code = Array.from({ length: 6 }, () => CODE_LETTERS[randomInt(CODE_LETTERS.length)]).join("");
    if (!(await tx.select({ id: groups.id }).from(groups).where(eq(groups.code, code))).length) return code;
  }
}

export async function startGroup(hostId: string, restaurantId: string) {
  enabled();
  return getDb().transaction(async (tx) => {
    const [restaurant] = await tx.select().from(restaurants).where(eq(restaurants.id, restaurantId));
    if (!restaurant) throw new AppError("NOT_FOUND", `There is no restaurant ${restaurantId}.`);
    const [host] = await tx.select().from(profiles).where(eq(profiles.userId, hostId));
    if (restaurant.city !== host!.city) throw new AppError("OUT_OF_AREA", `${restaurant.name} is in ${restaurant.city} and does not deliver to ${host!.city}.`);
    if (!restaurant.isOpen) throw new AppError("RESTAURANT_CLOSED", `${restaurant.name} is closed and cannot take orders.`);
    const [group] = await tx.insert(groups).values({ id: newId("grp"), code: await newCode(tx), hostUserId: hostId, restaurantId }).returning();
    await tx.insert(groupMembers).values({ groupId: group!.id, userId: hostId });
    return view(tx, await load(tx, group!.code), hostId);
  });
}

export async function joinGroup(userId: string, code: string) {
  enabled();
  return getDb().transaction(async (tx) => {
    const loaded = await load(tx, code, true);
    if (!loaded.members.some((m) => m.userId === userId)) {
      assertOpen(loaded);
      if (loaded.members.length >= MAX_MEMBERS) throw new AppError("GROUP_CLOSED", `A group can have at most ${MAX_MEMBERS} people.`);
      await tx.insert(groupMembers).values({ groupId: loaded.group.id, userId });
    }
    return view(tx, await load(tx, code), userId);
  });
}

export async function getGroup(userId: string, code: string) {
  enabled();
  return getDb().transaction(async (tx) => view(tx, await load(tx, code), userId));
}

/**
 * Sets how many of a dish someone has. You change your own dishes; the host may also remove anyone's
 * (quantity 0), for example a dish that a severe allergy now blocks.
 */
export async function setGroupItem(userId: string, code: string, dishId: string, quantity: number, forMemberId?: string) {
  enabled();
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_QUANTITY) {
    throw new AppError("INVALID_INPUT", `Quantity must be a whole number from 0 to ${MAX_QUANTITY}.`);
  }
  return getDb().transaction(async (tx) => {
    const loaded = await load(tx, code, true);
    memberOf(loaded, userId);
    assertOpen(loaded);
    const owner = loaded.members.find((m) => m.userId === (forMemberId ?? userId));
    if (!owner) throw new AppError("NOT_FOUND", "That person is not in this group.");
    if (owner.userId !== userId && (userId !== loaded.group.hostUserId || quantity !== 0)) {
      throw new AppError("FORBIDDEN", "Only the host can change someone else's dishes, and only to remove them.");
    }
    const where = and(eq(groupItems.groupId, loaded.group.id), eq(groupItems.userId, owner.userId), eq(groupItems.dishId, dishId));
    if (quantity === 0) {
      await tx.delete(groupItems).where(where);
    } else {
      const [dish] = await tx.select().from(dishes).where(eq(dishes.id, dishId));
      if (!dish || dish.restaurantId !== loaded.restaurant.id) {
        throw new AppError("NOT_FOUND", `${loaded.restaurant.name} has no dish ${dishId}.`);
      }
      const blocked = problems(loaded, owner, dish);
      if (blocked.length) throw new AppError("CART_BLOCKED", `${blocked.join(" ")} It was not added.`, "Pick another dish from the menu.");
      const share = totalOf(loaded.lines.filter((l) => l.userId === owner.userId && l.dish.id !== dishId)) + dish.price * quantity;
      if (owner.profile.budget !== null && share > owner.profile.budget) {
        throw new AppError("OVER_BUDGET", `That would make your share ₹${share}, above your budget of ₹${owner.profile.budget} per order.`, "Pick something cheaper.");
      }
      await tx.insert(groupItems).values({ groupId: loaded.group.id, userId: owner.userId, dishId, quantity })
        .onConflictDoUpdate({ target: [groupItems.groupId, groupItems.userId, groupItems.dishId], set: { quantity } });
    }
    return view(tx, await load(tx, code), userId);
  });
}

/** What the group calls this person, in this group only. Mostly for guests, who are all called "Guest". */
export async function setGroupName(userId: string, code: string, rawName: string) {
  enabled();
  const name = rawName.replace(/[\p{C}<>]/gu, "").replace(/\s+/g, " ").trim().slice(0, 30);
  if (!name) throw new AppError("INVALID_INPUT", "Type a name for the group to call you.");
  return getDb().transaction(async (tx) => {
    const loaded = await load(tx, code, true);
    memberOf(loaded, userId);
    await tx.update(groupMembers).set({ displayName: name })
      .where(and(eq(groupMembers.groupId, loaded.group.id), eq(groupMembers.userId, userId)));
    return view(tx, await load(tx, code), userId);
  });
}

/** "My allergies are severe": from now on no one in the group may order a dish containing them. */
export async function shareAllergens(userId: string, code: string, share: boolean) {
  enabled();
  return getDb().transaction(async (tx) => {
    const loaded = await load(tx, code, true);
    memberOf(loaded, userId);
    assertOpen(loaded);
    await tx.update(groupMembers).set({ sharesAllergens: share })
      .where(and(eq(groupMembers.groupId, loaded.group.id), eq(groupMembers.userId, userId)));
    return view(tx, await load(tx, code), userId);
  });
}

function assertHost(loaded: Loaded, userId: string) {
  memberOf(loaded, userId);
  if (userId !== loaded.group.hostUserId) throw new AppError("FORBIDDEN", "Only the host can preview and place the group order.");
}

/** Every dish is checked again against the person who added it, because profiles and menus change. */
function assertOrderable(loaded: Loaded) {
  if (!loaded.lines.length) throw new AppError("CART_EMPTY", "No one has added a dish yet.");
  const found = loaded.lines.flatMap((l) => {
    const member = loaded.members.find((m) => m.userId === l.userId)!;
    return problems(loaded, member, l.dish).map((p) => `${member.name}: ${p}`);
  });
  for (const m of loaded.members) { // each person's share must fit their own budget, which may have changed
    const share = totalOf(loaded.lines.filter((l) => l.userId === m.userId));
    if (m.profile.budget !== null && share > m.profile.budget) found.push(`${m.name}: their share of ₹${share} is above their budget of ₹${m.profile.budget}.`);
  }
  if (found.length) throw new AppError("CART_BLOCKED", found.join(" "), "Remove these dishes, then preview again.");
}

export async function previewGroup(userId: string, code: string) {
  enabled();
  return getDb().transaction(async (tx) => {
    const loaded = await load(tx, code, true);
    assertHost(loaded, userId);
    assertOpen(loaded);
    assertOrderable(loaded);
    const total = totalOf(loaded.lines);
    return {
      group: await view(tx, loaded, userId),
      ...(await insertConfirmation(tx, { userId, cartHash: groupHash(loaded), total, stage: 1, groupId: loaded.group.id })),
      total, second_confirmation_reasons: secondConfirmationReasons(total),
    };
  });
}

export async function placeGroup(userId: string, code: string, confirmationId: string): Promise<PlaceOutput & { group: GroupView }> {
  enabled();
  return getDb().transaction(async (tx) => {
    const loaded = await load(tx, code, true);
    assertHost(loaded, userId);
    assertOpen(loaded);
    const confirmation = await consumeConfirmation(tx, userId, confirmationId, loaded.group.id);
    assertOrderable(loaded);
    if (groupHash(loaded) !== confirmation.cartHash) {
      throw new AppError("CART_CHANGED", "Someone changed the group order after the preview.", "Preview again and check it with the group.");
    }
    const total = totalOf(loaded.lines);
    const reasons = secondConfirmationReasons(total);
    if (reasons.length && confirmation.stage === 1) {
      const again = await insertConfirmation(tx, { userId, cartHash: groupHash(loaded), total, stage: 2, groupId: loaded.group.id });
      return { placed: false, status: "reconfirmation_required", total, message: `Not ordered yet. ${reasons.join(" ")}`, ...again,
        group: await view(tx, loaded, userId) };
    }

    const eta = etaOf(loaded)!;
    const prep = Math.max(...loaded.lines.map((l) => l.dish.prepMinutes));
    const [order] = await tx.insert(orders).values({
      id: newId("ord"), userId, restaurantId: loaded.restaurant.id, confirmationId, status: "PLACED", total,
      address: addressOf(loaded.host), prepMinutes: prep, etaMinutes: eta, placedAt: new Date(),
    }).returning();
    // One line per dish on the order; who ordered what stays in group_items.
    const perDish = new Map<string, { dish: Dish; quantity: number }>();
    for (const l of loaded.lines) perDish.set(l.dish.id, { dish: l.dish, quantity: (perDish.get(l.dish.id)?.quantity ?? 0) + l.quantity });
    await tx.insert(orderItems).values([...perDish.values()].map(({ dish, quantity }) => ({
      orderId: order!.id, dishId: dish.id, name: dish.name, price: dish.price, quantity,
    })));
    await tx.insert(orderEvents).values({ orderId: order!.id, status: "PLACED", at: order!.placedAt });
    await tx.update(groups).set({ status: "placed", orderId: order!.id }).where(eq(groups.id, loaded.group.id));
    const group = await view(tx, await load(tx, code), userId);
    return { placed: true, status: "placed", total, message: `Group order placed. It should arrive in about ${eta} minutes.`, order: group.order!, group };
  });
}

/**
 * The host changes their mind before anyone joins: the group closes and they go back to ordering alone.
 * Once someone has joined, it would pull the order out from under them, so it is refused.
 */
export async function cancelGroup(userId: string, code: string) {
  enabled();
  return getDb().transaction(async (tx) => {
    const loaded = await load(tx, code, true);
    assertHost(loaded, userId);
    assertOpen(loaded);
    if (loaded.members.length > 1) {
      throw new AppError("FORBIDDEN", "Someone has already joined, so the group order stays open.", "Place it, or remove their dishes and place it for yourself.");
    }
    await tx.update(groups).set({ status: "cancelled" }).where(eq(groups.id, loaded.group.id));
    return { cancelled: true };
  });
}

/** Open groups and recent placed ones this user belongs to, newest first. */
export async function myGroups(userId: string) {
  enabled();
  const rows = await getDb().select({ code: groups.code, status: groups.status, restaurant: restaurants.name, createdAt: groups.createdAt })
    .from(groupMembers).innerJoin(groups, eq(groups.id, groupMembers.groupId)).innerJoin(restaurants, eq(restaurants.id, groups.restaurantId))
    .where(eq(groupMembers.userId, userId));
  return rows.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 10)
    .map((r) => ({ code: r.code, status: r.status, restaurant: r.restaurant }));
}
