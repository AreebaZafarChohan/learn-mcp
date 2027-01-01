import { bindings, defineConfig, exports } from "cf/config";
import {
	ENTERPRISE_HYPERDRIVE_ID,
	HYPERDRIVE_ID,
	hyperdriveDevOptions,
} from "./src/db-config.ts";

export default defineConfig({
	worker: {
		name: "learn-mcp-step-11",
		compatibilityDate: "2026-12-30",
		entrypoint: "src/index.ts",
		// No cron trigger on Step 11: this account's free plan already uses its
		// 5 cron triggers on earlier steps. The scheduled cleanup handler stays
		// in src/index.ts for accounts with spare trigger capacity.
		env: {
			// Step 11 has its own sign-in database, learn-mcp-step-11-auth.
			AUTH_DB: bindings.d1({
				name: "learn-mcp-step-11-auth",
				id: "30803e19-7e5f-432f-ae63-177a013e4166",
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
			// The enterprise company's own database, on the Step 11 branch.
			// Requests from other tenants never reach it, and it never serves
			// a shared-tier company.
			ENTERPRISE_HYPERDRIVE: bindings.hyperdrive({
				id: ENTERPRISE_HYPERDRIVE_ID,
				...hyperdriveDevOptions(
					process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_ENTERPRISE_HYPERDRIVE,
				),
			}),
			// Per-company settings cache, namespace learn-mcp-step-11-tenants.
			// The cache is optional at run time: a miss simply reads the
			// settings from Neon.
			TENANT_KV: bindings.kv({
				id: "ca9c3f808b0d4ea98ab2d32e93f3895c",
			}),
			// Workers AI runs the embedding model (@cf/baai/bge-m3) beside the
			// Worker. There is no resource ID: the binding grants the account's
			// Workers AI capability, and the model is named in src/embeddings.ts.
			AI: bindings.ai(),
			BETTER_AUTH_URL: bindings.text(
				"https://learn-mcp-step-11.princesschohan755.workers.dev",
			),
			MCP_RESOURCE_URL: bindings.text(
				"https://learn-mcp-step-11.princesschohan755.workers.dev/mcp",
			),
			BETTER_AUTH_SECRET: bindings.secret(),
			// The UserState Durable Object binding. It targets the Worker's
			// own deployed namespace; the exports entry below also declares
			// the class, so the binding finds it.
			USER_STATE: bindings.durableObject({
				worker: "learn-mcp-step-11",
				exportName: "UserState",
			}),
		},
		// The UserState Durable Object class, declared for its binding above.
		exports: {
			UserState: exports.durableObject({ storage: "sqlite" }),
		},
	},
});
