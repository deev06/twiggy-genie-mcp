/**
 * A hard budget for paid AI providers. META_BUDGET_USD=25 means: once Meta has cost $25 in total, Genie
 * stops using it and carries on with the free providers. The provider's own billing has no hard cap, so
 * this is the one that holds. It fails closed: no price, or no way to read the spend, means no paid calls.
 */
import { eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { llmSpend } from "@/db/schema";
import type { Provider } from "./models";

export const costOf = (p: Provider, input: number, output: number) => (input * p.price.input + output * p.price.output) / 1e6;

export async function withinBudget(p: Provider) {
  if (p.budgetUsd === undefined) return true; // a free provider
  if (!p.price.input || !p.price.output) return false; // cannot count what it costs
  try {
    const [row] = await getDb().select({ usd: llmSpend.usd }).from(llmSpend).where(eq(llmSpend.provider, p.name));
    return (row?.usd ?? 0) < p.budgetUsd;
  } catch {
    return false;
  }
}

export async function recordSpend(p: Provider, usd: number) {
  if (p.budgetUsd === undefined || usd <= 0) return;
  await getDb().insert(llmSpend).values({ provider: p.name, usd })
    .onConflictDoUpdate({ target: llmSpend.provider, set: { usd: sql`${llmSpend.usd} + ${usd}`, updatedAt: new Date() } });
}

export async function spentSoFar(name: string) {
  const [row] = await getDb().select({ usd: llmSpend.usd }).from(llmSpend).where(eq(llmSpend.provider, name));
  return row?.usd ?? 0;
}
