import { afterEach, describe, expect, it, vi } from "vitest";
import type { Diet, Dish, Restaurant } from "@/db/schema";
import { distanceKm, parseCity, travelMinutes } from "@/lib/geo";
import { normaliseAllergens, parseDiet, TRACKED_ALLERGENS } from "@/services/diet";
import { acceptsOrders, checkDish, secondConfirmationReasons, withinHours, orderLimit } from "@/services/guardrails";
import { canCancel, reached, schedule } from "@/services/lifecycle";

const dish = (over: Partial<Dish> = {}): Dish => ({
  id: "D0001", restaurantId: "R001", name: "Test Dish", vegType: "veg", jainFriendly: true, spiceLevel: 3,
  allergens: [], price: 100, prepMinutes: 10, rating: 4, ...over,
});
const restaurant = (over: Partial<Restaurant> = {}): Restaurant => ({
  id: "R001", name: "Test Place", city: "Pune", cuisine: "Chinese", description: "", lat: 0, lng: 0, rating: 4,
  openHours: "10:00-23:00", isOpen: true, priceBand: 2, ...over,
});
const codes = (diet: Diet, allergens: string[], d: Dish, r = restaurant(), avoid: string[] = []) =>
  checkDish({ diet, allergens, city: "Pune" }, avoid, d, r).map((b) => b.code);

describe("checkDish", () => {
  const kinds = {
    jain: dish(), veg: dish({ jainFriendly: false }),
    egg: dish({ vegType: "egg", jainFriendly: false }), nonveg: dish({ vegType: "nonveg", jainFriendly: false }),
  };
  const allowed: Record<Diet, (keyof typeof kinds)[]> = {
    jain: ["jain"], veg: ["jain", "veg"], eggetarian: ["jain", "veg", "egg"], nonveg: ["jain", "veg", "egg", "nonveg"],
  };
  for (const diet of Object.keys(allowed) as Diet[]) {
    for (const kind of Object.keys(kinds) as (keyof typeof kinds)[]) {
      const ok = allowed[diet].includes(kind);
      it(`${diet} user, ${kind} dish: ${ok ? "allowed" : "blocked"}`, () =>
        expect(codes(diet, [], kinds[kind])).toEqual(ok ? [] : ["DIET_BLOCKED"]));
    }
  }
  it("a jain_friendly label on a non-veg dish does not make it jain", () =>
    expect(codes("jain", [], dish({ vegType: "nonveg", jainFriendly: true }))).toEqual(["DIET_BLOCKED"]));
  it.each(TRACKED_ALLERGENS)("blocks %s from the profile or the conversation, and nothing else", (a) => {
    expect(codes("nonveg", [a], dish({ allergens: [a] }))).toEqual(["ALLERGEN_BLOCKED"]);
    expect(codes("nonveg", [], dish({ allergens: [a] }), restaurant(), [a])).toEqual(["ALLERGEN_BLOCKED"]);
    expect(codes("nonveg", [a], dish({ allergens: TRACKED_ALLERGENS.filter((x) => x !== a) }))).toEqual([]);
  });
  it("fails closed on an allergen the data does not track", () =>
    expect(codes("nonveg", ["sesame"], dish())).toEqual(["ALLERGEN_UNVERIFIABLE"]));
  it("works out fish from the name, since the data has no fish label", () => {
    expect(codes("nonveg", ["fish"], dish({ name: "Fish Fry", vegType: "nonveg" }))).toEqual(["ALLERGEN_BLOCKED"]);
    expect(codes("nonveg", ["fish"], dish())).toEqual([]);
  });
  it("blocks closed restaurants and other cities", () =>
    expect(codes("veg", [], dish(), restaurant({ isOpen: false, city: "Delhi" }))).toEqual(["RESTAURANT_CLOSED", "OUT_OF_AREA"]));
});

