/**
 * The one place that reads the business database's connection string.
 *
 * The value is a secret: it never appears in `wrangler.jsonc`, source code or
 * a test fixture. Locally it lives in the git-ignored `.dev.vars` file;
 * deployed, it is a Wrangler secret. Errors here say what is wrong and how to
 * fix it, but never echo the value.
 */

/** The binding this module reads. Optional so a missing value is a clear
 *  runtime error rather than a crash while the module loads. */
export type DatabaseBindings = {
  DATABASE_URL?: string;
};

/** A configuration problem the operator fixes, not a request error. */
export class DatabaseConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DatabaseConfigError";
  }
}

/** Returns the connection string, or explains how to set it. */
export function readDatabaseUrl(bindings: DatabaseBindings): string {
  const value = bindings.DATABASE_URL?.trim();
  if (value === undefined || value === "") {
    throw new DatabaseConfigError(
      "DATABASE_URL is not set. Add your Neon connection string to the " +
        "git-ignored .dev.vars for local runs, and set it for deployment with " +
        "`wrangler secret put DATABASE_URL`.",
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new DatabaseConfigError(
      "DATABASE_URL is not a valid PostgreSQL connection string. Copy the " +
        "connection string again from the Neon console's Connect dialog.",
    );
  }

  if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
    throw new DatabaseConfigError(
      "DATABASE_URL must start with postgres:// or postgresql://. Copy the " +
        "connection string again from the Neon console's Connect dialog.",
    );
  }

  return value;
}
