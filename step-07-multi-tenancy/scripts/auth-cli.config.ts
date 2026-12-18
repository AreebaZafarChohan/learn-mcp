/**
 * CLI-only configuration for the Better Auth schema generator.
 *
 * `npx auth generate` loads one module and reads its `options` (the same
 * `auth.options` the test harness passes to `getMigrations`). `src/auth.ts`
 * exports a factory, not a ready instance, because the Worker builds one
 * instance per request from its bindings. This wrapper is the bridge: it calls
 * the real `createAuth` with fixed, non-production values, so the generated
 * schema comes from the actual plugin set in `src/auth.ts` and cannot drift
 * from it.
 *
 * The database is an in-memory stand-in that reports an empty SQLite database
 * and supports no writes. Schema generation only introspects (to see there are
 * no tables yet) and compiles CREATE statements; it never runs against a real
 * database. This file is never imported by the Worker or by a test.
 */

import { createAuth, type AuthBindings } from "../src/auth";

/** Reserved `.invalid` host (RFC 2606): a placeholder, never a real origin. */
const CLI_ORIGIN = "https://auth-cli.stockroom.invalid";

/** Fixed placeholder that satisfies the length rule; it signs nothing here. */
const CLI_SECRET = "cli-only-placeholder-secret-at-least-32-chars";

type D1Result<T> = {
  results: T[];
  success: true;
  meta: { changes: number; last_row_id: number | null };
};

function emptyResult(): Promise<D1Result<never>> {
  return Promise.resolve({
    results: [],
    success: true,
    meta: { changes: 0, last_row_id: null },
  });
}

/** The minimum D1 surface Better Auth's SQLite introspection calls. */
type SchemaOnlyStatement = {
  bind: (...values: unknown[]) => SchemaOnlyStatement;
  all: () => Promise<D1Result<never>>;
  first: () => Promise<null>;
  run: () => Promise<D1Result<never>>;
  raw: () => Promise<never[]>;
};

function schemaOnlyDatabase(): D1Database {
  const statement: SchemaOnlyStatement = {
    bind: () => statement,
    all: emptyResult,
    first: async () => null,
    run: emptyResult,
    raw: async () => [],
  };

  const db = {
    prepare: () => statement,
    batch: async (statements: unknown[]): Promise<D1Result<never>[]> =>
      statements.map(() => ({
        results: [],
        success: true as const,
        meta: { changes: 0, last_row_id: null },
      })),
    exec: async () => ({ count: 0, duration: 0 }),
  };

  return db as unknown as D1Database;
}

const bindings: AuthBindings = {
  AUTH_DB: schemaOnlyDatabase(),
  BETTER_AUTH_URL: CLI_ORIGIN,
  MCP_RESOURCE_URL: `${CLI_ORIGIN}/mcp`,
  BETTER_AUTH_SECRET: CLI_SECRET,
};

/** The instance the CLI reads (`config.options`) to compile the schema. */
export const auth = createAuth(bindings, CLI_ORIGIN);