describe("normalising", () => {
  it.each([
    [["Peanuts"], ["peanut"]], [["tree nuts"], ["tree_nut"]], [["Tree-Nut"], ["tree_nut"]], [["nuts"], ["peanut", "tree_nut"]],
    [["milk", "dairy"], ["dairy"]], [["Eggs"], ["egg"]], [["prawns"], ["shellfish"]], [["soya"], ["soy"]],
    [["gluten-free"], ["gluten"]], [["none", ""], []], [["Sesame"], ["sesame"]],
  ])("allergens %j become %j", (raw, out) => expect(normaliseAllergens(raw)).toEqual(out));
  it("diets", () => {
    expect(parseDiet("Non-Veg")?.diet).toBe("nonveg");
    expect(parseDiet("vegan")).toEqual({ diet: "veg", extraAllergens: ["dairy", "egg"] });
    expect(parseDiet("keto")).toBeUndefined();
  });
  it("cities", () => { expect(parseCity(" bangalore ")).toBe("Bengaluru"); expect(parseCity("Goa")).toBeUndefined(); });
});

describe("numbers", () => {
  it("ETA travel is distance x 1.3 at 25 km/h, rounded up", () => {
    const [a, b] = [{ lat: 12.9, lng: 77.6 }, { lat: 12.95, lng: 77.6 }];
    expect(distanceKm(a, b)).toBeCloseTo(5.56, 2);
    expect(travelMinutes(a, b)).toBe(18);
    expect(travelMinutes(a, a)).toBe(0);
  });
  it("asks twice only strictly above 2000 or above the budget", () => {
    expect(secondConfirmationReasons(2000)).toEqual([]);
    expect(secondConfirmationReasons(2001)).toHaveLength(1);
  });
  it("limits an order to the lower of the budget and a stated limit, and a stated limit cannot raise the budget", () => {
    expect(orderLimit(null, null)).toBeNull();
    expect(orderLimit(500, null)).toEqual({ amount: 500, fromBudget: true });
    expect(orderLimit(500, 300)).toEqual({ amount: 300, fromBudget: false });
    expect(orderLimit(500, 900)).toEqual({ amount: 500, fromBudget: true });
    expect(orderLimit(null, 300)).toEqual({ amount: 300, fromBudget: false });
  });
});

describe("opening hours", () => {
  afterEach(() => vi.unstubAllEnvs());
  const ist = (t: string) => new Date(`2026-12-22T${t}:00+05:30`);
  it("handles hours that cross midnight", () => {
    expect(withinHours("18:00-02:00", ist("01:30"))).toBe(true);
    expect(withinHours("18:00-02:00", ist("02:00"))).toBe(false);
    expect(withinHours("10:00-23:00", ist("09:59"))).toBe(false);
  });
  it("ignores hours unless enforcement is on, and always respects is_open", () => {
    const r = { isOpen: true, openHours: "10:00-23:00" };
    expect(acceptsOrders(r, ist("03:00"))).toBe(true);
    expect(acceptsOrders({ ...r, isOpen: false }, ist("12:00"))).toBe(false);
    vi.stubEnv("ENFORCE_OPEN_HOURS", "true");
    expect(acceptsOrders(r, ist("03:00"))).toBe(false);
  });
});

describe("lifecycle", () => {
  const order = { placedAt: new Date(0), prepMinutes: 20, etaMinutes: 40 };
  const at = (s: number) => reached(order, new Date(s * 1000), 20).at(-1)!.status;
  it("moves through every status in order", () => {
    expect([0, 19, 20, 89, 90, 149, 150, 209, 210].map(at)).toEqual([
      "PLACED", "PLACED", "ACCEPTED", "ACCEPTED", "PREPARING", "PREPARING", "OUT_FOR_DELIVERY", "OUT_FOR_DELIVERY", "DELIVERED",
    ]);
  });
  it("can be cancelled until cooking starts", () =>
    expect(schedule(order).filter((s) => canCancel(s.status)).map((s) => s.status)).toEqual(["PLACED", "ACCEPTED"]));
});
