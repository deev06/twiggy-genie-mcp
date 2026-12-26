# Architecture

```mermaid
flowchart LR
  subgraph Clients
    X[Claude, Cursor, Inspector]
    B[Browser]
  end
  X -- "HTTP + bearer token" --> M["/mcp"]
  B -- "chat, SSE" --> G["Genie agent<br/>src/agent"]
  B -- "cookie" --> R["REST /api/*"]
  G -- "MCP client, in memory" --> T
  G <--> L[LLM providers, with fallback]
  M --> T["MCP tools<br/>src/mcp/server.ts"]
  T --> S["Services and guardrails<br/>src/services"]
  R --> S
  S --> P[(Postgres)]
```

One Next.js app. Every path to an order goes through `src/services`, so there is one set of rules.

## Life of an order

```mermaid
sequenceDiagram
  participant U as User
  participant G as Genie
  participant S as Twiggy tools
  U->>G: spicy dosa under 400
  G->>S: search_restaurants, add_to_cart, preview_order
  S-->>G: confirmation_id (this cart, 10 minutes, one use)
  G->>U: items, total, address, ETA. Shall I order?
  U->>G: haan kar do
  Note over G: code checks this is a clear yes<br/>before place_order is offered to the model
  G->>S: place_order(confirmation_id)
  S-->>G: placed, or reconfirmation_required
```

## Data model

| Table | Notes |
|---|---|
| `users`, `profiles` | Diet, allergens, address and budget, one profile per user |
| `api_tokens` | Browser sessions and MCP tokens. Only a SHA-256 hash is stored |
| `restaurants`, `dishes` | The dataset, ids unchanged |
| `carts`, `cart_items` | One cart per user, one restaurant per cart, plus limits stated in conversation |
| `confirmations` | Owner, cart hash, total, stage, expiry, used time |
| `orders`, `order_items`, `order_events` | Names and prices are copied; `confirmation_id` is unique |
| `chats`, `messages` | Full model messages, usage and any preview awaiting a yes |
| `rate_limits` | Counters, in Postgres because serverless instances share no memory |

The user id always comes from the token, never from a tool argument, and every query on user data filters by it.

## Guardrails

| Risk | Where it is stopped |
|---|---|
| Allergen or diet broken | `checkDish` in `guardrails.ts`, run at search, menu, add, preview and place |
| Ordering without consent | `place_order` needs a stored confirmation id. In Genie, `isClearYes` must also accept the user's message |
| Cart changed after the yes | The confirmation holds a hash of dishes, quantities, prices, limits and address |
| Double order | The id is spent in one atomic update, with a row lock on the cart |
| Total above ₹2,000 | The first `place_order` returns a second-stage id instead of ordering |
| Total above the profile budget | Refused at add, preview and place; dishes priced above it are marked not orderable. No second yes gets past it |
| Injected restaurant text | Descriptions never leave the database layer. A summary is built from cuisine and city |
| Injected address change | No tool can change the address |
| Model forgets "no peanuts, under 300" | `stated-limits.ts` reads it from the user's text and adds it to every tool call |
| Unknown allergen | Fails closed |

## Decisions and trade-offs

- **Status is computed, not pushed by a worker.** `lifecycle.ts` derives it from the time since ordering and saves it on read. It works on serverless and survives restarts. The cost is that nothing happens until someone looks.
- **Stateless MCP.** Any instance can answer any request. The cost is no server-initiated messages, which these tools do not need.
- **Genie uses MCP in memory.** Same server code, schemas and errors as outside clients, without a network hop.
- **Our own agent loop** instead of the SDK's automatic one. It lets code decide per step which tools exist, override arguments, and change provider mid-turn without repeating tool calls.
- **Code previews after every cart change.** The model would call `preview_order` next anyway, so Genie runs it at once and hands the result back with the cart. One model call fewer per order (about a second), with the same tool and checks. Outside MCP clients still call it themselves.
- **Free models first, paid as backup.** Gemini's free tier is about twice as fast as Meta's muse-spark with the same eval accuracy, but has small daily quotas. A model that is out of quota is skipped until its provider's stated retry time, one that has not started answering in 15 s is dropped, and Meta (capped by `META_BUDGET_USD`) takes over.
- **Consent is a word list, not a model.** It can miss an unusual yes, and then Genie asks again. That is the safe direction to be wrong in.
- **Search filters in code, not SQL.** A city has about 500 dishes, so one query plus the shared `checkDish` is fast and keeps the rules in one place. With far more data, the plain filters should move to SQL.
- **The budget is a hard limit; `max_total` only lowers it.** A stated limit can be changed within the budget, allergens can never be relaxed, and only the user can raise the budget, in their profile. Strict on purpose: an agent cannot talk its way past it with a second yes.
- **ETA** = slowest dish's prep time + straight-line distance × 1.3 at 25 km/h.

## Testing

Unit tests cover the rules. Integration tests run on real Postgres, with a cloned database per file, and drive the real `/mcp` handler with the official client. Genie is tested with scripted models that misbehave on purpose. Evals then measure the real model.
