/** Input and output shapes shared by the MCP tools and the REST API. */
import { z } from "zod";

const id = (example: string) => z.string().trim().max(60).describe(`For example ${example}`);
const allergens = z.array(z.string().max(40)).max(20);
const rupees = z.number().positive().max(100_000);

export const searchInput = z.object({
  query: z.string().max(200).optional().describe("A dish or restaurant name, e.g. 'paneer biryani'. Leave out words like spicy, cheap or fast and use the filters instead."),
  cuisine: z.string().max(60).optional().describe("One of: South Indian, North Indian, Chinese, Street Food, Healthy, Seafood, Biryani, Desserts"),
  veg_only: z.boolean().optional(),
  max_price: rupees.optional().describe("Highest price of one dish, in rupees"),
  min_rating: z.number().min(0).max(5).optional().describe("Lowest restaurant rating"),
  max_eta_minutes: z.number().positive().max(600).optional().describe("Latest acceptable delivery time in minutes"),
  min_spice: z.number().int().min(1).max(5).optional().describe("1 mild to 5 very hot. Spicy means 4 or more"),
  max_spice: z.number().int().min(1).max(5).optional().describe("Mild means 2 or less"),
  avoid_allergens: allergens.optional().describe("Allergens the user mentioned that may not be in their profile"),
  include_closed: z.boolean().optional().describe("Also list closed restaurants. They cannot take orders"),
  sort: z.enum(["rating", "price", "eta"]).optional(),
  limit: z.number().int().min(1).max(20).optional().describe("Restaurants to return, default 5"),
});
export const menuInput = z.object({
  restaurant_id: id("R001"),
  only_orderable: z.boolean().optional().describe("Hide dishes this user cannot order"),
});
export const addInput = z.object({
  dish_id: id("D0001"),
  quantity: z.number().int().min(1).max(50).default(1),
  avoid_allergens: allergens.optional().describe("Allergens the user mentioned in conversation. They stay in force for the whole cart"),
  max_total: rupees.optional().describe("A hard limit on the whole order, only when the user stated one, e.g. 'under 300'. It can lower the user's profile budget, never raise it"),
  replace_cart: z.boolean().optional().describe("Empty the cart first. Needed to switch restaurant; ask the user before discarding their items"),
});
export const updateInput = z.object({
  dish_id: id("D0001"),
  quantity: z.number().int().min(0).max(50).describe("The new quantity. 0 removes the dish"),
});
export const placeInput = z.object({ confirmation_id: id("cnf_...") });
export const trackInput = z.object({ order_id: id("ord_...").optional().describe("Defaults to the latest order") });
export const cancelInput = z.object({ order_id: id("ord_...") });
export const historyInput = z.object({
  restaurant: z.string().max(80).optional().describe("Part of a restaurant name"),
  limit: z.number().int().min(1).max(20).optional(),
});
export const noInput = z.object({});

const block = z.object({ code: z.string(), message: z.string() });
export const dishOut = z.object({
  dish_id: z.string(), name: z.string(), price: z.number(), veg_type: z.string(), jain_friendly: z.boolean(),
  spice_level: z.number(), allergens: z.array(z.string()), rating: z.number(), prep_minutes: z.number(), eta_minutes: z.number(),
});
export const restaurantOut = z.object({
  restaurant_id: z.string(), name: z.string(), cuisine: z.string(), city: z.string(), summary: z.string(),
  rating: z.number(), price_band: z.number(), is_open: z.boolean(), open_hours: z.string(), distance_km: z.number(),
});
const restaurantWithDishes = restaurantOut.extend({ dishes: z.array(dishOut) });
export const searchOutput = z.object({
  total_matching_dishes: z.number(),
  restaurants: z.array(restaurantWithDishes),
  excluded: z.record(z.string(), z.number()).describe("Dishes that matched the words but were left out, by reason"),
  similar_restaurants: z.array(z.object({ restaurant_id: z.string(), name: z.string() })),
  alternatives: z.array(restaurantWithDishes).describe("Only when nothing matched: safe dishes within the price, time and spice limits, but NOT what was asked for. Say so"),
  available_cuisines: z.array(z.string()).describe("Cuisines open in this user's city"),
  found_in_other_cities: z.array(z.string()).describe("Only when nothing matched here: cities that do have it. The user can only order in their own city").default([]),
  note: z.string().optional(),
});
export const menuOutput = z.object({
  restaurant: restaurantOut,
  dishes: z.array(dishOut.extend({ orderable: z.boolean(), blocked_reasons: z.array(block) })),
});
export const cartOutput = z.object({
  restaurant: z.object({ restaurant_id: z.string(), name: z.string() }).nullable(),
  items: z.array(z.object({
    dish_id: z.string(), name: z.string(), quantity: z.number(), price: z.number(), line_total: z.number(),
    spice_level: z.number(), problems: z.array(block),
  })),
  total: z.number(),
  eta_minutes: z.number().nullable(),
  delivery_address: z.string(),
  avoid_allergens: z.array(z.string()),
  max_total: z.number().nullable(),
  budget: z.number().nullable(),
});
export const previewOutput = cartOutput.extend({
  confirmation_id: z.string(),
  expires_at: z.string(),
  second_confirmation_reasons: z.array(z.string()).describe("If not empty, place_order will ask for a second yes before ordering"),
  next_step: z.string(),
});
export const orderOutput = z.object({
  order_id: z.string(), status: z.string(), restaurant: z.string(), restaurant_id: z.string(),
  items: z.array(z.object({ dish_id: z.string(), name: z.string(), quantity: z.number(), price: z.number() })),
  total: z.number(), delivery_address: z.string(), eta_minutes: z.number(), placed_at: z.string(),
  arrives_at: z.string().describe("When the order is expected at the door. The demo kitchen and rider are faster than eta_minutes"),
  can_cancel: z.boolean(),
  timeline: z.array(z.object({ status: z.string(), at: z.string() })),
  group: z.object({ code: z.string(), people: z.number() }).nullable().default(null)
    .describe("Set when this was a group order placed from a shared link: its code and how many people ordered"),
});
export const placeOutput = z.object({
  placed: z.boolean(),
  status: z.enum(["placed", "reconfirmation_required"]),
  message: z.string(),
  order: orderOutput.optional(),
  confirmation_id: z.string().optional().describe("Only for reconfirmation_required: use it after the user says yes again"),
  expires_at: z.string().optional(),
  total: z.number(),
});
export const historyOutput = z.object({
  orders: z.array(orderOutput),
  usual: z.array(z.object({
    dish_id: z.string(), name: z.string(), restaurant_id: z.string(), restaurant: z.string(),
    times_ordered: z.number(), usual_quantity: z.number(), orderable: z.boolean(),
  })).describe("Dishes this user orders most, most frequent first"),
});

export type SearchInput = z.infer<typeof searchInput>;
export type AddInput = z.input<typeof addInput>;
export type SearchOutput = z.infer<typeof searchOutput>;
export type MenuOutput = z.infer<typeof menuOutput>;
export type CartOutput = z.infer<typeof cartOutput>;
export type PreviewOutput = z.infer<typeof previewOutput>;
export type OrderOutput = z.infer<typeof orderOutput>;
export type PlaceOutput = z.infer<typeof placeOutput>;
export type HistoryOutput = z.infer<typeof historyOutput>;
