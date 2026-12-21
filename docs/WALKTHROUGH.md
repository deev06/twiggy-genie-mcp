# Walkthrough notes

Read the files in this order: `src/services/guardrails.ts`, `cart.ts`, `orders.ts`, `src/mcp/server.ts`, `src/agent/genie.ts`.

**Why does the confirmation id live in code?**
A prompt is a request; a model can be tricked or make a mistake. The id is a database row tied to one user and one exact cart, valid for 10 minutes and one use. Without it `placeOrder` cannot reach the insert. Try: preview, change the quantity, then place. You get `CART_CHANGED`.

**How does the agent decide to ask or act?**
The rule is in `src/agent/prompt.ts`: act if the user gave any dish, cuisine or useful limit; ask one question if there is nothing to go on. That choice is the model's, because a wrong guess is cheap: nothing is ordered without a yes. The costly choice, ordering, is made by code in `consent.ts`.

**One eval failure and what changed**
To be written from the first real eval run.

**Other likely questions**
- *Two requests with the same id?* `consumeConfirmation` marks it used in a single `UPDATE ... WHERE used_at IS NULL`. Only one can match.
- *How is injection handled?* The text is never sent. Filtering for bad phrases would miss new wording.
- *What if the model provider goes down?* `runStep` tries the next one, keeping the tool results so far.
- *What is the weakest point?* An outside MCP client can claim its user said yes. See Known limits in the README.
