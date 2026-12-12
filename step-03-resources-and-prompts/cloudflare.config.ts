import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "learn-mcp-step-03",
		compatibilityDate: "2026-12-04",
		entrypoint: "src/index.ts",
		env: {
			NOTES: bindings.kv({
				id: "2b54241037e64931ba716e74d284767c",
			}),
		},
	},
});
