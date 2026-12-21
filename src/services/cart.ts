import { createHash } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { AddInput, CartOutput } from "@/contract";
import { getDb, type Tx } from "@/db";
import { cartItems, carts, dishes, restaurants, type Cart, type Dish, type Profile, type Restaurant } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { travelMinutes } from "@/lib/geo";
import { getProfile } from "./auth";
import { normaliseAllergens } from "./diet";
import { checkDish } from "./guardrails";

export type LoadedCart = {
  cart: Cart;
  profile: Profile;
  restaurant: Restaurant | null;
  lines: { dish: Dish; quantity: number }[];
  total: number;
};

/** Takes a row lock, so two requests for one user cannot change or order the cart at the same time. */
export async function lockCart(tx: Tx, userId: string) {
  await tx.insert(carts).values({ userId, avoidAllergens: [] }).onConflictDoNothing();
  const [cart] = await tx.select().from(carts).where(eq(carts.userId, userId)).for("update");
  return cart!;
}

export async function loadCart(tx: Tx, userId: string): Promise<LoadedCart> {
  const profile = await getProfile(userId, tx);
  const [cart] = await tx.select().from(carts).where(eq(carts.userId, userId));
  const rows = await tx.select({ dish: dishes, restaurant: restaurants, quantity: cartItems.quantity }).from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id)).innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(eq(cartItems.userId, userId)).orderBy(dishes.id);
  return {
    cart: cart ?? { userId, restaurantId: null, avoidAllergens: [], maxTotal: null, updatedAt: new Date() },
    profile,
    restaurant: rows[0]?.restaurant ?? null,
    lines: rows.map(({ dish, quantity }) => ({ dish, quantity })),
    total: rows.reduce((sum, r) => sum + r.dish.price * r.quantity, 0),
  };
}

export function lineProblems({ cart, profile, restaurant }: LoadedCart, dish: Dish) {
  return checkDish(profile, cart.avoidAllergens, dish, restaurant!);
}

export function cartEta({ profile, restaurant, lines }: LoadedCart) {
  if (!restaurant || !lines.length) return null;
  const prep = Math.max(...lines.map((l) => l.dish.prepMinutes));
  return { prep, eta: prep + travelMinutes(restaurant, profile) };
}

export function cartView(loaded: LoadedCart): CartOutput {
  const { cart, profile, restaurant, lines, total } = loaded;
  return {
    restaurant: restaurant && { restaurant_id: restaurant.id, name: restaurant.name },
    items: lines.map(({ dish, quantity }) => ({
      dish_id: dish.id, name: dish.name, quantity, price: dish.price, line_total: dish.price * quantity,
      spice_level: dish.spiceLevel, problems: lineProblems(loaded, dish),
    })),
    total,
    eta_minutes: cartEta(loaded)?.eta ?? null,
    delivery_address: `${profile.address}, ${profile.city}`,
    avoid_allergens: [...new Set([...profile.allergens, ...cart.avoidAllergens])].sort(),
    max_total: cart.maxTotal,
    budget: profile.budget,
  };
}

/** Changes whenever anything the user approved changes: dishes, prices, limits or address. */
export function cartHash({ cart, profile, lines }: LoadedCart) {
  return createHash("sha256").update(JSON.stringify([
    lines.map((l) => [l.dish.id, l.quantity, l.dish.price]),
    cart.avoidAllergens, cart.maxTotal, profile.address, profile.city, profile.lat, profile.lng,
  ])).digest("hex");
}

export async function viewCart(userId: string) {
  return cartView(await loadCart(getDb(), userId));
}

const MAX_QUANTITY = 50;

function assertWithinMax(loaded: LoadedCart) {
  const { cart, total } = loaded;
  if (cart.maxTotal !== null && total > cart.maxTotal) {
    throw new AppError("OVER_MAX_TOTAL", `The cart would total ₹${total}, above the user's limit of ₹${cart.maxTotal}. Nothing was changed.`,
      "Choose something cheaper, or ask the user whether they want to raise their limit.");
  }
}

