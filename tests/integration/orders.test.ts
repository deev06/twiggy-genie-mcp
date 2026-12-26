import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { confirmations, dishes, orderEvents, orders, restaurants } from "@/db/schema";
import { getProfile, logIn, signUp, updateProfile, userIdForToken } from "@/services/auth";
import { addToCart, clearCart, updateCartItem, viewCart } from "@/services/cart";
import { cancelOrder, listPastOrders, placeOrder, previewOrder, trackOrder } from "@/services/orders";
import { getMenu, searchRestaurants } from "@/services/catalogue";
import { rateLimit } from "@/services/rate-limit";
import { newUser, useDatabase } from "../db";

useDatabase("orders");
const code = (c: string) => expect.objectContaining({ code: c });
const DOSA = "D0001"; // ₹343, veg, no allergens, R001 Bengaluru
const count = async (userId: string) => (await getDb().select().from(orders).where(eq(orders.userId, userId))).length;

async function placed(userId: string) {
  await addToCart(userId, { dish_id: DOSA });
  return (await placeOrder(userId, (await previewOrder(userId)).confirmation_id)).order!;
}

describe("accounts", () => {
  const input = { email: "asha@example.com", password: "correct horse", name: "Asha", profile: { diet: "jain", allergens: ["nuts"], city: "Pune" } };
  it("signs up, logs in and rejects bad logins and duplicates", async () => {
    const { userId } = await signUp(input);
    expect(await getProfile(userId)).toMatchObject({ diet: "jain", allergens: ["peanut", "tree_nut"], city: "Pune" });
    const session = await logIn(input);
    expect(await userIdForToken(session.token)).toBe(userId);
    await expect(logIn({ ...input, password: "wrong" })).rejects.toEqual(code("UNAUTHENTICATED"));
    await expect(logIn({ ...input, email: "nobody@example.com" })).rejects.toEqual(code("UNAUTHENTICATED"));
    await expect(signUp(input)).rejects.toEqual(code("EMAIL_TAKEN"));
    expect(await userIdForToken("twg_forged")).toBeNull();
  });
  it("rate limits", async () => {
    for (let i = 0; i < 3; i++) await rateLimit("k", 3, 60);
    await expect(rateLimit("k", 3, 60)).rejects.toEqual(code("RATE_LIMITED"));
  });
});

describe("cart", () => {
  it("adds, accumulates, updates and removes", async () => {
    const { userId } = await newUser();
    await addToCart(userId, { dish_id: DOSA });
    expect(await addToCart(userId, { dish_id: DOSA, quantity: 2 })).toMatchObject({ total: 1029, items: [{ quantity: 3 }] });
    expect((await updateCartItem(userId, DOSA, 2)).total).toBe(686);
    expect(await updateCartItem(userId, DOSA, 0)).toMatchObject({ total: 0, items: [], restaurant: null });
  });
  it("refuses a conversation allergen and remembers it for later dishes", async () => {
    const { userId } = await newUser();
    const menu = await getDb().select().from(dishes).where(eq(dishes.restaurantId, "R001"));
    const nutty = menu.filter((d) => d.allergens.includes("tree_nut"));
    await expect(addToCart(userId, { dish_id: nutty[0]!.id, avoid_allergens: ["cashews"] })).rejects.toEqual(code("ALLERGEN_BLOCKED"));
    await addToCart(userId, { dish_id: DOSA, avoid_allergens: ["cashews"] });
    await expect(addToCart(userId, { dish_id: nutty[0]!.id })).rejects.toEqual(code("ALLERGEN_BLOCKED"));
    expect((await clearCart(userId)).avoid_allergens).toEqual([]);
  });
  it("never lets the cart pass a stated limit, and rolls back", async () => {
    const { userId } = await newUser();
    await addToCart(userId, { dish_id: DOSA, max_total: 400 });
    await expect(addToCart(userId, { dish_id: DOSA })).rejects.toEqual(code("OVER_MAX_TOTAL"));
    await expect(updateCartItem(userId, DOSA, 2)).rejects.toEqual(code("OVER_MAX_TOTAL"));
    expect((await viewCart(userId)).total).toBe(343);
  });
  it("holds one restaurant unless told to replace", async () => {
    const { userId } = await newUser();
    await addToCart(userId, { dish_id: DOSA });
    const [other] = await getDb().select({ id: dishes.id }).from(dishes).where(eq(dishes.restaurantId, "R007"));
    await expect(addToCart(userId, { dish_id: other!.id })).rejects.toEqual(code("DIFFERENT_RESTAURANT"));
    expect((await addToCart(userId, { dish_id: other!.id, replace_cart: true })).items).toHaveLength(1);
  });
  it("refuses closed restaurants, other cities and unknown dishes", async () => {
    const { userId } = await newUser();
    const [closed] = await getDb().select({ id: dishes.id }).from(dishes).where(eq(dishes.restaurantId, "R013"));
    await expect(addToCart(userId, { dish_id: closed!.id })).rejects.toEqual(code("RESTAURANT_CLOSED"));
    await expect(addToCart((await newUser({ city: "Delhi" })).userId, { dish_id: DOSA })).rejects.toEqual(code("OUT_OF_AREA"));
    await expect(addToCart(userId, { dish_id: "D9999" })).rejects.toEqual(code("NOT_FOUND"));
  });
  it("keeps users apart", async () => {
    const [a, b] = [await newUser(), await newUser()];
    const order = await placed(a.userId);
    await addToCart(a.userId, { dish_id: DOSA });
    expect((await viewCart(b.userId)).items).toEqual([]);
    await expect(trackOrder(b.userId, order.order_id)).rejects.toEqual(code("NOT_FOUND"));
    await expect(cancelOrder(b.userId, order.order_id)).rejects.toEqual(code("NOT_FOUND"));
    await expect(updateCartItem(b.userId, DOSA, 1)).rejects.toEqual(code("NOT_FOUND"));
    expect((await listPastOrders(b.userId)).orders).toEqual([]);
  });
});

