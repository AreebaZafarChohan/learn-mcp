import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { ORG_ID_CLAIM, type Auth } from "../../src/auth";
import {
  handleMcpRequest,
  identityErrorResponse,
} from "../../src/mcp-auth";
import { fetchMcp } from "../../src/index";
import { IdentityError } from "../../src/identity";
import { CANCEL_INVITATION_SQL } from "../../src/server";
import {
  TEST_ORIGIN,
  TEST_RESOURCE,
  createTestAuth,
  createUser,
  workerEnv,
} from "../support/harness";

/**
 * The token-to-tenant path, end to end.
 *
 * Tokens are signed by the real Better Auth JWKS through `auth.api.signJWT`,
 * so the guard verifies them exactly as it verifies a token the OAuth flow
 * issued. Each test changes only one thing about the token or the membership
 * it names, which is what makes the refusal meaningful.
 */

const testEnv = workerEnv();
const CLIENT_ID = "tenancy-test-client";

type FlowUser = { id: string; email: string };

let auth: Auth;
let alice: FlowUser;
let bob: FlowUser;
let carol: FlowUser;
let orgA = "";
let orgB = "";

async function membershipOf(
  userId: string,
  organizationId?: string,
): Promise<{ organizationId: string; role: string }> {
  const row = await env.AUTH_DB.prepare(
    organizationId === undefined
      ? "SELECT organizationId, role FROM member WHERE userId = ? LIMIT 1"
      : "SELECT organizationId, role FROM member WHERE userId = ? AND organizationId = ? LIMIT 1",
  )
    .bind(...(organizationId === undefined ? [userId] : [userId, organizationId]))
    .first<{ organizationId: string; role: string }>();

  if (row === null) throw new Error("Expected a membership row.");
  return row;
}

async function mintToken(
  userId: string,
  orgId: string,
  overrides: Record<string, unknown> = {},
): Promise<string> {
  const now = Math.floor(Date.now() / 1000);
  const payload: Record<string, unknown> = {
    iss: TEST_ORIGIN,
    aud: [TEST_RESOURCE, `${TEST_ORIGIN}/oauth2/userinfo`],
    sub: userId,
    azp: CLIENT_ID,
    client_id: CLIENT_ID,
    scope: "openid profile email",
    [ORG_ID_CLAIM]: orgId,
    iat: now,
    exp: now + 3600,
    jti: crypto.randomUUID(),
    ...overrides,
  };

  for (const key of Object.keys(payload)) {
    if (payload[key] === undefined) delete payload[key];
  }

  const { token } = await auth.api.signJWT({ body: { payload } });
  return token;
}

