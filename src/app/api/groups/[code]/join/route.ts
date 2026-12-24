import { requireUser, route } from "@/lib/http";
import { rateLimit } from "@/services/rate-limit";
import { joinGroup } from "@/services/groups";
import type { Ctx } from "../route";

export const POST = route(async (req, ctx: Ctx) => {
  const userId = await requireUser(req);
  await rateLimit(`group-join:${userId}`, 30, 3600); // invite codes cannot be guessed by trying many
  return joinGroup(userId, (await ctx.params).code);
});
