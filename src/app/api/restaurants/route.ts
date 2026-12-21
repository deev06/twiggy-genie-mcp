import { z } from "zod";
import { searchInput } from "@/contract";
import { requireUser, route } from "@/lib/http";
import { searchRestaurants } from "@/services/catalogue";

const NUMBERS = new Set(["max_price", "min_rating", "max_eta_minutes", "min_spice", "max_spice", "limit"]);
const BOOLEANS = new Set(["veg_only", "include_closed"]);

export const GET = route(async (req) => {
  const userId = await requireUser(req);
  const raw: Record<string, unknown> = {};
  for (const [key, value] of new URL(req.url).searchParams) {
    raw[key] = NUMBERS.has(key) ? Number(value) : BOOLEANS.has(key) ? z.stringbool().parse(value)
      : key === "avoid_allergens" ? value.split(",") : value;
  }
  return searchRestaurants(userId, searchInput.parse(raw));
});