/** A client whose HTTP requests carry one token into the protected handler. */
async function connectWith(token: string): Promise<Client> {
  const client = new Client({ name: "tenancy-test", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(TEST_RESOURCE), {
    fetch: async (input, init) => {
      const request = new Request(input, init);
      const headers = new Headers(request.headers);
      headers.set("host", new URL(TEST_ORIGIN).host);
      headers.set("authorization", `Bearer ${token}`);

      return handleMcpRequest(
        new Request(request, { headers }),
        testEnv,
      );
    },
  });

  await client.connect(transport);
  return client;
}

async function withClient<T>(
  token: string,
  run: (client: Client) => Promise<T>,
): Promise<T> {
  const client = await connectWith(token);
  try {
    return await run(client);
  } finally {
    await client.close();
  }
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

/** Posts one raw JSON-RPC request, for tests about the guard's response. */
async function postJsonRpc(
  token: string | undefined,
  body: unknown,
): Promise<Response> {
  const headers = new Headers({
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    host: new URL(TEST_ORIGIN).host,
  });
  if (token !== undefined) headers.set("authorization", `Bearer ${token}`);

  return handleMcpRequest(
    new Request(TEST_RESOURCE, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
    }),
    testEnv,
  );
}

/**
 * A valid, authenticated JSON-RPC call used to test the guard itself.
 *
 * It asks for the tool list rather than calling a business tool, so a refusal
 * test proves the token-to-tenant path without depending on any one tool.
 */
function toolsListCall(): Record<string, unknown> {
  return {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/list",
  };
}

async function refusal(response: Response): Promise<{
  status: number;
  reason: unknown;
  text: string;
}> {
  const text = await response.text();
  const body = JSON.parse(text) as {
    error?: { data?: { reason?: unknown } };
  };
  return { status: response.status, reason: body.error?.data?.reason, text };
}

beforeAll(async () => {
  auth = await createTestAuth();

  const [aliceUser, bobUser, carolUser] = [
    await createUser(auth, "Alice Owner"),
    await createUser(auth, "Bob Member"),
    await createUser(auth, "Carol Other Company"),
  ];
  alice = { id: aliceUser.id, email: aliceUser.email };
  bob = { id: bobUser.id, email: bobUser.email };
  carol = { id: carolUser.id, email: carolUser.email };

  orgA = (await membershipOf(alice.id)).organizationId;
  orgB = (await membershipOf(carol.id)).organizationId;

  // Bob is a regular member of Alice's company as well as owning a personal
  // company of his own. The token names the company; membership is what holds.
  await auth.api.addMember({
    body: { userId: bob.id, organizationId: orgA, role: "member" },
  });

  // Step 09 reads each company's routing record on every request. These rows
  // are local test fixtures only: no production tenant record exists. Every
  // company that exists now gets a shared row; a company created later in a
  // test has none, which is how the missing-record refusal is exercised.
  // The organization trigger already provisions a shared row for every
  // company; this stays idempotent for clarity.
  await env.AUTH_DB.prepare(
    "INSERT OR IGNORE INTO tenants (org_id, tier, database_binding) SELECT id, 'shared', 'SHARED_DB' FROM organization",
  ).run();
}, 120_000);

describe("identity from the connection", () => {
  it("serves the tools to a member of the token's company", async () => {
    const token = await mintToken(alice.id, orgA);

    await withClient(token, async (client) => {
      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name).sort()).toEqual([
        "add_policy_document",
        "add_to_draft",
        "answer_business_question",
        "approve_report",
        "bulk_import_orders",
        "clear_draft",
        "compare_designs",
        "create_order",
        "describe_schema",
        "find_products",
        "get_company_playbook",
        "get_company_settings",
        "get_import_status",
        "get_latest_orders",
        "get_report_status",
        "get_sales_summary",
        "invite_member",
        "list_company_members",
        "list_my_companies",
        "list_orders",
        "open_order_form",
        "remove_member",
        "search_sales_policy",
        "start_sales_report",
        "submit_draft",
        "update_company_playbook",
        "update_company_settings",
        "view_draft",
      ]);

      const members = await client.callTool({
        name: "list_company_members",
        arguments: {},
      });
      expect(members.isError).toBeFalsy();
    });
  });

  // Both tests below proved per-user isolation through the old KV notes store.
  // The step 5 read-only sales tools now exist, so the remaining gap is a
  // seeded Neon database and two signed-in companies to isolate; without that
  // there is no real row to prove a peer cannot read.
  it.todo(
    "keeps each user's rows in their own key space, with a peer's row looking " +
      "exactly like a missing one (needs a seeded Neon database)",
  );

  it.todo(
    "refuses another user's resource without saying it exists " +
      "(needs a seeded Neon database and a step 5 resource)",
  );

  it("keeps companies apart even when another company's user IDs are known", async () => {
    const carolToken = await mintToken(carol.id, orgB);

    await withClient(carolToken, async (client) => {
      const members = await client.callTool({
        name: "list_company_members",
        arguments: {},
      });
      expect(members.isError).toBeFalsy();
      const structured = structuredOf(members);
      expect(
        (structured.members as Array<{ userId: string }>).map(
          (member) => member.userId,
        ),
      ).toEqual([carol.id]);
    });
  });

  it("refuses a company with no routing record", async () => {
    const unrouted = await createUser(auth, "Unrouted User");
    const membership = await membershipOf(unrouted.id);

    // The trigger provisions every company, so delete the row to simulate a
    // missing routing record.
    await env.AUTH_DB.prepare("DELETE FROM tenants WHERE org_id = ?")
      .bind(membership.organizationId)
      .run();

    const token = await mintToken(unrouted.id, membership.organizationId);

    const refused = await refusal(await postJsonRpc(token, toolsListCall()));

    expect(refused.status).toBe(403);
    expect(refused.reason).toBe("unknown_tenant");
  });

  it("refuses an enterprise company when its Hyperdrive is not provisioned", async () => {
    const user = await createUser(auth, "Enterprise User");
    const membership = await membershipOf(user.id);

    await env.AUTH_DB.prepare(
      "UPDATE tenants SET tier = 'enterprise', database_binding = 'ENTERPRISE_DB' WHERE org_id = ?",
    )
      .bind(membership.organizationId)
      .run();

    const token = await mintToken(user.id, membership.organizationId);

    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "list_orders",
        arguments: {},
      });

      // The enterprise binding is declared with a pending ID, so the request
      // is refused with a safe database message: never a shared-database
      // result, and never a fallback to HYPERDRIVE.
      expect(result.isError).toBe(true);
      expect(result.structuredContent).toBeUndefined();
      expect(textOf(result)).toContain("business database");
    });
    // This path deliberately waits for an unreachable enterprise connection.
    // `createDatabaseClient` allows 10s for it, which is longer than Vitest's
    // 5s default; the extra time covers the real refusal, not a hidden hang.
  }, 15_000);

  it("refuses add_policy_document to a member", async () => {
    // Bob is a member of the company. The admin check runs before any
    // embedding or database access, so this needs neither.
    const token = await mintToken(bob.id, orgA);

    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "add_policy_document",
        arguments: {
          documentId: "member-check",
          title: "Member check",
          content: "1. A rule a member may not add.",
        },
      });

      expect(result.isError).toBe(true);
      expect(result.structuredContent).toBeUndefined();
      expect(textOf(result)).toContain("owner or admin");
    });
  });
});

