import { eq, ne } from "drizzle-orm";
import type { MenuOutput, SearchInput, SearchOutput } from "@/contract";
import { getDb } from "@/db";
import { dishes, restaurants, type Dish, type Profile, type Restaurant } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { distanceKm, travelMinutes } from "@/lib/geo";
import { getProfile } from "./auth";
import { normaliseAllergens } from "./diet";
import { acceptsOrders, checkDish } from "./guardrails";

/** The description column is untrusted text, so the summary is built from structured fields instead. */
function restaurantView(r: Restaurant, profile: Profile) {
  return {
    restaurant_id: r.id, name: r.name, cuisine: r.cuisine, city: r.city,
    summary: `${r.cuisine} restaurant in ${r.city}`,
    rating: r.rating, price_band: r.priceBand, is_open: acceptsOrders(r), open_hours: r.openHours,
    distance_km: Math.round(distanceKm(r, profile) * 10) / 10,
  };
}

function dishView(d: Dish, travel: number) {
  return {
    dish_id: d.id, name: d.name, price: d.price, veg_type: d.vegType, jain_friendly: d.jainFriendly,
    spice_level: d.spiceLevel, allergens: d.allergens, rating: d.rating, prep_minutes: d.prepMinutes,
    eta_minutes: d.prepMinutes + travel,
  };
}

/**
 * Words that describe a request but never name a dish. Models often put them in the query ("jain dinner"),
 * where they would match nothing. Diet, allergens, price and spice are handled by the profile and filters.
 */
const NOT_A_DISH = new Set(`a an the some any something for from with without and or of in no not my me i under below
  food dish dishe meal item option restaurant place please order get want breakfast lunch dinner snack brunch supper
  vegetarian vegan jain eggetarian friendly gluten dairy lactose soy peanut nut allergy allergic free safe
  spicy mild light hot cheap best good nice tasty popular top rated quick fast nearby budget`.split(/\s+/));
/** Everyday words, Hindi included, for something the menu names another way. */
const SAME_AS: Record<string, string> = Object.fromEntries([
  ...["sweet", "sweets", "meetha", "mitha", "meetha", "mithai", "desert", "deserts", "मीठा", "मीठे", "मीठी", "मीठापन", "मिठाई", "डेजर्ट", "डेज़र्ट"]
    .map((w) => [w, "dessert"]),
]);
/** Lowercase words, plurals trimmed, so "biryanis" finds "Biryani". */
function words(text: string) {
  return (text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [])
    .map((w) => SAME_AS[w] ?? w)
    .map((w) => (w.length > 3 ? w.replace(/s$/, "") : w)).filter((w) => !NOT_A_DISH.has(w));
}
const hasAll = (haystack: string[], needles: string[]) => needles.every((n) => haystack.includes(n));

const DISHES_PER_RESTAURANT = 4;
type Hit = { dish: Dish; restaurant: Restaurant; travel: number };

