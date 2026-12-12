import { bindings, defineConfig } from "cf/config";

export default defineConfig({
	worker: {
		name: "learn-mcp-step-02",
		compatibilityDate: "2026-12-03",
		entrypoint: "src/index.ts",
		env: {
			NOTES: bindings.kv({
				id: "f10390efedb74966adb9091eaf6c71af",
			}),
		},
	},
});
