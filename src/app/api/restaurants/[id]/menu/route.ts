import { requireUser, route } from "@/lib/http";
import { getMenu } from "@/services/catalogue";

export const GET = route(async (req, ctx: { params: Promise<{ id: string }> }) =>
  getMenu(await requireUser(req), (await ctx.params).id));
