import { readJson, requireUser, route } from "@/lib/http";
import { getAccount, profileInput, updateProfile } from "@/services/auth";

export const GET = route(async (req) => getAccount(await requireUser(req)));
export const PUT = route(async (req) => updateProfile(await requireUser(req), await readJson(req, profileInput)));
