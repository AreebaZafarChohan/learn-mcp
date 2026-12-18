import { describe, expect, it } from "vitest";
import authSource from "../../src/auth.ts?raw";
import identitySource from "../../src/identity.ts?raw";
import serverSource from "../../src/server.ts?raw";
import routerSource from "../../src/tenant-router.ts?raw";

/**
 * Primary-read regression guard.
 *
 * Membership, role and routing authorization reads are ordinary, non-session
 * D1 queries. Cloudflare documents that read replication is used only through
 * the D1 Sessions API: a non-session query executes on the primary database,
 * even when read replication is enabled. That documented behavior is what
 * keeps a removed member, a demoted admin or a changed tier from being hidden
 * by a stale replica.
 *
 * If one of these modules ever needs a session (for latency, say), the
 * authorization reads must be pinned with `withSession("first-primary")`, and
 * this guard must be changed in the same reviewed commit. Until then, any
 * `.withSession(` in these modules fails the test.
 *
 * The scan covers these four source modules only, never generated files or
 * node_modules. Other modules may use sessions freely: they do not decide
 * membership, role or tenant routing.
 */

const AUTHORIZATION_MODULES = [
  { name: "src/identity.ts", source: identitySource },
  { name: "src/auth.ts", source: authSource },
  { name: "src/server.ts", source: serverSource },
  { name: "src/tenant-router.ts", source: routerSource },
] as const;

describe("authorization-sensitive modules use no unpinned D1 session", () => {
  for (const module of AUTHORIZATION_MODULES) {
    it(`${module.name} has no .withSession( call`, () => {
      expect(module.source).not.toContain(".withSession(");
    });
  }

  it("scans real source text, so the guard cannot pass vacuously", () => {
    for (const module of AUTHORIZATION_MODULES) {
      expect(module.source.length).toBeGreaterThan(1000);
      expect(module.source).toContain("export");
    }
  });
});
