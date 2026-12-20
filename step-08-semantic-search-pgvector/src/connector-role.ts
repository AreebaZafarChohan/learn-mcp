/**
 * The connector role's fail-closed safety check.
 *
 * The Worker connects as a least-privilege role. The one attribute that must
 * never be true is BYPASSRLS: it skips every row-level policy, so a query bug
 * would see every company's rows. This reads the attributes of the role the
 * connection actually authenticated as (`current_user`), not a hardcoded role
 * name: a connection made with the migration owner's credential must fail here
 * too. A missing row and a failed inspection also fail closed.
 */

import type { Queryable } from "./sales-db.ts";

/** The least-privilege role the Worker is meant to connect as. */
export const CONNECTOR_ROLE = "stockroom_app";

/**
 * Reads the connected role's attributes.
 *
 * `current_user` is the role PostgreSQL applies row-level policies to, so it is
 * the one that must not bypass them. The statement is fixed: no role name is
 * interpolated into it, and it takes no parameters.
 */
export const CONNECTED_ROLE_RLS_SQL =
  "SELECT rolname, rolbypassrls, rolsuper FROM pg_roles WHERE rolname = current_user";

/** A connector-role problem that must stop the server from trusting it. */
export class ConnectorRoleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConnectorRoleError";
  }
}

/** True for a boolean column that may arrive as text from a driver. */
function isTrue(value: unknown): boolean {
  return value === true || value === "true";
}

/**
 * Rejects when the connected role is missing, could bypass row-level security,
 * or could not be inspected at all.
 *
 * Nothing about the failure is echoed: the message names no connection string,
 * host, credential or row, and the original database error is not attached.
 */
export async function assertConnectorRoleDoesNotBypassRls(
  queryable: Queryable,
): Promise<void> {
  let row;
  try {
    const result = await queryable.query(CONNECTED_ROLE_RLS_SQL);
    row = result.rows[0];
  } catch {
    throw new ConnectorRoleError(
      "The connected database role's row-level security attributes could not " +
        "be read, so the connection was refused.",
    );
  }

  if (row === undefined) {
    throw new ConnectorRoleError(
      "The connected database role was not found in pg_roles, so its " +
        "row-level security attributes cannot be trusted.",
    );
  }

  if (isTrue(row.rolbypassrls)) {
    throw new ConnectorRoleError(
      `The connected database role has BYPASSRLS, so row-level security ` +
        `cannot protect tenants. Connect as the connector role ` +
        `(${CONNECTOR_ROLE}) instead.`,
    );
  }

  if (isTrue(row.rolsuper)) {
    throw new ConnectorRoleError(
      `The connected database role is a superuser, so row-level security ` +
        `cannot protect tenants. Connect as the connector role ` +
        `(${CONNECTOR_ROLE}) instead.`,
    );
  }
}
