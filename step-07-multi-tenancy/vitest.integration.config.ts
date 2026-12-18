import { defineConfig } from "vitest/config";

/**
 * The real-database suite, run outside the Workers runtime.
 *
 * It is deliberately separate from `vitest.config.ts`: the normal `npm test`
 * run must never need a PostgreSQL server, and this run must never be mistaken
 * for proof of anything except the SQL it actually executes. It only runs when
 * `TEST_DATABASE_URL` names a test-owned database; see
 * `test-integration/sales-sql.test.ts`.
 */
export default defineConfig({
  test: {
    include: ["test-integration/**/*.test.ts"],
    environment: "node",
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
