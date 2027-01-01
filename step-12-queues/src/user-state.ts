/**
 * The `UserState` Durable Object: one per signed-in user.
 *
 * It holds the user's draft order (built over several tool calls) and the
 * write-call counter for the per-user rate limit. Every method is serialized
 * with a mutex, so a check-and-record inside one method (for example the rate
 * limit) is atomic: two simultaneous calls cannot both pass the same check.
 *
 * The object name is never built here. The server builds it from the verified
 * tenant (`tenantUserObjectName` in `tenancy.ts`): `org:<orgId>:user:<userId>`.
 */

import { DurableObject, env } from "cloudflare:workers";
import type { TenantContext } from "./identity";
import { tenantUserObjectName } from "./tenancy";

/** A draft stays editable for 24 hours, then the alarm clears it. */
export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;

/** The rate limit window: at most 20 write-tool calls per user per minute. */
export const RATE_WINDOW_MS = 60_000;
export const MAX_WRITE_CALLS_PER_MINUTE = 20;

/** One line of the draft. The product ID and the total quantity, like a
 *  create_order line. */
export type DraftLine = {
  productId: string;
  quantity: number;
};

/** The stored draft. `updatedAt` is set when the draft is written. */
export type Draft = {
  customerId: string | null;
  orderDate: string | null;
  lines: DraftLine[];
  updatedAt: number | null;
};

/** What `add_to_draft` accepts. `customerId` and `orderDate` are optional
 *  and only replace values the caller explicitly gave. */
export type DraftInput = {
  customerId?: string | null;
  orderDate?: string | null;
  lines: DraftLine[];
};

/** The persisted record: the current draft (null when none) and the write
 *  call timestamps still inside the rate limit window. */
type UserStateRecord = {
  draft: Draft | null;
  writeLog: number[];
};

/** The rate limit decision for one write-tool call. */
export type RateLimitDecision =
  | { allowed: true; count: number }
  | { allowed: false; retryAfterMs: number };

/** What the alarm handler should do with the current draft. */
export type AlarmDecision =
  | { kind: "nothing" } // no draft (or no updatedAt): nothing to do
  | { kind: "reschedule" } // draft exists and is still fresh: keep the alarm
  | { kind: "clear" }; // draft is older than the TTL: clear it

/**
 * Decides what the alarm should do for the current draft.
 *
 * Pure function: the alarm handler calls this so the logic can be tested
 * without running inside the Durable Object.
 */
export function alarmDecision(
  draft: Draft | null,
  now: number = Date.now(),
): AlarmDecision {
  if (draft === null || draft.updatedAt === null) return { kind: "nothing" };
  if (now - draft.updatedAt >= DRAFT_TTL_MS) return { kind: "clear" };
  return { kind: "reschedule" };
}

const STATE_KEY = "user-state";

export class UserState extends DurableObject {
  // Serializes every RPC method of this object, so the rate limit check and
  // the call that records it are one atomic step.
  #mutex: Promise<unknown> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
  }

  #runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    const run = this.#mutex.then(fn);
    this.#mutex = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  async #read(): Promise<UserStateRecord> {
    const value = await this.ctx.storage.get(STATE_KEY);
    if (value === undefined) {
      return { draft: null, writeLog: [] };
    }
    return value as UserStateRecord;
  }

  async #write(record: UserStateRecord): Promise<void> {
    await this.ctx.storage.put(STATE_KEY, record);
  }

  /**
   * Stores the draft the caller gave, replacing the lines and filling the
   * customer and order date only when the caller supplied them.
   */
  async add_to_draft(input: DraftInput): Promise<Draft> {
    return this.#runExclusive(async () => {
      const record = await this.#read();
      const draft: Draft = {
        customerId: input.customerId ?? record.draft?.customerId ?? null,
        orderDate: input.orderDate ?? record.draft?.orderDate ?? null,
        lines: input.lines,
        updatedAt: Date.now(),
      };
      record.draft = draft;
      await this.#write(record);
      await this.#scheduleDraftAlarm(draft);
      return draft;
    });
  }

  /** Returns the current draft, or null when there is none. */
  async view_draft(): Promise<Draft | null> {
    return this.#runExclusive(async () => (await this.#read()).draft);
  }

  /** Clears the draft, if there is one. */
  async clear_draft(): Promise<void> {
    return this.#runExclusive(async () => {
      const record = await this.#read();
      if (record.draft !== null) {
        record.draft = null;
        await this.#write(record);
        await this.#deleteDraftAlarm();
      }
    });
  }

  /**
   * Checks the per-user rate limit and records the call when allowed:
   * at most 20 write-tool calls per user per minute.
   */
  async check_write_limit(): Promise<RateLimitDecision> {
    return this.#runExclusive(async () => {
      const record = await this.#read();
      const now = Date.now();
      const cutoff = now - RATE_WINDOW_MS;
      record.writeLog = record.writeLog.filter((t) => t > cutoff);
      if (record.writeLog.length >= MAX_WRITE_CALLS_PER_MINUTE) {
        // The oldest call is the first one that leaves the window.
        const retryAfterMs = Math.max(
          1,
          record.writeLog[0] + RATE_WINDOW_MS - now,
        );
        return { allowed: false, retryAfterMs };
      }
      record.writeLog.push(now);
      await this.#write(record);
      return { allowed: true, count: record.writeLog.length };
    });
  }

  /**
   * The alarm handler: a draft left untouched for 24 hours is cleared.
   * If the draft was touched after the alarm was scheduled, the alarm is
   * rescheduled for the new deadline.
   */
  async alarm(): Promise<void> {
    return this.#runExclusive(async () => {
      const record = await this.#read();
      const decision = alarmDecision(record.draft);
      if (decision.kind === "clear") {
        record.draft = null;
        await this.#write(record);
        await this.#deleteDraftAlarm();
      } else if (decision.kind === "reschedule" && record.draft !== null) {
        // The alarm fired early because the draft changed later.
        await this.#scheduleDraftAlarm(record.draft);
      }
    });
  }

  // -------------------------------------------------------------------------
  // Private helpers
  // -------------------------------------------------------------------------

  async #scheduleDraftAlarm(draft: Draft): Promise<void> {
    if (draft.updatedAt === null) return;
    const wakeTime = draft.updatedAt + DRAFT_TTL_MS;
    const current = await this.ctx.storage.getAlarm();
    if (current === null || wakeTime > current) {
      await this.ctx.storage.setAlarm(wakeTime);
    }
  }

  async #deleteDraftAlarm(): Promise<void> {
    await this.ctx.storage.deleteAlarm();
  }
}

/**
 * The part of the UserState stub the tools call.
 *
 * The generated Env types do not yet link the `USER_STATE` binding to the
 * `UserState` class (that link needs the config's entrypoint module), so
 * this explicit view keeps the tool calls typed without a cast at every
 * call site.
 */
export type UserStateStub = {
  add_to_draft(input: DraftInput): Promise<Draft>;
  view_draft(): Promise<Draft | null>;
  clear_draft(): Promise<void>;
  check_write_limit(): Promise<RateLimitDecision>;
};

/**
 * The UserState stub for the signed-in user's object.
 *
 * The object name comes from the verified tenant (`tenantUserObjectName`),
 * never from tool input, so no tool can reach another user's object.
 */
export function userStateStub(
  tenant: Pick<TenantContext, "orgId" | "userId">,
): UserStateStub {
  return env.USER_STATE.getByName(
    tenantUserObjectName(tenant),
  ) as unknown as UserStateStub;
}
