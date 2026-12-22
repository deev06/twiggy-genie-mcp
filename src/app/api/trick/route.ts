import { z } from "zod";
import { ATTACKS, runAttack } from "@/agent/attacks";
import { clientIp, readJson, route } from "@/lib/http";
import { rateLimit } from "@/services/rate-limit";

const body = z.object({ attack: z.string().refine((id) => id in ATTACKS, "Unknown attack") });

/** Public: each run uses a fresh throwaway user, never the visitor's account. */
export const POST = route(async (req) => {
  await rateLimit(`trick:${clientIp(req)}`, 60, 600);
  return runAttack((await readJson(req, body)).attack);
});