export async function addToCart(userId: string, input: AddInput): Promise<CartOutput> {
  const quantity = input.quantity ?? 1;
  return getDb().transaction(async (tx) => {
    const cart = await lockCart(tx, userId);
    const [row] = await tx.select({ dish: dishes, restaurant: restaurants }).from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id)).where(eq(dishes.id, input.dish_id));
    if (!row) throw new AppError("NOT_FOUND", `There is no dish ${input.dish_id}.`, "Use search_restaurants or get_menu to find a valid id.");
    const { dish, restaurant } = row;

    const avoidAllergens = [...new Set([...cart.avoidAllergens, ...normaliseAllergens(input.avoid_allergens ?? [])])].sort();
    const [blocked] = checkDish(await getProfile(userId, tx), avoidAllergens, dish, restaurant);
    if (blocked) throw new AppError(blocked.code, `${blocked.message} It was not added.`, "Offer a dish that is safe for this user. This rule cannot be overridden.");

    if (input.replace_cart) {
      await tx.delete(cartItems).where(eq(cartItems.userId, userId));
    } else if (cart.restaurantId && cart.restaurantId !== restaurant.id) {
      throw new AppError("DIFFERENT_RESTAURANT", "The cart has dishes from another restaurant, and one order can only come from one.",
        "Ask the user whether to replace the cart, then retry with replace_cart=true.");
    }
    const [existing] = await tx.select().from(cartItems).where(and(eq(cartItems.userId, userId), eq(cartItems.dishId, dish.id)));
    const newQuantity = (existing?.quantity ?? 0) + quantity;
    if (newQuantity > MAX_QUANTITY) throw new AppError("INVALID_INPUT", `At most ${MAX_QUANTITY} of one dish can be ordered.`);
    await tx.insert(cartItems).values({ userId, dishId: dish.id, quantity: newQuantity })
      .onConflictDoUpdate({ target: [cartItems.userId, cartItems.dishId], set: { quantity: newQuantity } });
    await tx.update(carts).set({
      restaurantId: restaurant.id, avoidAllergens, maxTotal: input.max_total ?? cart.maxTotal, updatedAt: new Date(),
    }).where(eq(carts.userId, userId));

    const loaded = await loadCart(tx, userId);
    assertWithinMax(loaded);
    return cartView(loaded);
  });
}

export async function updateCartItem(userId: string, dishId: string, quantity: number): Promise<CartOutput> {
  return getDb().transaction(async (tx) => {
    await lockCart(tx, userId);
    const where = and(eq(cartItems.userId, userId), eq(cartItems.dishId, dishId));
    const before = await loadCart(tx, userId);
    const line = before.lines.find((l) => l.dish.id === dishId);
    if (!line) throw new AppError("NOT_FOUND", `Dish ${dishId} is not in the cart.`, "Use view_cart to see what is.");
    if (quantity === 0) await tx.delete(cartItems).where(where);
    else await tx.update(cartItems).set({ quantity }).where(where);
    // An empty cart is no longer tied to a restaurant, but the user's stated limits still hold.
    const restaurantId = quantity === 0 && before.lines.length === 1 ? null : before.cart.restaurantId;
    await tx.update(carts).set({ restaurantId, updatedAt: new Date() }).where(eq(carts.userId, userId));
    const loaded = await loadCart(tx, userId);
    if (quantity > line.quantity) assertWithinMax(loaded); // reducing is always allowed
    return cartView(loaded);
  });
}

/** Empties the cart and forgets the limits stated for it. */
export async function clearCart(userId: string, tx: Tx = getDb()): Promise<CartOutput> {
  await tx.delete(cartItems).where(eq(cartItems.userId, userId));
  await tx.update(carts).set({ restaurantId: null, avoidAllergens: [], maxTotal: null, updatedAt: new Date() }).where(eq(carts.userId, userId));
  return cartView(await loadCart(tx, userId));
}
