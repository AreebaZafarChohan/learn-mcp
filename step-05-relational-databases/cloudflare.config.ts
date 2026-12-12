import { bindings, defineConfig, triggers } from "cf/config";

export default defineConfig({
	worker: {
		name: "learn-mcp-step-05",
		compatibilityDate: "2026-12-10",
		entrypoint: "src/index.ts",
		triggers: [
			triggers.scheduled({
				schedule: "0 14 * * *",
			}),
		],
		env: {
			AUTH_DB: bindings.d1({
				name: "learn-mcp-step-05-auth",
				id: "54247e98-ea84-4998-bcc5-b3dc19779727",
			}),
			BETTER_AUTH_URL: bindings.text(
				"https://learn-mcp-step-05.areebazafar715.workers.dev",
			),
			MCP_RESOURCE_URL: bindings.text(
				"https://learn-mcp-step-05.areebazafar715.workers.dev/mcp",
			),
			BETTER_AUTH_SECRET: bindings.secret(),
			DATABASE_URL: bindings.secret(),
		},
	},
});
