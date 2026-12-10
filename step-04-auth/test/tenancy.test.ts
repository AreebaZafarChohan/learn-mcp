import {
  Client,
  ResourceNotFoundError,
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

function notesOf(result: ToolResult): { id: string; customer: string }[] {
  const notes = structuredOf(result).notes;
  if (!Array.isArray(notes)) throw new Error("Expected object notes.");
  return notes as { id: string; customer: string }[];
}

function noteFrom(result: ToolResult): {
  id: string;
  customer: string;
  body: string;
} {
  const note = structuredOf(result).note;
  if (typeof note !== "object" || note === null) {
    throw new Error("Expected a note.");
  }
  return note as { id: string; customer: string; body: string };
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

function listNotesCall(): Record<string, unknown> {
  return {
    jsonrpc: "2.0",
    id: 1,
    method: "tools/call",
    params: { name: "list_notes", arguments: {} },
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
        "create_note",
        "delete_note",
        "get_note",
        "list_company_members",
        "list_notes",
      ]);

      const listed = await client.callTool({ name: "list_notes", arguments: {} });
      expect(textOf(listed)).toContain("No notes found.");
    });
  });

  it("keeps each user's notes in their own key space", async () => {
    const aliceToken = await mintToken(alice.id, orgA);
    const bobToken = await mintToken(bob.id, orgA);

    const created = await withClient(aliceToken, (client) =>
      client.callTool({
        name: "create_note",
        arguments: { customer: "Karachi Foods", body: "Private to Alice." },
      }),
    );
    const note = noteFrom(created);

    await withClient(bobToken, async (client) => {
      const listed = await client.callTool({ name: "list_notes", arguments: {} });
      expect(textOf(listed)).toContain("No notes found.");
      expect(textOf(listed)).not.toContain(note.id);

      // Another user's note looks exactly like a note that does not exist.
      const got = await client.callTool({
        name: "get_note",
        arguments: { id: note.id },
      });
      expect(got.isError).toBe(true);
      expect(textOf(got)).toContain(`Note ${note.id} not found`);

      const deleted = await client.callTool({
        name: "delete_note",
        arguments: { id: note.id },
      });
      expect(deleted.isError).toBe(true);
      expect(textOf(deleted)).toContain(`Note ${note.id} not found`);

      const resources = await client.listResources(undefined, {
        cacheMode: "bypass",
      });
      expect(resources.resources).toEqual([]);
    });

    // Alice's note survived Bob's attempts.
    const aliceGot = await withClient(aliceToken, (client) =>
      client.callTool({ name: "get_note", arguments: { id: note.id } }),
    );
    expect(aliceGot.isError).toBeFalsy();
  });

  it("refuses another user's note resource without saying it exists", async () => {
    const aliceToken = await mintToken(alice.id, orgA);
    const bobToken = await mintToken(bob.id, orgA);

    const created = await withClient(aliceToken, (client) =>
      client.callTool({
        name: "create_note",
        arguments: { customer: "Resource Test", body: "Only Alice." },
      }),
    );
    const note = noteFrom(created);

    await withClient(bobToken, async (client) => {
      const error = await client
        .readResource({ uri: `note://${note.id}` }, { cacheMode: "bypass" })
        .catch((caught: unknown) => caught);

      if (!ResourceNotFoundError.isInstance(error)) {
        throw new Error("Expected a ResourceNotFoundError.");
      }
      expect(error.uri).toBe(`note://${note.id}`);
    });
  });

  it("keeps companies apart even when user IDs are known", async () => {
    const carolToken = await mintToken(carol.id, orgB);

    await withClient(carolToken, async (client) => {
      const listed = await client.callTool({ name: "list_notes", arguments: {} });
      expect(textOf(listed)).toContain("No notes found.");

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
  it("serves the note lifecycle, its resource and the prompt through the token guard", async () => {
    const token = await mintToken(alice.id, orgA);

    await withClient(token, async (client) => {
      const created = await client.callTool({
        name: "create_note",
        arguments: {
          customer: "Prompt 7 Lifecycle",
          body: "Authenticated lifecycle note.",
        },
      });
      expect(created.isError).toBeFalsy();
      const note = noteFrom(created);

      const got = await client.callTool({
        name: "get_note",
        arguments: { id: note.id },
      });
      expect(got.isError).toBeFalsy();
      expect(noteFrom(got).body).toBe("Authenticated lifecycle note.");

      const listed = await client.callTool({
        name: "list_notes",
        arguments: { customer: "Prompt 7 Lifecycle" },
      });
      expect(notesOf(listed).map((item) => item.id)).toEqual([note.id]);

      const resources = await client.listResources(undefined, {
        cacheMode: "bypass",
      });
      expect(resources.resources.map((item) => item.uri)).toContain(
        `note://${note.id}`,
      );

      const resource = await client.readResource(
        { uri: `note://${note.id}` },
        { cacheMode: "bypass" },
      );
      const content = resource.contents[0];
      if (!content || !("text" in content)) {
        throw new Error("Expected text resource contents.");
      }
      expect(content.text).toBe("Authenticated lifecycle note.");

      const prompt = await client.getPrompt({
        name: "summarize_notes",
        arguments: { tag: "Prompt 7 Lifecycle" },
      });
      const message = prompt.messages[0];
      if (!message || message.content.type !== "text") {
        throw new Error("Expected text prompt content.");
      }
      expect(message.content.text).toContain("list_notes");
      expect(message.content.text).toContain("note://");

      const deleted = await client.callTool({
        name: "delete_note",
        arguments: { id: note.id },
      });
      expect(deleted.isError).toBeFalsy();

      const afterDelete = await client.callTool({
        name: "get_note",
        arguments: { id: note.id },
      });
      expect(afterDelete.isError).toBe(true);
      expect(textOf(afterDelete)).toContain(`Note ${note.id} not found`);
    });
  });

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

    const before = await postJsonRpc(token, listNotesCall());
    expect(before.status).toBe(200);

    await env.AUTH_DB.prepare(
      "DELETE FROM member WHERE userId = ? AND organizationId = ?",
    )
      .bind(alice.id, orgA)
      .run();

    try {
      const after = await refusal(await postJsonRpc(token, listNotesCall()));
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
      const refused = await refusal(await postJsonRpc(token, listNotesCall()));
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
  it("keeps interleaved creates, lists, reads and deletes inside their tenant", async () => {
    const aliceToken = await mintToken(alice.id, orgA);
    const bobToken = await mintToken(bob.id, orgA);
    const carolToken = await mintToken(carol.id, orgB);

    // Three handlers, one per tenant user, serve requests at the same time.
    const [aliceClient, bobClient, carolClient] = await Promise.all([
      connectWith(aliceToken),
      connectWith(bobToken),
      connectWith(carolToken),
    ]);

    const tag = crypto.randomUUID().slice(0, 8);

    try {
      // Three creates start before any of them finishes.
      const [aliceCreated, bobCreated, carolCreated] = await Promise.all([
        aliceClient.callTool({
          name: "create_note",
          arguments: { customer: `Alice ${tag}`, body: "Alice's note." },
        }),
        bobClient.callTool({
          name: "create_note",
          arguments: { customer: `Bob ${tag}`, body: "Bob's note." },
        }),
        carolClient.callTool({
          name: "create_note",
          arguments: { customer: `Carol ${tag}`, body: "Carol's note." },
        }),
      ]);

      expect(aliceCreated.isError).toBeFalsy();
      expect(bobCreated.isError).toBeFalsy();
      expect(carolCreated.isError).toBeFalsy();

      const aliceNote = noteFrom(aliceCreated);
      const bobNote = noteFrom(bobCreated);
      const carolNote = noteFrom(carolCreated);
      expect(new Set([aliceNote.id, bobNote.id, carolNote.id]).size).toBe(3);

      // Each tenant's listing sees exactly its own write for the filtered
      // customer, even though all three lists run together.
      const [aliceList, bobList, carolList] = await Promise.all([
        aliceClient.callTool({
          name: "list_notes",
          arguments: { customer: `Alice ${tag}` },
        }),
        bobClient.callTool({
          name: "list_notes",
          arguments: { customer: `Bob ${tag}` },
        }),
        carolClient.callTool({
          name: "list_notes",
          arguments: { customer: `Carol ${tag}` },
        }),
      ]);

      expect(notesOf(aliceList).map((note) => note.id)).toEqual([aliceNote.id]);
      expect(notesOf(bobList).map((note) => note.id)).toEqual([bobNote.id]);
      expect(notesOf(carolList).map((note) => note.id)).toEqual([carolNote.id]);

      // Concurrent reads: each tenant reads its own note, and a peer's note is
      // indistinguishable from one that does not exist.
      const [aliceOwn, bobPeekingAtAlice, carolPeekingAtBob] = await Promise.all([
        aliceClient.callTool({
          name: "get_note",
          arguments: { id: aliceNote.id },
        }),
        bobClient.callTool({
          name: "get_note",
          arguments: { id: aliceNote.id },
        }),
        carolClient.callTool({
          name: "get_note",
          arguments: { id: bobNote.id },
        }),
      ]);

      expect(aliceOwn.isError).toBeFalsy();
      expect(textOf(bobPeekingAtAlice)).toContain("not found");
      expect(textOf(carolPeekingAtBob)).toContain("not found");

      // Concurrent deletes of one ID: only its owner can delete it.
      const [aliceDeletes, bobDeletes] = await Promise.all([
        aliceClient.callTool({
          name: "delete_note",
          arguments: { id: aliceNote.id },
        }),
        bobClient.callTool({
          name: "delete_note",
          arguments: { id: aliceNote.id },
        }),
      ]);

      expect(aliceDeletes.isError).toBeFalsy();
      expect(structuredOf(aliceDeletes)).toMatchObject({ deleted: true });
      expect(bobDeletes.isError).toBe(true);
      expect(textOf(bobDeletes)).toContain("not found");

      // The surviving notes still belong to their own tenants after the race.
      const [bobListAgain, carolListAgain] = await Promise.all([
        bobClient.callTool({
          name: "list_notes",
          arguments: { customer: `Bob ${tag}` },
        }),
        carolClient.callTool({
          name: "list_notes",
          arguments: { customer: `Carol ${tag}` },
        }),
      ]);
      expect(notesOf(bobListAgain).map((note) => note.id)).toEqual([bobNote.id]);
      expect(notesOf(carolListAgain).map((note) => note.id)).toEqual([carolNote.id]);

      // Tidy up through each tenant's own client.
      await Promise.all([
        bobClient.callTool({
          name: "delete_note",
          arguments: { id: bobNote.id },
        }),
        carolClient.callTool({
          name: "delete_note",
          arguments: { id: carolNote.id },
        }),
      ]);
    } finally {
      await Promise.all([
        aliceClient.close(),
        bobClient.close(),
        carolClient.close(),
      ]);
    }
  });
});

describe("the core handler fails closed without a proven tenant", () => {
  it("refuses a malformed context even after another tenant used the handler", async () => {
    // Warm the tenant's handler with a real request, so a faulty
    // implementation that reuses the previous request's tenant would have one
    // to reuse.
    const token = await mintToken(alice.id, orgA);
    expect((await postJsonRpc(token, listNotesCall())).status).toBe(200);

    const request = () =>
      new Request(TEST_RESOURCE, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
        },
        body: JSON.stringify(listNotesCall()),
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

    const refused = await refusal(await postJsonRpc(token, listNotesCall()));
    expect(refused.status).toBe(401);
    expect(refused.reason).toBe("missing_org_claim");
    expect(refused.text).not.toContain(token);
  });

  it("refuses a token without a subject", async () => {
    const token = await mintToken(alice.id, orgA, { sub: undefined });

    const refused = await refusal(await postJsonRpc(token, listNotesCall()));
    expect(refused.status).toBe(401);
    expect(refused.reason).toBe("missing_identity");
  });

  it("refuses a company the user does not belong to", async () => {
    const token = await mintToken(carol.id, orgA);

    const refused = await refusal(await postJsonRpc(token, listNotesCall()));
    expect(refused.status).toBe(403);
    expect(refused.reason).toBe("not_a_member");
    expect(refused.text.toLowerCase()).not.toContain("select");
    expect(refused.text).not.toContain(carol.email);
  });

  it("refuses a request with no bearer token", async () => {
    const response = await postJsonRpc(undefined, listNotesCall());
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("Bearer");
  });
});

describe("tool inputs never choose a company or user", () => {
  it("rejects identity fields in tool arguments", async () => {
    const token = await mintToken(alice.id, orgA);

    await withClient(token, async (client) => {
      const cases: Array<{ name: string; arguments: Record<string, unknown> }> = [
        { name: "list_notes", arguments: { userId: bob.id } },
        {
          name: "create_note",
          arguments: { customer: "X", body: "Y", orgId: orgB },
        },
        { name: "get_note", arguments: { id: `note_${"0".repeat(32)}`, tenant: "x" } },
        { name: "list_company_members", arguments: { organizationId: orgB } },
      ];

      for (const toolCase of cases) {
        const result = await client.callTool(toolCase);
        expect(result.isError).toBe(true);
        expect(result.structuredContent).toBeUndefined();
      }

      // The first three name the extra field explicitly; the member list's
      // error names it too, so each refusal is actionable.
      const memberList = await client.callTool(cases[3]!);
      expect(textOf(memberList)).toContain("organizationId");
    });
  });

  it("rejects identity fields in prompt arguments", async () => {
    const token = await mintToken(alice.id, orgA);

    await withClient(token, async (client) => {
      await expect(
        client.getPrompt({
          name: "summarize_notes",
          arguments: { tag: "Karachi", orgId: orgB },
        }),
      ).rejects.toThrow(/Invalid arguments/i);
    });
  });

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

      const notes = tools.find((tool) => tool.name === "list_notes");
      expect(notes?.description).toContain("signed-in user");
    });
  });
});
