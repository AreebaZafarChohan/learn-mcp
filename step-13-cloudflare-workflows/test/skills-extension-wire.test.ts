import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMcpHandler } from "agents/mcp/server";
import { McpServer } from "@modelcontextprotocol/server";
import { SkillsExtension } from "@modelcontextprotocol/server/ext/skills";

const readCompanyPlaybookMock = vi.fn();

vi.mock("../src/tenant-db.ts", () => ({
  forTenant: async (_tenant: { orgId: string }, fn: (db: unknown) => unknown) =>
    fn({ query: vi.fn() }),
}));

vi.mock("../src/company-playbook.ts", async () => {
  const actual = await vi.importActual<typeof import("../src/company-playbook.ts")>(
    "../src/company-playbook.ts",
  );
  return {
    ...actual,
    readCompanyPlaybook: (...args: unknown[]) => readCompanyPlaybookMock(...args),
  };
});

import { tenantFromAuthInfo, withTenant } from "../src/identity";
import { createSkillSource } from "../src/skills";

function authInfoFor(orgId: string) {
  return withTenant(
    {
      token: "test-token",
      clientId: "client-1",
      scopes: ["mcp:tools"],
      resource: new URL("https://example.com/mcp"),
    },
    {
      orgId,
      userId: "user-1",
      role: "owner",
      tier: "shared",
      clientId: "client-1",
      scopes: ["mcp:tools"],
      routing: {
        orgId,
        tier: "shared",
        databaseBinding: "SHARED_DB",
      },
    },
  );
}

// Reproduces the real createMcpHandler + SkillsExtension.attach path, including
// the SDK's handler context (where authInfo lives under ctx.http.authInfo).
const handler = createMcpHandler((ctx) => {
  const tenant = tenantFromAuthInfo(ctx.authInfo);
  const server = new McpServer({ name: "skills-wire-test", version: "1.0.0" });
  new SkillsExtension({
    source: createSkillSource(tenant),
    cacheHint: { cacheScope: "private" },
  }).attach(server);
  return server;
});

async function rpc(method: string, params: unknown, orgId: string) {
  const response = await handler.fetch(
    new Request("https://example.com/mcp", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
    { authInfo: authInfoFor(orgId) },
  );
  const text = await response.text();
  const dataLine = text
    .split(/\r?\n/)
    .find((line) => line.startsWith("data: "));
  const body = JSON.parse(
    dataLine === undefined ? text : dataLine.slice("data: ".length),
  ) as {
    result?: Record<string, unknown>;
    error?: { code: number; message: string };
  };
  return body;
}

const ORG_A_PLAYBOOK = {
  salesTargets: "Org A target",
  productTerms: "Org A terms",
  signOffSteps: "Org A signoff",
  updatedAt: "2026-12-29T00:00:00.000Z",
};

describe("SkillsExtension wire path (tenant context from createMcpHandler factory)", () => {
  beforeEach(() => {
    readCompanyPlaybookMock.mockReset();
    readCompanyPlaybookMock.mockImplementation(async (_db: unknown, orgId: string) =>
      orgId === "org-a" ? ORG_A_PLAYBOOK : null,
    );
  });

  it("serves skills/list with the tenant's own playbook and no -32603", async () => {
    const a = await rpc("skills/list", {}, "org-a");
    const b = await rpc("skills/list", {}, "org-b");

    expect(a.error).toBeUndefined();
    expect(b.error).toBeUndefined();
    expect(
      (a.result?.skills as Array<{ frontmatter: { name: string } }>).map(
        (s) => s.frontmatter.name,
      ),
    ).toEqual(["monthly-sales-review", "company-playbook"]);
    expect(
      (b.result?.skills as Array<{ frontmatter: { name: string } }>).map(
        (s) => s.frontmatter.name,
      ),
    ).toEqual(["monthly-sales-review"]);
  });

  it("serves skills/get for the shared skill and only the right tenant's company-playbook", async () => {
    const shared = await rpc("skills/get", {
      uri: "skill://stockroom/monthly-sales-review/SKILL.md",
    }, "org-b");
    expect(shared.error).toBeUndefined();
    expect(
      (shared.result?.skill as { frontmatter: { name: string } }).frontmatter.name,
    ).toBe("monthly-sales-review");

    const a = await rpc("skills/get", {
      uri: "skill://stockroom/company-playbook/SKILL.md",
    }, "org-a");
    const b = await rpc("skills/get", {
      uri: "skill://stockroom/company-playbook/SKILL.md",
    }, "org-b");
    expect(a.error).toBeUndefined();
    expect(
      (a.result?.skill as { frontmatter: { name: string } }).frontmatter.name,
    ).toBe("company-playbook");
    expect(b.error?.code).toBe(-32602);
  });

  it("serves resources/read for skill URIs without leaking another company's playbook", async () => {
    const shared = await rpc("resources/read", {
      uri: "skill://stockroom/monthly-sales-review/SKILL.md",
    }, "org-b");
    expect(shared.error).toBeUndefined();
    expect(JSON.stringify(shared.result)).toContain("Monthly sales review");

    const a = await rpc("resources/read", {
      uri: "skill://stockroom/company-playbook/SKILL.md",
    }, "org-a");
    const b = await rpc("resources/read", {
      uri: "skill://stockroom/company-playbook/SKILL.md",
    }, "org-b");
    expect(a.error).toBeUndefined();
    expect(JSON.stringify(a.result)).toContain("Org A target");
    expect(b.error).toBeDefined();
    expect(JSON.stringify(b.result ?? "")).not.toContain("Org A target");
  });

  it("lists the skill://{+path} resource template independently of tenant reads", async () => {
    const templates = await rpc("resources/templates/list", {}, "org-b");
    expect(templates.error).toBeUndefined();
    expect(JSON.stringify(templates.result)).toContain("skill://{+path}");
  });
});
