import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// The Hyperdrive binding needs a local connection string for the test
// runtime to start. The tests never connect through it (they inject fake
// Queryable objects), so this is a clearly fake placeholder, not a credential.
process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE ??=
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
