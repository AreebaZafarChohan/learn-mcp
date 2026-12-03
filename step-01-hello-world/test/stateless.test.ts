import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { env } from "cloudflare:workers";
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import worker from "../src/index";

const MCP_URL = new URL("http://localhost/mcp");

/**
 * Sends the client's HTTP requests through the Worker's `fetch` export.
 *
 * A deployed Worker always receives a `Host` header, which the MCP handler
 * validates; a request built inside the test runtime does not, so the test
 * sets it to the same localhost hostname used in the URL.
 */
async function fetchWorker(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const request = new Request(input, init);
  request.headers.set("host", "localhost");

  const ctx = createExecutionContext();
  const response = await worker.fetch(
    request as Request<unknown, IncomingRequestCfProperties>,
    env,
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return response;
}

async function connect(): Promise<Client> {
  const client = new Client({ name: "learn-mcp-step-01-test", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(MCP_URL, {
    fetch: fetchWorker,
  });
  await client.connect(transport);
  return client;
}

let client: Client | undefined;

beforeAll(async () => {
  client = await connect();
});

afterAll(async () => {
  await client?.close();
});

function mcpClient(): Client {
  if (!client) throw new Error("MCP client is not connected.");
  return client;
}

describe("learn-mcp-step-01 MCP server", () => {
  it("advertises greet and get_time with tight schemas", async () => {
    const { tools } = await mcpClient().listTools();
    const byName = new Map(tools.map((tool) => [tool.name, tool]));

    expect([...byName.keys()].sort()).toEqual(["get_time", "greet"]);

    const greet = byName.get("greet");
    expect(greet).toBeDefined();
    expect(greet?.inputSchema.required).toEqual(["name"]);
    expect(greet?.annotations?.readOnlyHint).toBe(true);
    expect(greet?.annotations?.destructiveHint).toBe(false);

    const getTime = byName.get("get_time");
    expect(getTime).toBeDefined();
    expect(getTime?.inputSchema.required).toBeUndefined();
    expect(getTime?.annotations?.readOnlyHint).toBe(true);
  });

  it("keeps 20 concurrent requests separate (no shared McpServer)", async () => {
    const names = Array.from({ length: 20 }, (_, index) => `Learner ${index + 1}`);

    const results = await Promise.all(
      names.map((name) =>
        mcpClient().callTool({ name: "greet", arguments: { name } }),
      ),
    );

    expect(results).toHaveLength(names.length);

    results.forEach((result, index) => {
      const name = names[index];
      const expected = `Hello, ${name}! Welcome to Stockroom's MCP server.`;
      expect(result.isError).toBeFalsy();

      const output = result.structuredContent as { greeting: string };
      expect(output.greeting).toBe(expected);

      const text = result.content.find((block) => block.type === "text");
      expect(text?.type === "text" ? text.text : "").toBe(expected);
    });
  });

  it("returns structured time for a requested IANA zone", async () => {
    const result = await mcpClient().callTool({
      name: "get_time",
      arguments: { timezone: "Asia/Karachi" },
    });

    expect(result.isError).toBeFalsy();

    const output = result.structuredContent as {
      iso: string;
      timezone: string;
      formatted: string;
      unixMs: number;
    };

    expect(output.timezone).toBe("Asia/Karachi");
    expect(Number.isNaN(Date.parse(output.iso))).toBe(false);
    expect(output.formatted.length).toBeGreaterThan(0);
    expect(typeof output.unixMs).toBe("number");
  });

  it("defaults to UTC when no time zone is given", async () => {
    const result = await mcpClient().callTool({ name: "get_time", arguments: {} });
    const output = result.structuredContent as { timezone: string };

    expect(result.isError).toBeFalsy();
    expect(output.timezone).toBe("UTC");
  });

  it("returns a recoverable error for an unknown time zone", async () => {
    const result = await mcpClient().callTool({
      name: "get_time",
      arguments: { timezone: "Mars/Olympus" },
    });

    expect(result.isError).toBe(true);
    const text = result.content.find((block) => block.type === "text");
    expect(text?.type === "text" ? text.text : "").toContain("IANA");
  });
});
