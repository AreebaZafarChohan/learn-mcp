import { createMcpHandler } from "agents/mcp/server";
import { createServer } from "./server";

/**
 * One handler for the whole Worker. It is safe to share because it keeps no
 * per-request state: for every request it calls `createServer`, which builds a
 * fresh MCP server and registers the tools again.
 */
const handler = createMcpHandler(createServer, { route: "/mcp" });

export default {
  fetch(request, env, ctx) {
    return handler(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
