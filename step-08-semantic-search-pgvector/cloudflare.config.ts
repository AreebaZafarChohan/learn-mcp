import { bindings, defineConfig, triggers } from "cf/config";
import {
	ENTERPRISE_HYPERDRIVE_ID,
	HYPERDRIVE_ID,
	hyperdriveDevOptions,
} from "./src/db-config.ts";

export default defineConfig({
	worker: {
		name: "learn-mcp-step-08",
		compatibilityDate: "2026-12-19",
		entrypoint: "src/index.ts",
		triggers: [
			triggers.scheduled({
				schedule: "0 14 * * *",
			}),
		],
		env: {
			// Step 08 has its own sign-in database, learn-mcp-step-08-auth.
			AUTH_DB: bindings.d1({
				name: "learn-mcp-step-08-auth",
				id: "e160847b-1ebe-4ae8-b12e-b8d7ce8582fc",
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
			// Per-company settings cache, namespace learn-mcp-step-08-tenants.
			// The cache is optional at run time: a miss simply reads the
			// settings from Neon.
			TENANT_KV: bindings.kv({
				id: "ce7b3e6de6b4483fb758fafa3d800d76",
			}),
			// Workers AI runs the embedding model (@cf/baai/bge-m3) beside the
			// Worker. There is no resource ID: the binding grants the account's
			// Workers AI capability, and the model is named in src/embeddings.ts.
			AI: bindings.ai(),
			BETTER_AUTH_URL: bindings.text(
				"https://learn-mcp-step-08.areebazafar715.workers.dev",
			),
			MCP_RESOURCE_URL: bindings.text(
				"https://learn-mcp-step-08.areebazafar715.workers.dev/mcp",
			),
			BETTER_AUTH_SECRET: bindings.secret(),
		},
	},
});
