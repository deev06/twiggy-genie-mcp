import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { bearer } from "@/lib/http";
import { normaliseRpc } from "@/mcp/aliases";
import { createMcpServer } from "@/mcp/server";
import { userIdForToken } from "@/services/auth";

// Browser-based clients such as MCP Inspector need CORS. This is safe because only a bearer token
// is accepted here, never the session cookie.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id, Last-Event-ID",
  "Access-Control-Expose-Headers": "WWW-Authenticate, Mcp-Session-Id",
};

const rpcError = (status: number, message: string, headers: Record<string, string> = {}) =>
  Response.json({ jsonrpc: "2.0", error: { code: -32000, message }, id: null }, { status, headers: { ...CORS, ...headers } });

/** Stateless Streamable HTTP: each POST is complete in itself, so any server instance can answer it. */
export async function POST(req: Request) {
  try {
    const userId = await userIdForToken(bearer(req));
    if (!userId) return rpcError(401, "A valid bearer token is required.", { "WWW-Authenticate": 'Bearer realm="twiggy"' });
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await createMcpServer(userId).connect(transport);
    let body: unknown;
    try { body = await req.json(); } catch { return rpcError(400, "Send a JSON-RPC body."); }
    const res = await transport.handleRequest(req, { parsedBody: normaliseRpc(body) });
    for (const [name, value] of Object.entries(CORS)) res.headers.set(name, value);
    return res;
  } catch (e) {
    console.error("mcp request failed", e);
    return rpcError(500, "Internal error");
  }
}

// No sessions, so there is no stream to resume and nothing to delete.
const notAllowed = () => rpcError(405, "Use POST.", { Allow: "POST, OPTIONS" });
export const GET = notAllowed;
export const DELETE = notAllowed;
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
