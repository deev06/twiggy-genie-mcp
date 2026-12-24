import { z } from "zod";
import { readJson, requireUser, route } from "@/lib/http";
import { rateLimit } from "@/services/rate-limit";
import { myGroups, startGroup } from "@/services/groups";

export const GET = route(async (req) => myGroups(await requireUser(req)));
export const POST = route(async (req) => {
  const userId = await requireUser(req);
  await rateLimit(`group:${userId}`, 10, 3600);
  const { restaurant_id } = await readJson(req, z.object({ restaurant_id: z.string().max(40) }));
  return startGroup(userId, restaurant_id);
});
