import { bindings, defineConfig } from "cf/config";
import {
	ENTERPRISE_HYPERDRIVE_ID,
	HYPERDRIVE_ID,
	hyperdriveDevOptions,
} from "./src/db-config.ts";

export default defineConfig({
	worker: {
		name: "learn-mcp-step-09",
		compatibilityDate: "2026-12-21",
		entrypoint: "src/index.ts",
		// No cron trigger on Step 09: this account's free plan already uses its
		// 5 cron triggers on earlier steps. The scheduled cleanup handler stays
		// in src/index.ts for accounts with spare trigger capacity.
		env: {
			// Step 09 has its own sign-in database, learn-mcp-step-09-auth.
			AUTH_DB: bindings.d1({
				name: "learn-mcp-step-09-auth",
				id: "72493338-2124-4cb7-9545-4df79eae69a5",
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
			// The enterprise company's own database, on the Step 09 branch.
			// Requests from other tenants never reach it, and it never serves
			// a shared-tier company.
			ENTERPRISE_HYPERDRIVE: bindings.hyperdrive({
				id: ENTERPRISE_HYPERDRIVE_ID,
				...hyperdriveDevOptions(
					process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_ENTERPRISE_HYPERDRIVE,
				),
			}),
			// Per-company settings cache, namespace learn-mcp-step-09-tenants.
			// The cache is optional at run time: a miss simply reads the
			// settings from Neon.
			TENANT_KV: bindings.kv({
				id: "49c0818fcb00418bb9e1fed7db503c79",
			}),
			// Workers AI runs the embedding model (@cf/baai/bge-m3) beside the
			// Worker. There is no resource ID: the binding grants the account's
			// Workers AI capability, and the model is named in src/embeddings.ts.
			AI: bindings.ai(),
			BETTER_AUTH_URL: bindings.text(
				"https://learn-mcp-step-09.areebazafar715.workers.dev",
			),
			MCP_RESOURCE_URL: bindings.text(
				"https://learn-mcp-step-09.areebazafar715.workers.dev/mcp",
			),
			BETTER_AUTH_SECRET: bindings.secret(),
		},
	},
});
