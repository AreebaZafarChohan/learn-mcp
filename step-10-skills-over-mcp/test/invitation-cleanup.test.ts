import {
  createExecutionContext,
  env,
  waitOnExecutionContext,
} from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import type { Auth } from "../src/auth";
import worker from "../src/index";
import {
  cancelExpiredInvitationForEmail,
  cancelExpiredInvitations,
  isUniqueViolation,
} from "../src/invitations";
import {
  TEST_PASSWORD,
  createTestAuth,
  createUser,
  signInOverHttp,
  workerEnv,
} from "./support/harness";

/**
 * Expired invitation housekeeping and uniqueness-conflict recognition.
 *
 * These run against the local test D1 only. They prove the application logic,
 * not any remote database.
 */

const testEnv = workerEnv();

let auth: Auth;
let inviter: { id: string; email: string; password: string };
let organizationId = "";
let otherOrganizationId = "";

beforeAll(async () => {
  auth = await createTestAuth();
  inviter = await createUser(auth, "Cleanup Inviter");

  const membership = await env.AUTH_DB.prepare(
    "SELECT organizationId FROM member WHERE userId = ? LIMIT 1",
  )
    .bind(inviter.id)
    .first<{ organizationId: string }>();
  if (membership === null) throw new Error("The inviter has no company.");
  organizationId = membership.organizationId;

  const other = await createUser(auth, "Cleanup Other");
  const otherMembership = await env.AUTH_DB.prepare(
    "SELECT organizationId FROM member WHERE userId = ? LIMIT 1",
  )
    .bind(other.id)
    .first<{ organizationId: string }>();
  if (otherMembership === null) throw new Error("The other user has no company.");
  otherOrganizationId = otherMembership.organizationId;
}, 120_000);

async function insertInvitation(options: {
  orgId?: string;
  email?: string;
  status?: string;
  expiresAt: Date;
}): Promise<string> {
  const id = crypto.randomUUID();
  const now = new Date();

  await env.AUTH_DB.prepare(
    "INSERT INTO invitation " +
      "(id, organizationId, email, role, status, expiresAt, createdAt, inviterId) " +
      "VALUES (?, ?, ?, 'member', ?, ?, ?, ?)",
  )
    .bind(
      id,
      options.orgId ?? organizationId,
      options.email ?? "someone@example.com",
      options.status ?? "pending",
      options.expiresAt.toISOString(),
      now.toISOString(),
      inviter.id,
    )
    .run();

  return id;
}

async function statusOf(id: string): Promise<string | undefined> {
  const row = await env.AUTH_DB.prepare(
    "SELECT status FROM invitation WHERE id = ?",
  )
    .bind(id)
    .first<{ status: string }>();
  return row?.status;
}

describe("expired invitation cleanup", () => {
  it("cancels only expired pending invitations", async () => {
    const past = new Date(Date.now() - 60_000);
    const future = new Date(Date.now() + 3_600_000);

    const expired = await insertInvitation({
      email: "expired@example.com",
      expiresAt: past,
    });
    const valid = await insertInvitation({
      email: "valid@example.com",
      expiresAt: future,
    });
    const accepted = await insertInvitation({
      email: "accepted@example.com",
      status: "accepted",
      expiresAt: past,
    });
    const rejected = await insertInvitation({
      email: "rejected@example.com",
      status: "rejected",
      expiresAt: past,
    });
    const canceled = await insertInvitation({
      email: "canceled@example.com",
      status: "canceled",
      expiresAt: past,
    });

    expect(await cancelExpiredInvitations(env.AUTH_DB)).toBe(1);

    expect(await statusOf(expired)).toBe("canceled");
    expect(await statusOf(valid)).toBe("pending");
    expect(await statusOf(accepted)).toBe("accepted");
    expect(await statusOf(rejected)).toBe("rejected");
    expect(await statusOf(canceled)).toBe("canceled");
  });

  it("is idempotent", async () => {
    expect(await cancelExpiredInvitations(env.AUTH_DB)).toBe(0);
    expect(await cancelExpiredInvitations(env.AUTH_DB)).toBe(0);
  });

  it("scopes the per-email cancellation to one company and email", async () => {
    const past = new Date(Date.now() - 60_000);

    const target = await insertInvitation({
      email: "scope@example.com",
      expiresAt: past,
    });
    const otherOrg = await insertInvitation({
      orgId: otherOrganizationId,
      email: "scope@example.com",
      expiresAt: past,
    });
    const otherEmail = await insertInvitation({
      email: "other@example.com",
      expiresAt: past,
    });

    expect(
      await cancelExpiredInvitationForEmail(
        env.AUTH_DB,
        organizationId,
        "SCOPE@example.com",
      ),
    ).toBe(1);

    expect(await statusOf(target)).toBe("canceled");
    expect(await statusOf(otherOrg)).toBe("pending");
    expect(await statusOf(otherEmail)).toBe("pending");
  });

  it("cancels expired rows from the scheduled handler", async () => {
    const expired = await insertInvitation({
      email: "scheduled@example.com",
      expiresAt: new Date(Date.now() - 60_000),
    });

    const ctx = createExecutionContext();
    await worker.scheduled({} as ScheduledController, testEnv, ctx);
    await waitOnExecutionContext(ctx);

    expect(await statusOf(expired)).toBe("canceled");
  });

  it("cancels an expired row before the built-in invite endpoint inserts", async () => {
    const email = "builtin@example.com";
    const expired = await insertInvitation({
      email,
      expiresAt: new Date(Date.now() - 60_000),
    });

    const session = await signInOverHttp(
      auth,
      inviter.email,
      TEST_PASSWORD,
      "203.0.113.80",
    );

    await auth.api.createInvitation({
      body: { email, role: "member", organizationId },
      headers: new Headers({ cookie: session }),
    });

    expect(await statusOf(expired)).toBe("canceled");

    const pending = await env.AUTH_DB.prepare(
      "SELECT count(*) AS total FROM invitation " +
        "WHERE organizationId = ? AND lower(email) = ? AND status = 'pending'",
    )
      .bind(organizationId, email)
      .first<{ total: number }>();
    expect(Number(pending?.total)).toBe(1);
  });
});

describe("uniqueness-conflict recognition", () => {
  it("recognizes a unique violation, including through a cause", () => {
    expect(
      isUniqueViolation(
        new Error(
          "D1_ERROR: UNIQUE constraint failed: invitation.organizationId, invitation.email",
        ),
      ),
    ).toBe(true);

    const wrapped = new Error("adapter failed", {
      cause: new Error(
        "UNIQUE constraint failed: member.organizationId, member.userId",
      ),
    });
    expect(isUniqueViolation(wrapped)).toBe(true);
  });

  it("does not treat other errors as conflicts", () => {
    expect(isUniqueViolation(new Error("D1_ERROR: no such table"))).toBe(false);
    expect(isUniqueViolation("UNIQUE constraint failed")).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
  });
});