describe("Prompt 7: the authenticated client surface", () => {
  // The lifecycle below ran through the KV notes tools. The step 5 sales tools
  // now sit behind the same token guard; the end-to-end version still needs a
  // seeded Neon database to read from.
  it.todo(
    "serves a tenant-scoped tool through the token guard " +
      "(needs a seeded Neon database)",
  );

  it("reads the role from the company named by the token, not another company the user belongs to", async () => {
    const personal = await env.AUTH_DB.prepare(
      "SELECT organizationId FROM member WHERE userId = ? AND organizationId <> ? LIMIT 1",
    )
      .bind(bob.id, orgA)
      .first<{ organizationId: string }>();
    if (personal === null) {
      throw new Error("Expected Bob's personal company membership.");
    }

    // In Alice's company Bob is a member, so the admin-only tool is refused.
    await withClient(await mintToken(bob.id, orgA), async (client) => {
      const refused = await client.callTool({
        name: "list_company_members",
        arguments: {},
      });
      expect(refused.isError).toBe(true);
      expect(textOf(refused)).toContain("owner or admin");
    });

    // In his own company the same user is the owner, and the list holds only
    // that company's members: a role or member set from the other company
    // would show up here.
    await withClient(
      await mintToken(bob.id, personal.organizationId),
      async (client) => {
        const result = await client.callTool({
          name: "list_company_members",
          arguments: {},
        });
        expect(result.isError).toBeFalsy();
        const members = structuredOf(result).members as Array<{
          userId: string;
          role: string;
        }>;
        expect(members.map((member) => member.userId)).toEqual([bob.id]);
        expect(members.map((member) => member.role)).toEqual(["owner"]);
        expect(members.map((member) => member.userId)).not.toContain(alice.id);
      },
    );
  });
});

describe("membership and role are read on every request", () => {
  it("lets an owner list the company's members in a stable order", async () => {
    const token = await mintToken(alice.id, orgA);

    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "list_company_members",
        arguments: {},
      });
      expect(result.isError).toBeFalsy();
      expect(structuredOf(result)).toMatchObject({ total: 2, limit: 20, offset: 0 });
      expect(structuredOf(result).members).toEqual([
        { userId: alice.id, name: "Alice Owner", email: alice.email, role: "owner" },
        { userId: bob.id, name: "Bob Member", email: bob.email, role: "member" },
      ]);

      const second = await client.callTool({
        name: "list_company_members",
        arguments: { limit: 1, offset: 1 },
      });
      expect(structuredOf(second).members).toEqual([
        { userId: bob.id, name: "Bob Member", email: bob.email, role: "member" },
      ]);
      expect(structuredOf(second)).toMatchObject({ total: 2, limit: 1, offset: 1 });
    });
  });

  it("refuses the member list to a member", async () => {
    const token = await mintToken(bob.id, orgA);

    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "list_company_members",
        arguments: {},
      });
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("owner or admin");
      expect(result.structuredContent).toBeUndefined();
    });
  });

  it("revokes access as soon as the membership is removed", async () => {
    const token = await mintToken(alice.id, orgA);

    const before = await postJsonRpc(token, toolsListCall());
    expect(before.status).toBe(200);

    await env.AUTH_DB.prepare(
      "DELETE FROM member WHERE userId = ? AND organizationId = ?",
    )
      .bind(alice.id, orgA)
      .run();

    try {
      const after = await refusal(await postJsonRpc(token, toolsListCall()));
      expect(after.status).toBe(403);
      expect(after.reason).toBe("not_a_member");
    } finally {
      await auth.api.addMember({
        body: { userId: alice.id, organizationId: orgA, role: "owner" },
      });
    }
  });

  it("applies a role change on the next request", async () => {
    const token = await mintToken(alice.id, orgA);

    await env.AUTH_DB.prepare(
      "UPDATE member SET role = ? WHERE userId = ? AND organizationId = ?",
    )
      .bind("member", alice.id, orgA)
      .run();

    try {
      await withClient(token, async (client) => {
        const result = await client.callTool({
          name: "list_company_members",
          arguments: {},
        });
        expect(result.isError).toBe(true);
        expect(textOf(result)).toContain("owner or admin");
      });
    } finally {
      await env.AUTH_DB.prepare(
        "UPDATE member SET role = ? WHERE userId = ? AND organizationId = ?",
      )
        .bind("owner", alice.id, orgA)
        .run();
    }
  });

  it("fails closed on a role this server does not know", async () => {
    const token = await mintToken(alice.id, orgA);

    await env.AUTH_DB.prepare(
      "UPDATE member SET role = ? WHERE userId = ? AND organizationId = ?",
    )
      .bind("superuser", alice.id, orgA)
      .run();

    try {
      const refused = await refusal(await postJsonRpc(token, toolsListCall()));
      expect(refused.status).toBe(403);
      expect(refused.reason).toBe("unknown_role");
      expect(refused.text).not.toContain("superuser");
    } finally {
      await env.AUTH_DB.prepare(
        "UPDATE member SET role = ? WHERE userId = ? AND organizationId = ?",
      )
        .bind("owner", alice.id, orgA)
        .run();
    }
  });
});

describe("concurrent cross-tenant requests", () => {
  // The interleaved create/list/read/delete race below ran on the KV notes
  // tools. The step 5 read-only sales tools can be raced once a seeded Neon
  // database exists, and it is too important to drop: it is the proof that
  // two tenants' concurrent requests never see each other's rows.
  it.todo(
    "keeps interleaved reads inside their tenant " +
      "(needs a seeded Neon database to race against)",
  );
});

describe("the core handler fails closed without a proven tenant", () => {
  it("refuses a malformed context even after another tenant used the handler", async () => {
    // Warm the tenant's handler with a real request, so a faulty
    // implementation that reuses the previous request's tenant would have one
    // to reuse.
    const token = await mintToken(alice.id, orgA);
    expect((await postJsonRpc(token, toolsListCall())).status).toBe(200);

    const request = () =>
      new Request(TEST_RESOURCE, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify(toolsListCall()),
      });

    const malformed = {
      token: "attacker-token",
      clientId: "attacker-client",
      scopes: [],
      extra: { tenant: { userId: "user-1", orgId: "org-1" } },
    } as AuthInfo;

    expect(() => fetchMcp(request(), malformed)).toThrow(IdentityError);
    expect(() => fetchMcp(request(), undefined)).toThrow(IdentityError);
  });

  it("refuses get_latest_orders without a proven tenant", async () => {
    const request = () =>
      new Request(TEST_RESOURCE, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "get_latest_orders", arguments: { limit: 5 } },
        }),
      });

    expect(() => fetchMcp(request(), undefined)).toThrow(IdentityError);
  });
});