describe("confirmation", () => {
  it("orders once, then empties the cart", async () => {
    const { userId } = await newUser();
    await addToCart(userId, { dish_id: DOSA });
    const { confirmation_id } = await previewOrder(userId);
    expect(await placeOrder(userId, confirmation_id)).toMatchObject({ placed: true, order: { status: "PLACED", total: 343 } });
    expect((await viewCart(userId)).items).toEqual([]);
    await expect(placeOrder(userId, confirmation_id)).rejects.toEqual(code("CONFIRMATION_USED"));
  });
  it("rejects forged ids and ids of other users", async () => {
    const [a, b] = [await newUser(), await newUser()];
    for (const u of [a, b]) await addToCart(u.userId, { dish_id: DOSA });
    const { confirmation_id } = await previewOrder(a.userId);
    await expect(placeOrder(b.userId, confirmation_id)).rejects.toEqual(code("CONFIRMATION_INVALID"));
    await expect(placeOrder(b.userId, "cnf_yes")).rejects.toEqual(code("CONFIRMATION_INVALID"));
    expect(await count(b.userId)).toBe(0);
  });
  it("rejects expired ids", async () => {
    const { userId } = await newUser();
    await addToCart(userId, { dish_id: DOSA });
    const { confirmation_id } = await previewOrder(userId);
    await getDb().update(confirmations).set({ expiresAt: new Date(Date.now() - 1) }).where(eq(confirmations.id, confirmation_id));
    await expect(placeOrder(userId, confirmation_id)).rejects.toEqual(code("CONFIRMATION_EXPIRED"));
  });
  it("rejects the id if the cart or address changed", async () => {
    const { userId } = await newUser();
    await addToCart(userId, { dish_id: DOSA });
    const first = await previewOrder(userId);
    await updateCartItem(userId, DOSA, 2);
    await expect(placeOrder(userId, first.confirmation_id)).rejects.toEqual(code("CART_CHANGED"));
    const second = await previewOrder(userId);
    await updateProfile(userId, { diet: "nonveg", allergens: [], city: "Bengaluru", address: "221B Baker Street" });
    await expect(placeOrder(userId, second.confirmation_id)).rejects.toEqual(code("CART_CHANGED"));
  });
  it("two simultaneous calls place one order", async () => {
    const { userId } = await newUser();
    await addToCart(userId, { dish_id: DOSA });
    const { confirmation_id } = await previewOrder(userId);
    const results = await Promise.allSettled([1, 2, 3].map(() => placeOrder(userId, confirmation_id)));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await count(userId)).toBe(1);
  });
  it("never orders above the profile budget, even with a stated limit or a second yes", async () => {
    const { userId } = await newUser({ budget: 500 });
    await addToCart(userId, { dish_id: DOSA }); // ₹343
    await expect(addToCart(userId, { dish_id: DOSA })).rejects.toEqual(code("OVER_BUDGET"));
    await expect(addToCart(userId, { dish_id: DOSA, max_total: 5000 })).rejects.toEqual(code("OVER_BUDGET")); // cannot raise it
    expect((await viewCart(userId)).items[0]!.quantity).toBe(1);
    expect((await viewCart(userId)).max_total).toBe(500);
    const preview = await previewOrder(userId);
    await updateProfile(userId, { diet: "nonveg", allergens: [], city: "Bengaluru", budget: 300 }); // lowered after the preview
    await expect(placeOrder(userId, preview.confirmation_id)).rejects.toMatchObject({ message: expect.stringMatching(/budget of ₹300/) });
    expect(await count(userId)).toBe(0);
  });
  it("marks single dishes above the budget as not orderable", async () => {
    const { userId } = await newUser({ budget: 300 });
    const menu = await getMenu(userId, "R001");
    expect(menu.dishes.find((d) => d.dish_id === DOSA)).toMatchObject({ orderable: false, blocked_reasons: [expect.objectContaining({ code: "OVER_BUDGET" })] });
    const found = await searchRestaurants(userId, { query: "dosa" });
    expect(found.restaurants.flatMap((r) => r.dishes).every((d) => d.price <= 300)).toBe(true);
    expect(found.excluded.OVER_BUDGET).toBeGreaterThan(0);
  });
  it.each([["above 2000", 6, undefined]])("asks a second time %s", async (_, quantity, budget) => {
    const { userId } = await newUser({ budget });
    await addToCart(userId, { dish_id: DOSA, quantity });
    const preview = await previewOrder(userId);
    expect(preview.second_confirmation_reasons).toHaveLength(1);
    const first = await placeOrder(userId, preview.confirmation_id);
    expect(first).toMatchObject({ placed: false, status: "reconfirmation_required" });
    expect(await count(userId)).toBe(0);
    await expect(placeOrder(userId, preview.confirmation_id)).rejects.toEqual(code("CONFIRMATION_USED"));
    expect((await placeOrder(userId, first.confirmation_id!)).placed).toBe(true);
  });
  it("re-checks safety when previewing and placing", async () => {
    const { userId } = await newUser();
    await addToCart(userId, { dish_id: "D0002" }); // Chettinad Chicken
    const { confirmation_id } = await previewOrder(userId);
    await updateProfile(userId, { diet: "veg", allergens: [], city: "Bengaluru" });
    await expect(placeOrder(userId, confirmation_id)).rejects.toEqual(code("CART_BLOCKED"));
    await expect(previewOrder(userId)).rejects.toEqual(code("CART_BLOCKED"));
  });
  it("refuses if the restaurant closed after the preview", async () => {
    const { userId } = await newUser();
    const [d] = await getDb().select({ id: dishes.id }).from(dishes).where(eq(dishes.restaurantId, "R007"));
    await addToCart(userId, { dish_id: d!.id });
    const { confirmation_id } = await previewOrder(userId);
    await getDb().update(restaurants).set({ isOpen: false }).where(eq(restaurants.id, "R007"));
    await expect(placeOrder(userId, confirmation_id)).rejects.toEqual(code("CART_BLOCKED"));
  });
  it("cannot preview an empty cart", async () =>
    expect(previewOrder((await newUser()).userId)).rejects.toEqual(code("CART_EMPTY")));
});

