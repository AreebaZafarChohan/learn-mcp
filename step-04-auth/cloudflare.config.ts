import { bindings, defineConfig, triggers } from "cf/config";

export default defineConfig({
	worker: {
		name: "learn-mcp-step-04",
		compatibilityDate: "2026-12-05",
		entrypoint: "src/index.ts",
		triggers: [
			triggers.scheduled({
				schedule: "0 14 * * *",
			}),
		],
		env: {
			NOTES: bindings.kv({
				id: "0aff6b4a5d23426aac1b1a3b9ff14c64",
			}),
			AUTH_DB: bindings.d1({
				name: "learn-mcp-step-04-auth-fresh",
				id: "90582d76-c2bf-45a2-90b0-a8129ed5799e",
			}),
			BETTER_AUTH_URL: bindings.text(
				"https://learn-mcp-step-04.areebazafar715.workers.dev",
			),
			MCP_RESOURCE_URL: bindings.text(
				"https://learn-mcp-step-04.areebazafar715.workers.dev/mcp",
			),
			BETTER_AUTH_SECRET: bindings.secret(),
		},
	},
});
