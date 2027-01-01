import { defineConfig } from "vitest/config";

// Node-only tests: real file I/O for the report writer. The Workers suite
// stays in vitest.config.ts, because the Workers runtime has no filesystem.
export default defineConfig({
  test: {
    include: ["test-node/**/*.test.ts"],
    environment: "node",
  },
});
