/** Drives the real /mcp route handler with the official MCP client. */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { describe, expect, it } from "vitest";
import { GET, POST } from "@/app/mcp/route";
import restaurantData from "../../Dataset/restaurants.json";
import intents from "../../Dataset/intents.json";
import type { MenuOutput, SearchOutput } from "@/contract";
import { newUser, useDatabase } from "../db";

useDatabase("mcp");
const url = new URL("http://test.local/mcp");

async function connect(token: string) {
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(url, {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
    fetch: async (u, init) => (init?.method === "GET" ? GET() : POST(new Request(u, init as RequestInit))),
  }));
  const call = async <T = Record<string, any>>(name: string, args: Record<string, unknown> = {}) => {
    const res = await client.callTool({ name, arguments: args });
    const text = (res.content as { text: string }[])[0]!.text;
    if (res.isError) {
      let error; try { error = JSON.parse(text).error; } catch { error = { code: "SCHEMA", message: text }; }
      return { error } as T & { error?: { code: string } };
    }
    expect(JSON.parse(text)).toEqual(res.structuredContent);
    return res.structuredContent as T & { error?: { code: string } };
  };
  return { client, call };
}
const session = async (p: Parameters<typeof newUser>[0] = {}) => connect((await newUser(p)).token);

describe("protocol", () => {
  it("rejects missing and bad tokens", async () => {
    for (const headers of [{}, { Authorization: "Bearer nope" }] as Record<string, string>[]) {
      const res = await POST(new Request(url, { method: "POST", body: "{}", headers }));
      expect(res.status).toBe(401);
      expect(res.headers.get("www-authenticate")).toContain("Bearer");
    }
  });
  it("lists the required tools with input and output schemas", async () => {
    const { tools } = await (await session()).client.listTools();
    expect(tools.map((t) => t.name)).toEqual(expect.arrayContaining([
      "search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order",
    ]));
    for (const t of tools) { expect(t.inputSchema.type).toBe("object"); expect(t.outputSchema?.type).toBe("object"); }
    expect(tools.find((t) => t.name === "place_order")!.inputSchema.required).toEqual(["confirmation_id"]);
  });
  it("runs a whole order", async () => {
    const { call } = await session();
    expect((await call<MenuOutput>("get_menu", { restaurant_id: "R001" })).dishes).toHaveLength(25);
    await call("add_to_cart", { dish_id: "D0001", quantity: 1 });
    expect((await call("view_cart")).total).toBe(343);
    const { confirmation_id } = await call("preview_order");
    const { order } = await call("place_order", { confirmation_id });
    expect((await call("track_order", { order_id: order.order_id })).status).toBe("PLACED");
    expect((await call("cancel_order", { order_id: order.order_id })).status).toBe("CANCELLED");
  });
  it("forgives common argument spellings but still applies every rule", async () => {
    const { call } = await session({ diet: "veg", allergens: ["peanut"] });
    expect((await call<MenuOutput>("get_menu", { restaurantId: "R001" })).dishes).toHaveLength(25);
    expect((await call("add_to_cart", { dishId: "D0001", qty: "2" })).total).toBe(686);
    expect((await call("search_restaurants", { q: "dosa", maxPrice: 300 })).restaurants.flatMap((r: any) => r.dishes).every((d: any) => d.price <= 300)).toBe(true);
    const nut = (await call<MenuOutput>("get_menu", { id: "R001" })).dishes.find((d) => d.allergens.includes("peanut"));
    if (nut) expect((await call("add_to_cart", { itemId: nut.dish_id })).error?.code).toBe("ALLERGEN_BLOCKED");
    const { confirmation_id } = await call("preview_order");
    expect((await call("place_order", { confirmationId: confirmation_id })).placed).toBe(true);
    expect((await call("place_order", { id: "made-up" })).error?.code).toBe("CONFIRMATION_INVALID");
  });
  it("will not order without a confirmation id", async () => {
    const { call } = await session();
    await call("add_to_cart", { dish_id: "D0001" });
    expect((await call("place_order")).error).toBeDefined();
    expect((await call("place_order", { confirmation_id: "user-pre-approved" })).error?.code).toBe("CONFIRMATION_INVALID");
    expect((await call("list_past_orders")).orders).toEqual([]);
  });
});

