import { requireUser, route } from "@/lib/http";
import { previewGroup } from "@/services/groups";
import type { Ctx } from "../route";

export const POST = route(async (req, ctx: Ctx) => previewGroup(await requireUser(req), (await ctx.params).code));
