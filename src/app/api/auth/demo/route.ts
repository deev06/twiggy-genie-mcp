import { clientIp, route, setSession } from "@/lib/http";
import { createGuest, getAccount } from "@/services/auth";
import { rateLimit } from "@/services/rate-limit";

/** A fresh guest account, so visitors can try Genie without signing up and never share a cart. */
export const POST = route(async (req) => {
  await rateLimit(`demo:${clientIp(req)}`, 30, 3600);
  const { userId, token, expiresAt } = await createGuest();
  await setSession(token, expiresAt);
  return getAccount(userId);
});