describe("identity refusals", () => {
  it("maps a missing tenant to a safe 401 that leaks nothing", async () => {
    // The internal message stands in for anything a bug might put there: a
    // token, SQL text or a stack frame. None of it may reach the caller.
    const error = new IdentityError(
      "missing_identity",
      "internal detail: token=secret-token",
    );

    const response = identityErrorResponse(error, {
      MCP_RESOURCE_URL: TEST_RESOURCE,
    });

    expect(response.status).toBe(401);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("www-authenticate")).toContain(
      'error="invalid_token"',
    );

    const text = await response.text();
    expect(text).toContain("missing_identity");
    expect(text).not.toContain("secret-token");
    expect(text).not.toContain("internal detail");
  });
});

describe("token claims", () => {
  it("refuses a token without a company claim", async () => {
    const token = await mintToken(alice.id, orgA, { [ORG_ID_CLAIM]: undefined });

    const refused = await refusal(await postJsonRpc(token, toolsListCall()));
    expect(refused.status).toBe(401);
    expect(refused.reason).toBe("missing_org_claim");
    expect(refused.text).not.toContain(token);
  });

  it("refuses a token without a subject", async () => {
    const token = await mintToken(alice.id, orgA, { sub: undefined });

    const refused = await refusal(await postJsonRpc(token, toolsListCall()));
    expect(refused.status).toBe(401);
    expect(refused.reason).toBe("missing_identity");
  });

  it("refuses a company the user does not belong to", async () => {
    const token = await mintToken(carol.id, orgA);

    const refused = await refusal(await postJsonRpc(token, toolsListCall()));
    expect(refused.status).toBe(403);
    expect(refused.reason).toBe("not_a_member");
    expect(refused.text.toLowerCase()).not.toContain("select");
    expect(refused.text).not.toContain(carol.email);
  });

  it("refuses a request with no bearer token", async () => {
    const response = await postJsonRpc(undefined, toolsListCall());
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("Bearer");
  });
});

describe("tool inputs never choose a company or user", () => {
  it("rejects identity fields on every registered tool", async () => {
    const token = await mintToken(alice.id, orgA);

    await withClient(token, async (client) => {
      const identityFields = [
        "userId",
        "orgId",
        "organizationId",
        "companyId",
        "role",
        "tenant",
        "tier",
        "databaseBinding",
      ];

      // Each tool gets its legitimate business arguments, so a refusal can
      // only come from the injected identity field. Values that could reach
      // data are deliberately harmless: the schema must refuse before any
      // handler runs.
      const baseArguments: Record<string, Record<string, unknown>> = {
        list_company_members: {},
        describe_schema: {},
        search_sales_policy: { question: "what is the discount policy" },
        find_products: { query: "rice" },
        add_policy_document: {
          documentId: "identity-check",
          title: "Identity check",
          content: "1. One harmless rule.",
        },
        answer_business_question: { question: "monthly_revenue" },
        compare_designs: { question: "monthly_revenue" },
        list_orders: {},
        open_order_form: {},
        create_order: {
          customerId: "C-1",
          lines: [{ productId: "P-1", quantity: 1 }],
        },
        get_latest_orders: {},
        get_sales_summary: { groupBy: "month" },
        list_my_companies: {},
        get_company_playbook: {},
        get_company_settings: {},
        update_company_playbook: {
          salesTargets: "Sell 100 units/month",
          productTerms: "Net 30",
          signOffSteps: "Manager reviews",
        },
        update_company_settings: {
          currency: "USD",
          fiscalYearStartMonth: 1,
          salesThreshold: 1000,
        },
        invite_member: { email: "identity-argument@example.com" },
        remove_member: { memberIdOrEmail: "no-such-member@example.com" },
        add_to_draft: { lines: [{ productId: "P-1", quantity: 1 }] },
        bulk_import_orders: {
          csv: "order_date,customer_id,product_id,quantity\n2027-01-01,C-1,P-1,1",
        },
        get_import_status: {
          importId: "00000000-0000-4000-8000-000000000000",
        },
        start_sales_report: { year: 2026 },
        get_report_status: {
          runId: "00000000-0000-4000-8000-000000000000",
        },
        approve_report: {
          runId: "00000000-0000-4000-8000-000000000000",
        },
        view_draft: {},
        clear_draft: {},
        submit_draft: {},
      };

      // If a tool is added or renamed, this list and the loop below must be
      // updated together, so no tool silently escapes the check.
      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name).sort()).toEqual(
        Object.keys(baseArguments).sort(),
      );

      for (const [name, base] of Object.entries(baseArguments)) {
        for (const field of identityFields) {
          const value = field === "userId" ? bob.id : orgB;

          const result = await client.callTool({
            name,
            arguments: { ...base, [field]: value },
          });

          expect(result.isError, `${name} accepted ${field}`).toBe(true);
          expect(
            result.structuredContent,
            `${name} accepted ${field}`,
          ).toBeUndefined();
          // The refusal names the rejected field, so it is actionable.
          expect(textOf(result), `${name} accepted ${field}`).toContain(field);
        }
      }
    });
    // 96 round trips: give the test its own budget instead of the 5 s default.
  }, 120_000);

  // The only prompt in step 04 was the notes summary, which went with the
  // notes store. Step 05 adds no prompt, so this stays recorded for whoever
  // adds the next one.
  it.todo(
    "rejects identity fields in prompt arguments (needs a prompt; step 05 has none)",
  );

  it("advertises no company or user fields and says where identity comes from", async () => {
    const token = await mintToken(alice.id, orgA);

    await withClient(token, async (client) => {
      const { tools } = await client.listTools();
      const forbidden = ["userId", "orgId", "organizationId", "companyId", "role", "tenant"];

      for (const tool of tools) {
        const properties = tool.inputSchema.properties ?? {};
        for (const field of forbidden) {
          expect(properties).not.toHaveProperty(field);
        }
      }

      const members = tools.find((tool) => tool.name === "list_company_members");
      expect(members?.description).toContain("signed-in connection");
    });
  });
});

