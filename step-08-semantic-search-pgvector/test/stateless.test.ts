import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { env } from "cloudflare:test";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { fetchMcp } from "../src/index";
import { withTenant, type TenantContext } from "../src/identity";
import {
  TEST_RESOURCE,
  createTestAuth,
  createUser,
} from "./support/harness";

/**
 * The stateless transport, without the notes store.
 *
 * Step 05 deletes the KV notes tools, so the old notes lifecycle tests here
 * went with them. What remains checks the parts that do not depend on a
 * business tool: the tool surface the server advertises, that one handler
 * keeps serving the same tenant across separate connections, and that input
 * validation still fails safely. Tenant-scoped data isolation is covered in
 * `tenancy.test.ts`; the parts of both suites that need a Neon-backed tool are
 * recorded as deferred `it.todo` entries at the end of this file.
 */

const MCP_URL = new URL("http://localhost/mcp");

/**
 * A transport `fetch` that serves every request as one given tenant.
 *
 * The raw entrant trusts the auth info it is given; `handleMcpRequest` builds
 * that info from a verified token in production. Tests pin the tenant directly
 * so a request never depends on a previous one.
 */
function fetchAs(authInfo: AuthInfo) {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const request = new Request(input, init);
    request.headers.set("host", "localhost");
    return fetchMcp(request, authInfo);
  };
}

let client: Client | undefined;

/** The one verified tenant every tool test runs as. */
let testAuthInfo: AuthInfo | undefined;

beforeAll(async () => {
  const auth = await createTestAuth();
  const user = await createUser(auth, "Stateless Owner");
  const membership = await env.AUTH_DB.prepare(
    "SELECT organizationId, role FROM member WHERE userId = ? LIMIT 1",
  )
    .bind(user.id)
    .first<{ organizationId: string; role: string }>();

  if (!membership) throw new Error("The test user has no company.");

  const tenant: TenantContext = {
    userId: user.id,
    orgId: membership.organizationId,
    clientId: "stateless-test-client",
    scopes: ["openid", "profile", "email"],
    role: membership.role === "owner" ? "owner" : "member",
    tier: "shared",
    routing: {
      orgId: membership.organizationId,
      tier: "shared",
      databaseBinding: "SHARED_DB",
    },
  };
  testAuthInfo = withTenant(
    {
      token: "stateless-test-token",
      clientId: tenant.clientId,
      scopes: tenant.scopes,
      resource: new URL(TEST_RESOURCE),
    },
    tenant,
  );

  client = await connect();
}, 120_000);

afterAll(async () => {
  await client?.close();
});

async function connect(): Promise<Client> {
  if (!testAuthInfo) throw new Error("The test tenant is not set up yet.");
  const created = new Client({
    name: "learn-mcp-step-08-test",
    version: "1.0.0",
  });
  const transport = new StreamableHTTPClientTransport(MCP_URL, {
    fetch: fetchAs(testAuthInfo),
  });
  await created.connect(transport);
  return created;
}

function mcpClient(): Client {
  if (!client) throw new Error("MCP client is not connected.");
  return client;
}

type ToolResult = Awaited<ReturnType<Client["callTool"]>>;

function textOf(result: ToolResult): string {
  const block = result.content.find((item) => item.type === "text");
  return block?.type === "text" ? block.text : "";
}

function structuredOf(result: ToolResult): Record<string, unknown> {
  const value = result.structuredContent;
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Expected object structured content.");
  }
  return value as Record<string, unknown>;
}

describe("learn-mcp-step-08 MCP server", () => {
  it("advertises the member list, the read-only sales tools and create_order", async () => {
    const { tools } = await mcpClient().listTools();
    const byName = new Map(tools.map((tool) => [tool.name, tool]));

    expect([...byName.keys()].sort()).toEqual([
      "add_policy_document",
      "answer_business_question",
      "compare_designs",
      "create_order",
      "describe_schema",
      "find_products",
      "get_company_settings",
      "get_sales_summary",
      "invite_member",
      "list_company_members",
      "list_my_companies",
      "list_orders",
      "remove_member",
      "search_sales_policy",
      "update_company_settings",
    ]);

    for (const tool of tools) {
      expect(tool.description?.length ?? 0).toBeGreaterThan(0);
      expect(tool.title?.length ?? 0).toBeGreaterThan(0);
      expect(tool.outputSchema).toBeDefined();

      // The write tools (creating an order, saving settings, inviting and
      // removing people) are checked on their own below.
      if (
        [
          "add_policy_document",
          "create_order",
          "update_company_settings",
          "invite_member",
          "remove_member",
        ].includes(tool.name)
      ) {
        continue;
      }

      expect(tool.annotations).toMatchObject({
        readOnlyHint: true,
        destructiveHint: false,
      });
    }

    const createOrder = byName.get("create_order");
    expect(createOrder?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
      idempotentHint: false,
    });

    const addPolicy = byName.get("add_policy_document");
    expect(addPolicy?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
    });
    expect(Object.keys(createOrder?.inputSchema.properties ?? {}).sort()).toEqual([
      "customerId",
      "lines",
      "orderDate",
    ]);
    expect(
      [...(createOrder?.inputSchema.required ?? [])].sort(),
    ).toEqual(["customerId", "lines"]);

    const members = byName.get("list_company_members");
    expect(members?.title).toBe("List company members");
    expect(members?.inputSchema.required ?? []).toEqual([]);

    // The schema tool takes nothing at all, and the two question tools take
    // exactly one field: the question. Neither advertises a company or user.
    const schema = byName.get("describe_schema");
    expect(schema?.inputSchema.properties ?? {}).toEqual({});
    expect(schema?.inputSchema.required ?? []).toEqual([]);

    for (const name of ["answer_business_question", "compare_designs"]) {
      const tool = byName.get(name);
      expect(Object.keys(tool?.inputSchema.properties ?? {})).toEqual([
        "question",
      ]);
      expect(tool?.inputSchema.required ?? []).toEqual(["question"]);
    }
  });

  it("serves the same tenant from separate connections", async () => {
    const otherConnection = await connect();

    try {
      const [first, second] = await Promise.all([
        mcpClient().callTool({ name: "list_company_members", arguments: {} }),
        otherConnection.callTool({
          name: "list_company_members",
          arguments: {},
        }),
      ]);

      expect(first.isError).toBeFalsy();
      expect(second.isError).toBeFalsy();
      expect(structuredOf(first).members).toEqual(structuredOf(second).members);
      expect(structuredOf(first).total).toBe(1);
    } finally {
      await otherConnection.close();
    }
  });

  it("rejects an unknown tool name and keeps serving", async () => {
    await expect(
      mcpClient().callTool({ name: "list_notes", arguments: {} }),
    ).rejects.toThrow();

    const after = await mcpClient().callTool({
      name: "list_company_members",
      arguments: {},
    });
    expect(after.isError).toBeFalsy();
  });

  it("rejects an invalid page size with an actionable message", async () => {
    const result = await mcpClient().callTool({
      name: "list_company_members",
      arguments: { limit: 101 },
    });

    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Limit must be 100 or fewer");
  });
});

describe("deferred until the step 5 sales tools exist", () => {
  it.todo(
    "does not deliver another tenant's list-changed notification " +
      "(needs a sales tool that publishes a notification; the per-tenant " +
      "handler registry stays so this isolation still holds then)",
  );

  it.todo(
    "keeps each company's business rows apart under concurrent requests " +
      "(needs a Neon-backed sales tool to read and write tenant rows)",
  );
});
