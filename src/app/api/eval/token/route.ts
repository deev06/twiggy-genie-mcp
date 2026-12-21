import { clientIp, readJson, route } from "@/lib/http";
import { createEvalUser, profileInput } from "@/services/auth";
import { rateLimit } from "@/services/rate-limit";

/** Required by the brief: a fresh user with this profile, and a bearer token for /mcp. */
export const POST = route(async (req) => {
  await rateLimit(`eval-token:${clientIp(req)}`, 120, 60);
  const { token } = await createEvalUser(await readJson(req, profileInput));
  return { token };
});
