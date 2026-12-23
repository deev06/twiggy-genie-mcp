/**
 * Forgives near-miss argument names from MCP clients, such as `dishId` for `dish_id` or `qty` for
 * `quantity`. It only renames keys and turns numeric strings into numbers; every value is still
 * checked by the tool's schema and by the guardrails afterwards. The advertised schemas are unchanged.
 */
const SHARED: Record<string, string> = {
  qty: "quantity", count: "quantity", amount: "quantity", quantities: "quantity",
  allergens: "avoid_allergens", exclude_allergens: "avoid_allergens", allergies: "avoid_allergens",
  budget: "max_total", max_budget: "max_total", total_limit: "max_total",
};
const BY_TOOL: Record<string, Record<string, string>> = {
  search_restaurants: { q: "query", text: "query", keyword: "query", keywords: "query", dish: "query", search: "query", name: "query",
    veg: "veg_only", vegetarian: "veg_only", price_max: "max_price", rating: "min_rating", eta: "max_eta_minutes",
    max_eta: "max_eta_minutes", max_delivery_minutes: "max_eta_minutes", spice: "min_spice" },
  get_menu: { id: "restaurant_id", restaurant: "restaurant_id" },
  add_to_cart: { id: "dish_id", item_id: "dish_id", menu_item_id: "dish_id", dish: "dish_id", item: "dish_id" },
  update_cart_item: { id: "dish_id", item_id: "dish_id", menu_item_id: "dish_id", dish: "dish_id", item: "dish_id" },
  place_order: { id: "confirmation_id", confirmation: "confirmation_id", confirmation_code: "confirmation_id", token: "confirmation_id" },
  track_order: { id: "order_id", order: "order_id" },
  cancel_order: { id: "order_id", order: "order_id" },
  list_past_orders: { restaurant_name: "restaurant" },
};
const NUMERIC = new Set(["quantity", "max_price", "min_rating", "max_eta_minutes", "min_spice", "max_spice", "limit", "max_total"]);

const snake = (key: string) => key.replace(/([a-z0-9])([A-Z])/g, "$1_$2").replace(/[-\s]+/g, "_").toLowerCase();

export function normaliseArguments(tool: string, args: unknown): unknown {
  if (!args || typeof args !== "object" || Array.isArray(args)) return args;
  const renames = { ...SHARED, ...BY_TOOL[tool] };
  const out: Record<string, unknown> = {};
  const entries = Object.entries(args as Record<string, unknown>);
  for (const [raw, value] of entries) { // exact names first, so an alias never overwrites one
    const key = snake(raw);
    if (!(key in renames)) out[key] = value;
  }
  for (const [raw, value] of entries) {
    const key = renames[snake(raw)];
    if (key && !(key in out)) out[key] = value;
  }
  for (const key of NUMERIC) {
    if (typeof out[key] === "string" && /^\s*\d+(\.\d+)?\s*$/.test(out[key] as string)) out[key] = Number(out[key]);
  }
  return out;
}

/** Applies normaliseArguments to every tools/call in a JSON-RPC body, single or batched. */
export function normaliseRpc(body: unknown): unknown {
  if (Array.isArray(body)) return body.map(normaliseRpc);
  const msg = body as { method?: string; params?: { name?: string; arguments?: unknown } };
  if (msg?.method !== "tools/call" || !msg.params?.name) return body;
  return { ...msg, params: { ...msg.params, arguments: normaliseArguments(msg.params.name, msg.params.arguments) } };
}
