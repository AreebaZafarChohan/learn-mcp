import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import type { TenantContext } from "../src/identity";
import { tenantUserObjectName } from "../src/tenancy";
import {
  alarmDecision,
  DRAFT_TTL_MS,
  MAX_WRITE_CALLS_PER_MINUTE,
  type Draft,
} from "../src/user-state";

function tenantOf(
  orgId: string,
  userId: string,
): Pick<TenantContext, "orgId" | "userId"> {
  return { orgId, userId };
}

function stubFor(orgId: string, userId: string) {
  return env.USER_STATE.getByName(
    tenantUserObjectName(tenantOf(orgId, userId)),
  ) as unknown as {
    add_to_draft(input: {
      customerId?: string | null;
      orderDate?: string | null;
      lines: Array<{ productId: string; quantity: number }>;
    }): Promise<Draft>;
    view_draft(): Promise<Draft | null>;
    clear_draft(): Promise<void>;
    check_write_limit(): Promise<{
      allowed: boolean;
      count?: number;
      retryAfterMs?: number;
    }>;
  };
}

describe("UserState rate limit", () => {
  it("allows 20 write calls per minute and rejects the 21st with a retry-after", async () => {
    const stub = stubFor("org-rate-test", "user-rate");

    const results = await Promise.all(
      Array.from({ length: 21 }, () => stub.check_write_limit()),
    );

    const allowed = results.filter((r) => r.allowed);
    const refused = results.filter((r) => !r.allowed);

    expect(allowed).toHaveLength(MAX_WRITE_CALLS_PER_MINUTE);
    expect(refused).toHaveLength(1);
    expect(refused[0].retryAfterMs).toBeGreaterThan(0);
  });
});

describe("UserState draft alarm decision", () => {
  it("keeps a fresh draft when the alarm fires early", () => {
    const now = 1_000_000;
    const draft: Draft = {
      customerId: "C-1",
      orderDate: "2026-12-30",
      lines: [{ productId: "P-1", quantity: 1 }],
      updatedAt: now - 1000, // updated 1 second ago
    };

    expect(alarmDecision(draft, now)).toEqual({ kind: "reschedule" });
  });

  it("clears a draft once it is older than 24 hours", () => {
    const now = 1_000_000 + DRAFT_TTL_MS;
    const draft: Draft = {
      customerId: "C-1",
      orderDate: "2026-12-30",
      lines: [{ productId: "P-1", quantity: 1 }],
      updatedAt: 1_000_000, // exactly 24h ago
    };

    expect(alarmDecision(draft, now)).toEqual({ kind: "clear" });
  });

  it("does nothing when there is no draft", () => {
    expect(alarmDecision(null, Date.now())).toEqual({ kind: "nothing" });
  });
});
