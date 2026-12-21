import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { and, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { getDb, type Tx } from "@/db";
import { apiTokens, profiles, users, type Profile } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { CITIES, CITY_NAMES, distanceKm, parseCity } from "@/lib/geo";
import { newId } from "@/lib/ids";
import { normaliseAllergens, parseDiet } from "./diet";

export const profileInput = z.object({
  diet: z.string(),
  allergens: z.array(z.string().max(40)).max(20).default([]),
  city: z.string().default("Bengaluru"),
  address: z.string().trim().min(1).max(200).optional(),
  lat: z.number().optional(),
  lng: z.number().optional(),
  budget: z.number().positive().max(100_000).nullish(),
});
const email = z.email().max(200).transform((e) => e.toLowerCase());
export const signupInput = z.object({
  email,
  password: z.string().min(8, "Password needs at least 8 characters").max(200),
  name: z.string().trim().min(1).max(80),
  profile: profileInput,
});
export const loginInput = z.object({ email, password: z.string().max(200) });

const MAX_KM_FROM_CENTRE = 40;

export function toProfile(input: z.infer<typeof profileInput>): Omit<Profile, "userId"> {
  const diet = parseDiet(input.diet);
  if (!diet) throw new AppError("INVALID_INPUT", "diet must be one of veg, jain, eggetarian or nonveg.");
  const city = parseCity(input.city);
  if (!city) throw new AppError("INVALID_INPUT", `Twiggy delivers in ${CITY_NAMES.join(", ")}.`);
  const centre = CITIES[city];
  const point = input.lat !== undefined && input.lng !== undefined ? { lat: input.lat, lng: input.lng } : centre;
  if (distanceKm(point, centre) > MAX_KM_FROM_CENTRE) throw new AppError("INVALID_INPUT", `That location is too far from ${city}.`);
  return {
    diet: diet.diet,
    allergens: normaliseAllergens([...input.allergens, ...diet.extraAllergens]),
    city,
    address: input.address ?? `${city} city centre`,
    ...point,
    budget: input.budget == null ? null : Math.round(input.budget),
  };
}

const scryptAsync = promisify(scrypt) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

async function hashPassword(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString("base64")}.${(await scryptAsync(password, salt, 64)).toString("base64")}`;
}
async function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(".").map((s) => Buffer.from(s, "base64"));
  return timingSafeEqual(await scryptAsync(password, salt!, 64), hash!);
}
// Compared against when the email is unknown, so timing does not reveal which emails exist.
const DUMMY_HASH = `${Buffer.alloc(16).toString("base64")}.${Buffer.alloc(64).toString("base64")}`;

const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
const TOKEN_DAYS = { session: 30, mcp: 90 } as const;

export async function issueToken(userId: string, kind: keyof typeof TOKEN_DAYS, tx: Tx = getDb()) {
  const token = `twg_${randomBytes(32).toString("base64url")}`;
  const expiresAt = new Date(Date.now() + TOKEN_DAYS[kind] * 86_400_000);
  await tx.insert(apiTokens).values({ tokenHash: hashToken(token), userId, kind, expiresAt });
  return { token, expiresAt };
}

/** Returns the token's owner, or null. */
export async function userIdForToken(token: string | undefined | null) {
  if (!token) return null;
  const [row] = await getDb().select({ userId: apiTokens.userId }).from(apiTokens)
    .where(and(eq(apiTokens.tokenHash, hashToken(token)), gt(apiTokens.expiresAt, new Date())));
  return row?.userId ?? null;
}

export async function revokeToken(token: string) {
  await getDb().delete(apiTokens).where(eq(apiTokens.tokenHash, hashToken(token)));
}

async function createUser(
  user: { email: string; name: string; passwordHash: string | null },
  profile: Omit<Profile, "userId">,
  kind: "session" | "mcp",
) {
  return getDb().transaction(async (tx) => {
    const id = newId("usr");
    const inserted = await tx.insert(users).values({ id, ...user }).onConflictDoNothing({ target: users.email }).returning();
    if (!inserted.length) throw new AppError("EMAIL_TAKEN", "An account with this email already exists.");
    await tx.insert(profiles).values({ userId: id, ...profile });
    return { userId: id, ...(await issueToken(id, kind, tx)) };
  });
}

export async function signUp(input: z.infer<typeof signupInput>) {
  const profile = toProfile(input.profile);
  return createUser({ email: input.email, name: input.name, passwordHash: await hashPassword(input.password) }, profile, "session");
}

/** A fresh, isolated user for automated tests. It has no password, so it can never be logged into. */
export async function createEvalUser(input: z.infer<typeof profileInput>) {
  return createUser({ email: `${newId("eval")}@eval.invalid`, name: "Eval user", passwordHash: null }, toProfile(input), "mcp");
}

const GUEST_PROFILE = { diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 };

export async function createGuest() {
  return createUser({ email: `${newId("guest")}@guest.invalid`, name: "Guest", passwordHash: null }, toProfile(GUEST_PROFILE), "session");
}

export async function logIn(input: z.infer<typeof loginInput>) {
  const [user] = await getDb().select().from(users).where(eq(users.email, input.email));
  const ok = await verifyPassword(input.password, user?.passwordHash ?? DUMMY_HASH);
  if (!user?.passwordHash || !ok) throw new AppError("UNAUTHENTICATED", "Wrong email or password.");
  return { userId: user.id, ...(await issueToken(user.id, "session")) };
}

export async function getProfile(userId: string, tx: Tx = getDb()) {
  const [profile] = await tx.select().from(profiles).where(eq(profiles.userId, userId));
  if (!profile) throw new AppError("UNAUTHENTICATED", "Account not found.");
  return profile;
}

export async function getAccount(userId: string) {
  const [user] = await getDb().select({ name: users.name, email: users.email }).from(users).where(eq(users.id, userId));
  const { userId: _, ...profile } = await getProfile(userId);
  return { ...user!, profile };
}

export async function updateProfile(userId: string, input: z.infer<typeof profileInput>) {
  await getDb().update(profiles).set(toProfile(input)).where(eq(profiles.userId, userId));
  return getAccount(userId);
}
