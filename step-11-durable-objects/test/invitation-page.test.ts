import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import type { Auth } from "../src/auth";
import { CSRF_TOKEN_FIELD } from "../src/csrf";
import worker from "../src/index";
import { INVITATION_PATH } from "../src/routing";
import {
  TEST_ORIGIN,
  TEST_PASSWORD,
  cookieHeader,
  createTestAuth,
  createUser,
  signInOverHttp,
  workerEnv,
} from "./support/harness";

/**
 * The invitation acceptance page.
 *
 * It is a browser page with a Better Auth session, separate from the MCP
 * connector's OAuth flow. No email is sent by this server, so the tests
 * create the invitation row directly and prove that only a signed-in user
 * with the matching verified email can accept it, once.
 */

const testEnv = workerEnv();

let auth: Auth;
let owner: { id: string; email: string; password: string };
let invitee: { id: string; email: string; password: string };
let outsider: { id: string; email: string; password: string };
let ownerSession = "";
let inviteeSession = "";
let outsiderSession = "";
let orgId = "";

beforeAll(async () => {
  auth = await createTestAuth();
  owner = await createUser(auth, "Invitation Owner");
  invitee = await createUser(auth, "Invitation Invitee");
  outsider = await createUser(auth, "Invitation Outsider");

  // The page, like the plugin, requires a verified email.
  await env.AUTH_DB.prepare(
    "UPDATE user SET emailVerified = 1 WHERE id IN (?, ?, ?)",
  )
    .bind(owner.id, invitee.id, outsider.id)
    .run();

  ownerSession = await signInOverHttp(auth, owner.email, TEST_PASSWORD);
  inviteeSession = await signInOverHttp(auth, invitee.email, TEST_PASSWORD);
  outsiderSession = await signInOverHttp(auth, outsider.email, TEST_PASSWORD);

  const membership = await env.AUTH_DB.prepare(
    "SELECT organizationId FROM member WHERE userId = ? LIMIT 1",
  )
    .bind(owner.id)
    .first<{ organizationId: string }>();

  if (membership === null) throw new Error("The owner has no company.");
  orgId = membership.organizationId;
}, 120_000);

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  const ctx = createExecutionContext();
  const response = await worker.fetch(
    new Request(`${TEST_ORIGIN}${path}`, init) as Request<
      unknown,
      IncomingRequestCfProperties
    >,
    testEnv,
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return response;
}

function tokenOf(html: string): string {
  const match = new RegExp(`name="${CSRF_TOKEN_FIELD}" value="([^"]+)"`).exec(html);
  return match?.[1] ?? "";
}

