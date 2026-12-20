import { env } from "cloudflare:workers";
import { getMigrations } from "better-auth/db/migration";
import { beforeAll, describe, expect, it } from "vitest";
import {
  AuthStateError,
  ORG_ID_CLAIM,
  buildAccessTokenClaims,
  createAuth,
  ensurePersonalOrganization,
  fetchClientMetadataResource,
  personalCompanySlug,
  resolveActiveOrganizationId,
  resolveSessionActiveOrganization,
  type Auth,
  type AuthBindings,
  type CreateOrganizationFn,
} from "../src/auth";
import { AuthConfigError } from "../src/auth-config";

/**
 * These tests run against a real D1 database (the local test binding) and the
 * real Better Auth instance, so the hooks, the organization plugin and the
 * adapter are exercised as they are in production. Nothing here reaches a
 * remote database: `getMigrations` reads the D1 binding and creates the
 * Better Auth tables in the test database only.
 */

const TEST_ORIGIN = "https://stockroom.test";
const TEST_REQUEST_URL = `${TEST_ORIGIN}/mcp`;
const TEST_SECRET = "test-only-secret-with-at-least-32-characters";

type TestUser = { id: string; name: string; email: string };

const TEST_PASSWORD = "correct-horse-battery-staple";

let auth: Auth;
let db: D1Database;

function bindings(overrides: Partial<AuthBindings> = {}): AuthBindings {
  return {
    AUTH_DB: env.AUTH_DB,
    BETTER_AUTH_URL: TEST_ORIGIN,
    MCP_RESOURCE_URL: `${TEST_ORIGIN}/mcp`,
    BETTER_AUTH_SECRET: TEST_SECRET,
    ...overrides,
  };
}

async function organizationBySlug(
  slug: string,
): Promise<{ id: string; slug: string } | null> {
  return db
    .prepare("SELECT id, slug FROM organization WHERE slug = ? LIMIT 1")
    .bind(slug)
    .first<{ id: string; slug: string }>();
}

async function countRows(sql: string, ...values: unknown[]): Promise<number> {
  const row = await db
    .prepare(sql)
    .bind(...values)
    .first<{ count: number }>();
  return row?.count ?? 0;
}

async function createCompanyWithMember(options: {
  name: string;
  slug: string;
  userId: string;
  role?: string;
  organizationId?: string;
}): Promise<string> {
  const organizationId = options.organizationId ?? `org_${crypto.randomUUID()}`;
  const memberId = `mem_${crypto.randomUUID()}`;
  const createdAt = new Date().toISOString();

  await db.batch([
    db
      .prepare(
        "INSERT INTO organization (id, name, slug, createdAt) VALUES (?, ?, ?, ?)",
      )
      .bind(organizationId, options.name, options.slug, createdAt),
    db
      .prepare(
        "INSERT INTO member (id, organizationId, userId, role, createdAt) " +
          "VALUES (?, ?, ?, ?, ?)",
      )
      .bind(
        memberId,
        organizationId,
        options.userId,
        options.role ?? "member",
        createdAt,
      ),
  ]);

  return organizationId;
}

async function createUser(name: string): Promise<TestUser> {
  const email = `user-${crypto.randomUUID()}@stockroom.test`;
  const result = await auth.api.signUpEmail({
    body: {
      email,
      password: TEST_PASSWORD,
      name,
    },
  });

  return { id: result.user.id, name: result.user.name, email };
}

/** A user whose personal company has been removed, used to simulate accounts
 *  that predate the hook or a half-finished migration. */
async function createUserWithoutCompany(name: string): Promise<TestUser> {
  const user = await createUser(name);
  const slug = personalCompanySlug(user.id);

  await db.batch([
    db.prepare("DELETE FROM member WHERE userId = ?").bind(user.id),
    db.prepare("DELETE FROM organization WHERE slug = ?").bind(slug),
  ]);

  return user;
}

/** Never used by callers that expect an existing company: if it runs, the
 *  helper tried to create a duplicate. */
const unexpectedCreate: CreateOrganizationFn = async () => {
  throw new Error("createOrganization should not have been called");
};

beforeAll(async () => {
  db = env.AUTH_DB;
  auth = createAuth(bindings(), TEST_REQUEST_URL);

  const { runMigrations } = await getMigrations(auth.options);
  await runMigrations();
}, 120_000);

