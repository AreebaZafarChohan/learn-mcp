/**
 * Pure guards for the cross-tier scratch-database test.
 *
 * They return only non-secret URL parts and fixed failure categories. No host,
 * database, username, password or URL is ever put in an error message.
 */

export const PLACEHOLDER_URL = "postgres://test:test@127.0.0.1:5432/test";

/**
 * The shared production database name is the one non-secret production
 * identifier recorded in the repository. No production host is assumed.
 */
export const KNOWN_PRODUCTION_DATABASE_NAMES = ["neondb"] as const;

export type ScratchTarget = {
  host: string;
  port: string;
  database: string;
  role: string;
};

export type GuardCategory =
  | "MISSING_BINDING"
  | "MISSING_OR_MALFORMED"
  | "HOST_MISMATCH"
  | "DATABASE_NAME_REJECTED"
  | "ROLE_MISMATCH"
  | "TARGET_MISMATCH";

export class ScratchGuardError extends Error {
  constructor(
    readonly label: string,
    readonly category: GuardCategory,
  ) {
    super(`${label}: ${category}`);
    this.name = "ScratchGuardError";
  }
}

/** False for an unset value and for the documented local placeholder. */
export function supplied(raw: string): boolean {
  return raw !== "" && raw !== PLACEHOLDER_URL;
}

/** True only when every failure is an absent binding. */
export function onlyMissingBindings(
  failures: readonly string[],
): boolean {
  return (
    failures.length > 0 &&
    failures.every((failure) => failure.endsWith(": MISSING_BINDING"))
  );
}

/**
 * Parses a scratch URL just enough to guard it.
 *
 * The host must equal the confirmed scratch host, except that a Worker-visible
 * Hyperdrive URL may use Miniflare's per-binding `<hex>.hyperdrive.local`
 * address. The database must be disposable and not a known production name.
 * The role must be the expected one.
 */
export function parseScratchUrl(
  raw: string,
  label: string,
  expectedRole: string,
  expectedHost: string,
): ScratchTarget {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new ScratchGuardError(label, "MISSING_OR_MALFORMED");
  }

  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new ScratchGuardError(label, "MISSING_OR_MALFORMED");
  }

  const host = expectedHost.trim().toLowerCase();
  if (host === "") {
    throw new ScratchGuardError(label, "MISSING_OR_MALFORMED");
  }

  if (url.hostname.toLowerCase() !== host) {
    const localHyperdrive =
      expectedRole === "stockroom_app" &&
      /^[0-9a-f]{32}\.hyperdrive\.local$/.test(url.hostname.toLowerCase());
    if (!localHyperdrive) {
      throw new ScratchGuardError(label, "HOST_MISMATCH");
    }
  }

  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (database === "") {
    throw new ScratchGuardError(label, "MISSING_OR_MALFORMED");
  }

  if (
    KNOWN_PRODUCTION_DATABASE_NAMES.some(
      (known) => known.toLowerCase() === database.toLowerCase(),
    )
  ) {
    throw new ScratchGuardError(label, "DATABASE_NAME_REJECTED");
  }

  if (!/test|scratch/i.test(database)) {
    throw new ScratchGuardError(label, "DATABASE_NAME_REJECTED");
  }

  const role = decodeURIComponent(url.username);
  if (role !== expectedRole) {
    throw new ScratchGuardError(label, "ROLE_MISMATCH");
  }

  return {
    host: url.hostname,
    port: url.port === "" ? "5432" : url.port,
    database,
    role,
  };
}
