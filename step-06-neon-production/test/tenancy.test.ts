import {
  Client,
  StreamableHTTPClientTransport,
} from "@modelcontextprotocol/client";
import type { AuthInfo } from "@modelcontextprotocol/server";
import { env } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import { ORG_ID_CLAIM, type Auth } from "../src/auth";
import {
  handleMcpRequest,
  identityErrorResponse,
} from "../src/mcp-auth";
import { fetchMcp } from "../src/index";
import { IdentityError } from "../src/identity";
import {
  TEST_ORIGIN,
  TEST_RESOURCE,
  createTestAuth,
  createUser,
  workerEnv,
} from "./support/harness";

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
}, 120_000);

describe("identity from the connection", () => {
  it("serves the tools to a member of the token's company", async () => {
    const token = await mintToken(alice.id, orgA);

    await withClient(token, async (client) => {
      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name).sort()).toEqual([
        "answer_business_question",
        "compare_designs",
        "create_order",
        "describe_schema",
        "get_sales_summary",
        "list_company_members",
        "list_orders",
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
  it("rejects identity fields in tool arguments", async () => {
    const token = await mintToken(alice.id, orgA);

    await withClient(token, async (client) => {
      const identityFields = [
        "userId",
        "orgId",
        "organizationId",
        "companyId",
        "role",
        "tenant",
      ];

      const cases: Array<{
        name: string;
        arguments: Record<string, unknown>;
        field: string;
      }> = [];

      for (const field of identityFields) {
        const value = field === "userId" ? bob.id : orgB;

        // Every tool refuses the field, whether it is the only argument, comes
        // with an otherwise valid question, or is sent to the schema tool.
        cases.push({
          name: "list_company_members",
          arguments: { [field]: value },
          field,
        });
        cases.push({
          name: "describe_schema",
          arguments: { [field]: value },
          field,
        });
        for (const name of ["answer_business_question", "compare_designs"]) {
          cases.push({
            name,
            arguments: { question: "monthly_revenue", [field]: value },
            field,
          });
        }
      }

      for (const toolCase of cases) {
        const result = await client.callTool({
          name: toolCase.name,
          arguments: toolCase.arguments,
        });
        expect(result.isError).toBe(true);
        expect(result.structuredContent).toBeUndefined();
        // The refusal names the rejected field, so it is actionable.
        expect(textOf(result)).toContain(toolCase.field);
      }
    });
  });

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