describe("createAuth configuration", () => {
  it("registers organization, SSO, OAuth-provider and JWT plugins and closes the session-token path", () => {
    // No `cimd` plugin: it always advertises CIMD as supported, while this
    // server's transport refuses every fetch. The discovery is composed into
    // `oauth-provider` instead, with an honest advertisement. SSO is upstream
    // identity only; it does not replace `oauth-provider`.
    expect(auth.options.plugins?.map((plugin) => plugin.id)).toEqual([
      "organization",
      "sso",
      "oauth-provider",
      "jwt",
    ]);

    expect(auth.options.disabledPaths).toContain("/token");
    expect(auth.options.baseURL).toBe(TEST_ORIGIN);
  });

  it("resolves the MCP resource from configuration and fails closed without it", () => {
    const provider = auth.options.plugins?.find(
      (plugin) => plugin.id === "oauth-provider",
    );

    expect(
      (provider?.options as { resources?: string[] } | undefined)?.resources,
    ).toContain(`${TEST_ORIGIN}/mcp`);

    expect(() =>
      createAuth(
        {
          AUTH_DB: env.AUTH_DB,
          BETTER_AUTH_SECRET: TEST_SECRET,
        },
        TEST_REQUEST_URL,
      ),
    ).toThrow(AuthConfigError);
  });

  it("refuses a missing or too-short secret", () => {
    expect(() =>
      createAuth(
        bindings({ BETTER_AUTH_SECRET: undefined }),
        TEST_REQUEST_URL,
      ),
    ).toThrow(/BETTER_AUTH_SECRET is not set/);

    expect(() =>
      createAuth(
        bindings({ BETTER_AUTH_SECRET: "too-short" }),
        TEST_REQUEST_URL,
      ),
    ).toThrow(/at least 32 characters/);
  });

  it("does not echo the rejected secret in the error", () => {
    const rejected = "too-short-secret-value";

    try {
      createAuth(bindings({ BETTER_AUTH_SECRET: rejected }), TEST_REQUEST_URL);
      throw new Error("Expected createAuth to throw.");
    } catch (error) {
      expect(error).toBeInstanceOf(AuthConfigError);
      expect((error as Error).message).not.toContain(rejected);
    }
  });
});

describe("the personal company", () => {
  it("is created on sign-up with a deterministic slug and an owner membership", async () => {
    const user = await createUser("Ada Lovelace");
    const slug = personalCompanySlug(user.id);

    const organization = await organizationBySlug(slug);
    expect(organization).not.toBeNull();

    const membership = await db
      .prepare(
        "SELECT role FROM member WHERE organizationId = ? AND userId = ?",
      )
      .bind(organization?.id, user.id)
      .first<{ role: string }>();

    expect(membership?.role).toBe("owner");
    expect(
      await countRows("SELECT COUNT(*) AS count FROM organization WHERE slug = ?", slug),
    ).toBe(1);
    expect(
      await countRows(
        "SELECT COUNT(*) AS count FROM member WHERE organizationId = ?",
        organization?.id,
      ),
    ).toBe(1);
  });

  it("is returned unchanged on a second call instead of being created twice", async () => {
    const user = await createUser("Grace Hopper");
    const slug = personalCompanySlug(user.id);
    const organization = await organizationBySlug(slug);

    const resolved = await ensurePersonalOrganization(
      db,
      user,
      unexpectedCreate,
    );

    expect(resolved).toEqual({ id: organization?.id, slug });
    expect(
      await countRows("SELECT COUNT(*) AS count FROM organization WHERE slug = ?", slug),
    ).toBe(1);
  });

  it("re-reads and verifies a company created by a concurrent sign-in", async () => {
    const user = await createUserWithoutCompany("Race Winner");
    const slug = personalCompanySlug(user.id);

    let capturedInput: Parameters<CreateOrganizationFn>[0] | undefined;
    const racer: CreateOrganizationFn = async (input) => {
      capturedInput = input;
      await createCompanyWithMember({
        name: input.body.name,
        slug: input.body.slug,
        userId: input.body.userId,
        role: "owner",
      });
      throw new Error("ORGANIZATION_ALREADY_EXISTS");
    };

    const resolved = await ensurePersonalOrganization(db, user, racer);

    expect(capturedInput).toEqual({
      body: {
        name: "Race Winner's company",
        slug,
        userId: user.id,
      },
    });
    expect(resolved.slug).toBe(slug);
    expect(
      await countRows("SELECT COUNT(*) AS count FROM organization WHERE slug = ?", slug),
    ).toBe(1);
    expect(
      await countRows(
        "SELECT COUNT(*) AS count FROM member WHERE organizationId = ? AND userId = ?",
        resolved.id,
        user.id,
      ),
    ).toBe(1);
  });

  it("never accepts a company with the same slug that belongs to someone else", async () => {
    const victim = await createUserWithoutCompany("Victim");
    const squatter = await createUserWithoutCompany("Squatter");
    const slug = personalCompanySlug(victim.id);

    await createCompanyWithMember({
      name: "Squatter's company",
      slug,
      userId: squatter.id,
      role: "owner",
    });

    await expect(
      ensurePersonalOrganization(db, victim, unexpectedCreate),
    ).rejects.toBeInstanceOf(AuthStateError);

    expect(
      await countRows(
        "SELECT COUNT(*) AS count FROM member WHERE organizationId = " +
          "(SELECT id FROM organization WHERE slug = ?) AND userId = ?",
        slug,
        victim.id,
      ),
    ).toBe(0);
  });
});

