/**
 * Company settings: one row per company in Neon, cached in Workers KV.
 *
 * The database row is the source of truth and is read and written only inside
 * a tenant-scoped transaction (`forTenant`), so row-level security decides
 * which company's row a query can see. KV (`TENANT_KV`) is a cache under a
 * company-prefixed key (`org:<orgId>:settings`); it is never an authorization
 * source, and a missing or broken cache simply falls back to the database.
 *
 * No function here accepts a company ID from a caller: the company is
 * `ctx.orgId`, the verified one.
 */

import { z } from "zod";
import type { TenantContext } from "./identity.ts";
import type { Queryable } from "./sales-db.ts";
import { tenantKey } from "./tenancy.ts";

/** How long a cached settings value may be served. Short: settings are small. */
export const SETTINGS_CACHE_TTL_SECONDS = 300;

/** ISO 4217 codes are three uppercase letters. */
const CURRENCY_PATTERN = /^[A-Z]{3}$/;

/** What an owner or admin sends to replace a company's settings. */
export const companySettingsInputSchema = z
  .object({
    currency: z
      .string()
      .regex(
        CURRENCY_PATTERN,
        "Currency must be a three-letter ISO 4217 code in uppercase, such as USD.",
      )
      .describe("The company's currency, as a three-letter ISO 4217 code."),
    fiscalYearStartMonth: z
      .number()
      .int("The fiscal year start must be a whole month.")
      .min(1, "The month must be 1 (January) to 12 (December).")
      .max(12, "The month must be 1 (January) to 12 (December).")
      .describe("The month the fiscal year starts, 1 (January) to 12."),
    salesThreshold: z
      .number()
      .finite("The threshold must be a finite number.")
      .nonnegative("The threshold cannot be negative.")
      .max(1_000_000_000_000, "The threshold is too large.")
      .describe("The sales amount, in the company currency, that matters to this company."),
  })
  .strict();

export type CompanySettingsInput = z.infer<typeof companySettingsInputSchema>;

/** A stored settings row. Money is a fixed-scale decimal string, as the tools return it. */
export const companySettingsSchema = z.object({
  currency: z.string(),
  fiscalYearStartMonth: z.number().int(),
  salesThreshold: z.string(),
  updatedAt: z.string().nullable(),
});

export type CompanySettings = z.infer<typeof companySettingsSchema>;

/** The cached copy carries the company it belongs to, as a second check. */
const cachedSettingsSchema = companySettingsSchema.extend({
  orgId: z.string(),
});

/**
 * Every read names the company as `$1`, even though RLS also enforces it:
 * the policy is the second guard, not the first.
 */
// PostgreSQL folds an unquoted alias to lowercase, so every camelCase alias
// is quoted; otherwise the result keys would be `fiscalyearstartmonth` and
// the mapper below would silently fall back to its defaults.
export const READ_SETTINGS_SQL =
  "SELECT currency, fiscal_year_start_month AS \"fiscalYearStartMonth\", " +
  "sales_threshold AS \"salesThreshold\", updated_at AS \"updatedAt\" " +
  "FROM public.company_settings WHERE org_id = $1 LIMIT 1";

/** The company is `$1`, and the row is replaced in place when it exists. */
export const UPSERT_SETTINGS_SQL =
  "INSERT INTO public.company_settings " +
  "(org_id, currency, fiscal_year_start_month, sales_threshold) " +
  "VALUES ($1, $2, $3, $4) " +
  "ON CONFLICT (org_id) DO UPDATE SET " +
  "currency = EXCLUDED.currency, " +
  "fiscal_year_start_month = EXCLUDED.fiscal_year_start_month, " +
  "sales_threshold = EXCLUDED.sales_threshold, " +
  "updated_at = now() " +
  "RETURNING currency, fiscal_year_start_month AS \"fiscalYearStartMonth\", " +
  "sales_threshold AS \"salesThreshold\", updated_at AS \"updatedAt\"";

/**
 * The driver returns `timestamptz` as a `Date`, but a fake or a different
 * driver may hand back a string, so each shape is handled: a Date (or a
 * parseable string) becomes an ISO string, an unparseable string is kept as
 * it is, and a missing value stays null.
 */
function toIsoTimestamp(value: unknown): string | null {
  if (value === null || value === undefined) return null;

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString();
  }

  if (typeof value === "string") {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? value : parsed.toISOString();
  }

  return String(value);
}

function toSettings(row: Record<string, unknown>): CompanySettings {
  return {
    currency: String(row.currency ?? ""),
    fiscalYearStartMonth: Number(row.fiscalYearStartMonth ?? 0),
    salesThreshold: String(row.salesThreshold ?? ""),
    updatedAt: toIsoTimestamp(row.updatedAt),
  };
}

/** Reads the company's settings inside a tenant-scoped transaction. */
export async function readCompanySettings(
  queryable: Queryable,
  orgId: string,
): Promise<CompanySettings | null> {
  const { rows } = await queryable.query(READ_SETTINGS_SQL, [orgId]);
  const row = rows[0];
  return row === undefined ? null : toSettings(row);
}

/** Replaces the company's settings inside a tenant-scoped write transaction. */
export async function writeCompanySettings(
  queryable: Queryable,
  orgId: string,
  input: CompanySettingsInput,
): Promise<CompanySettings> {
  const { rows } = await queryable.query(UPSERT_SETTINGS_SQL, [
    orgId,
    input.currency,
    input.fiscalYearStartMonth,
    input.salesThreshold,
  ]);

  const row = rows[0];
  if (row === undefined) {
    throw new Error("The settings write returned no row.");
  }

  return toSettings(row);
}

// ---------------------------------------------------------------------------
// The KV cache (never an authorization source)
// ---------------------------------------------------------------------------

/** The one key shape for cached settings: `org:<orgId>:settings`. */
export function settingsCacheKey(ctx: Pick<TenantContext, "orgId">): string {
  return tenantKey(ctx, "settings");
}

/** Reads the cache; a miss, a malformed value or a KV failure is just a miss. */
export async function readCachedSettings(
  kv: KVNamespace | undefined,
  ctx: Pick<TenantContext, "orgId">,
): Promise<CompanySettings | null> {
  if (kv === undefined) return null;

  try {
    const parsed = cachedSettingsSchema.safeParse(
      await kv.get(settingsCacheKey(ctx), "json"),
    );
    if (!parsed.success || parsed.data.orgId !== ctx.orgId) return null;

    const { orgId: _orgId, ...settings } = parsed.data;
    return settings;
  } catch {
    return null;
  }
}

/** Fills the cache. A failure is logged in the shape only and never fails the call. */
export async function cacheCompanySettings(
  kv: KVNamespace | undefined,
  ctx: Pick<TenantContext, "orgId">,
  settings: CompanySettings,
): Promise<void> {
  if (kv === undefined) return;

  try {
    await kv.put(
      settingsCacheKey(ctx),
      JSON.stringify({ ...settings, orgId: ctx.orgId }),
      { expirationTtl: SETTINGS_CACHE_TTL_SECONDS },
    );
  } catch {
    console.warn("Company settings cache could not be written");
  }
}

/** Clears the cache after a successful update. KV is only a cache. */
export async function clearCompanySettingsCache(
  kv: KVNamespace | undefined,
  ctx: Pick<TenantContext, "orgId">,
): Promise<void> {
  if (kv === undefined) return;

  try {
    await kv.delete(settingsCacheKey(ctx));
  } catch {
    console.warn("Company settings cache could not be cleared");
  }
}
