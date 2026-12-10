import type { StatelessMcpHandler } from "agents/mcp/server";

/**
 * The per-tenant MCP handlers, and the only place a list-changed hint is
 * published.
 *
 * `createMcpHandler` owns one `subscriptions/listen` bus per handler, and a
 * bus broadcasts to every listener attached to it. Sharing one handler across
 * companies would therefore deliver one company's hint to another company's
 * open stream. So each company-and-user pair gets its own handler, built on
 * first use, and that handler's bus only ever holds that tenant's listeners.
 *
 * A tool in `server.ts` publishes through `notesChanged(tenantKey)`; the MCP
 * wrapper in `mcp.ts` routes every request for the same key to the same
 * handler. Nothing here is keyed by a request-supplied value: the key is built
 * by `tenantKey` from the verified tenant context.
 *
 * The registry is bounded because a Worker isolate can serve many tenants. An
 * evicted tenant gets a fresh handler on its next request, which is the same
 * best-effort behaviour as a notification crossing isolates: a client may miss
 * a hint, but it can always list again, and no hint reaches another tenant.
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

/**
 * Tells only this tenant's open `subscriptions/listen` streams that the
 * resource list changed.
 *
 * No handler means this isolate never served the tenant, so there is no stream
 * to tell; creating one here would only waste memory. This is a best-effort
 * hint either way: a missed notification must not turn a successful KV write
 * into a failed tool call.
 */
export function notesChanged(key: string): void {
  const handler = handlers.get(key);
  if (handler === undefined) return;

  try {
    handler.notify.resourcesChanged();
  } catch (error) {
    console.error("Could not publish resources/list_changed", error);
  }
}