describe("the active company", () => {
  it("is verified and set when a session is created", async () => {
    const user = await createUser("Session User");
    const organization = await organizationBySlug(personalCompanySlug(user.id));

    // The session created during sign-up runs before the user hook has created
    // the personal company, so it has no active company yet.
    const signUpSession = await db
      .prepare(
        "SELECT activeOrganizationId FROM session WHERE userId = ? LIMIT 1",
      )
      .bind(user.id)
      .first<{ activeOrganizationId: string | null }>();
    expect(signUpSession?.activeOrganizationId).toBeNull();

    // The next session sees the verified personal company and uses it.
    await auth.api.signInEmail({
      body: { email: user.email, password: TEST_PASSWORD },
    });

    const signInSession = await db
      .prepare(
        "SELECT activeOrganizationId FROM session WHERE userId = ? " +
          "ORDER BY createdAt DESC LIMIT 1",
      )
      .bind(user.id)
      .first<{ activeOrganizationId: string | null }>();

    expect(signInSession?.activeOrganizationId).toBe(organization?.id);
  });

  it("keeps an existing active company only while the membership exists", async () => {
    const user = await createUser("Existing Company");
    const personal = await organizationBySlug(personalCompanySlug(user.id));
    const otherCompanyId = await createCompanyWithMember({
      name: "Karachi Foods",
      slug: `karachi-foods-${crypto.randomUUID()}`,
      userId: user.id,
    });

    await expect(
      resolveSessionActiveOrganization(db, {
        userId: user.id,
        activeOrganizationId: otherCompanyId,
      }),
    ).resolves.toEqual({ activeOrganizationId: otherCompanyId });

    await expect(
      resolveSessionActiveOrganization(db, {
        userId: user.id,
        activeOrganizationId: "org_does_not_exist",
      }),
    ).resolves.toEqual({ activeOrganizationId: personal?.id });
  });

  it("falls back to a single verified membership when there is no personal company", async () => {
    const user = await createUserWithoutCompany("Solo Member");
    const companyId = await createCompanyWithMember({
      name: "Karachi Foods",
      slug: `karachi-foods-${crypto.randomUUID()}`,
      userId: user.id,
    });

    await expect(resolveActiveOrganizationId(db, user.id)).resolves.toBe(
      companyId,
    );
  });

  it("prefers the verified personal company when there are several memberships", async () => {
    const user = await createUser("Multi Member");
    const personal = await organizationBySlug(personalCompanySlug(user.id));
    await createCompanyWithMember({
      name: "Lahore Supplies",
      slug: `lahore-supplies-${crypto.randomUUID()}`,
      userId: user.id,
    });

    await expect(resolveActiveOrganizationId(db, user.id)).resolves.toBe(
      personal?.id,
    );
  });

  it("refuses to guess between several companies when none is personal", async () => {
    const user = await createUserWithoutCompany("Undecided Member");
    await createCompanyWithMember({
      name: "First Company",
      slug: `first-${crypto.randomUUID()}`,
      userId: user.id,
    });
    await createCompanyWithMember({
      name: "Second Company",
      slug: `second-${crypto.randomUUID()}`,
      userId: user.id,
    });

    await expect(resolveActiveOrganizationId(db, user.id)).rejects.toThrow(
      /Refusing to choose an active company/,
    );
  });
});

describe("access token claims", () => {
  it("emit exactly one namespaced company claim, with no role", async () => {
    const user = await createUser("Claims User");
    const organization = await organizationBySlug(personalCompanySlug(user.id));

    const claims = await buildAccessTokenClaims(db, user, undefined);

    expect(claims).toEqual({ [ORG_ID_CLAIM]: organization?.id });
    expect(Object.keys(claims)).toHaveLength(1);
    expect(claims).not.toHaveProperty("role");
  });

  it("verify the referenced company instead of trusting it", async () => {
    const member = await createUser("Referenced Member");
    const outsider = await createUser("Referenced Outsider");
    const outsiderCompany = await organizationBySlug(
      personalCompanySlug(outsider.id),
    );

    await expect(
      buildAccessTokenClaims(db, member, outsiderCompany?.id),
    ).rejects.toThrow(/is not a member/);

    await expect(
      buildAccessTokenClaims(db, member, undefined),
    ).resolves.toEqual({
      [ORG_ID_CLAIM]: (await organizationBySlug(personalCompanySlug(member.id)))
        ?.id,
    });

    await expect(
      buildAccessTokenClaims(db, null, undefined),
    ).rejects.toThrow(/without a verified user/);
  });
});

describe("the CIMD transport", () => {
  it("fails closed without fetching the client-supplied URL", async () => {
    const response = await fetchClientMetadataResource();

    expect(response.status).toBe(503);

    const body = (await response.json()) as {
      error: string;
      error_description: string;
    };
    expect(body.error).toBe("temporarily_unavailable");
    expect(body.error_description).toMatch(/cannot fetch Client ID Metadata/);
  });
});