export async function searchRestaurants(userId: string, input: SearchInput): Promise<SearchOutput> {
  const profile = await getProfile(userId);
  const avoid = normaliseAllergens(input.avoid_allergens ?? []);
  const rows = await getDb().select({ dish: dishes, restaurant: restaurants }).from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id)).where(eq(restaurants.city, profile.city));

  const wanted = words(input.query ?? "");
  const cuisine = words(input.cuisine ?? "");
  const matchesWords = ({ dish, restaurant }: Hit) => {
    const cuisineWords = words(restaurant.cuisine);
    if (!hasAll(cuisineWords, cuisine)) return false;
    // Two or more words can name a restaurant ("Dosa Junction 7"); one word ("dosa") means a dish.
    return hasAll([...words(dish.name), ...cuisineWords], wanted)
      || (wanted.length > 1 && hasAll(words(restaurant.name), wanted));
  };
  const withinLimits = ({ dish, restaurant, travel }: Hit) =>
    !(input.veg_only && dish.vegType !== "veg")
    && !(input.max_price !== undefined && dish.price > input.max_price)
    && !(input.min_rating !== undefined && restaurant.rating < input.min_rating)
    && !(input.max_eta_minutes !== undefined && dish.prepMinutes + travel > input.max_eta_minutes)
    && !(input.min_spice !== undefined && dish.spiceLevel < input.min_spice)
    && !(input.max_spice !== undefined && dish.spiceLevel > input.max_spice);

  const matched: Hit[] = [];
  const safeOthers: Hit[] = [];
  const excluded: Record<string, number> = {};
  for (const row of rows) {
    const hit = { ...row, travel: travelMinutes(row.restaurant, profile) };
    const isMatch = matchesWords(hit);
    const blocks = checkDish(profile, avoid, hit.dish, hit.restaurant)
      .filter((b) => !(input.include_closed && b.code === "RESTAURANT_CLOSED"));
    if (blocks.length || !withinLimits(hit)) {
      if (isMatch) {
        const reason = blocks[0]?.code ?? "OUTSIDE_FILTERS";
        excluded[reason] = (excluded[reason] ?? 0) + 1;
      }
    } else (isMatch ? matched : safeOthers).push(hit);
  }

  const cityRestaurants = [...new Map(rows.map((r) => [r.restaurant.id, r.restaurant])).values()];
  const exactName = cityRestaurants.some((r) => hasAll(words(r.name), wanted));
  const similar = wanted.length > 1 && !exactName && !matched.length
    ? cityRestaurants.map((r) => ({ r, score: wanted.filter((w) => words(r.name).includes(w)).length }))
        .filter((x) => x.score > 0).sort((a, b) => b.score - a.score || a.r.id.localeCompare(b.r.id)).slice(0, 3)
        .map(({ r }) => ({ restaurant_id: r.id, name: r.name }))
    : [];

  // Nothing here: say where it does exist, so "none in Mumbai" is not mistaken for "none anywhere".
  const elsewhere = !matched.length && (wanted.length || cuisine.length)
    ? await citiesWith(profile.city, (dishName, r) => hasAll(words(r.cuisine), cuisine)
        && hasAll([...words(dishName), ...words(r.cuisine)], wanted))
    : [];

  return {
    total_matching_dishes: matched.length,
    restaurants: group(matched, profile, input.sort, input.limit ?? 5),
    excluded,
    similar_restaurants: similar,
    alternatives: matched.length ? [] : group(safeOthers, profile, input.sort, 3),
    available_cuisines: [...new Set(cityRestaurants.filter((r) => acceptsOrders(r)).map((r) => r.cuisine))].sort(),
    found_in_other_cities: elsewhere,
    note: matched.length ? undefined
      : "Nothing matched. Tell the user plainly, then offer an alternative without relaxing their diet or allergens."
        + (elsewhere.length ? ` It does exist in ${elsewhere.join(", ")}: say so. Orders come only from the user's own city, which they can change in their profile.` : ""),
  };
}

/** Other cities with a matching dish at a restaurant taking orders. Used only when the user's city has none. */
async function citiesWith(own: string, matches: (dishName: string, r: Restaurant) => boolean) {
  const rows = await getDb().select({ name: dishes.name, restaurant: restaurants }).from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id)).where(ne(restaurants.city, own));
  return [...new Set(rows.filter((x) => acceptsOrders(x.restaurant) && matches(x.name, x.restaurant)).map((x) => x.restaurant.city))].sort();
}

function group(hits: Hit[], profile: Profile, sort: SearchInput["sort"] = "rating", limit: number) {
  const compare: Record<typeof sort, (a: Hit, b: Hit) => number> = {
    rating: (a, b) => b.dish.rating - a.dish.rating,
    price: (a, b) => a.dish.price - b.dish.price,
    eta: (a, b) => a.dish.prepMinutes + a.travel - (b.dish.prepMinutes + b.travel),
  };
  hits.sort((a, b) => compare[sort](a, b) || a.dish.id.localeCompare(b.dish.id));
  const groups = new Map<string, Hit[]>();
  for (const hit of hits) groups.set(hit.restaurant.id, [...(groups.get(hit.restaurant.id) ?? []), hit]);
  const ordered = [...groups.values()];
  if (sort === "rating") ordered.sort((a, b) => b[0]!.restaurant.rating - a[0]!.restaurant.rating);
  return ordered.slice(0, limit).map((g) => ({
    ...restaurantView(g[0]!.restaurant, profile),
    dishes: g.slice(0, DISHES_PER_RESTAURANT).map((h) => dishView(h.dish, h.travel)),
  }));
}

export async function getMenu(userId: string, restaurantId: string, onlyOrderable = false): Promise<MenuOutput> {
  const profile = await getProfile(userId);
  const [restaurant] = await getDb().select().from(restaurants).where(eq(restaurants.id, restaurantId));
  if (!restaurant) throw new AppError("NOT_FOUND", `There is no restaurant ${restaurantId}.`, "Use search_restaurants to find a valid id.");
  const menu = await getDb().select().from(dishes).where(eq(dishes.restaurantId, restaurantId)).orderBy(dishes.id);
  const travel = travelMinutes(restaurant, profile);
  return {
    restaurant: restaurantView(restaurant, profile),
    dishes: menu
      .map((d) => {
        const blocked = checkDish(profile, [], d, restaurant);
        return { ...dishView(d, travel), orderable: !blocked.length, blocked_reasons: blocked };
      })
      .filter((d) => d.orderable || !onlyOrderable)
      .sort((a, b) => Number(b.orderable) - Number(a.orderable)),
  };
}