describe("company management tools", () => {
  it("lists only the caller's own companies and marks the current one", async () => {
    const token = await mintToken(alice.id, orgA);

    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "list_my_companies",
        arguments: {},
      });
      expect(result.isError).toBeFalsy();

      const companies = structuredOf(result).companies as Array<{
        organizationId: string;
        isCurrent: boolean;
      }>;
      const ids = companies.map((company) => company.organizationId);

      expect(ids).toContain(orgA);
      expect(ids).not.toContain(orgB);
      expect(
        companies.find((company) => company.organizationId === orgA)?.isCurrent,
      ).toBe(true);
    });
  });

  it("refuses an invitation from a member", async () => {
    const token = await mintToken(bob.id, orgA);

    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "invite_member",
        arguments: { email: "member-invite@example.com" },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("owner or admin");
    });
  });

  it("creates an invitation bound to the caller's own company", async () => {
    const token = await mintToken(alice.id, orgA);

    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "invite_member",
        arguments: { email: "Invitee@Example.com", invitedRole: "admin" },
      });

      expect(result.isError).toBeFalsy();
      const structured = structuredOf(result);
      expect(structured.email).toBe("invitee@example.com");

      const row = await env.AUTH_DB.prepare(
        "SELECT organizationId, role, status FROM invitation WHERE id = ?",
      )
        .bind(structured.invitationId)
        .first();

      expect(row).toEqual({
        organizationId: orgA,
        role: "admin",
        status: "pending",
      });
    });
  });

  it("rejects a company ID on invite_member", async () => {
    const token = await mintToken(alice.id, orgA);

    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "invite_member",
        arguments: { email: "override@example.com", orgId: orgB },
      });

      expect(result.isError).toBe(true);
    });
  });

  it("refuses settings updates from a member", async () => {
    const token = await mintToken(bob.id, orgA);

    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "update_company_settings",
        arguments: {
          currency: "USD",
          fiscalYearStartMonth: 1,
          salesThreshold: 1000,
        },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("owner or admin");
    });
  });

  it("lets an admin invite a member", async () => {
    const admin = await createUser(auth, "Inviting Admin");
    await auth.api.addMember({
      body: { userId: admin.id, organizationId: orgA, role: "admin" },
    });

    const token = await mintToken(admin.id, orgA);
    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "invite_member",
        arguments: { email: "admin-invite@example.com" },
      });

      expect(result.isError).toBeFalsy();
      const row = await env.AUTH_DB.prepare(
        "SELECT organizationId, role FROM invitation WHERE id = ?",
      )
        .bind(structuredOf(result).invitationId)
        .first();
      expect(row).toEqual({ organizationId: orgA, role: "member" });
    });
  });

  it("refuses invalid settings input from an owner before the database", async () => {
    const token = await mintToken(alice.id, orgA);

    await withClient(token, async (client) => {
      for (const args of [
        { currency: "usd", fiscalYearStartMonth: 1, salesThreshold: 10 },
        { currency: "USD", fiscalYearStartMonth: 13, salesThreshold: 10 },
        { currency: "USD", fiscalYearStartMonth: 1, salesThreshold: -1 },
      ]) {
        const result = await client.callTool({
          name: "update_company_settings",
          arguments: args,
        });

        expect(result.isError).toBe(true);
        // A schema refusal, not a database failure: no connection was made.
        expect(textOf(result)).not.toContain("business database");
      }
    });
  });

  it("serves cached settings to an ordinary member", async () => {
    await env.TENANT_KV.put(
      `org:${orgA}:settings`,
      JSON.stringify({
        orgId: orgA,
        currency: "USD",
        fiscalYearStartMonth: 1,
        salesThreshold: "10.00",
        updatedAt: null,
      }),
    );

    const token = await mintToken(bob.id, orgA);
    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "get_company_settings",
        arguments: {},
      });

      expect(result.isError).toBeFalsy();
      expect((structuredOf(result).settings as { currency: string }).currency).toBe(
        "USD",
      );
    });
  });

  it("removes a member, who is refused on the next request", async () => {
    const dave = await createUser(auth, "Dave Removed");
    await auth.api.addMember({
      body: { userId: dave.id, organizationId: orgA, role: "member" },
    });

    const ownerToken = await mintToken(alice.id, orgA);
    await withClient(ownerToken, async (client) => {
      const result = await client.callTool({
        name: "remove_member",
        arguments: { memberIdOrEmail: dave.email },
      });
      expect(result.isError).toBeFalsy();
    });

    const daveToken = await mintToken(dave.id, orgA);
    const refused = await refusal(await postJsonRpc(daveToken, toolsListCall()));
    expect(refused.status).toBe(403);
    expect(refused.reason).toBe("not_a_member");
  });

  it("refuses removal by a member", async () => {
    const token = await mintToken(bob.id, orgA);

    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "remove_member",
        arguments: { memberIdOrEmail: alice.email },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("owner or admin");
    });
  });

  it("refuses self-removal by an owner", async () => {
    const token = await mintToken(alice.id, orgA);

    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "remove_member",
        arguments: { memberIdOrEmail: alice.email },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("cannot remove yourself");
    });
  });

  it("refuses self-removal by an admin", async () => {
    const erin = await createUser(auth, "Erin Admin");
    await auth.api.addMember({
      body: { userId: erin.id, organizationId: orgA, role: "admin" },
    });

    const token = await mintToken(erin.id, orgA);
    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "remove_member",
        arguments: { memberIdOrEmail: erin.email },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("cannot remove yourself");
    });
  });

  it("refuses an admin removing another admin", async () => {
    const adminOne = await createUser(auth, "Admin One");
    const adminTwo = await createUser(auth, "Admin Two");
    await auth.api.addMember({
      body: { userId: adminOne.id, organizationId: orgA, role: "admin" },
    });
    await auth.api.addMember({
      body: { userId: adminTwo.id, organizationId: orgA, role: "admin" },
    });

    const token = await mintToken(adminOne.id, orgA);
    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "remove_member",
        arguments: { memberIdOrEmail: adminTwo.email },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("admin cannot remove another admin");
    });
  });

  it("lets an owner remove an admin", async () => {
    const admin = await createUser(auth, "Admin Removable");
    await auth.api.addMember({
      body: { userId: admin.id, organizationId: orgA, role: "admin" },
    });

    const token = await mintToken(alice.id, orgA);
    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "remove_member",
        arguments: { memberIdOrEmail: admin.email },
      });

      expect(result.isError).toBeFalsy();
      const row = await env.AUTH_DB.prepare(
        "SELECT id FROM member WHERE organizationId = ? AND userId = ?",
      )
        .bind(orgA, admin.id)
        .first();
      expect(row).toBeNull();
    });
  });

  it("lets an admin remove an ordinary member", async () => {
    const admin = await createUser(auth, "Admin Remover");
    const member = await createUser(auth, "Member Removable");
    await auth.api.addMember({
      body: { userId: admin.id, organizationId: orgA, role: "admin" },
    });
    await auth.api.addMember({
      body: { userId: member.id, organizationId: orgA, role: "member" },
    });

    const token = await mintToken(admin.id, orgA);
    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "remove_member",
        arguments: { memberIdOrEmail: member.email },
      });

      expect(result.isError).toBeFalsy();
    });
  });

  it("cannot grant the owner role through an invitation", async () => {
    const token = await mintToken(alice.id, orgA);

    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "invite_member",
        arguments: {
          email: "owner-grant@example.com",
          invitedRole: "owner",
        },
      });

      expect(result.isError).toBe(true);
    });
  });

  it("rejects a company ID on remove_member", async () => {
    const token = await mintToken(alice.id, orgA);

    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "remove_member",
        arguments: { memberIdOrEmail: bob.email, orgId: orgB },
      });

      expect(result.isError).toBe(true);
    });
  });

  it("cancels an expired invitation and invites again", async () => {
    const email = "expired-invite@example.com";
    const expiredId = "inv-expired-1";
    const past = new Date(Date.now() - 3_600_000).toISOString();
    const older = new Date(Date.now() - 7_200_000).toISOString();

    await env.AUTH_DB.prepare(
      "INSERT INTO invitation " +
        "(id, organizationId, email, role, status, expiresAt, createdAt, inviterId) " +
        "VALUES (?, ?, ?, 'member', 'pending', ?, ?, ?)",
    )
      .bind(expiredId, orgA, email, past, older, alice.id)
      .run();

    const token = await mintToken(alice.id, orgA);
    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "invite_member",
        arguments: { email },
      });
      expect(result.isError).toBeFalsy();
    });

    const old = await env.AUTH_DB.prepare(
      "SELECT status FROM invitation WHERE id = ?",
    )
      .bind(expiredId)
      .first<{ status: string }>();
    expect(old?.status).toBe("canceled");

    const fresh = await env.AUTH_DB.prepare(
      "SELECT status FROM invitation " +
        "WHERE organizationId = ? AND lower(email) = ? AND id <> ? " +
        "ORDER BY createdAt DESC LIMIT 1",
    )
      .bind(orgA, email, expiredId)
      .first<{ status: string }>();
    expect(fresh?.status).toBe("pending");
  });

  it("refuses a duplicate pending invitation with a clear message", async () => {
    const email = "duplicate-invite@example.com";
    const token = await mintToken(alice.id, orgA);

    await withClient(token, async (client) => {
      const first = await client.callTool({
        name: "invite_member",
        arguments: { email },
      });
      expect(first.isError).toBeFalsy();

      const second = await client.callTool({
        name: "invite_member",
        arguments: { email },
      });

      expect(second.isError).toBe(true);
      expect(textOf(second)).toContain("pending invitation");
      expect(textOf(second)).not.toContain("SQL");
    });
  });

  it("cancels only an invitation of the same organization", async () => {
    const invitationId = "inv-org-scope";
    const now = new Date();

    await env.AUTH_DB.prepare(
      "INSERT INTO invitation " +
        "(id, organizationId, email, role, status, expiresAt, createdAt, inviterId) " +
        "VALUES (?, ?, 'scope@example.com', 'member', 'pending', ?, ?, ?)",
    )
      .bind(
        invitationId,
        orgB,
        new Date(now.getTime() + 3_600_000).toISOString(),
        now.toISOString(),
        alice.id,
      )
      .run();

    const wrongOrg = await env.AUTH_DB.prepare(CANCEL_INVITATION_SQL)
      .bind(invitationId, orgA)
      .run();
    expect(wrongOrg.meta.changes).toBe(0);

    const afterWrong = await env.AUTH_DB.prepare(
      "SELECT status FROM invitation WHERE id = ?",
    )
      .bind(invitationId)
      .first<{ status: string }>();
    expect(afterWrong?.status).toBe("pending");

    const rightOrg = await env.AUTH_DB.prepare(CANCEL_INVITATION_SQL)
      .bind(invitationId, orgB)
      .run();
    expect(rightOrg.meta.changes).toBe(1);

    const afterRight = await env.AUTH_DB.prepare(
      "SELECT status FROM invitation WHERE id = ?",
    )
      .bind(invitationId)
      .first<{ status: string }>();
    expect(afterRight?.status).toBe("canceled");
  });

  it("refuses an admin removing an owner who has several roles", async () => {
    const target = await createUser(auth, "Owner With Admin Role");
    await auth.api.addMember({
      body: { userId: target.id, organizationId: orgA, role: "member" },
    });
    await env.AUTH_DB.prepare(
      "UPDATE member SET role = 'owner,admin' WHERE organizationId = ? AND userId = ?",
    )
      .bind(orgA, target.id)
      .run();

    const admin = await createUser(auth, "Plain Admin");
    await auth.api.addMember({
      body: { userId: admin.id, organizationId: orgA, role: "admin" },
    });

    const token = await mintToken(admin.id, orgA);
    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "remove_member",
        arguments: { memberIdOrEmail: target.email },
      });
      expect(result.isError).toBe(true);
    });

    const row = await env.AUTH_DB.prepare(
      "SELECT id FROM member WHERE organizationId = ? AND userId = ?",
    )
      .bind(orgA, target.id)
      .first();
    expect(row).not.toBeNull();
  });

  it("counts a multi-role owner as an owner when removing another owner", async () => {
    const target = await createUser(auth, "Second Multi Role Owner");
    await auth.api.addMember({
      body: { userId: target.id, organizationId: orgA, role: "member" },
    });
    await env.AUTH_DB.prepare(
      "UPDATE member SET role = 'owner,admin' WHERE organizationId = ? AND userId = ?",
    )
      .bind(orgA, target.id)
      .run();

    const token = await mintToken(alice.id, orgA);
    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "remove_member",
        arguments: { memberIdOrEmail: target.email },
      });
      // It succeeds only if the owner count includes the multi-role owner;
      // an exact-match count would see one owner and refuse.
      expect(result.isError).toBeFalsy();
    });
  });

  it("does not treat an unrelated role containing owner as an owner", async () => {
    const target = await createUser(auth, "Co Owner");
    await auth.api.addMember({
      body: { userId: target.id, organizationId: orgA, role: "member" },
    });
    await env.AUTH_DB.prepare(
      "UPDATE member SET role = 'co-owner' WHERE organizationId = ? AND userId = ?",
    )
      .bind(orgA, target.id)
      .run();

    const admin = await createUser(auth, "Substring Admin");
    await auth.api.addMember({
      body: { userId: admin.id, organizationId: orgA, role: "admin" },
    });

    const token = await mintToken(admin.id, orgA);
    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "remove_member",
        arguments: { memberIdOrEmail: target.email },
      });
      expect(result.isError).toBeFalsy();
    });
  });

  it("cannot remove a member of another company by their member ID", async () => {
    const foreignMember = await env.AUTH_DB.prepare(
      "SELECT id, role FROM member WHERE organizationId = ? AND userId = ? LIMIT 1",
    )
      .bind(orgB, carol.id)
      .first<{ id: string; role: string }>();
    if (foreignMember === null) {
      throw new Error("Carol has no membership in her company.");
    }

    const token = await mintToken(alice.id, orgA);
    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "remove_member",
        arguments: { memberIdOrEmail: foreignMember.id },
      });

      // The lookup is scoped to the caller's company, so another company's
      // member ID is simply "not found" here.
      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("No member");
    });

    const after = await env.AUTH_DB.prepare(
      "SELECT id, role FROM member WHERE id = ?",
    )
      .bind(foreignMember.id)
      .first<{ id: string; role: string }>();

    expect(after).toEqual({
      id: foreignMember.id,
      role: foreignMember.role,
    });
  });
});

