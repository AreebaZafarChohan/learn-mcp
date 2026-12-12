import { defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "learn-mcp-step-01",
		compatibilityDate: "2026-12-03",
		entrypoint: "src/index.ts",
	},
});
