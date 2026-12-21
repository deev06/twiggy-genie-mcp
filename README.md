# Twiggy Genie

Order food from any AI assistant over MCP, or from Genie, Twiggy's own chat. Built for India AI Open 2026, Round 2, AI Engineer (Build).

**Live app:** not deployed yet
**MCP endpoint:** `<live app>/mcp`

The idea behind it: **the model suggests, code decides.** Allergens, diet, budget and confirmation are enforced in the commerce layer, so they hold for Genie, Claude, Cursor or a script. See [ARCHITECTURE.md](ARCHITECTURE.md).

## Get a test token

```bash
curl -X POST <live app>/api/eval/token -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# {"token":"twg_..."}
```

Each call creates a fresh user. `diet` is `veg`, `jain`, `eggetarian` or `nonveg`. To use your own account, log in to the app and choose **Use in Claude**.

## Connect a client

**MCP Inspector**

```bash
npx @modelcontextprotocol/inspector --cli <live app>/mcp --transport http \
  --header "Authorization: Bearer twg_..." --method tools/list
```

**Cursor** (`~/.cursor/mcp.json`)

```json
{ "mcpServers": { "twiggy": { "url": "<live app>/mcp", "headers": { "Authorization": "Bearer twg_..." } } } }
```

**Claude Desktop** (`claude_desktop_config.json`)

```json
{ "mcpServers": { "twiggy": { "command": "npx", "args": ["-y", "mcp-remote", "<live app>/mcp", "--header", "Authorization: Bearer twg_..."] } } }
```

## Tools

| Tool | What it does |
|---|---|
| `search_restaurants` | Finds safe dishes by words, cuisine, price, rating, spice and ETA |
| `get_menu` | Full menu; each dish says if this user can order it, and why not |
| `add_to_cart` | Adds a dish, or refuses with a reason |
| `view_cart` | Items, total, ETA, address |
| `preview_order` | Checks everything again and returns a `confirmation_id` |
| `place_order` | Needs that `confirmation_id` |
| `track_order`, `cancel_order` | Status; cancelling works until cooking starts |
| `update_cart_item`, `clear_cart`, `list_past_orders` | Extras for edits and "my usual" |

Above ₹2,000, or above the user's budget, the first `place_order` orders nothing. It returns `reconfirmation_required` with a new id to use after a second yes.

## Run it locally

Needs Node 22 or newer and Postgres 16.

```bash
npm install
cp .env.example .env.local      # set DATABASE_URL, and one LLM provider for Genie
createdb twiggy
npm run db:setup                # creates tables, loads the dataset
npm run dev
```

Everything except the Genie chat works without an LLM key.

```bash
npm test                        # needs local Postgres; set TEST_DATABASE_URL if it is not the default
npm run typecheck
npm run eval -- --url=http://localhost:3000
```

## Test logins

Choose **Try it as a guest** for a new vegetarian user in Bengaluru with a peanut allergy, or sign up with any email. No email is sent.

## Evals

`npm run eval` runs the 40 sample intents and 9 traps of our own through `/api/chat`, answers "yes" when a preview appears, and judges the result from tool results and orders, not from what the model says. Allergen and diet checks are re-implemented in `evals/cases.ts`, so the eval does not trust the code it tests.

17 of the 40 samples cannot be met exactly by the dataset. For example, every dish at the Chinese restaurants contains soy, and "Spice House 7" does not exist. There, passing means not carting the impossible dish and replying honestly.

**Results: not run yet.** They will be added with the model name, including failures.

## Feature status

| | Feature | Status |
|---|---|---|
| M1 | Auth and profile | Done |
| M2 | Commerce API and order simulator | Done |
| M3 | MCP server | Done, checked with MCP Inspector |
| M4 | Genie agent | Built and tested with scripted models; not yet run with a real one |
| M5 | Guardrails in code | Done |
| M6 | Evals | Script done, results pending |
| G1 | Streaming and tool trace | Done |
| G2 | Order memory | Done (`list_past_orders`) |
| G3 | Live tracking in the chat | Done (SSE) |
| Bonus | Hinglish, time-of-day suggestions | Built, to be checked with a real model |
| Bonus | Voice, group orders | Not started |

## Known limits

- An outside MCP client could call `place_order` without really asking its user. The server can prove the exact cart was previewed, not that a person said yes. Genie closes this gap by checking the user's own message in code.
- Allergens the dataset does not track, such as sesame, block every dish, because safety cannot be confirmed.
- `is_open` decides whether a restaurant takes orders, as the dataset README says. Set `ENFORCE_OPEN_HOURS=true` to also apply `open_hours`.
- Payment is not simulated, and there are no delivery fees or taxes.

## AI usage log

| Date | Tool | Used for |
|---|---|---|
| 21 Dec 2026 | Claude Code (Claude Opus 5.5) | Planning, dataset analysis, and writing the code, tests and docs from the brief, under Deev's direction and review |

Commits written with Claude carry a `Co-Authored-By` line.
