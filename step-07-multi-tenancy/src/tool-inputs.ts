/**
 * Shared input checks for the production data tools.
 *
 * The schemas stay plain Zod objects so the MCP SDK can turn them into JSON
 * Schema. Checks that need a real calendar, or that compare two fields, run in
 * the tool functions and throw `ToolInputError`: the server returns that as a
 * recoverable tool error, distinct from a database failure.
 */

import { z } from "zod";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** A request the caller can fix, as opposed to a database failure. */
export class ToolInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolInputError";
  }
}

/** True for a real calendar date written as YYYY-MM-DD. */
export function isIsoDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** A date string; the calendar check is `isIsoDate`, run by the tool. */
export const isoDateSchema = z
  .string()
  .regex(DATE_PATTERN, "Use YYYY-MM-DD.");

/** Refuses an impossible date or a range that runs backwards. */
export function requireDateRange(from?: string, to?: string): void {
  for (const [name, value] of [
    ["from", from],
    ["to", to],
  ] as const) {
    if (value !== undefined && !isIsoDate(value)) {
      throw new ToolInputError(
        `${name} must be a real date in YYYY-MM-DD form.`,
      );
    }
  }

  if (from !== undefined && to !== undefined && from > to) {
    throw new ToolInputError("from must not be after to.");
  }
}

/** Trims a free-text filter and refuses one that is only whitespace. */
export function normalizeTextFilter(value: string | undefined): string | null {
  if (value === undefined) return null;

  const trimmed = value.trim();
  if (trimmed === "") {
    throw new ToolInputError("A filter cannot be blank.");
  }

  return trimmed;
}
