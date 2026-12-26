import { requireUser, route } from "@/lib/http";
import { cancelGroup } from "@/services/groups";
import type { Ctx } from "../route";

export const POST = route(async (req, ctx: Ctx) => cancelGroup(await requireUser(req), (await ctx.params).code));
