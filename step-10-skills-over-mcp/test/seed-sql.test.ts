import { describe, expect, it } from "vitest";
import {
  insertSqlFor,
  PRODUCT_COPY_COLUMNS,
  PRODUCT_DESCRIPTION_CONFLICT,
  PRODUCT_FINGERPRINT_COLUMNS,
} from "../src/seed-sql";

/**
 * Unit tests for the product copy rules. They prove the column list and the
 * conflict clause; a real copy still needs a disposable database.
 */

describe("seeding products", () => {
  it("copies the description with the existing product columns", () => {
    expect([...PRODUCT_COPY_COLUMNS]).toEqual([
      "product_id",
      "name",
      "category_id",
      "price",
      "description",
    ]);
  });

  it("fingerprints the description, so a missing one is visible", () => {
    expect(PRODUCT_FINGERPRINT_COLUMNS).toContain("coalesce(description, '')");
  });

  it("keeps an existing description when the incoming one is null or empty", () => {
    const sql = insertSqlFor("products", PRODUCT_COPY_COLUMNS);

    expect(sql).toContain("ON CONFLICT (org_id, product_id)");
    expect(sql).toContain(
      "COALESCE(NULLIF(EXCLUDED.description, ''), products.description)",
    );
    expect(sql).toBe(
      "INSERT INTO products (org_id, product_id, name, category_id, price, description) " +
        "VALUES ($1, $2, $3, $4, $5, $6)" +
        PRODUCT_DESCRIPTION_CONFLICT,
    );
  });

  it("adds no conflict clause to tables without a description", () => {
    const sql = insertSqlFor("orders", [
      "order_id",
      "order_date",
      "customer_id",
    ]);

    expect(sql).not.toContain("ON CONFLICT");
    expect(sql).toContain("VALUES ($1, $2, $3, $4)");
  });
});
