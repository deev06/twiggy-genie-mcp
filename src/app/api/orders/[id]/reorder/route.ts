import { requireUser, route } from "@/lib/http";
import { reorder } from "@/services/reorder";

export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) =>
  reorder(await requireUser(req), (await ctx.params).id));
