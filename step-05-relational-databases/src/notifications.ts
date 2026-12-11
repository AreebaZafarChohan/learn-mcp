import type { StatelessMcpHandler } from "agents/mcp/server";

/**
 * The per-tenant MCP handlers.
 *
 * `createMcpHandler` owns one `subscriptions/listen` bus per handler, and a
 * bus broadcasts to every listener attached to it. Sharing one handler across
 * companies would therefore deliver one company's notification to another
 * company's open stream. So each company-and-user pair gets its own handler,
 * built on first use, and that handler's bus only ever holds that tenant's
 * listeners. Step 05 keeps this registry even though its read-only tools
 * publish no notifications yet: the isolation has to hold for any notification
 * a later step adds, not only for the notes this step removes.
 *
 * Nothing here is keyed by a request-supplied value: the key is built by
 * `tenantKey` from the verified tenant context.
 *
 * The registry is bounded because a Worker isolate can serve many tenants. An
 * evicted tenant gets a fresh handler on its next request, which is the same
 * best-effort behaviour as a notification crossing isolates: a client may miss
 * a notification, but it can always ask again, and no notification reaches
 * another tenant.
 */

/** Per-tenant handler factory, bound once by `mcp.ts`. */
export type TenantHandlerFactory = (key: string) => StatelessMcpHandler;

/** How many tenants one isolate remembers. A small cap keeps memory bounded
 *  without evicting an ordinary working set. */
const MAX_TENANT_HANDLERS = 64;

const handlers = new Map<string, StatelessMcpHandler>();
let createHandler: TenantHandlerFactory | undefined;

/** Binds the factory that builds one tenant's handler. Called once, at module
 *  load, by `mcp.ts`; nothing else may replace it. */
export function bindHandlerFactory(factory: TenantHandlerFactory): void {
  if (createHandler !== undefined) {
    throw new Error("The tenant handler factory is already bound.");
  }
  createHandler = factory;
}

/**
 * The handler for one tenant, created on first use.
 *
 * The key must come from `tenantKey` on a verified tenant; passing anything a
 * caller supplied would let it choose another tenant's bus.
 */
export function tenantHandler(key: string): StatelessMcpHandler {
  const existing = handlers.get(key);
  if (existing !== undefined) return existing;

  if (createHandler === undefined) {
    throw new Error("The tenant handler factory is not bound.");
  }

  const created = createHandler(key);
  handlers.set(key, created);

  if (handlers.size > MAX_TENANT_HANDLERS) {
    // Map iteration is insertion order, so the first key is the oldest entry.
    const oldest = handlers.keys().next().value;
    if (oldest !== undefined) handlers.delete(oldest);
  }

  return created;
}
