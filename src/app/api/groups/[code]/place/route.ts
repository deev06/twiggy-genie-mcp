import { placeInput } from "@/contract";
import { readJson, requireUser, route } from "@/lib/http";
import { placeGroup } from "@/services/groups";
import type { Ctx } from "../route";

export const POST = route(async (req, ctx: Ctx) => {
  const userId = await requireUser(req);
  const { confirmation_id } = await readJson(req, placeInput);
  return placeGroup(userId, (await ctx.params).code, confirmation_id);
});
