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
import { SALES_REPORT_WORKFLOW_NAME } from "./src/workflow-names.ts";

export default defineConfig({
	worker: {
		name: "learn-mcp-step-13",
		// The installed Workers runtime binary accepts dates up to 2026-12-31.
		// Raise this once a newer runtime supports a later date.
		compatibilityDate: "2026-12-31",
		entrypoint: "src/index.ts",
		// No cron trigger on Step 13: this account's free plan already uses its
		// 5 cron triggers on earlier steps. The scheduled cleanup handler stays
		// in src/index.ts for accounts with spare trigger capacity.
		env: {
			// Step 13 has its own sign-in database, learn-mcp-step-13-auth.
			AUTH_DB: bindings.d1({
				name: "learn-mcp-step-13-auth",
				id: "ef63f6f4-4b6c-45cc-b5fb-681870354407",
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
			// The enterprise company's own database, on the Step 13 branch.
			// Requests from other tenants never reach it, and it never serves
			// a shared-tier company.
			ENTERPRISE_HYPERDRIVE: bindings.hyperdrive({
				id: ENTERPRISE_HYPERDRIVE_ID,
				...hyperdriveDevOptions(
					process.env.CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_ENTERPRISE_HYPERDRIVE,
				),
			}),
			// Per-company settings cache, namespace learn-mcp-step-13-tenants.
			// The cache is optional at run time: a miss simply reads the
			// settings from Neon.
			TENANT_KV: bindings.kv({
				id: "5251433dc4ee4f86906181fa7959b0fa",
			}),
			// Workers AI runs the embedding model (@cf/baai/bge-m3) beside the
			// Worker. There is no resource ID: the binding grants the account's
			// Workers AI capability, and the model is named in src/embeddings.ts.
			AI: bindings.ai(),
			BETTER_AUTH_URL: bindings.text(
				"https://learn-mcp-step-13.princesschohan755.workers.dev",
			),
			MCP_RESOURCE_URL: bindings.text(
				"https://learn-mcp-step-13.princesschohan755.workers.dev/mcp",
			),
			BETTER_AUTH_SECRET: bindings.secret(),
			// The UserState Durable Object binding. It targets the Worker's
			// own deployed namespace; the exports entry below also declares
			// the class, so the binding finds it.
			USER_STATE: bindings.durableObject({
				worker: "learn-mcp-step-13",
				exportName: "UserState",
			}),
			// Producer binding for bulk_import_orders. Step 13 has its own
			// queue because a queue has only one consumer Worker.
			ORDER_IMPORTS: bindings.queue({ name: ORDER_IMPORT_QUEUE_NAME }),
			// Step 13's durable year-end sales report. The Workflow is defined
			// in this same Worker (the exports entry below) and drives the
			// report tools from src/server.ts.
			SALES_REPORT_WORKFLOW: bindings.workflow({
				name: SALES_REPORT_WORKFLOW_NAME,
				worker: "learn-mcp-step-13",
				exportName: "SalesReportWorkflow",
			}),
		},
		// The UserState Durable Object class, declared for its binding above.
		// The SalesReportWorkflow class is exported from src/index.ts and
		// declared here so the SALES_REPORT_WORKFLOW binding finds it.
		exports: {
			UserState: exports.durableObject({ storage: "sqlite" }),
			SalesReportWorkflow: exports.workflow({
				name: SALES_REPORT_WORKFLOW_NAME,
			}),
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