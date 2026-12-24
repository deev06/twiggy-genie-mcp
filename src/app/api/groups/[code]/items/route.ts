import { z } from "zod";
import { readJson, requireUser, route } from "@/lib/http";
import { setGroupItem } from "@/services/groups";
import type { Ctx } from "../route";

const input = z.object({ dish_id: z.string().max(20), quantity: z.number().int().min(0).max(20), member_id: z.string().max(40).optional() });
export const PUT = route(async (req, ctx: Ctx) => {
  const userId = await requireUser(req);
  const { dish_id, quantity, member_id } = await readJson(req, input);
  return setGroupItem(userId, (await ctx.params).code, dish_id, quantity, member_id);
});
