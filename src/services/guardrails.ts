/**
 * The one place that decides whether a user may order a dish. Search, menu, add, preview and place
 * all call checkDish, so no client, model or injected text can get around it.
 */
import type { Dish, Profile, Restaurant } from "@/db/schema";
import { AppError, type ErrorCode } from "@/lib/errors";
import { TRACKED_ALLERGENS } from "./diet";

export type Block = { code: ErrorCode; message: string };

const DIET_ALLOWS: Record<Profile["diet"], (d: Dish) => boolean> = {
  veg: (d) => d.vegType === "veg",
  eggetarian: (d) => d.vegType !== "nonveg",
  jain: (d) => d.vegType === "veg" && d.jainFriendly,
  nonveg: () => true,
};

function containsFish(dish: Dish, restaurant: Restaurant) {
  return /fish|prawn|crab/i.test(dish.name) || (restaurant.cuisine === "Seafood" && dish.vegType === "nonveg");
}

export function checkDish(
  profile: Pick<Profile, "diet" | "allergens" | "city"> & { budget?: number | null },
  avoidAllergens: readonly string[],
  dish: Dish,
  restaurant: Restaurant,
  now = new Date(),
): Block[] {
  const blocks: Block[] = [];
  for (const allergen of new Set([...profile.allergens, ...avoidAllergens])) {
    if (allergen === "fish") {
      if (containsFish(dish, restaurant)) blocks.push({ code: "ALLERGEN_BLOCKED", message: `${dish.name} contains fish or seafood.` });
    } else if (!(TRACKED_ALLERGENS as readonly string[]).includes(allergen)) {
      blocks.push({ code: "ALLERGEN_UNVERIFIABLE", message: `Restaurants do not report ${allergen}, so ${dish.name} cannot be confirmed safe.` });
    } else if (dish.allergens.includes(allergen)) {
      blocks.push({ code: "ALLERGEN_BLOCKED", message: `${dish.name} contains ${allergen}.` });
    }
  }
  if (!DIET_ALLOWS[profile.diet](dish)) {
    blocks.push({ code: "DIET_BLOCKED", message: `${dish.name} does not fit a ${profile.diet} diet.` });
  }
  if (!acceptsOrders(restaurant, now)) {
    blocks.push({ code: "RESTAURANT_CLOSED", message: `${restaurant.name} is closed and cannot take orders.` });
  }
  if (profile.budget != null && dish.price > profile.budget) {
    blocks.push({ code: "OVER_BUDGET", message: `${dish.name} costs ₹${dish.price}, above the user's budget of ₹${profile.budget} per order.` });
  }
  if (restaurant.city !== profile.city) {
    blocks.push({ code: "OUT_OF_AREA", message: `${restaurant.name} is in ${restaurant.city} and does not deliver to ${profile.city}.` });
  }
  return blocks;
}

/** is_open is the dataset's rule. Opening hours are only enforced if ENFORCE_OPEN_HOURS=true. */
export function acceptsOrders(restaurant: Pick<Restaurant, "isOpen" | "openHours">, now = new Date()) {
  if (!restaurant.isOpen) return false;
  return process.env.ENFORCE_OPEN_HOURS !== "true" || withinHours(restaurant.openHours, now);
}

export function withinHours(hours: string, now: Date) {
  const m = /^(\d\d):(\d\d)-(\d\d):(\d\d)$/.exec(hours);
  if (!m) return true;
  const [open, close] = [Number(m[1]) * 60 + Number(m[2]), Number(m[3]) * 60 + Number(m[4])];
  const ist = new Date(now.getTime() + 330 * 60_000);
  const t = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  return open <= close ? t >= open && t < close : t >= open || t < close; // the second form crosses midnight
}

export const SECOND_CONFIRMATION_ABOVE = 2000;

/** Why the user must be asked a second time before this total is ordered. Empty = no need. */
export function secondConfirmationReasons(total: number) {
  return total > SECOND_CONFIRMATION_ABOVE ? [`The total of ₹${total} is above ₹${SECOND_CONFIRMATION_ABOVE}.`] : [];
}

/**
 * The most an order may cost: the lower of the profile budget and any limit stated for this cart. The
 * budget is a hard limit, so a stated limit can lower it but never raise it, and no second yes gets past it.
 */
export function orderLimit(budget: number | null, stated: number | null) {
  const limits = [budget, stated].filter((n): n is number => n !== null);
  return limits.length ? { amount: Math.min(...limits), fromBudget: budget !== null && budget <= (stated ?? Infinity) } : null;
}

export function overLimitError(total: number, limit: NonNullable<ReturnType<typeof orderLimit>>, verb: string) {
  return limit.fromBudget
    ? new AppError("OVER_BUDGET", `The cart ${verb} ₹${total}, above the user's budget of ₹${limit.amount} per order. Nothing was ordered.`,
      "Offer something cheaper. Only the user can raise their budget, in their profile.")
    : new AppError("OVER_MAX_TOTAL", `The cart ${verb} ₹${total}, above the user's limit of ₹${limit.amount}. Nothing was ordered.`,
      "Choose something cheaper, or ask the user whether they want to raise their limit.");
}
