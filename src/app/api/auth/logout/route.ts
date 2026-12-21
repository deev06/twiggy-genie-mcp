import { cookies } from "next/headers";
import { SESSION_COOKIE, route } from "@/lib/http";
import { revokeToken } from "@/services/auth";

export const POST = route(async () => {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (token) await revokeToken(token);
  jar.delete(SESSION_COOKIE);
});