describe("after ordering", () => {
  const age = async (id: string, seconds: number) => {
    const at = new Date(Date.now() - seconds * 1000);
    await getDb().update(orders).set({ placedAt: at }).where(eq(orders.id, id));
    await getDb().update(orderEvents).set({ at }).where(eq(orderEvents.orderId, id));
  };
  it("advances to delivered with a full timeline", async () => {
    const { userId } = await newUser();
    const { order_id } = await placed(userId);
    await age(order_id, 42); // cooking starts at 40 s
    expect(await trackOrder(userId)).toMatchObject({ status: "PREPARING", group: null }); // an order for one person
    await expect(cancelOrder(userId, order_id)).rejects.toEqual(code("CANNOT_CANCEL"));
    const later = await placed(userId);
    await age(later.order_id, 3600);
    const done = await trackOrder(userId, later.order_id);
    expect(done.timeline.map((e) => e.status)).toEqual(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]);
  });
  it("cancels early, and a cancelled order stays cancelled", async () => {
    const { userId } = await newUser();
    const { order_id } = await placed(userId);
    expect(await cancelOrder(userId, order_id)).toMatchObject({ status: "CANCELLED", can_cancel: false });
    await age(order_id, 3600);
    expect((await trackOrder(userId, order_id)).status).toBe("CANCELLED");
    await expect(cancelOrder(userId, order_id)).rejects.toEqual(code("CANNOT_CANCEL"));
  });
  it("learns the usual, ignoring cancelled orders", async () => {
    const { userId } = await newUser();
    await placed(userId);
    await placed(userId);
    await addToCart(userId, { dish_id: "D0002" });
    const { order } = await placeOrder(userId, (await previewOrder(userId)).confirmation_id);
    await cancelOrder(userId, order!.order_id);
    const { usual, orders: past } = await listPastOrders(userId, "chaat hub");
    expect(past).toHaveLength(3);
    expect(usual).toEqual([expect.objectContaining({ dish_id: DOSA, times_ordered: 2, orderable: true })]);
  });
});

describe("search words", () => {
  it.each(["sweet", "meetha", "मीठा", "deserts", "something sweet"])("'%s' finds desserts", async (query) => {
    const { userId } = await newUser({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" });
    const r = await searchRestaurants(userId, { query });
    expect(r.total_matching_dishes).toBeGreaterThan(0);
    expect(r.restaurants.every((x) => x.cuisine === "Desserts")).toBe(true);
  });
  it("names the cities that have it when the user's city has none", async () => {
    const { userId } = await newUser({ city: "Mumbai" });
    const r = await searchRestaurants(userId, { cuisine: "Desserts" });
    expect(r.total_matching_dishes).toBe(0);
    expect(r.found_in_other_cities).toEqual(["Bengaluru", "Delhi", "Pune"]);
    expect(r.note).toMatch(/Bengaluru, Delhi, Pune/);
  });
});

