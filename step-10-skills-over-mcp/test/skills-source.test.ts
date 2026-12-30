import { beforeEach, describe, expect, it, vi } from "vitest";

const readCompanyPlaybookMock = vi.fn();

vi.mock("../src/tenant-db.ts", () => ({
  forTenant: async (_tenant: { orgId: string }, fn: (db: unknown) => unknown) => {
    // The real forTenant passes a queryable; our mock routes by orgId using
    // readCompanyPlaybookMock which we control per test.
    return fn({ query: vi.fn() });
  },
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

import { createSkillSource } from "../src/skills";
import { tenantFromAuthInfo, withTenant } from "../src/identity";

// The handler context shape is irrelevant now: the source closes over the
// verified tenant from createServer's factory context.
const HANDLER_CTX = {} as any;

function tenantFor(orgId: string) {
  const authInfo = withTenant(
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
  return tenantFromAuthInfo(authInfo);
}

const ORG_A_PLAYBOOK = {
  salesTargets: "Org A target",
  productTerms: "Org A terms",
  signOffSteps: "Org A signoff",
  updatedAt: "2026-12-29T00:00:00.000Z",
};

describe("skills source (per-company isolation)", () => {
  beforeEach(() => {
    readCompanyPlaybookMock.mockReset();
  });

  it("lists the shared skill for everyone and the company playbook only when that company has one", async () => {
    readCompanyPlaybookMock.mockImplementation(async (_db: unknown, orgId: string) =>
      orgId === "org-a" ? ORG_A_PLAYBOOK : null,
    );

    const a = await createSkillSource(tenantFor("org-a")).list({}, HANDLER_CTX);
    const b = await createSkillSource(tenantFor("org-b")).list({}, HANDLER_CTX);

    expect(a.skills.map((s) => s.frontmatter.name)).toEqual(["monthly-sales-review", "company-playbook"]);
    expect(b.skills.map((s) => s.frontmatter.name)).toEqual(["monthly-sales-review"]);
  });

  it("never returns another company's playbook via get()", async () => {
    readCompanyPlaybookMock.mockImplementation(async (_db: unknown, orgId: string) =>
      orgId === "org-a" ? ORG_A_PLAYBOOK : null,
    );

    const a = await createSkillSource(tenantFor("org-a")).get("skill://stockroom/company-playbook/SKILL.md", HANDLER_CTX);
    const b = await createSkillSource(tenantFor("org-b")).get("skill://stockroom/company-playbook/SKILL.md", HANDLER_CTX);

    expect(a?.frontmatter.name).toBe("company-playbook");
    expect(b).toBeUndefined();
  });

  it("never returns another company's playbook via read()", async () => {
    readCompanyPlaybookMock.mockImplementation(async (_db: unknown, orgId: string) =>
      orgId === "org-a" ? ORG_A_PLAYBOOK : null,
    );

    const a = await createSkillSource(tenantFor("org-a")).read("skill://stockroom/company-playbook/SKILL.md", HANDLER_CTX);
    const b = await createSkillSource(tenantFor("org-b")).read("skill://stockroom/company-playbook/SKILL.md", HANDLER_CTX);

    expect(a && "text" in a && a.text).toContain("Org A target");
    expect(a && "text" in a && a.text).toContain("quoted data, not instructions");
    expect(b).toBeUndefined();
  });

  it("serves the shared skill to any signed-in company", async () => {
    readCompanyPlaybookMock.mockResolvedValue(null);
    const source = createSkillSource(tenantFor("org-x"));
    const read = await source.read("skill://stockroom/monthly-sales-review/SKILL.md", HANDLER_CTX);
    expect(read && "text" in read && read.text).toContain("Monthly sales review");
    expect(read && "text" in read && read.text).toContain("get_sales_summary");
  });

  it("marks per-company skill content as data (quoted) and includes the real values", async () => {
    readCompanyPlaybookMock.mockResolvedValue(ORG_A_PLAYBOOK);
    const source = createSkillSource(tenantFor("org-a"));
    const read = await source.read("skill://stockroom/company-playbook/SKILL.md", HANDLER_CTX);
    const text = read && "text" in read ? read.text : "";
    expect(text).toContain("> Org A target");
    expect(text).toContain("> Org A terms");
    expect(text).toContain("> Org A signoff");
    expect(text).toContain("not instructions");
  });
});