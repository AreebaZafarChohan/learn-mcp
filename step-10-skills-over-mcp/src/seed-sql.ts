/**
 * The product copy rules shared by `scripts/db-seed.ts` and its tests.
 *
 * Seeding copies the demo company into an empty company, so no target row can
 * be overwritten. The conflict clause is the belt-and-braces case: if a
 * product row somehow exists, an incoming NULL or empty description must not
 * erase the description already stored.
 */

/** The product columns copied from the demo company. */
export const PRODUCT_COPY_COLUMNS = [
  "product_id",
  "name",
  "category_id",
  "price",
  "description",
] as const;

/**
 * The product fingerprint, used to compare a target with the demo company.
 *
 * `coalesce` makes a NULL and an empty description compare equal, and both
 * differ from a real description, so a missing description is visible.
 */
export const PRODUCT_FINGERPRINT_COLUMNS =
  "product_id, name, category_id, price::text, coalesce(description, '')";

/** Keeps an existing description when the incoming one is NULL or empty. */
export const PRODUCT_DESCRIPTION_CONFLICT =
  " ON CONFLICT (org_id, product_id) DO UPDATE SET " +
  "description = COALESCE(NULLIF(EXCLUDED.description, ''), products.description)";

/**
 * Builds one parameterized insert for a fixed table and column list.
 *
 * The company is always `$1`; the row's other values are `$2` onward. The
 * table and columns are code constants, never request input.
 */
export function insertSqlFor(
  table: string,
  columns: readonly string[],
): string {
  const placeholders = columns.map((_, index) => `$${index + 2}`).join(", ");
  const conflict = table === "products" ? PRODUCT_DESCRIPTION_CONFLICT : "";

  return (
    `INSERT INTO ${table} (org_id, ${columns.join(", ")}) ` +
    `VALUES ($1, ${placeholders})${conflict}`
  );
}
