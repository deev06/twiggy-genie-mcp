import { addInput, updateInput } from "@/contract";
import { readJson, requireUser, route } from "@/lib/http";
import { addToCart, clearCart, updateCartItem, viewCart } from "@/services/cart";

export const GET = route(async (req) => viewCart(await requireUser(req)));
export const POST = route(async (req) => addToCart(await requireUser(req), await readJson(req, addInput)));
export const PATCH = route(async (req) => {
  const userId = await requireUser(req);
  const { dish_id, quantity } = await readJson(req, updateInput);
  return updateCartItem(userId, dish_id, quantity);
});
export const DELETE = route(async (req) => clearCart(await requireUser(req)));
