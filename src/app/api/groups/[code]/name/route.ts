import { z } from "zod";
import { readJson, requireUser, route } from "@/lib/http";
import { setGroupName } from "@/services/groups";
import type { Ctx } from "../route";

export const PUT = route(async (req, ctx: Ctx) => {
  const userId = await requireUser(req);
  const { name } = await readJson(req, z.object({ name: z.string().max(60) }));
  return setGroupName(userId, (await ctx.params).code, name);
});
