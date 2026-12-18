import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// The Hyperdrive bindings need a local connection string for the test
// runtime to start. The tests never connect through them (they inject fake
// Queryable objects), so these are clearly fake placeholders, not credentials.
process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE ??=
  "postgres://test:test@127.0.0.1:5432/test";
process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_ENTERPRISE_HYPERDRIVE ??=
  "postgres://test:test@127.0.0.1:5432/test";

export default defineConfig({
  plugins: [
    cloudflareTest({
      config: true,
    }),
  ],
  test: {
    include: ["test/**/*.test.ts"],
  },
});
