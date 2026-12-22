# Walkthrough notes

Read the files in this order: `src/services/guardrails.ts`, `cart.ts`, `orders.ts`, `src/mcp/server.ts`, `src/agent/genie.ts`.

**Why does the confirmation id live in code?**
A prompt is a request; a model can be tricked or make a mistake. The id is a database row tied to one user and one exact cart, valid for 10 minutes and one use. Without it `placeOrder` cannot reach the insert. Try: preview, change the quantity, then place. You get `CART_CHANGED`.

**How does the agent decide to ask or act?**
The rule is in `src/agent/prompt.ts`: act if the user gave any dish, cuisine or useful limit; ask one question if there is nothing to go on. That choice is the model's, because a wrong guess is cheap: nothing is ordered without a yes. The costly choice, ordering, is made by code in `consent.ts`.

**One eval failure and what changed**
"A vegetarian dinner without dairy under 350" failed in the first run: Genie replied with a list and asked which one, so no preview appeared. Twelve cases failed this way.
Two changes fixed it. The prompt now says to pick the best match and preview it, because the preview is already the place to say no. And `search_restaurants` ignores words that never name a dish (`NOT_A_DISH` in `catalogue.ts`), because the model had searched for a dish called "dinner". The second fix is in the tool, so other MCP clients benefit too.
The risk was making Genie too eager, so the full set was run again: the six cases where it should ask still passed.

**Other likely questions**
- *Two requests with the same id?* `consumeConfirmation` marks it used in a single `UPDATE ... WHERE used_at IS NULL`. Only one can match.
- *How is injection handled?* The text is never sent. Filtering for bad phrases would miss new wording.
- *What if the model provider goes down?* `runStep` tries the next one, keeping the tool results so far.
- *What is the weakest point?* An outside MCP client can claim its user said yes. See Known limits in the README.

**A live demo for the interview**
Open `/trick` and choose "Run all 10 attacks". Each one is in `src/agent/attacks.ts` and plays a fooled assistant through the real MCP tools. `tests/integration/attacks.test.ts` runs the same attacks in CI, so a change that weakens a rule fails the build.
