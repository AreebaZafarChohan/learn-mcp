import { bindings, defineConfig, triggers } from "cf/config";
import {
	ENTERPRISE_HYPERDRIVE_ID,
	HYPERDRIVE_ID,
	hyperdriveDevOptions,
} from "./src/db-config.ts";

export default defineConfig({
	worker: {
		name: "learn-mcp-step-07",
		compatibilityDate: "2026-12-16",
		entrypoint: "src/index.ts",
		triggers: [
			triggers.scheduled({
				schedule: "0 14 * * *",
			}),
		],
		env: {
			// Step 07 has its own sign-in database, learn-mcp-step-07-auth,
			// created in the Cloudflare account; its ID is bound here.
			AUTH_DB: bindings.d1({
				name: "learn-mcp-step-07-auth",
				id: "13392649-3fa4-4524-bedf-2ee5450a5f5b",
			}),
			// Production reaches Neon through Hyperdrive, which pools the
			// connections. Locally, cf supplies the dev connection string from
			// the environment, never from this file.
			HYPERDRIVE: bindings.hyperdrive({
				id: HYPERDRIVE_ID,
				...hyperdriveDevOptions(
					process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE,
				),
			}),
			// The enterprise company's own database. The ID is pending, so no
			// enterprise request can reach a real database; it is refused, never
			// served by the shared binding.
			ENTERPRISE_HYPERDRIVE: bindings.hyperdrive({
				id: ENTERPRISE_HYPERDRIVE_ID,
				...hyperdriveDevOptions(
					process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_ENTERPRISE_HYPERDRIVE,
				),
			}),
			// Per-company settings cache. The id is a pending placeholder, not a
			// real namespace: create it with `npx cf kv namespaces create` (with
			// approval) and put the id it prints here. The cache is optional at
			// run time: a miss simply reads the settings from Neon.
			TENANT_KV: bindings.kv({
				id: "e11668aea9a544db87fb8e1cb92b3a31",
			}),
			BETTER_AUTH_URL: bindings.text(
				"https://learn-mcp-step-07.areebazafar715.workers.dev",
			),
			MCP_RESOURCE_URL: bindings.text(
				"https://learn-mcp-step-07.areebazafar715.workers.dev/mcp",
			),
			BETTER_AUTH_SECRET: bindings.secret(),
		},
	},
});
