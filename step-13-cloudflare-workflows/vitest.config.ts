import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

// Captured BEFORE the placeholder defaults below: only genuinely supplied
// shell values may become explicit Hyperdrive targets.
const sharedHyperdriveUrl =
  process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE ?? "";
const enterpriseHyperdriveUrl =
  process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_ENTERPRISE_HYPERDRIVE ?? "";

// The Hyperdrive bindings need a local connection string for the test
// runtime to start. The tests never connect through them (they inject fake
// Queryable objects), so these are clearly fake placeholders, not credentials.
process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE ??=
  "postgres://test:test@127.0.0.1:5432/test";
process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_ENTERPRISE_HYPERDRIVE ??=
  "postgres://test:test@127.0.0.1:5432/test";

// Explicit local Hyperdrive targets for the test run: only when BOTH original
// shell values were supplied, so no partial override is ever constructed and
// the placeholder defaults above are never used as targets. Test-only: this
// file is never deployed, and these entries replace the config's Hyperdrive
// bindings of the same names.
const localHyperdriveTargets =
  sharedHyperdriveUrl !== "" && enterpriseHyperdriveUrl !== ""
    ? {
        hyperdrives: {
          HYPERDRIVE: sharedHyperdriveUrl,
          ENTERPRISE_HYPERDRIVE: enterpriseHyperdriveUrl,
        },
      }
    : {};

export default defineConfig({
  plugins: [
    cloudflareTest({
      config: true,
      // Tests never call a real Workers AI model: the deterministic embedder
      // is selected below, and no binding is fetched from the account.
      remoteBindings: false,
      // Test-only text bindings for the cross-tier isolation test. Each value
      // comes from the Node-side environment at config load and is never
      // written into this file or any deployment configuration: this plugin
      // configuration exists only in the Workers test runtime.
      miniflare: {
        ...localHyperdriveTargets,
        bindings: {
          EMBEDDING_PROVIDER: "test",
          // True only when both explicit shell Hyperdrive URLs were supplied.
          // The cross-tier test uses this to tell a real scratch target from
          // the local placeholder the test runtime needs to start.
          SCRATCH_HYPERDRIVE_CONFIGURED:
            sharedHyperdriveUrl !== "" && enterpriseHyperdriveUrl !== ""
              ? "true"
              : "false",
          SCRATCH_EXPECTED_HOST: process.env.SCRATCH_EXPECTED_HOST ?? "",
          TEST_FIXTURE_OWNER_URL_SHARED:
            process.env.TEST_FIXTURE_OWNER_URL_SHARED ?? "",
          TEST_FIXTURE_OWNER_URL_ENTERPRISE:
            process.env.TEST_FIXTURE_OWNER_URL_ENTERPRISE ?? "",
        },
      },
    }),
  ],
  test: {
    include: ["test/**/*.test.ts"],
  },
});
