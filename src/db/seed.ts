import { readFile } from "node:fs/promises";
import path from "node:path";
import { getTableColumns, sql } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import { z } from "zod";
import type { Db } from "./index";
import { dishes, restaurants } from "./schema";

const restaurantRow = z.object({
  id: z.string().regex(/^R\d{3}$/), name: z.string(), city: z.string(), cuisine: z.string(),
  description: z.string(), lat: z.number(), lng: z.number(), rating: z.number(),
  open_hours: z.string(), is_open: z.boolean(), price_band: z.number().int(),
}).transform((r) => ({
  id: r.id, name: r.name, city: r.city, cuisine: r.cuisine, description: r.description,
  lat: r.lat, lng: r.lng, rating: r.rating, openHours: r.open_hours, isOpen: r.is_open, priceBand: r.price_band,
}));

const dishRow = z.object({
  id: z.string().regex(/^D\d{4}$/), restaurant_id: z.string(), name: z.string(),
  veg_type: z.enum(["veg", "egg", "nonveg"]), jain_friendly: z.boolean(), spice_level: z.number().int(),
  allergens: z.array(z.string()), price: z.number().int(), prep_minutes: z.number().int(), rating: z.number(),
}).transform((d) => ({
  id: d.id, restaurantId: d.restaurant_id, name: d.name, vegType: d.veg_type, jainFriendly: d.jain_friendly,
  spiceLevel: d.spice_level, allergens: d.allergens, price: d.price, prepMinutes: d.prep_minutes, rating: d.rating,
}));

/** On conflict, overwrite every column but the id, so re-seeding is safe and repeatable. */
function overwrite(table: PgTable) {
  return Object.fromEntries(
    Object.entries(getTableColumns(table))
      .filter(([, c]) => c.name !== "id")
      .map(([key, c]) => [key, sql.raw(`excluded."${c.name}"`)]),
  );
}

export async function seed(db: Db, dir = path.join(process.cwd(), "Dataset")) {
  const read = async (file: string) => JSON.parse(await readFile(path.join(dir, file), "utf8"));
  const rs = z.array(restaurantRow).parse(await read("restaurants.json"));
  const ds = z.array(dishRow).parse(await read("dishes.json"));
  await db.transaction(async (tx) => {
    await tx.insert(restaurants).values(rs).onConflictDoUpdate({ target: restaurants.id, set: overwrite(restaurants) });
    for (let i = 0; i < ds.length; i += 1000) {
      await tx.insert(dishes).values(ds.slice(i, i + 1000))
        .onConflictDoUpdate({ target: dishes.id, set: overwrite(dishes) });
    }
  });
  return { restaurants: rs.length, dishes: ds.length };
}
