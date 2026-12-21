import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema";

export type Db = NodePgDatabase<typeof schema>;
/** Either the pool or an open transaction. */
export type Tx = Db | Parameters<Parameters<Db["transaction"]>[0]>[0];

// Kept on globalThis so Next's dev reloads do not leak pools.
const store = globalThis as unknown as { twiggyPool?: Pool; twiggyDb?: Db };

export function getDb(): Db {
  if (!store.twiggyDb) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("DATABASE_URL is not set");
    store.twiggyPool = new Pool({ connectionString, max: 5, idleTimeoutMillis: 10_000 });
    store.twiggyPool.on("error", (e) => console.error("idle pg client error", e.message));
    store.twiggyDb = drizzle(store.twiggyPool, { schema });
  }
  return store.twiggyDb;
}

export async function closeDb() {
  await store.twiggyPool?.end();
  store.twiggyPool = store.twiggyDb = undefined;
}
