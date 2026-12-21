import { afterAll, beforeAll } from "vitest";
import { Client } from "pg";
import { closeDb } from "../src/db";
import { createEvalUser, userIdForToken } from "../src/services/auth";

export const adminUrl = process.env.TEST_DATABASE_URL ?? "postgres://localhost:5432/postgres";
export const TEMPLATE = "twiggy_test_template";
export function dbUrl(name: string) {
  const url = new URL(adminUrl);
  url.pathname = `/${name}`;
  return url.toString();
}

async function admin(...statements: string[]) {
  const client = new Client({ connectionString: adminUrl });
  await client.connect();
  try { for (const s of statements) await client.query(s); } finally { await client.end(); }
}

/** Gives the calling test file its own database. */
export function useDatabase(name: string) {
  const db = `twiggy_test_${name}`;
  beforeAll(async () => {
    await admin("select pg_advisory_lock(42)", `drop database if exists ${db} with (force)`, `create database ${db} template ${TEMPLATE}`);
    process.env.DATABASE_URL = dbUrl(db);
  });
  afterAll(async () => {
    await closeDb();
    await admin(`drop database if exists ${db} with (force)`);
  });
}

export async function newUser(profile: Partial<Parameters<typeof createEvalUser>[0]> = {}) {
  const { token } = await createEvalUser({ diet: "nonveg", allergens: [], city: "Bengaluru", ...profile });
  return { token, userId: (await userIdForToken(token))! };
}
