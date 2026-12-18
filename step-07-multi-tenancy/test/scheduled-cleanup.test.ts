import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { beforeEach, describe, expect, it, vi } from "vitest";
import worker from "../src/index";
import { cleanupExpiredCsrfTokens } from "../src/csrf";
import { cancelExpiredInvitations } from "../src/invitations";
import { workerEnv } from "./support/harness";

/**
 * The scheduled handler's failure isolation.
 *
 * Both cleanup functions are mocked, but the handler that calls them is the
 * real one: each test controls one cleanup's outcome and observes the other.
 */

vi.mock("../src/csrf", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/csrf")>();
  return { ...actual, cleanupExpiredCsrfTokens: vi.fn() };
});

vi.mock("../src/invitations", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../src/invitations")>();
  return { ...actual, cancelExpiredInvitations: vi.fn() };
});

const csrfCleanup = vi.mocked(cleanupExpiredCsrfTokens);
const invitationCleanup = vi.mocked(cancelExpiredInvitations);

const testEnv = workerEnv();

async function runScheduled(): Promise<void> {
  const ctx = createExecutionContext();
  await worker.scheduled({} as ScheduledController, testEnv, ctx);
  await waitOnExecutionContext(ctx);
}

describe("the scheduled handler", () => {
  beforeEach(() => {
    csrfCleanup.mockReset();
    invitationCleanup.mockReset();
  });

  it("runs both cleanups when both succeed", async () => {
    csrfCleanup.mockResolvedValue(2);
    invitationCleanup.mockResolvedValue(1);

    await runScheduled();

    expect(csrfCleanup).toHaveBeenCalledTimes(1);
    expect(invitationCleanup).toHaveBeenCalledTimes(1);
  });

  it("still runs invitation cleanup when CSRF cleanup fails", async () => {
    csrfCleanup.mockRejectedValue(new Error("D1 down"));
    invitationCleanup.mockResolvedValue(0);

    await expect(runScheduled()).resolves.toBeUndefined();

    expect(invitationCleanup).toHaveBeenCalledTimes(1);
  });

  it("still runs CSRF cleanup when invitation cleanup fails", async () => {
    csrfCleanup.mockResolvedValue(0);
    invitationCleanup.mockRejectedValue(new Error("D1 down"));

    await expect(runScheduled()).resolves.toBeUndefined();

    expect(csrfCleanup).toHaveBeenCalledTimes(1);
  });

  it("handles both failures independently without throwing", async () => {
    csrfCleanup.mockRejectedValue(new Error("D1 down"));
    invitationCleanup.mockRejectedValue(new Error("D1 down"));

    await expect(runScheduled()).resolves.toBeUndefined();

    expect(csrfCleanup).toHaveBeenCalledTimes(1);
    expect(invitationCleanup).toHaveBeenCalledTimes(1);
  });
});
