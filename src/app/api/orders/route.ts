import { placeInput } from "@/contract";
import { readJson, requireUser, route } from "@/lib/http";
import { listPastOrders, placeOrder } from "@/services/orders";

export const GET = route(async (req) => listPastOrders(await requireUser(req), undefined, 20));
export const POST = route(async (req) =>
  placeOrder(await requireUser(req), (await readJson(req, placeInput)).confirmation_id));
