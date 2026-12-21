/** Builds one seeded template database. Each integration file then clones it, which takes milliseconds. */
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import type { Db } from "../src/db";
import * as schema from "../src/db/schema";
import { seed } from "../src/db/seed";
import { adminUrl, dbUrl, TEMPLATE } from "./db";

export default async function setup() {
  const admin = new Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query(`drop database if exists ${TEMPLATE} with (force)`);
  await admin.query(`create database ${TEMPLATE}`);
  const client = new Client({ connectionString: dbUrl(TEMPLATE) });
  await client.connect();
  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  await seed(db as unknown as Db);
  await client.end();
  return async () => {
    await admin.query(`drop database if exists ${TEMPLATE} with (force)`);
    await admin.end();
  };
}
