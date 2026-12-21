import { clientIp, readJson, route, setSession } from "@/lib/http";
import { getAccount, logIn, loginInput } from "@/services/auth";
import { rateLimit } from "@/services/rate-limit";

export const POST = route(async (req) => {
  const input = await readJson(req, loginInput);
  await rateLimit(`login-ip:${clientIp(req)}`, 50, 900);
  await rateLimit(`login-email:${input.email}`, 10, 900);
  const { userId, token, expiresAt } = await logIn(input);
  await setSession(token, expiresAt);
  return getAccount(userId);
});
