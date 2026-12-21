import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { AppError } from "@/lib/errors";

/** Counts one hit against `key`; throws when more than `limit` land in the same window. */
export async function rateLimit(key: string, limit: number, windowSeconds: number) {
  const { rows } = await getDb().execute<{ count: number }>(sql`
    insert into rate_limits (key, window_start, count) values (${key}, now(), 1)
    on conflict (key) do update set
      count = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds}) then 1 else rate_limits.count + 1 end,
      window_start = case when rate_limits.window_start < now() - make_interval(secs => ${windowSeconds}) then now() else rate_limits.window_start end
    returning count`);
  if (Number(rows[0]!.count) > limit) throw new AppError("RATE_LIMITED", "Too many requests. Please try again shortly.");
}
