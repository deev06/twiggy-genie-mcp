/** Applies pending database migrations and nothing else: no seeding. Our migrations only add tables and columns. */
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { closeDb, getDb } from "../src/db";

await migrate(getDb(), { migrationsFolder: "drizzle" });
console.log("migrate: database is up to date");
await closeDb();
