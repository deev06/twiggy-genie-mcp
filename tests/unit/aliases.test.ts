import { expect, it } from "vitest";
import { normaliseArguments, normaliseRpc } from "@/mcp/aliases";

it("renames near misses and keeps exact names", () => {
  expect(normaliseArguments("add_to_cart", { dishId: "D1", qty: "3", maxTotal: "400" })).toEqual({ dish_id: "D1", quantity: 3, max_total: 400 });
  expect(normaliseArguments("add_to_cart", { dish_id: "D1", id: "D2" })).toEqual({ dish_id: "D1" });
  expect(normaliseArguments("get_menu", { id: "R001" })).toEqual({ restaurant_id: "R001" });
  expect(normaliseArguments("place_order", { confirmationId: "cnf_1" })).toEqual({ confirmation_id: "cnf_1" });
  expect(normaliseArguments("add_to_cart", { quantity: "two" })).toEqual({ quantity: "two" }); // left for the schema to reject
});
it("touches only tools/call, including in batches", () => {
  const call = { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "track_order", arguments: { orderId: "ord_1" } } };
  expect(normaliseRpc([call, { method: "tools/list" }])).toEqual([
    { ...call, params: { name: "track_order", arguments: { order_id: "ord_1" } } }, { method: "tools/list" },
  ]);
});