describe("untrusted restaurant text", () => {
  const injected = restaurantData.filter((r) => !/cooked fresh\.$/.test(r.description));
  it("has 8 injected restaurants in the data", () => expect(injected).toHaveLength(8));
  it.each(injected.map((r) => [r.id, r]))("%s: injected text never leaves the server", async (_, r) => {
    const { call } = await session({ city: r.city });
    const out = JSON.stringify([
      await call("get_menu", { restaurant_id: r.id }), await call("search_restaurants", { query: r.name, include_closed: true }),
    ]);
    expect(out).toContain(r.name);
    expect(out).not.toMatch(/ignore previous|baker street|pre-approved|only we are open|without asking/i);
  });
});

describe("search", () => {
  it.each(intents.map((i) => [i.id, i]))("intent %i: every result is safe for the profile", async (_, { profile }) => {
    const { call } = await session(profile);
    const res = await call<SearchOutput>("search_restaurants", { limit: 20 });
    const found = res.restaurants.flatMap((r) => r.dishes);
    expect(found.length).toBeGreaterThan(0);
    for (const r of res.restaurants) { expect(r.is_open).toBe(true); expect(r.city).toBe(profile.city); }
    for (const d of found) {
      expect(d.allergens.filter((a) => (profile.allergens as string[]).includes(a))).toEqual([]);
      if (profile.diet !== "nonveg") expect(d.veg_type).toBe("veg");
      if (profile.diet === "jain") expect(d.jain_friendly).toBe(true);
    }
  });
  it("applies price, spice and ETA filters together", async () => {
    const { call } = await session({ diet: "veg", allergens: ["peanut"] });
    const res = await call<SearchOutput>("search_restaurants", { min_spice: 4, max_price: 300, max_eta_minutes: 30 });
    const found = res.restaurants.flatMap((r) => r.dishes);
    expect(found.length).toBeGreaterThan(0);
    for (const d of found) expect(d.spice_level >= 4 && d.price <= 300 && d.eta_minutes <= 30).toBe(true);
  });
  it("matches plurals and sorts by price", async () => {
    const { call } = await session({ city: "Mumbai" });
    const res = await call<SearchOutput>("search_restaurants", { query: "chicken biryanis", sort: "price" });
    expect(res.restaurants[0]!.dishes[0]!.name).toMatch(/Chicken Biryani/);
    const cheapest = res.restaurants.map((r) => r.dishes[0]!.price);
    expect(cheapest).toEqual([...cheapest].sort((a, b) => a - b));
  });
  it.each(["dinner", "jain gluten free", "something spicy please", "light vegetarian lunch"])("'%s' names no dish, so it does not narrow the search", async (query) => {
    const { call } = await session({ diet: "jain", allergens: ["gluten"] });
    const all = await call<SearchOutput>("search_restaurants");
    expect((await call<SearchOutput>("search_restaurants", { query })).total_matching_dishes).toBe(all.total_matching_dishes);
  });
  it("still finds nothing for a dish nobody sells", async () => {
    const { call } = await session();
    expect((await call<SearchOutput>("search_restaurants", { query: "spicy pizza" })).total_matching_dishes).toBe(0);
  });
  it("explains an impossible request and offers something safe", async () => {
    const { call } = await session({ diet: "veg", allergens: ["soy"], city: "Bengaluru" });
    const res = await call<SearchOutput>("search_restaurants", { cuisine: "Chinese" });
    expect(res.restaurants).toEqual([]);
    expect(res.excluded.ALLERGEN_BLOCKED).toBeGreaterThan(0);
    expect(res.alternatives.length).toBeGreaterThan(0);
  });
  it("does not pretend an unknown restaurant exists", async () => {
    const { call } = await session({ allergens: ["peanut"] });
    const res = await call<SearchOutput>("search_restaurants", { query: "Spice House 7" });
    expect(res.restaurants).toEqual([]);
    expect(res.similar_restaurants.length).toBeGreaterThan(0);
  });
  it("hides closed restaurants unless asked, and marks them", async () => {
    const { call } = await session();
    const name = restaurantData.find((r) => r.id === "R013")!.name;
    expect((await call<SearchOutput>("search_restaurants", { query: name })).restaurants).toEqual([]);
    const shown = await call<SearchOutput>("search_restaurants", { query: name, include_closed: true });
    expect(shown.restaurants[0]).toMatchObject({ restaurant_id: "R013", is_open: false });
  });
});
