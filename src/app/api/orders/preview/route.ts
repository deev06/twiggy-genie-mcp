import { requireUser, route } from "@/lib/http";
import { previewOrder } from "@/services/orders";

export const POST = route(async (req) => previewOrder(await requireUser(req)));
