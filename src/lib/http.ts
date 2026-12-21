import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { userIdForToken } from "@/services/auth";
import { AppError } from "./errors";

export const SESSION_COOKIE = "twiggy_session";

export function bearer(req: Request) {
  return /^Bearer\s+(\S+)$/i.exec(req.headers.get("authorization") ?? "")?.[1];
}

/** The signed-in user, from a bearer token or the browser's session cookie. */
export async function requireUser(req: Request) {
  const token = bearer(req) ?? (await cookies()).get(SESSION_COOKIE)?.value;
  const userId = await userIdForToken(token);
  if (!userId) throw new AppError("UNAUTHENTICATED", "Please log in.");
  return userId;
}

export async function setSession(token: string, expires: Date) {
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires,
  });
}

export function clientIp(req: Request) {
  return req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
}

export async function readJson<T extends z.ZodType>(req: Request, schema: T): Promise<z.output<T>> {
  let body: unknown;
  try { body = await req.json(); } catch { throw new AppError("INVALID_INPUT", "Send a JSON body."); }
  return schema.parse(body);
}

export function errorResponse(e: unknown) {
  if (e instanceof z.ZodError) e = new AppError("INVALID_INPUT", z.prettifyError(e));
  if (e instanceof AppError) return NextResponse.json({ error: e.toJSON() }, { status: e.status });
  console.error(e);
  return NextResponse.json({ error: { code: "INTERNAL", message: "Something went wrong." } }, { status: 500 });
}

/** Wraps a route: JSON out, known errors mapped to their status. */
export function route<C>(handler: (req: Request, ctx: C) => Promise<unknown>) {
  return async (req: Request, ctx: C) => {
    try {
      const result = await handler(req, ctx);
      return result instanceof Response ? result : NextResponse.json(result ?? { ok: true });
    } catch (e) {
      return errorResponse(e);
    }
  };
}
