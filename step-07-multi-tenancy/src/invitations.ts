/**
 * Invitation housekeeping: expiring pending invitations and recognizing
 * uniqueness conflicts.
 *
 * An expired invitation is never deleted: its history stays readable. It is
 * moved to Better Auth's own `canceled` status, which its endpoints already
 * treat as unusable. This keeps every writer compatible with a future partial
 * unique index on pending invitations, which would otherwise count an
 * expired-but-pending row.
 */

/**
 * Marks every expired pending invitation canceled.
 *
 * `datetime()` parses the ISO strings Better Auth stores. A value it cannot
 * parse is treated as expired: a malformed row must not block a company's
 * invitations forever.
 */
export const CANCEL_EXPIRED_INVITATIONS_SQL =
  "UPDATE invitation SET status = 'canceled' " +
  "WHERE status = 'pending' " +
  "AND (datetime(expiresAt) IS NULL OR datetime(expiresAt) < datetime('now'))";

/**
 * The same rule for one company and one email.
 *
 * The organization hook runs it before Better Auth inserts a replacement, so
 * an expired row cannot coexist with a new one.
 */
export const CANCEL_EXPIRED_INVITATION_FOR_EMAIL_SQL =
  "UPDATE invitation SET status = 'canceled' " +
  "WHERE organizationId = ? AND lower(email) = ? AND status = 'pending' " +
  "AND (datetime(expiresAt) IS NULL OR datetime(expiresAt) < datetime('now'))";

/** Cancels every expired pending invitation; returns how many changed. */
export async function cancelExpiredInvitations(
  db: D1Database,
): Promise<number> {
  const result = await db.prepare(CANCEL_EXPIRED_INVITATIONS_SQL).run();
  return result.meta.changes ?? 0;
}

/** Cancels one company-and-email pair's expired pending invitation. */
export async function cancelExpiredInvitationForEmail(
  db: D1Database,
  organizationId: string,
  email: string,
): Promise<number> {
  if (typeof organizationId !== "string" || organizationId.trim() === "") {
    throw new Error("The company ID must be a non-empty string.");
  }

  const normalized = typeof email === "string" ? email.trim().toLowerCase() : "";
  if (normalized === "") {
    throw new Error("The email must be a non-empty string.");
  }

  const result = await db
    .prepare(CANCEL_EXPIRED_INVITATION_FOR_EMAIL_SQL)
    .bind(organizationId, normalized)
    .run();

  return result.meta.changes ?? 0;
}

/**
 * True when a write was refused by a unique constraint.
 *
 * It only chooses a friendlier message; the original error text is never
 * returned to a caller. The check walks a short `cause` chain because Better
 * Auth may wrap the driver error.
 */
export function isUniqueViolation(error: unknown): boolean {
  let current: unknown = error;

  for (let depth = 0; depth < 3 && current instanceof Error; depth += 1) {
    if (/UNIQUE constraint failed/i.test(current.message)) return true;
    current = (current as { cause?: unknown }).cause;
  }

  return false;
}
