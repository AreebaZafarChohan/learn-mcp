import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";

/**
 * Builds a fresh MCP server for one request.
 *
 * `createMcpHandler` calls this factory for every request, so nothing
 * registered here survives into the next call. Keep the function free of
 * module state: a shared `McpServer` would mix concurrent requests together.
 */
export function createServer(): McpServer {
  const server = new McpServer(
    { name: "learn-mcp-step-01", version: "1.0.0" },
    {
      instructions:
        "Stockroom's sales assistant, in its first minimal form. " +
        "Use `greet` to welcome one person by name, and `get_time` for the " +
        "current date and time in an IANA time zone.",
    },
  );

  server.registerTool(
    "greet",
    {
      title: "Greet someone",
      description:
        "Return a friendly greeting for one person. Use it when the user says hello " +
        "or asks the assistant to introduce itself to someone. It does not look up " +
        "people or return any stored data.",
      inputSchema: z.object({
        name: z
          .string()
          .min(1)
          .max(80)
          .describe("The person's name, for example 'Ada'."),
      }),
      outputSchema: z.object({
        greeting: z.string().describe("The greeting text."),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ name }) => {
      const greeting = `Hello, ${name}! Welcome to Stockroom's MCP server.`;

      return {
        content: [{ type: "text", text: greeting }],
        structuredContent: { greeting },
      };
    },
  );

  server.registerTool(
    "get_time",
    {
      title: "Get the current time",
      description:
        "Return the current date and time in an IANA time zone. Use it when the " +
        "user asks what time or date it is. Defaults to UTC when no time zone is " +
        "given. It does not read the user's device clock or location.",
      inputSchema: z.object({
        timezone: z
          .string()
          .min(1)
          .max(64)
          .optional()
          .describe(
            "IANA time zone name, such as 'Europe/London' or 'Asia/Karachi'. " +
              "Defaults to 'UTC'.",
          ),
      }),
      outputSchema: z.object({
        iso: z
          .string()
          .describe("UTC timestamp in ISO 8601 format, for example '2026-12-03T10:15:30.000Z'."),
        timezone: z.string().describe("The IANA time zone that was used."),
        formatted: z
          .string()
          .describe("The local date and time, written for a person to read."),
        unixMs: z.number().describe("Milliseconds since the Unix epoch."),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
        idempotentHint: true,
        openWorldHint: false,
      },
    },
    async ({ timezone }) => {
      const usedTimezone = timezone ?? "UTC";
      const now = new Date();

      let formatted: string;
      try {
        formatted = new Intl.DateTimeFormat("en-GB", {
          timeZone: usedTimezone,
          dateStyle: "full",
          timeStyle: "long",
        }).format(now);
      } catch {
        // An unknown time zone must not crash the request: tell the model how
        // to recover instead of throwing.
        return {
          isError: true,
          content: [
            {
              type: "text",
              text:
                `Unknown time zone "${usedTimezone}". Use an IANA name such as ` +
                `"Europe/London" or "Asia/Karachi", or omit it for UTC.`,
            },
          ],
        };
      }

      return {
        content: [{ type: "text", text: `${formatted} (${usedTimezone})` }],
        structuredContent: {
          iso: now.toISOString(),
          timezone: usedTimezone,
          formatted,
          unixMs: now.getTime(),
        },
      };
    },
  );

  return server;
}
