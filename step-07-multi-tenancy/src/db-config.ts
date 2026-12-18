/**
 * The one place that reads the business database's connection strings.
 *
 * The Worker gets its connection only from the HYPERDRIVE binding: deployed,
 * Hyperdrive pools the connections to Neon; locally, cf supplies the dev
 * connection string through the same binding. The owner-role connection
 * string is separate and is read only by the migration and seed scripts,
 * which run outside the Worker.
 *
 * Every value here is a secret: it never appears in cloudflare.config.ts,
 * source code or a test fixture. Errors say what is wrong and how to fix it,
 * but never echo the value.
 */

/**
 * The Step 07 Hyperdrive configuration.
 *
 * The Step 07 shared Hyperdrive resource has been created and its ID is
 * configured below. Not a credential.
 */
export const HYPERDRIVE_ID = "a0641c87ca0a427a9a26b6d9f9fecfce";

/**
 * The Step 07 enterprise Hyperdrive configuration.
 *
 * PENDING: no enterprise Hyperdrive resource exists yet. Create it for the
 * enterprise Neon database (origin user `stockroom_app`, caching disabled) and
 * replace this value with the ID it prints. Not a credential.
 */
export const ENTERPRISE_HYPERDRIVE_ID =
  "aa0df67ce15d48a29db9189981d9b1e8";

/** The binding the Worker reads. Optional so a missing value is a clear
 *  runtime error rather than a crash while the module loads. */
export type DatabaseBindings = {
  HYPERDRIVE?: Hyperdrive;
};

/** A configuration problem the operator fixes, not a request error. */
export class DatabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

/**
 * The `dev` options for the Hyperdrive binding.
 *
 * A local run needs a real connection string, and it must never be written
 * into the tracked config. `cf dev` reads it from the environment (the shell
 * or a git-ignored `.env` file) and this spreads it into the binding; with no
 * value, the binding simply has no dev override.
 */
export function hyperdriveDevOptions(
  localConnectionString: string | undefined,
): { dev?: { connectionString: string } } {
  const value = localConnectionString?.trim();
  return value === undefined || value === ""
    ? {}
    : { dev: { connectionString: value } };
}

/** Checks that a value is a PostgreSQL URL without echoing it. */
function assertPostgresUrl(value: string, source: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new DatabaseConfigError(
      `${source} is not a valid PostgreSQL connection string. Copy the ` +
        "connection string again from the Neon console's Connect dialog.",
    );
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new DatabaseConfigError(
      `${source} must start with postgres:// or postgresql://. Copy the ` +
        "connection string again from the Neon console's Connect dialog.",
    );
  }

  return value;
}

/**
 * The Worker's connection string, from the Hyperdrive binding only.
 *
 * There is deliberately no fallback to DATABASE_URL: a deployed Worker must
 * not be able to bypass Hyperdrive, and its pooling, by finding an
 * owner-role connection string in its environment.
 */
export function readDatabaseUrl(bindings: DatabaseBindings): string {
  const value = bindings.HYPERDRIVE?.connectionString?.trim();
  if (value === undefined || value === "") {
    throw new DatabaseConfigError(
      "The HYPERDRIVE binding is not configured. Deploy with the Hyperdrive " +
        "binding, or for local development set " +
        "CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE before " +
        "running cf dev.",
    );
  }

  return assertPostgresUrl(value, "HYPERDRIVE.connectionString");
}

/**
 * The owner-role connection string for `db:migrate` and `db:seed` only.
 *
 * Those scripts run in Node, not in the Worker, and need rights the
 * connector role does not have. The value comes from DATABASE_URL in the
 * environment or the git-ignored `.dev.vars`; it is never a Worker binding.
 */
export function readOwnerDatabaseUrl(value: string | undefined): string {
  const trimmed = value?.trim();
  if (trimmed === undefined || trimmed === "") {
    throw new DatabaseConfigError(
      "DATABASE_URL is not set. Add the owner role's Neon connection string " +
        "to the git-ignored .dev.vars for local runs.",
    );
  }

  return assertPostgresUrl(trimmed, "DATABASE_URL");
}
