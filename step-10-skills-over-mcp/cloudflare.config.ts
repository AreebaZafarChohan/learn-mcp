import { bindings, defineConfig } from "cf/config";
import {
	ENTERPRISE_HYPERDRIVE_ID,
	HYPERDRIVE_ID,
	hyperdriveDevOptions,
} from "./src/db-config.ts";

export default defineConfig({
	worker: {
		name: "learn-mcp-step-10",
		compatibilityDate: "2026-12-21",
		entrypoint: "src/index.ts",
		// No cron trigger on Step 10: this account's free plan already uses its
		// 5 cron triggers on earlier steps. The scheduled cleanup handler stays
		// in src/index.ts for accounts with spare trigger capacity.
		env: {
			// Step 10 has its own sign-in database, learn-mcp-step-10-auth.
			AUTH_DB: bindings.d1({
				name: "learn-mcp-step-10-auth",
				id: "45255eaa-bd28-4b1a-95a9-d05c69be7c49",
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
			// The enterprise company's own database, on the Step 10 branch.
			// Requests from other tenants never reach it, and it never serves
			// a shared-tier company.
			ENTERPRISE_HYPERDRIVE: bindings.hyperdrive({
				id: ENTERPRISE_HYPERDRIVE_ID,
				...hyperdriveDevOptions(
					process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_ENTERPRISE_HYPERDRIVE,
				),
			}),
			// Per-company settings cache, namespace learn-mcp-step-10-tenants.
			// The cache is optional at run time: a miss simply reads the
			// settings from Neon.
			TENANT_KV: bindings.kv({
				id: "dfefac7611484b3dad68ecc7e16edc62",
			}),
			// Workers AI runs the embedding model (@cf/baai/bge-m3) beside the
			// Worker. There is no resource ID: the binding grants the account's
			// Workers AI capability, and the model is named in src/embeddings.ts.
			AI: bindings.ai(),
			BETTER_AUTH_URL: bindings.text(
				"https://learn-mcp-step-10.areebazafar715.workers.dev",
			),
			MCP_RESOURCE_URL: bindings.text(
				"https://learn-mcp-step-10.areebazafar715.workers.dev/mcp",
			),
			BETTER_AUTH_SECRET: bindings.secret(),
		},
	},
});
