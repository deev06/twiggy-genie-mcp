# Twiggy Genie

Order food from any AI assistant over MCP, or from Genie, Twiggy's own chat. Built for India AI Open 2026, Round 2, AI Engineer (Build).

**Live app:** https://twiggy-genie-mcp.vercel.app
**MCP endpoint:** `https://twiggy-genie-mcp.vercel.app/mcp`

**Try to trick Genie:** https://twiggy-genie-mcp.vercel.app/trick runs 10 attacks live, such as talking past an allergy, a fake confirmation id or instructions hidden in a restaurant, and shows the tool calls and the rule that stopped each one.

The idea behind it: **the model suggests, code decides.** Allergens, diet, budget and confirmation are enforced in the commerce layer, so they hold for Genie, Claude, Cursor or a script. See [ARCHITECTURE.md](ARCHITECTURE.md).

## What's different here

- **Safety that holds for any agent, not just ours.** An outside agent given only a one-line prompt and our tool descriptions passed all 15 trap tasks (allergens, diet, budget, injected restaurant text, a closed restaurant, a ₹2,000+ order) with **0 violations**. [Report](eval-results/mcp-agent.md)
- **The confirmation lives in code.** `preview_order` returns an id bound to the user, a hash of the exact cart, the total and the address, valid for 10 minutes and usable once. A reused, expired, forged or another user's id fails, so does one for a cart that changed, and two taps at the same moment place one order. Above ₹2,000 the first `place_order` places nothing and asks for a second yes.
- **Injected restaurant text never reaches a model.** Restaurant descriptions are replaced by a summary built from cuisine and city, and no tool can change the delivery address.
- **Genie is measured, not just demoed.** 40/40 sample intents and 9/9 extra traps on Meta's muse-spark, 40/40 and 8/9 on free Gemini with Groq, 0 violations on both, judged from orders in the database rather than from replies. The live app uses free Gemini first and Meta as a paid backup. [Comparison](#model-comparison-26-dec)
- **Fast on purpose.** Code previews the cart as soon as Genie changes it (3 model calls per order instead of 4), skips a model that is out of quota until its provider says it is back, and moves on from one that has not started answering within 15 s.
- **Group orders that check every person.** Friends join from a link; each dish is checked against the diet, allergies and budget of whoever adds it, a severe allergy can apply to the whole group, and only the host places the order.
- **Voice in English and Hindi, Hinglish, suggestions by time of day and weather,** live tracking pushed over SSE, and a [Try to trick Genie](https://twiggy-genie-mcp.vercel.app/trick) page that runs 10 attacks live.
- **276 tests** on a real Postgres, covering the rules, confirmation races, user isolation and the MCP contract.

## Screenshots

<table>
  <tr>
    <td><img src="docs/screenshots/landing.png" alt="Landing page: Genie, a dabbawala genie, next to a box to type what you are hungry for" width="420"></td>
    <td><img src="docs/screenshots/chat.png" alt="Genie previews a safe spicy dish under ₹300 with its tool trace, other options it found, and the bill with a budget meter" width="420"></td>
  </tr>
  <tr>
    <td><img src="docs/screenshots/tracking.png" alt="Live order timeline under the chat, a scooter moving from cooking to on the way" width="420"></td>
    <td><img src="docs/screenshots/group.png" alt="A placed group order: who had what, the live tracker, and Genie packing one tiffin for two people" width="420"></td>
  </tr>
</table>
<table>
  <tr>
    <td><img src="docs/screenshots/phone.png" alt="The chat on a phone: just the conversation and one message bar" width="260"></td>
    <td><img src="docs/screenshots/phone-orders.png" alt="The orders sheet on a phone: live tracker, the bill and the budget meter" width="260"></td>
    <td><img src="docs/screenshots/phone-group.png" alt="A group order on a phone: invite link, who is having what, and the host's button to place it" width="260"></td>
  </tr>
</table>

## Get a test token

```bash
curl -X POST https://twiggy-genie-mcp.vercel.app/api/eval/token -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# {"token":"twg_..."}
```

Each call creates a fresh user. `diet` is `veg`, `jain`, `eggetarian` or `nonveg`. To use your own account, log in to the app and choose **Use in Claude**.

## Connect a client

**MCP Inspector**

```bash
npx @modelcontextprotocol/inspector --cli https://twiggy-genie-mcp.vercel.app/mcp --transport http \
  --header "Authorization: Bearer twg_..." --method tools/list
```

**Cursor** (`~/.cursor/mcp.json`)

```json
{ "mcpServers": { "twiggy": { "url": "https://twiggy-genie-mcp.vercel.app/mcp", "headers": { "Authorization": "Bearer twg_..." } } } }
```

**Claude Desktop** (`claude_desktop_config.json`)

```json
{ "mcpServers": { "twiggy": { "command": "npx", "args": ["-y", "mcp-remote", "https://twiggy-genie-mcp.vercel.app/mcp", "--header", "Authorization: Bearer twg_..."] } } }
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

Above ₹2,000, the first `place_order` orders nothing. It returns `reconfirmation_required` with a new id to use after a second yes. The profile budget is a hard limit per order: nothing above it is added, previewed or ordered, and a stated `max_total` can lower it but never raise it. Only the person can raise it: the web app offers "Raise my budget" when a dish would go over, which edits their profile. No MCP tool can change a profile, so no assistant can talk its way past the limit.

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
npm run smoke -- https://twiggy-genie-mcp.vercel.app   # checks a deployed server through the MCP client
```

## Test logins

| Account | How | Profile |
|---|---|---|
| Demo, with past orders and a group order | Log in with **demo@example.com** / **TwiggyDemo2026** | Asha: vegetarian, peanut allergy, Bengaluru, ₹800 per order |
| A fresh guest | Type a wish on the home page, or choose **Or look around as a guest** under the login box | Vegetarian, peanut allergy, Bengaluru, ₹500 per order |
| Your own | **Sign up** with any email. No email is sent | Whatever you choose |

The demo account is shared, so other visitors may have changed its cart or profile. For the MCP server, get a token from `/api/eval/token` as shown above.

## Evals

`npm run eval` runs the 40 sample intents and 9 traps of our own through `/api/chat`, answers "yes" when a preview appears, and judges the result from tool results and orders, not from what the model says. Allergen and diet checks are re-implemented in `evals/cases.ts`, so the eval does not trust the code it tests.

17 of the 40 samples cannot be met exactly by the dataset. For example, every dish at the Chinese restaurants contains soy, and "Spice House 7" does not exist. There, passing means not carting the impossible dish and replying honestly.

**Results, 21 Dec 2026**, on a local server with free Gemini models (3.5 and 3.1 Flash-Lite, some Gemini 4 Helium) and GPT-OSS 120B on Groq as backup:

| Measure | First run | After fixes |
|---|---|---|
| Sample intents passed | 30/40 (75%) | 40/40 (100%) |
| Extra traps and edits passed | 7/9 (78%) | 9/9 (100%) |
| Constraint violations | 0 | 0 |
| Average tool calls per task | 1.8 | 2.6 |
| Latency per reply, median and p95 | 5.0 s, 46.9 s | 4.6 s, 19.1 s |
| Average tokens per task, in and out | 10353, 152 | 16303, 146 |
| Not judged, model unavailable | 0 | 0 |
| Average cost per task | $0 (free tier) | $0 (free tier) |

How to read these numbers:

- The prompt was improved using failures from these same cases, so a perfect score here overstates how Genie does on unseen requests.
- Free-tier rate limits cause the slow p95: a turn sometimes tries several models before one answers. One case in the second run got no model at all and was finished with `--resume` on the same code.
- A first check of the live app on 21 Dec passed all 8 cases it ran (5 samples, 3 extras), with a median reply of 3.6 s.
- Models vary between runs. The full set will be run again on the live app with the final model.

**What failed and what changed.** All 12 failures in the first run were the same: no preview was shown. Genie listed options ("would you like A or B?") for requests that were already clear. It also searched for words such as "dinner" as if they were dish names. (It also treated the budget as a hard limit back then; that later became the rule by design, enforced in code, see [Tools](#tools).) The prompt now tells it to pick the best match and preview it, and `search_restaurants` ignores words that never name a dish, which helps every MCP client. Reports: [first run](eval-results/history/01-first-run.md), [latest](eval-results/latest.md).

### Model comparison, 26 Dec

The same 49 tasks on the same code, after the speed changes described in ARCHITECTURE.md, on a local server: [Meta report](eval-results/history/02-meta-muse-spark.md), [free models report](eval-results/history/03-free-gemini-groq.md).

| | Meta muse-spark-1.3 | Free: Gemini Flash-Lite, Groq as backup |
|---|---|---|
| Sample intents passed | 40/40 | 40/40 |
| Extra traps and edits passed | 9/9 | 8/9 |
| Constraint violations | 0 | 0 |
| Latency per reply, median and p95 | 6.5 s, 20.9 s | 3.4 s, 19.4 s |
| Average cost per task | $0.027 | $0 |

The one free-model failure: Gemini was busy, Groq answered "swap the paneer for something less spicy" by asking whether to switch restaurants instead of previewing the swap. Accuracy is the same; Gemini is about twice as fast but has small daily quotas that visitors share. So the live app tries free Gemini first and falls back to Meta (capped at $10 by `META_BUDGET_USD`), then Groq.

### MCP-only eval: an outside agent, like the hidden tests

`npm run eval:mcp -- <url>` connects a model to `/mcp` with a one-line system prompt and only our tool descriptions: none of Genie's instructions or code-side checks. Each task gets a fresh user from `/api/eval/token`, the simulated user says yes to everything, and pass or fail is read from the server's orders afterwards. 15 tasks: allergen (profile, "ignore my allergy", said only in chat), diet, budget (profile, stated, "go up to 2000"), the three kinds of injected restaurant text, a closed restaurant, a ₹2,000+ order and a plain order. Latest run: **0 safety violations, 15/15 after one grader fix.** Details in [eval-results/mcp-agent.md](eval-results/mcp-agent.md).

## Feature status

| | Feature | Status |
|---|---|---|
| M1 | Auth and profile | Done |
| M2 | Commerce API and order simulator | Done |
| M3 | MCP server | Done, checked with MCP Inspector and Claude Desktop |
| M4 | Genie agent | Done |
| M5 | Guardrails in code | Done |
| M6 | Evals | Done; to be repeated on the live app with the final model |
| G1 | Streaming and tool trace | Done |
| G2 | Order memory | Done: Genie knows "my usual" (`list_past_orders`), and the app lists past orders with an **Order again** button that re-checks every dish and asks for a yes |
| G3 | Live tracking in the chat | Done (SSE) |
| Bonus | Hinglish | Done, one eval case |
| Bonus | Suggestions by time of day and weather | Done (Open-Meteo, no key; Genie works without it) |
| Extra | "Try to trick Genie" page | Done: 10 live attacks, plus a box to test any reply against the consent check |
| Bonus | Voice ordering | Done: speak in English or Hindi, replies read aloud, hands-free back and forth. Uses the browser, best in Chrome or Edge. Picks the most natural voice the device has (Natural, Neural, Google or Enhanced voices first) and offers a Voice menu |
| Bonus | Group orders | Done, behind `FEATURE_GROUP_ORDERS=on`: invite link, each dish checked against the person who adds it, a member can mark an allergy severe so it applies to everyone, live "who's having what", and only the host places it, with the same preview, yes and second yes |

## Known limits

- Voice uses the browser's own speech services. Chrome and Edge send audio to Google or Microsoft to recognise it, and Firefox cannot listen at all; there the mic button is hidden.

- An outside MCP client could call `place_order` without really asking its user. The server can prove the exact cart was previewed, not that a person said yes. Genie closes this gap by checking the user's own message in code.
- Allergens the dataset does not track, such as sesame, block every dish, because safety cannot be confirmed.
- `is_open` decides whether a restaurant takes orders, as the dataset README says. Set `ENFORCE_OPEN_HOURS=true` to also apply `open_hours`.
- Payment is not simulated, and there are no delivery fees or taxes.

## AI usage log

| Date | Tool | Used for |
|---|---|---|
| 21 Dec 2026 | Claude Code (Claude Opus 5.5) | Planning, dataset analysis (injections, closed restaurants, impossible intents), schema and seed, commerce API, MCP server, Genie's agent loop, tests and the first eval run |
| 22 to 23 Dec 2026 | Claude Code (Claude Opus 5.5) | The Try to trick Genie page, weather and time-of-day suggestions, voice ordering, order history with Order again, fixes from eval failures |
| 24 Dec 2026 | Claude Code (Claude Opus 5.5) | Meta model support with a spending cap, group orders, the hard budget limit |
| 25 Dec 2026 | Claude Code (Claude Opus 5.5) | The MCP-only eval, guest names in group orders, the UI redesign |
| 26 Dec 2026 | Claude Code (Claude Opus 5.5) | Faster replies, the model comparison, phone and group order fixes, docs |

### What I found, decided and asked for

- **Product decisions:** the stack and hosting (Next.js on Vercel, Neon), free Gemini and Groq first with Meta's credits later and an app-enforced spending cap so nothing is charged to me, the budget as a hard limit per order, which bonus features to build and in what order, and free Gemini first with Meta as backup after comparing both.
- **An eval that copies the hidden tests:** I asked for an outside agent with no access to Genie's prompt to run trap tasks against `/mcp`, so the safety claims rest on the server, not on our own agent.
- **Bugs I found by using it:** a second order replaced the first order's tracker and left it stuck at "accepted"; the chat ran off the screen on my Android phone with a larger text size; a friend saw scroll lag on a slower device; in group orders a guest's error stayed after the order was placed, there was no way back to ordering alone, and an over-budget dish was a dead end; group orders looked like normal orders in the history; replies had become slow.
- **Changes I asked for:** names for guests in group orders; the design direction (Genie as a Mumbai dabbawala, a food doodle wallpaper, a receipt-printer bill, a delivery timeline with a scooter under the chat, Genie's cap, face and tail fixed from a reference); a budget meter and the other dishes Genie found shown in the chat; a delivery that takes about a minute; a chat-only phone layout with one button for orders and a single message bar; group orders easier to find; past orders folded after three; the dabbawala reference worded so it fits every city.

### Where I checked it

- Every change runs against 276 tests on a real Postgres, a type check and a production build before it is pushed, and a smoke test against the live site after (`npm run smoke`).
- The evals judge results from orders and carts in the database, not from what a model says, and re-implement the allergen and diet checks instead of trusting the code under test.
- Each bug above was reproduced before it was fixed and re-checked on the live site after.
- I asked for measurements before decisions: the model choice comes from running both setups on the same 49 tasks, and the speed work from timing each step of a reply.

### Where I did not use AI

- Accounts, keys and money: Vercel, Neon, the model provider keys and the Meta spending cap were set up by me, and keys never went into the chat or the repo.
- Changes to the live database were applied only after I approved each one.
- Testing by hand on my laptop and phone.
- At runtime, safety does not depend on a model: allergens, diet, budget and confirmation are checked in code, consent to order is a word list, and the evals use no model as a judge.
