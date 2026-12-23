import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { getDb } from "@/db";
import { restaurants } from "@/db/schema";
import { updateProfile } from "@/services/auth";
import { addToCart, viewCart } from "@/services/cart";
import { listPastOrders, placeOrder, previewOrder } from "@/services/orders";
import { reorder } from "@/services/reorder";
import { newUser, useDatabase } from "../db";

useDatabase("reorder");

async function pastOrder(userId: string, items: [string, number][]) {
  for (const [dish_id, quantity] of items) await addToCart(userId, { dish_id, quantity });
  return (await placeOrder(userId, (await previewOrder(userId)).confirmation_id)).order!.order_id;
}

describe("order again", () => {
  it("rebuilds the cart and previews it, but orders nothing until yes", async () => {
    const { userId } = await newUser();
    const id = await pastOrder(userId, [["D0001", 2], ["D0002", 1]]);
    const again = await reorder(userId, id);
    expect(again.skipped).toEqual([]);
    expect(again.preview!.items.map((i) => [i.dish_id, i.quantity])).toEqual([["D0001", 2], ["D0002", 1]]);
    expect((await listPastOrders(userId)).orders).toHaveLength(1);
    expect((await placeOrder(userId, again.preview!.confirmation_id)).placed).toBe(true);
  });
  it("skips dishes that are no longer allowed, and says why", async () => {
    const { userId } = await newUser();
    const id = await pastOrder(userId, [["D0001", 1], ["D0002", 1]]); // a dosa and Chettinad Chicken
    await updateProfile(userId, { diet: "veg", allergens: [], city: "Bengaluru" });
    const again = await reorder(userId, id);
    expect(again.skipped).toEqual([{ name: "Chettinad Chicken", reason: "Chettinad Chicken does not fit a veg diet." }]);
    expect(again.preview!.items.map((i) => i.dish_id)).toEqual(["D0001"]);
  });
  it("previews nothing if the restaurant has closed", async () => {
    const { userId } = await newUser();
    const id = await pastOrder(userId, [["D0001", 1]]);
    await getDb().update(restaurants).set({ isOpen: false }).where(eq(restaurants.id, "R001"));
    const again = await reorder(userId, id);
    await getDb().update(restaurants).set({ isOpen: true }).where(eq(restaurants.id, "R001"));
    expect(again.preview).toBeNull();
    expect(again.skipped[0]!.reason).toMatch(/closed/);
    expect((await viewCart(userId)).items).toEqual([]);
  });
  it("only works on your own orders", async () => {
    const [a, b] = [await newUser(), await newUser()];
    const id = await pastOrder(a.userId, [["D0001", 1]]);
    await expect(reorder(b.userId, id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});
