import { requireUser, route } from "@/lib/http";
import { getGroup } from "@/services/groups";

export type Ctx = { params: Promise<{ code: string }> };
export const GET = route(async (req, ctx: Ctx) => getGroup(await requireUser(req), (await ctx.params).code));
