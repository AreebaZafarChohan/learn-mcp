import { McpServer } from "@modelcontextprotocol/server";
import { afterEach, describe, expect, it, vi } from "vitest";

/**
 * The authorization gate runs before any embedding or database work.
 *
 * This test replaces `forTenant` and `selectEmbedder` with spies that throw if
 * called, then invokes the registered `add_policy_document` handler as a
 * member. The only acceptable outcome is the owner/admin refusal with both
 * spies untouched. The end-to-end member test in `test/tenancy/identity.test.ts`
 * covers the same refusal through a real MCP client.
 */

const spies = vi.hoisted(() => ({
  forTenant: vi.fn(async () => {
    throw new Error("database access was attempted");
  }),
  selectEmbedder: vi.fn(() => {
    throw new Error("embedding was attempted");
  }),
}));

vi.mock("../src/tenant-db", () => ({
  forTenant: spies.forTenant,
}));

vi.mock("../src/embeddings", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/embeddings")>();
  return { ...actual, selectEmbedder: spies.selectEmbedder };
});

import { createServer } from "../src/server";

type ToolResult = {
  isError?: boolean;
  content: Array<{ type: string; text?: string }>;
};

function memberContext(): Parameters<typeof createServer>[0] {
  return {
    authInfo: {
      extra: {
        tenant: {
          userId: "user-member",
          clientId: "client-under-test",
          orgId: "org-under-test",
          scopes: [],
          role: "member",
          tier: "shared",
          routing: {
            orgId: "org-under-test",
            tier: "shared",
            databaseBinding: "SHARED_DB",
          },
        },
      },
    },
  } as unknown as Parameters<typeof createServer>[0];
}

afterEach(() => {
  vi.restoreAllMocks();
  spies.forTenant.mockClear();
  spies.selectEmbedder.mockClear();
});

describe("add_policy_document authorization order", () => {
  it("refuses a member before embedding or opening a database", async () => {
    const register = vi.spyOn(McpServer.prototype, "registerTool");
    createServer(memberContext());

    const call = register.mock.calls.find(
      (entry) => entry[0] === "add_policy_document",
    );
    expect(call).toBeDefined();

    const handler = call?.[2] as unknown as (input: {
      documentId: string;
      title: string;
      content: string;
    }) => Promise<ToolResult>;

    const result = await handler({
      documentId: "member-check",
      title: "Member check",
      content: "1. A rule a member may not add.",
    });

    expect(result.isError).toBe(true);
    const text = result.content
      .map((item) => item.text ?? "")
      .join(" ");
    expect(text).toContain("owner or admin");

    expect(spies.selectEmbedder).not.toHaveBeenCalled();
    expect(spies.forTenant).not.toHaveBeenCalled();
  });
});