describe("company settings cache isolation", () => {
  function cachedSettings(orgId: string, currency: string): string {
    return JSON.stringify({
      orgId,
      currency,
      fiscalYearStartMonth: 1,
      salesThreshold: "1000.00",
      updatedAt: null,
    });
  }

  const settingsKey = (orgId: string) => `org:${orgId}:settings`;

  it("serves each company only its own cached settings", async () => {
    await env.TENANT_KV.put(settingsKey(orgA), cachedSettings(orgA, "USD"));
    await env.TENANT_KV.put(settingsKey(orgB), cachedSettings(orgB, "EUR"));

    const read = async (userId: string, orgId: string) =>
      withClient(await mintToken(userId, orgId), async (client) => {
        const result = await client.callTool({
          name: "get_company_settings",
          arguments: {},
        });
        expect(result.isError).toBeFalsy();
        return structuredOf(result).settings as { currency: string };
      });

    // A cache hit means no database is reached; if one company read the
    // other's key, the currency would give it away.
    expect((await read(alice.id, orgA)).currency).toBe("USD");
    expect((await read(carol.id, orgB)).currency).toBe("EUR");
  });

  it("does not clear any cache entry on a member's refused update", async () => {
    await env.TENANT_KV.put(settingsKey(orgA), cachedSettings(orgA, "USD"));
    await env.TENANT_KV.put(settingsKey(orgB), cachedSettings(orgB, "EUR"));

    const token = await mintToken(bob.id, orgA);
    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "update_company_settings",
        arguments: {
          currency: "GBP",
          fiscalYearStartMonth: 2,
          salesThreshold: 5,
        },
      });

      expect(result.isError).toBe(true);
      expect(textOf(result)).toContain("owner or admin");
    });

    expect(await env.TENANT_KV.get(settingsKey(orgA))).not.toBeNull();
    expect(await env.TENANT_KV.get(settingsKey(orgB))).not.toBeNull();
  });

  it("cannot be pointed at another company's cache by a tool argument", async () => {
    await env.TENANT_KV.put(settingsKey(orgB), cachedSettings(orgB, "EUR"));

    const token = await mintToken(alice.id, orgA);
    await withClient(token, async (client) => {
      const result = await client.callTool({
        name: "get_company_settings",
        arguments: { orgId: orgB },
      });

      expect(result.isError).toBe(true);
      expect(result.structuredContent).toBeUndefined();
    });
  });
});

