import { clientIp, readJson, route, setSession } from "@/lib/http";
import { getAccount, signUp, signupInput } from "@/services/auth";
import { rateLimit } from "@/services/rate-limit";

export const POST = route(async (req) => {
  await rateLimit(`signup:${clientIp(req)}`, 20, 3600);
  const { userId, token, expiresAt } = await signUp(await readJson(req, signupInput));
  await setSession(token, expiresAt);
  return getAccount(userId);
});
