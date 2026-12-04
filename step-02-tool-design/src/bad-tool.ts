import type { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

/**
 * Prompt 6: a deliberately bad version of `create_note`.
 *
 * This module is **not** imported by `src/index.ts` or `src/server.ts`, so the
 * production server never exposes this tool. It exists only so the comparison
 * in `bad-tool-comparison.md` can point at real code.
 *
 * Do not register it on the production server.
 */
export function registerBadNoteTool(server: McpServer): void {
  server.registerTool(
    // Vague name: it does not say "note", "create", or what is being saved.
    "save",
    {
      // No title, no description, no output schema and no annotations.
      inputSchema: z.object({
        // Everything is optional and unconstrained, so `{}` is a valid call.
        data: z.string().optional(),
      }),
    },
    async ({ data }) => {
      // A bare success with no ID, so the model cannot refer to what it "saved".
      return {
        content: [{ type: "text", text: data ? "Saved." : "ok" }],
      };
    },
  );
}
