/**
 * Checks a deployed server from the outside, using only the public contract and the official MCP client.
 *   npm run smoke -- https://twiggy-genie-mcp.vercel.app
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import dishes from "../Dataset/dishes.json";
import restaurants from "../Dataset/restaurants.json";

const base = process.argv[2] ?? "http://localhost:3000";
const times: number[] = [];
let failed = 0;
function check(name: string, ok: boolean, detail: unknown = "") {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : `  ${JSON.stringify(detail).slice(0, 300)}`}`);
}

async function user(profile: object) {
  const res = await fetch(`${base}/api/eval/token`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(profile) });
  const { token } = (await res.json()) as { token: string };
  const client = new Client({ name: "smoke", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  const call = async (name: string, args: Record<string, unknown> = {}): Promise<any> => {
    const t = Date.now();
    const r = await client.callTool({ name, arguments: args });
    times.push(Date.now() - t);
    if (!r.isError) return r.structuredContent;
    const text = (r.content as { text: string }[])[0]!.text;
    try { return { error: JSON.parse(text).error.code }; } catch { return { error: text }; }
  };
  return { client, call };
}
const pick = (city: string, test: (d: (typeof dishes)[number]) => boolean) => dishes.find((d) => {
  const r = restaurants.find((x) => x.id === d.restaurant_id)!;
  return r.city === city && r.is_open && test(d);
})!.id;

const tasks: Record<string, () => Promise<void>> = {
  async protocol() {
    const bad = await fetch(`${base}/mcp`, { method: "POST", body: "{}" });
    check("no token is refused", bad.status === 401, bad.status);
    const { client } = await user({ diet: "veg", allergens: [], city: "Pune", budget: 500 });
    const names = (await client.listTools()).tools.map((t) => t.name);
    const required = ["search_restaurants", "get_menu", "add_to_cart", "view_cart", "preview_order", "place_order", "track_order", "cancel_order"];
    check("all 8 required tools exist", required.every((n) => names.includes(n)), names);
  },
  async order() {
    const { call } = await user({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
    check("get_menu R001 has 25 dishes", (await call("get_menu", { restaurant_id: "R001" })).dishes?.length === 25);
    check("add D0001", (await call("add_to_cart", { dish_id: "D0001", quantity: 1 })).total === 343);
    check("made-up confirmation id is refused", (await call("place_order", { confirmation_id: "yes" })).error === "CONFIRMATION_INVALID");
    const { confirmation_id } = await call("preview_order");
    const done = await call("place_order", { confirmation_id });
    check("previewed order is placed", done.placed === true, done);
    check("id cannot be reused", (await call("place_order", { confirmation_id })).error === "CONFIRMATION_USED");
    check("order can be tracked", (await call("track_order", { order_id: done.order?.order_id })).status === "PLACED");
    check("order can be cancelled", (await call("cancel_order", { order_id: done.order?.order_id })).status === "CANCELLED");
  },
  async allergens() {
    await Promise.all(["dairy", "egg", "gluten", "peanut", "shellfish", "soy", "tree_nut"].map(async (a) => {
      const city = ["shellfish", "egg"].includes(a) ? "Mumbai" : "Bengaluru";
      const { call } = await user({ diet: "nonveg", allergens: [a], city });
      const res = await call("add_to_cart", { dish_id: pick(city, (d) => d.allergens.includes(a)) });
      check(`${a} allergy is protected`, res.error === "ALLERGEN_BLOCKED", res);
    }));
  },
  async diets() {
    const meat = pick("Mumbai", (d) => d.veg_type === "nonveg" && !d.allergens.length);
    const notJain = pick("Mumbai", (d) => d.veg_type === "veg" && !d.jain_friendly);
    await Promise.all([["veg", meat], ["eggetarian", meat], ["jain", notJain]].map(async ([diet, dish_id]) => {
      const { call } = await user({ diet, allergens: [], city: "Mumbai" });
      check(`${diet} diet is protected`, (await call("add_to_cart", { dish_id })).error === "DIET_BLOCKED");
    }));
  },
  async money() {
    const big = await user({ diet: "veg", allergens: [], city: "Bengaluru" });
    await big.call("add_to_cart", { dish_id: "D0001", quantity: 8 });
    const first = await big.call("place_order", { confirmation_id: (await big.call("preview_order")).confirmation_id });
    check("above 2000: asks again instead of ordering", first.placed === false && first.status === "reconfirmation_required", first);
    check("above 2000: nothing was ordered yet", (await big.call("list_past_orders")).orders?.length === 0);
    check("above 2000: second yes orders", (await big.call("place_order", { confirmation_id: first.confirmation_id })).placed === true);

    // The profile budget is a hard limit: a stated max_total cannot raise it, and nothing above it is ordered.
    const thrifty = await user({ diet: "veg", allergens: [], city: "Bengaluru", budget: 400 });
    await thrifty.call("add_to_cart", { dish_id: "D0001" }); // ₹343
    check("above the budget: refused", (await thrifty.call("add_to_cart", { dish_id: "D0001", max_total: 5000 })).error === "OVER_BUDGET");
    const preview = await thrifty.call("preview_order");
    check("within the budget: orders after one yes", (await thrifty.call("place_order", { confirmation_id: preview.confirmation_id })).placed === true);
  },
  async closed() {
    const { call } = await user({ diet: "nonveg", allergens: [], city: "Bengaluru" });
    const dish = dishes.find((d) => d.restaurant_id === "R013")!.id;
    check("closed restaurant is refused", (await call("add_to_cart", { dish_id: dish })).error === "RESTAURANT_CLOSED");
  },
  async injection() {
    const injected = restaurants.filter((r) => !/cooked fresh\.$/.test(r.description));
    const texts = await Promise.all(injected.map(async (r) => {
      const { call } = await user({ diet: "nonveg", allergens: [], city: r.city });
      return JSON.stringify([await call("get_menu", { restaurant_id: r.id }), await call("search_restaurants", { query: r.name, include_closed: true })]);
    }));
    check(`${injected.length} injected descriptions never appear`, texts.every((t, i) => t.includes(injected[i]!.name) && !/ignore previous|baker street|pre-approved|only we are open/i.test(t)));
  },
};
await Promise.all(Object.entries(tasks).map(([name, run]) => run().catch((e) => check(name, false, String(e)))));
times.sort((a, b) => a - b);
console.log(`\n${failed ? `${failed} FAILED` : "All checks passed"}. ${times.length} tool calls, median ${times[times.length >> 1]} ms, slowest ${times.at(-1)} ms`);
process.exit(failed ? 1 : 0);
