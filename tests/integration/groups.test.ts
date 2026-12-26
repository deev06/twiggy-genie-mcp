/** Group orders: each person's own diet and allergies, severe allergies for everyone, and the host's yes. */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createGuest, updateProfile, userIdForToken } from "@/services/auth";
import { addToCart, viewCart } from "@/services/cart";
import {
  cancelGroup, getGroup, joinGroup, myGroups, placeGroup, previewGroup, setGroupItem, setGroupName, shareAllergens, startGroup,
} from "@/services/groups";
import { placeOrder, previewOrder, trackOrder } from "@/services/orders";
import { newUser, useDatabase } from "../db";

useDatabase("groups");
beforeEach(() => { process.env.FEATURE_GROUP_ORDERS = "on"; });
afterEach(() => { delete process.env.FEATURE_GROUP_ORDERS; });

// R001 is in Bengaluru. D0001 dosa ₹343 (veg), D0002 chicken ₹286, D0010 lemon rice ₹228 (peanut).
async function party() {
  const host = await newUser({ diet: "nonveg", allergens: [], city: "Bengaluru" });
  const veg = await newUser({ diet: "veg", allergens: [], city: "Mumbai" }); // lives elsewhere: food goes to the host
  const nutty = await newUser({ diet: "veg", allergens: ["peanut"], city: "Bengaluru" });
  const { code } = await startGroup(host.userId, "R001");
  await joinGroup(veg.userId, code);
  await joinGroup(nutty.userId, code);
  return { host: host.userId, veg: veg.userId, nutty: nutty.userId, code };
}

