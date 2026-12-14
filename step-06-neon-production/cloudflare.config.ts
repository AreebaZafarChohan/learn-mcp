import { bindings, defineConfig, triggers } from "cf/config";
import { HYPERDRIVE_ID, hyperdriveDevOptions } from "./src/db-config.ts";

export default defineConfig({
	worker: {
		name: "learn-mcp-step-06",
		compatibilityDate: "2026-12-12",
		entrypoint: "src/index.ts",
		triggers: [
			triggers.scheduled({
				schedule: "0 14 * * *",
			}),
		],
		env: {
			AUTH_DB: bindings.d1({
				name: "learn-mcp-step-06-auth",
				id: "c9c150cb-b4d7-4672-8a61-c0abed3997b4",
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
			BETTER_AUTH_URL: bindings.text(
				"https://learn-mcp-step-06.areebazafar715.workers.dev",
			),
			MCP_RESOURCE_URL: bindings.text(
				"https://learn-mcp-step-06.areebazafar715.workers.dev/mcp",
			),
			BETTER_AUTH_SECRET: bindings.secret(),
		},
	},
});
