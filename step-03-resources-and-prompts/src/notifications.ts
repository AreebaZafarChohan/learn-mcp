import type { ServerNotifier } from "@modelcontextprotocol/server";

/**
 * The MCP handler, not a per-request server, owns the `subscriptions/listen`
 * bus. Tools reach it through this module so `server.ts` never imports the
 * handler, which would create a cycle.
 */
let notifier: ServerNotifier | undefined;

export function bindNotifier(next: ServerNotifier): void {
  notifier = next;
}

/**
 * Tells clients with an open `subscriptions/listen` stream that the resource
 * list changed. This is a best-effort hint: a missed notification must not
 * turn a successful KV write into a failed tool call.
 */
export function notesListChanged(): void {
  try {
    notifier?.resourcesChanged();
  } catch (error) {
    console.error("Could not publish resources/list_changed", error);
  }
}
