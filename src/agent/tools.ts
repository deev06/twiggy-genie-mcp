/** Connects the agent to the same MCP server that outside clients use, over an in-memory transport. */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { dynamicTool, jsonSchema, type ToolSet } from "ai";
import { createMcpServer } from "@/mcp/server";
import type { Pending } from "./prompt";

export type ToolResult = { ok: boolean; data: any };
export type Limits = { avoidAllergens: string[]; maxTotal?: number };

export async function connectTools(userId: string) {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const server = createMcpServer(userId);
  const client = new Client({ name: "genie", version: "1.0.0" });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  const { tools } = await client.listTools();

  /** Definitions for the model. place_order is left out unless the user has just said yes. */
  const forModel = (canPlace: boolean): ToolSet => Object.fromEntries(tools
    .filter((t) => canPlace || t.name !== "place_order")
    .map((t) => [t.name, dynamicTool({ description: t.description, inputSchema: jsonSchema(t.inputSchema as object) } as Parameters<typeof dynamicTool>[0])]));

  async function call(name: string, args: Record<string, unknown>): Promise<ToolResult> {
    const res = await client.callTool({ name, arguments: args });
    const text = (res.content as { text?: string }[])[0]?.text ?? "";
    if (!res.isError) return { ok: true, data: res.structuredContent };
    try { return { ok: false, data: JSON.parse(text).error }; }
    catch { return { ok: false, data: { code: "INVALID_INPUT", message: text } }; }
  }
  return { forModel, call, close: () => client.close() };
}

/** Code-level rules on what the model may send. Returns the arguments to use, or a refusal. */
export function guardArgs(
  name: string, args: Record<string, unknown>, limits: Limits, approved: Pending | null,
): { args: Record<string, unknown> } | { refusal: { code: string; message: string } } {
  if (name === "place_order") {
    if (!approved) return { refusal: { code: "NOT_CONFIRMED", message: "The user has not said yes to a preview. Show the preview and ask." } };
    return { args: { confirmation_id: approved.confirmation_id } }; // the id the user saw, whatever the model sent
  }
  if (name === "add_to_cart" || name === "search_restaurants") {
    const out = { ...args };
    const given = Array.isArray(args.avoid_allergens) ? (args.avoid_allergens as string[]) : [];
    const avoid = [...new Set([...given, ...limits.avoidAllergens])];
    if (avoid.length) out.avoid_allergens = avoid;
    if (name === "add_to_cart" && limits.maxTotal !== undefined) {
      out.max_total = Math.min(limits.maxTotal, typeof args.max_total === "number" ? args.max_total : Infinity);
    }
    return { args: out };
  }
  return { args };
}
