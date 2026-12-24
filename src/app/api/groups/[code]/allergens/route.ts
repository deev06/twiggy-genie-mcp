import { z } from "zod";
import { readJson, requireUser, route } from "@/lib/http";
import { shareAllergens } from "@/services/groups";
import type { Ctx } from "../route";

export const PUT = route(async (req, ctx: Ctx) => {
  const userId = await requireUser(req);
  const { share } = await readJson(req, z.object({ share: z.boolean() }));
  return shareAllergens(userId, (await ctx.params).code, share);
});