describe("organization routing provisioning", () => {
  const BACKFILL_SQL =
    "INSERT OR IGNORE INTO tenants (org_id, tier, database_binding) " +
    "SELECT id, 'shared', 'SHARED_DB' FROM organization";

  async function organizationOf(userId: string): Promise<string> {
    const row = await env.AUTH_DB.prepare(
      "SELECT id FROM organization WHERE slug = ? LIMIT 1",
    )
      .bind(`personal-${userId}`)
      .first<{ id: string }>();
    if (row === null) throw new Error("The user has no personal organization.");
    return row.id;
  }

  it("provisions exactly one shared row for a new personal organization, with the same ID", async () => {
    const user = await createUser(auth, "Provisioned User");
    const orgId = await organizationOf(user.id);

    const rows = await env.AUTH_DB.prepare(
      "SELECT org_id AS orgId, tier, database_binding AS binding FROM tenants WHERE org_id = ?",
    )
      .bind(orgId)
      .all<{ orgId: string; tier: string; binding: string }>();

    expect(rows.results).toHaveLength(1);
    expect(rows.results[0]).toEqual({
      orgId,
      tier: "shared",
      binding: "SHARED_DB",
    });
  });

  it("provisions routing for a normal organization created through the API", async () => {
    const user = await createUser(auth, "Organization Creator");
    const slug = `direct-${crypto.randomUUID()}`;

    await auth.api.createOrganization({
      body: { name: "Direct Organization", slug, userId: user.id },
    });

    const org = await env.AUTH_DB.prepare(
      "SELECT id FROM organization WHERE slug = ? LIMIT 1",
    )
      .bind(slug)
      .first<{ id: string }>();

    const row = await env.AUTH_DB.prepare(
      "SELECT tier, database_binding AS binding FROM tenants WHERE org_id = ?",
    )
      .bind(org?.id)
      .first<{ tier: string; binding: string }>();

    expect(row).toEqual({ tier: "shared", binding: "SHARED_DB" });
  });

  it("keeps one row and never overwrites an enterprise tier when the backfill retries", async () => {
    const user = await createUser(auth, "Enterprise Backfill");
    const orgId = await organizationOf(user.id);

    await env.AUTH_DB.prepare(
      "UPDATE tenants SET tier = 'enterprise', database_binding = 'ENTERPRISE_DB' WHERE org_id = ?",
    )
      .bind(orgId)
      .run();

    // The documented backfill, run twice: idempotent and non-overwriting.
    await env.AUTH_DB.prepare(BACKFILL_SQL).run();
    await env.AUTH_DB.prepare(BACKFILL_SQL).run();

    const rows = await env.AUTH_DB.prepare(
      "SELECT tier, database_binding AS binding FROM tenants WHERE org_id = ?",
    )
      .bind(orgId)
      .all<{ tier: string; binding: string }>();

    expect(rows.results).toHaveLength(1);
    expect(rows.results[0]).toEqual({
      tier: "enterprise",
      binding: "ENTERPRISE_DB",
    });
  });

  it("removes the routing row with its organization", async () => {
    const user = await createUser(auth, "Deleted Organization");
    const orgId = await organizationOf(user.id);

    await env.AUTH_DB.prepare("DELETE FROM organization WHERE id = ?")
      .bind(orgId)
      .run();

    const row = await env.AUTH_DB.prepare(
      "SELECT org_id FROM tenants WHERE org_id = ?",
    )
      .bind(orgId)
      .first();

    expect(row).toBeNull();
  });
});
