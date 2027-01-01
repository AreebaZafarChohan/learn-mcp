import { bindings, defineConfig, exports, triggers } from "cf/config";
import {
	ENTERPRISE_HYPERDRIVE_ID,
	HYPERDRIVE_ID,
	hyperdriveDevOptions,
} from "./src/db-config.ts";
import {
	ORDER_IMPORT_DLQ_NAME,
	ORDER_IMPORT_QUEUE_NAME,
} from "./src/queue-names.ts";

export default defineConfig({
	worker: {
		name: "learn-mcp-step-12",
		compatibilityDate: "2026-12-31",
		entrypoint: "src/index.ts",
		// No cron trigger on Step 12: this account's free plan already uses its
		// 5 cron triggers on earlier steps. The scheduled cleanup handler stays
		// in src/index.ts for accounts with spare trigger capacity.
		env: {
			// Step 12 has its own sign-in database, learn-mcp-step-12-auth.
			AUTH_DB: bindings.d1({
				name: "learn-mcp-step-12-auth",
				id: "848f89df-7c13-43ff-9001-0e8f3c532373",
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
			// The enterprise company's own database, on the Step 12 branch.
			// Requests from other tenants never reach it, and it never serves
			// a shared-tier company.
			ENTERPRISE_HYPERDRIVE: bindings.hyperdrive({
				id: ENTERPRISE_HYPERDRIVE_ID,
				...hyperdriveDevOptions(
					process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_ENTERPRISE_HYPERDRIVE,
				),
			}),
			// Per-company settings cache, namespace learn-mcp-step-12-tenants.
			// The cache is optional at run time: a miss simply reads the
			// settings from Neon.
			TENANT_KV: bindings.kv({
				id: "2c3a212a74df43be9dd8e4f4d6e9f0e3",
			}),
			// Workers AI runs the embedding model (@cf/baai/bge-m3) beside the
			// Worker. There is no resource ID: the binding grants the account's
			// Workers AI capability, and the model is named in src/embeddings.ts.
			AI: bindings.ai(),
			BETTER_AUTH_URL: bindings.text(
				"https://learn-mcp-step-12.princesschohan755.workers.dev",
			),
			MCP_RESOURCE_URL: bindings.text(
				"https://learn-mcp-step-12.princesschohan755.workers.dev/mcp",
			),
			BETTER_AUTH_SECRET: bindings.secret(),
			// The UserState Durable Object binding. It targets the Worker's
			// own deployed namespace; the exports entry below also declares
			// the class, so the binding finds it.
			USER_STATE: bindings.durableObject({
				worker: "learn-mcp-step-12",
				exportName: "UserState",
			}),
			// Producer binding for bulk_import_orders. Step 12 has its own
			// queue because a queue has only one consumer Worker.
			ORDER_IMPORTS: bindings.queue({ name: ORDER_IMPORT_QUEUE_NAME }),
		},
		// The UserState Durable Object class, declared for its binding above.
		exports: {
			UserState: exports.durableObject({ storage: "sqlite" }),
		},
		triggers: [
			// Main consumer. Each message is already a batch of up to 50 CSV
			// rows; pulling up to 10 messages per invocation keeps one bad
			// message from delaying too many others. Retries are for transient
			// failures; after 4 attempts a message moves to the dead-letter
			// queue, where the second consumer records its rows as failed.
			triggers.queue({
				name: ORDER_IMPORT_QUEUE_NAME,
				deadLetterQueue: ORDER_IMPORT_DLQ_NAME,
				maxBatchSize: 10,
				maxBatchTimeout: 5,
				maxConcurrency: 2,
				maxRetries: 4,
				retryDelay: 30,
			}),
			// Dead-letter consumer: marks the remaining rows failed so the
			// import still finishes instead of staying in progress forever.
			triggers.queue({
				name: ORDER_IMPORT_DLQ_NAME,
				maxBatchSize: 10,
				maxBatchTimeout: 5,
				maxConcurrency: 1,
				maxRetries: 5,
				retryDelay: 60,
			}),
		],
	},
});