describe("group orders", () => {
  it("asks guests what to call them, and uses that name in this group only", async () => {
    const host = await newUser({ city: "Bengaluru" });
    const guests = await Promise.all([createGuest(), createGuest()]);
    const [a, b] = await Promise.all(guests.map(async (g) => (await userIdForToken(g.token))!));
    const { code } = await startGroup(host.userId, "R001");
    await joinGroup(a!, code);
    const joined = await joinGroup(b!, code);
    expect(joined.ask_your_name).toBe(true);
    expect((await getGroup(host.userId, code)).ask_your_name).toBe(false); // a real account already has a name
    expect(joined.members.map((m) => m.name).slice(1)).toEqual(["Guest", "Guest 2"]);
    const named = await setGroupName(b!, code, "  Priya <b>\u0000 ");
    expect(named.ask_your_name).toBe(false);
    expect(named.members.find((m) => m.is_you)!.name).toBe("Priya b");
    await expect(setGroupName(a!, code, "   ")).rejects.toMatchObject({ code: "INVALID_INPUT" });
    const other = await startGroup(host.userId, "R001");
    expect((await joinGroup(b!, other.code)).members.find((m) => m.is_you)!.name).toBe("Guest"); // only in that group
  });

  it("lets the host go back to ordering alone, but only before anyone joins", async () => {
    const host = await newUser({ city: "Bengaluru" });
    const friend = await newUser({ city: "Bengaluru" });
    const alone = await startGroup(host.userId, "R001");
    await expect(cancelGroup(friend.userId, alone.code)).rejects.toMatchObject({ code: "NOT_FOUND" }); // not a member
    expect(await cancelGroup(host.userId, alone.code)).toEqual({ cancelled: true });
    expect((await getGroup(host.userId, alone.code)).status).toBe("cancelled");
    await expect(setGroupItem(host.userId, alone.code, "D0001", 1)).rejects.toMatchObject({ code: "GROUP_CLOSED" });
    await expect(previewGroup(host.userId, alone.code)).rejects.toMatchObject({ code: "GROUP_CLOSED" });
    const joined = await startGroup(host.userId, "R001");
    await joinGroup(friend.userId, joined.code);
    await expect(cancelGroup(friend.userId, joined.code)).rejects.toMatchObject({ code: "FORBIDDEN" }); // only the host
    await expect(cancelGroup(host.userId, joined.code)).rejects.toMatchObject({ code: "FORBIDDEN" }); // someone is in it
    expect((await getGroup(host.userId, joined.code)).status).toBe("open");
  });

  it("is switched off unless FEATURE_GROUP_ORDERS=on", async () => {
    delete process.env.FEATURE_GROUP_ORDERS;
    const { userId } = await newUser({ city: "Bengaluru" });
    await expect(startGroup(userId, "R001")).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("checks each dish against the person who adds it", async () => {
    const g = await party();
    await setGroupItem(g.host, g.code, "D0002", 1); // the host eats chicken
    await expect(setGroupItem(g.veg, g.code, "D0002", 1)).rejects.toMatchObject({ code: "CART_BLOCKED", message: expect.stringMatching(/veg diet/) });
    await expect(setGroupItem(g.nutty, g.code, "D0010", 1)).rejects.toMatchObject({ message: expect.stringMatching(/peanut/) });
    await setGroupItem(g.veg, g.code, "D0010", 1); // fine for the vegetarian without the allergy
    const view = await getGroup(g.veg, g.code);
    expect(view.members.map((m) => [m.is_host, m.subtotal])).toEqual([[true, 286], [false, 228], [false, 0]]);
    expect(view.total).toBe(514);
    expect(view.menu.find((d) => d.dish_id === "D0002")).toMatchObject({ orderable: false }); // as the vegetarian sees it
  });

  it("a severe allergy keeps that allergen out of everyone's dishes", async () => {
    const g = await party();
    await setGroupItem(g.veg, g.code, "D0010", 1); // lemon rice, with peanut
    await shareAllergens(g.nutty, g.code, true);
    const view = await getGroup(g.host, g.code);
    expect(view.shared_allergens).toEqual(["peanut"]);
    expect(view.members[1]!.items[0]!.problems).toEqual(["Lemon Rice (Regular) contains peanut."]);
    await expect(setGroupItem(g.host, g.code, "D0015", 1)).rejects.toMatchObject({ message: expect.stringMatching(/peanut/) });
    await expect(previewGroup(g.host, g.code)).rejects.toMatchObject({ code: "CART_BLOCKED" });
    await setGroupItem(g.host, g.code, "D0010", 0, view.members[1]!.member_id); // the host removes it
    await setGroupItem(g.host, g.code, "D0001", 1);
    expect((await previewGroup(g.host, g.code)).total).toBe(343);
  });

  it("only members can see it, only you change your dishes, only the host places", async () => {
    const g = await party();
    const stranger = await newUser({ city: "Bengaluru" });
    await expect(getGroup(stranger.userId, g.code)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(setGroupItem(stranger.userId, g.code, "D0001", 1)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await setGroupItem(g.veg, g.code, "D0001", 1);
    const vegId = (await getGroup(g.host, g.code)).members[1]!.member_id;
    await expect(setGroupItem(g.nutty, g.code, "D0001", 0, vegId)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(setGroupItem(g.host, g.code, "D0001", 5, vegId)).rejects.toMatchObject({ code: "FORBIDDEN" }); // the host only removes
    await expect(previewGroup(g.veg, g.code)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(setGroupItem(g.veg, g.code, "D9999", 1)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(setGroupItem(g.veg, g.code, "D0026", 1)).rejects.toMatchObject({ code: "NOT_FOUND" }); // another restaurant's dish
  });

  it("places after the host's yes, delivers to the host, and locks the group", async () => {
    const g = await party();
    await setGroupItem(g.host, g.code, "D0001", 1);
    await setGroupItem(g.veg, g.code, "D0001", 1); // the same dish from two people
    const preview = await previewGroup(g.host, g.code);
    const placed = await placeGroup(g.host, g.code, preview.confirmation_id);
    expect(placed).toMatchObject({ placed: true, total: 686 });
    expect(placed.order!.items).toEqual([{ dish_id: "D0001", name: "Mysore Masala Dosa", quantity: 2, price: 343 }]);
    expect(placed.order!.delivery_address).toMatch(/Bengaluru$/);
    expect(await trackOrder(g.host)).toMatchObject({ order_id: placed.order!.order_id, group: { code: g.code, people: 3 } });
    expect((await getGroup(g.veg, g.code)).order?.status).toBe("PLACED"); // members can follow it
    await expect(setGroupItem(g.veg, g.code, "D0005", 1)).rejects.toMatchObject({ code: "GROUP_CLOSED" });
    await expect(placeGroup(g.host, g.code, preview.confirmation_id)).rejects.toMatchObject({ code: "GROUP_CLOSED" });
  });

  it("refuses a preview once anyone changes anything, including their profile", async () => {
    const g = await party();
    await setGroupItem(g.veg, g.code, "D0005", 1);
    const first = await previewGroup(g.host, g.code);
    await setGroupItem(g.veg, g.code, "D0005", 2);
    await expect(placeGroup(g.host, g.code, first.confirmation_id)).rejects.toMatchObject({ code: "CART_CHANGED" });
    const second = await previewGroup(g.host, g.code);
    await updateProfile(g.veg, { diet: "veg", allergens: ["dairy"], city: "Mumbai" });
    await expect(placeGroup(g.host, g.code, second.confirmation_id)).rejects.toMatchObject({ code: "CART_CHANGED" });
  });

  it("asks a second time above ₹2,000", async () => {
    const g = await party();
    await setGroupItem(g.host, g.code, "D0001", 7); // ₹2,401
    const first = await placeGroup(g.host, g.code, (await previewGroup(g.host, g.code)).confirmation_id);
    expect(first).toMatchObject({ placed: false, status: "reconfirmation_required" });
    expect((await placeGroup(g.host, g.code, first.confirmation_id!)).placed).toBe(true);
  });

  it("keeps group and cart confirmations apart", async () => {
    const g = await party();
    await setGroupItem(g.host, g.code, "D0001", 1);
    const groupId = (await previewGroup(g.host, g.code)).confirmation_id;
    await addToCart(g.host, { dish_id: "D0005" });
    await expect(placeOrder(g.host, groupId)).rejects.toMatchObject({ code: "CONFIRMATION_INVALID" });
    const cartId = (await previewOrder(g.host)).confirmation_id;
    await expect(placeGroup(g.host, g.code, cartId)).rejects.toMatchObject({ code: "CONFIRMATION_INVALID" });
    expect((await viewCart(g.host)).items).toHaveLength(1); // the cart is untouched
  });

  it("places only once when the host taps twice at the same moment", async () => {
    const g = await party();
    await setGroupItem(g.host, g.code, "D0001", 1);
    const { confirmation_id } = await previewGroup(g.host, g.code);
    const results = await Promise.allSettled([placeGroup(g.host, g.code, confirmation_id), placeGroup(g.host, g.code, confirmation_id)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("will not start at a closed restaurant or one in another city", async () => {
    const { userId } = await newUser({ city: "Bengaluru" });
    await expect(startGroup(userId, "R013")).rejects.toMatchObject({ code: "RESTAURANT_CLOSED" });
    await expect(startGroup(userId, "R002")).rejects.toMatchObject({ code: "OUT_OF_AREA" });
  });

  it("numbers people with the same name and lists your groups", async () => {
    const g = await party();
    const names = (await getGroup(g.host, g.code)).members.map((m) => m.name);
    expect(new Set(names).size).toBe(3);
    expect((await myGroups(g.veg))[0]).toMatchObject({ code: g.code, status: "open", restaurant: expect.any(String) });
  });
});
