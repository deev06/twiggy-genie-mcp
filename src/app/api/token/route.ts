import { requireUser, route } from "@/lib/http";
import { issueToken } from "@/services/auth";
import { rateLimit } from "@/services/rate-limit";

/** Creates an MCP bearer token for the signed-in user. It is shown once and stored only as a hash. */
export const POST = route(async (req) => {
  const userId = await requireUser(req);
  await rateLimit(`token:${userId}`, 20, 3600);
  const { token, expiresAt } = await issueToken(userId, "mcp");
  return { token, expires_at: expiresAt.toISOString() };
});
