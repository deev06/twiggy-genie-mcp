/** Applies migrations and seeds the catalogue. Safe to run again. */
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { closeDb, getDb } from "../src/db";
import { seed } from "../src/db/seed";

const db = getDb();
await migrate(db, { migrationsFolder: "drizzle" });
console.log("seeded", await seed(db));
await closeDb();