/** Inserts an invitation the way the invite tool does: ISO dates, pending. */
async function insertInvitation(options: {
  email: string;
  role?: string;
  status?: string;
  expiresAt?: Date;
}): Promise<string> {
  const id = crypto.randomUUID();
  const now = new Date();
  const expiresAt = options.expiresAt ?? new Date(now.getTime() + 3_600_000);

  await env.AUTH_DB.prepare(
    "INSERT INTO invitation " +
      "(id, organizationId, email, role, status, expiresAt, createdAt, inviterId) " +
      "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  )
    .bind(
      id,
      orgId,
      options.email,
      options.role ?? "member",
      options.status ?? "pending",
      expiresAt.toISOString(),
      now.toISOString(),
      owner.id,
    )
    .run();

  return id;
}

async function postAcceptance(options: {
  invitationId: string;
  token: string;
  session: string;
  csrfCookie?: string;
}): Promise<Response> {
  const cookie =
    options.csrfCookie === undefined
      ? options.session
      : `${options.session}; ${options.csrfCookie}`;

  return call(INVITATION_PATH, {
    method: "POST",
    headers: {
      "content-type": "application/x-www-form-urlencoded",
      origin: TEST_ORIGIN,
      cookie,
    },
    body: new URLSearchParams({
      invitation_id: options.invitationId,
      [CSRF_TOKEN_FIELD]: options.token,
    }).toString(),
  });
}

describe("the invitation acceptance page", () => {
  it("asks a signed-out visitor to sign in, and shows no form", async () => {
    const invitationId = await insertInvitation({ email: owner.email });

    const response = await call(`${INVITATION_PATH}?id=${invitationId}`);

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("Sign in first");
    expect(html).not.toContain("<form");
  });

  it("shows the form to the signed-in person the invitation names", async () => {
    const invitationId = await insertInvitation({ email: owner.email });

    const response = await call(`${INVITATION_PATH}?id=${invitationId}`, {
      headers: { cookie: ownerSession },
    });

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain("Join");
    expect(tokenOf(html)).not.toBe("");
    expect(cookieHeader(response)).toContain("__Host-stockroom_csrf=");
  });

  it("refuses the page to a signed-in person with a different email", async () => {
    const invitationId = await insertInvitation({ email: owner.email });

    const response = await call(`${INVITATION_PATH}?id=${invitationId}`, {
      headers: { cookie: outsiderSession },
    });

    expect(response.status).toBe(400);
    const html = await response.text();
    expect(html).not.toContain("<form");
  });

  it("refuses an expired invitation", async () => {
    const invitationId = await insertInvitation({
      email: owner.email,
      expiresAt: new Date(Date.now() - 60_000),
    });

    const response = await call(`${INVITATION_PATH}?id=${invitationId}`, {
      headers: { cookie: ownerSession },
    });

    expect(response.status).toBe(400);
  });

  it("accepts once for the matching verified email, and refuses a replay", async () => {
    const invitationId = await insertInvitation({ email: invitee.email });

    const page = await call(`${INVITATION_PATH}?id=${invitationId}`, {
      headers: { cookie: inviteeSession },
    });
    const html = await page.text();
    const token = tokenOf(html);
    const csrfCookie = cookieHeader(page);

    const accepted = await postAcceptance({
      invitationId,
      token,
      session: inviteeSession,
      csrfCookie,
    });
    expect(accepted.status).toBe(200);
    expect(await accepted.text()).toContain("You joined");

    const member = await env.AUTH_DB.prepare(
      "SELECT role FROM member WHERE userId = ? AND organizationId = ? LIMIT 1",
    )
      .bind(invitee.id, orgId)
      .first<{ role: string }>();
    expect(member?.role).toBe("member");

    const invitation = await env.AUTH_DB.prepare(
      "SELECT status FROM invitation WHERE id = ?",
    )
      .bind(invitationId)
      .first<{ status: string }>();
    expect(invitation?.status).toBe("accepted");

    // The token was consumed, so the same form cannot be replayed.
    const replay = await postAcceptance({
      invitationId,
      token,
      session: inviteeSession,
      csrfCookie,
    });
    expect(replay.status).toBe(403);

    // The invitation is accepted, so the page no longer offers it.
    const afterAcceptance = await call(`${INVITATION_PATH}?id=${invitationId}`, {
      headers: { cookie: inviteeSession },
    });
    expect(afterAcceptance.status).toBe(400);
  });

  it("refuses a post with no CSRF token", async () => {
    const invitationId = await insertInvitation({ email: owner.email });

    const response = await postAcceptance({
      invitationId,
      token: "",
      session: ownerSession,
    });

    expect(response.status).toBe(403);
  });

  it("refuses an unverified email", async () => {
    const unverified = await createUser(auth, "Unverified User");
    await env.AUTH_DB.prepare("UPDATE user SET emailVerified = 0 WHERE id = ?")
      .bind(unverified.id)
      .run();
    const session = await signInOverHttp(
      auth,
      unverified.email,
      TEST_PASSWORD,
      "203.0.113.99",
    );
    const invitationId = await insertInvitation({ email: unverified.email });

    const response = await call(`${INVITATION_PATH}?id=${invitationId}`, {
      headers: { cookie: session },
    });

    expect(response.status).toBe(400);
  });

  it("refuses a post with no Origin", async () => {
    const invitationId = await insertInvitation({ email: invitee.email });

    const response = await call(INVITATION_PATH, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        cookie: inviteeSession,
      },
      body: new URLSearchParams({ invitation_id: invitationId }).toString(),
    });

    expect(response.status).toBe(403);
  });

  it("refuses a post from an invalid Origin", async () => {
    const invitationId = await insertInvitation({ email: invitee.email });

    const response = await call(INVITATION_PATH, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: "https://evil.example",
        cookie: inviteeSession,
      },
      body: new URLSearchParams({ invitation_id: invitationId }).toString(),
    });

    expect(response.status).toBe(403);
  });

  it("accepts Origin null only with a valid CSRF token", async () => {
    // A fresh company, because another test may already have accepted an
    // invitation for the shared invitee.
    const candidate = await createUser(auth, "Opaque Candidate");
    await env.AUTH_DB.prepare("UPDATE user SET emailVerified = 1 WHERE id = ?")
      .bind(candidate.id)
      .run();
    const session = await signInOverHttp(
      auth,
      candidate.email,
      TEST_PASSWORD,
      "203.0.113.93",
    );

    const invitationId = await insertInvitation({ email: candidate.email });
    const page = await call(`${INVITATION_PATH}?id=${invitationId}`, {
      headers: { cookie: session },
    });
    const token = tokenOf(await page.text());
    const csrfCookie = cookieHeader(page);

    const withoutToken = await call(INVITATION_PATH, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: "null",
        cookie: `${session}; ${csrfCookie}`,
      },
      body: new URLSearchParams({ invitation_id: invitationId }).toString(),
    });
    expect(withoutToken.status).toBe(403);

    const withToken = await call(INVITATION_PATH, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: "null",
        cookie: `${session}; ${csrfCookie}`,
      },
      body: new URLSearchParams({
        invitation_id: invitationId,
        [CSRF_TOKEN_FIELD]: token,
      }).toString(),
    });
    expect(withToken.status).toBe(200);
  });

  it("refuses a different signed-in user even with a valid CSRF pair", async () => {
    const invitationId = await insertInvitation({ email: invitee.email });
    const page = await call(`${INVITATION_PATH}?id=${invitationId}`, {
      headers: { cookie: inviteeSession },
    });
    const token = tokenOf(await page.text());
    const csrfCookie = cookieHeader(page);

    const response = await call(INVITATION_PATH, {
      method: "POST",
      headers: {
        "content-type": "application/x-www-form-urlencoded",
        origin: TEST_ORIGIN,
        cookie: `${outsiderSession}; ${csrfCookie}`,
      },
      body: new URLSearchParams({
        invitation_id: invitationId,
        [CSRF_TOKEN_FIELD]: token,
      }).toString(),
    });

    expect(response.status).toBe(400);

    const member = await env.AUTH_DB.prepare(
      "SELECT id FROM member WHERE userId = ? AND organizationId = ?",
    )
      .bind(outsider.id, orgId)
      .first();
    expect(member).toBeNull();
  });

  it("does not create membership on GET", async () => {
    const invitationId = await insertInvitation({ email: invitee.email });

    const count = () =>
      env.AUTH_DB.prepare(
        "SELECT COUNT(*) AS total FROM member WHERE userId = ? AND organizationId = ?",
      )
        .bind(invitee.id, orgId)
        .first<{ total: number }>();

    const before = Number((await count())?.total ?? 0);
    await call(`${INVITATION_PATH}?id=${invitationId}`, {
      headers: { cookie: inviteeSession },
    });
    const after = Number((await count())?.total ?? 0);

    expect(after).toBe(before);

    const invitation = await env.AUTH_DB.prepare(
      "SELECT status FROM invitation WHERE id = ?",
    )
      .bind(invitationId)
      .first<{ status: string }>();
    expect(invitation?.status).toBe("pending");
  });

  it("refuses acceptance by an existing member and keeps their role", async () => {
    const existing = await createUser(auth, "Existing Member");
    await auth.api.addMember({
      body: { userId: existing.id, organizationId: orgId, role: "admin" },
    });
    await env.AUTH_DB.prepare("UPDATE user SET emailVerified = 1 WHERE id = ?")
      .bind(existing.id)
      .run();
    const session = await signInOverHttp(
      auth,
      existing.email,
      TEST_PASSWORD,
      "203.0.113.92",
    );
    const invitationId = await insertInvitation({
      email: existing.email,
      role: "member",
    });

    const page = await call(`${INVITATION_PATH}?id=${invitationId}`, {
      headers: { cookie: session },
    });
    const token = tokenOf(await page.text());
    const csrfCookie = cookieHeader(page);

    const response = await postAcceptance({
      invitationId,
      token,
      session,
      csrfCookie,
    });

    expect(response.status).toBe(400);

    const member = await env.AUTH_DB.prepare(
      "SELECT role FROM member WHERE userId = ? AND organizationId = ?",
    )
      .bind(existing.id, orgId)
      .first<{ role: string }>();
    expect(member?.role).toBe("admin");

    const invitation = await env.AUTH_DB.prepare(
      "SELECT status FROM invitation WHERE id = ?",
    )
      .bind(invitationId)
      .first<{ status: string }>();
    expect(invitation?.status).toBe("pending");
  });

  it("refuses an invitation that would grant owner", async () => {
    const candidate = await createUser(auth, "Owner Candidate");
    await env.AUTH_DB.prepare("UPDATE user SET emailVerified = 1 WHERE id = ?")
      .bind(candidate.id)
      .run();
    const session = await signInOverHttp(
      auth,
      candidate.email,
      TEST_PASSWORD,
      "203.0.113.91",
    );
    const invitationId = await insertInvitation({
      email: candidate.email,
      role: "owner",
    });

    const response = await call(`${INVITATION_PATH}?id=${invitationId}`, {
      headers: { cookie: session },
    });

    expect(response.status).toBe(400);
  });

  it("the plugin hook also refuses an owner invitation", async () => {
    const candidate = await createUser(auth, "Hook Candidate");
    await env.AUTH_DB.prepare("UPDATE user SET emailVerified = 1 WHERE id = ?")
      .bind(candidate.id)
      .run();
    const session = await signInOverHttp(
      auth,
      candidate.email,
      TEST_PASSWORD,
      "203.0.113.90",
    );
    const invitationId = await insertInvitation({
      email: candidate.email,
      role: "owner",
    });

    const error = await auth.api
      .acceptInvitation({
        body: { invitationId },
        headers: new Headers({ cookie: session }),
      })
      .catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(Error);

    const invitation = await env.AUTH_DB.prepare(
      "SELECT status FROM invitation WHERE id = ?",
    )
      .bind(invitationId)
      .first<{ status: string }>();
    expect(invitation?.status).toBe("pending");

    const member = await env.AUTH_DB.prepare(
      "SELECT id FROM member WHERE userId = ? AND organizationId = ?",
    )
      .bind(candidate.id, orgId)
      .first();
    expect(member).toBeNull();
  });

  it("keeps the invited admin role on acceptance", async () => {
    const candidate = await createUser(auth, "Admin Invitee");
    await env.AUTH_DB.prepare("UPDATE user SET emailVerified = 1 WHERE id = ?")
      .bind(candidate.id)
      .run();
    const session = await signInOverHttp(
      auth,
      candidate.email,
      TEST_PASSWORD,
      "203.0.113.89",
    );
    const invitationId = await insertInvitation({
      email: candidate.email,
      role: "admin",
    });

    const page = await call(`${INVITATION_PATH}?id=${invitationId}`, {
      headers: { cookie: session },
    });
    const token = tokenOf(await page.text());
    const csrfCookie = cookieHeader(page);

    const accepted = await postAcceptance({
      invitationId,
      token,
      session,
      csrfCookie,
    });
    expect(accepted.status).toBe(200);

    const member = await env.AUTH_DB.prepare(
      "SELECT role FROM member WHERE userId = ? AND organizationId = ?",
    )
      .bind(candidate.id, orgId)
      .first<{ role: string }>();
    expect(member?.role).toBe("admin");
  });
});
