import { createMcpHandler } from "agents/mcp/server";
import { bindNotifier } from "./notifications";
import { createServer } from "./server";

/**
 * One handler for the whole Worker. It is safe to share because it keeps no
 * per-request state: for every request it calls `createServer`, which builds a
 * fresh MCP server and registers the tools again.
 *
 * The handler also owns the `subscriptions/listen` bus. Binding its notifier
 * once lets tools in `server.ts` publish list-changed events without importing
 * the handler itself.
 */
const handler = createMcpHandler(createServer, { route: "/mcp" });
bindNotifier(handler.notify);

export default {
  fetch(request, env, ctx) {
    return handler(request, env, ctx);
  },
} satisfies ExportedHandler<Env>;
