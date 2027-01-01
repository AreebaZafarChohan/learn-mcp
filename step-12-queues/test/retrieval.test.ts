import { describe, expect, it } from "vitest";
import { deterministicEmbedding, EMBEDDING_DIMENSIONS } from "../src/embeddings";
import {
  addPolicyDocumentInputSchema,
  DEFAULT_POLICY_SIMILARITY_THRESHOLD,
  DEFAULT_PRODUCT_SIMILARITY_THRESHOLD,
  DELETE_POLICY_PASSAGES_SQL,
  findProductsInputSchema,
  INSERT_POLICY_PASSAGE_SQL,
  POLICY_ABSTAIN_MESSAGE,
  renderPolicySearchText,
  replacePolicyDocument,
  searchPolicyPassages,
  searchProductsByMeaning,
  searchSalesPolicyInputSchema,
  SEARCH_POLICY_PASSAGES_SQL,
  SEARCH_PRODUCTS_SQL,
  selectPassages,
  splitPolicyDocument,
  UPDATE_PRODUCT_EMBEDDING_SQL,
  UPSERT_POLICY_DOCUMENT_SQL,
  vectorLiteral,
  writeProductEmbedding,
} from "../src/retrieval";
import type { Queryable, SqlRow } from "../src/sales-db";

/**
 * Unit tests for retrieval. A fake Queryable proves the tenant parameter, the
 * vector parameter and the shaping. It proves nothing about pgvector, SQL
 * execution or RLS; those need a real database.
 */

type Call = { sql: string; params: unknown[] };

function fakeQueryable(
  handler: (sql: string, params: unknown[]) => SqlRow[] = () => [],
): Queryable & { calls: Call[] } {
  const calls: Call[] = [];
  return {
    calls,
    async query(sql, params = []) {
      calls.push({ sql, params });
      return { rows: handler(sql, params) };
    },
  };
}

const ORG = "org-under-test";
const QUESTION_VECTOR = deterministicEmbedding("what is the discount policy");

describe("splitting a document into citable passages", () => {
  it("keeps the original line number and strips list markers", () => {
    const passages = splitPolicyDocument(
      "# Discounts\n\n1. First rule\n- Second rule",
    );

    expect(passages).toEqual([
      { line: 3, content: "First rule" },
      { line: 4, content: "Second rule" },
    ]);
  });

  it("refuses a document with no rules", () => {
    expect(() => splitPolicyDocument("\n# Only a heading\n")).toThrow();
  });

  it("refuses an oversized rule", () => {
    expect(() => splitPolicyDocument("x".repeat(4_001))).toThrow();
  });
});

describe("vector parameters", () => {
  it("writes exactly 1,024 numbers as a pgvector literal", () => {
    const literal = vectorLiteral(new Array(EMBEDDING_DIMENSIONS).fill(0.5));
    expect(literal.startsWith("[")).toBe(true);
    expect(literal.endsWith("]")).toBe(true);
    expect(literal.split(",")).toHaveLength(EMBEDDING_DIMENSIONS);
  });

  it("refuses a vector of the wrong size before it reaches SQL", () => {
    expect(() => vectorLiteral([1, 2, 3])).toThrow();
  });
});

describe("the abstention rule", () => {
  it("keeps the approved production similarity thresholds", () => {
    // The threshold sweeps are evaluation-only. Production stays at the
    // approved values until a pre-registered evaluation supports a change.
    expect(DEFAULT_POLICY_SIMILARITY_THRESHOLD).toBe(0.5);
    expect(DEFAULT_PRODUCT_SIMILARITY_THRESHOLD).toBe(0.45);
  });

  it("keeps only matches at or above the threshold, capped", () => {
    const selected = selectPassages(
      [
        { id: "low", similarity: 0.1 },
        { id: "high", similarity: 0.9 },
        { id: "middle", similarity: 0.5 },
      ],
      0.5,
      2,
    );

    expect(selected.abstained).toBe(false);
    expect(selected.passages.map((item) => item.id)).toEqual(["high", "middle"]);
  });

  it("abstains when nothing passes", () => {
    const selected = selectPassages([{ similarity: 0.2 }], 0.5, 3);
    expect(selected.abstained).toBe(true);
    expect(selected.passages).toEqual([]);
  });
});

describe("policy search", () => {
  it("scopes the query to the tenant and the vector parameters", async () => {
    const db = fakeQueryable((sql) =>
      sql === SEARCH_POLICY_PASSAGES_SQL
        ? [
            {
              documentId: "discounts",
              line: 1,
              content: "A rule",
              similarity: 0.8,
            },
            {
              documentId: "returns",
              line: 2,
              content: "Another rule",
              similarity: 0.2,
            },
          ]
        : [],
    );

    const result = await searchPolicyPassages(db, ORG, QUESTION_VECTOR, {
      threshold: 0.5,
    });

    expect(result.abstained).toBe(false);
    expect(result.passages.map((item) => `${item.documentId}:${item.line}`)).toEqual([
      "discounts:1",
    ]);
    expect(db.calls).toHaveLength(1);
    expect(db.calls[0]?.params[0]).toBe(ORG);
    expect(db.calls[0]?.params[2]).toBe(3);
    expect(String(db.calls[0]?.params[1])).toMatch(/^\[/);
    expect(SEARCH_POLICY_PASSAGES_SQL).toContain("org_id = $1");
    expect(SEARCH_POLICY_PASSAGES_SQL).not.toContain(ORG);
  });

  it("abstains below the threshold and says so", async () => {
    const db = fakeQueryable(() => [
      { documentId: "discounts", line: 1, content: "A rule", similarity: 0.2 },
    ]);

    const result = await searchPolicyPassages(db, ORG, QUESTION_VECTOR, {
      threshold: 0.9,
    });

    expect(result.abstained).toBe(true);
    expect(result.passages).toEqual([]);
    expect(result.message).toBe(POLICY_ABSTAIN_MESSAGE);
  });

  it("drops passages with malformed provenance and never renders their citations", async () => {
    const db = fakeQueryable(() => [
      { documentId: "discounts", line: 1, content: "Valid rule", similarity: 0.9 },
      { documentId: "", line: 1, content: "Empty document id", similarity: 0.9 },
      { documentId: "   ", line: 1, content: "Whitespace document id", similarity: 0.9 },
      { documentId: null, line: 1, content: "Null document id", similarity: 0.9 },
      { documentId: "discounts", line: null, content: "Null line", similarity: 0.9 },
      { documentId: "discounts", line: 0, content: "Zero line", similarity: 0.9 },
      { documentId: "discounts", line: -3, content: "Negative line", similarity: 0.9 },
      { documentId: "discounts", line: 1.5, content: "Fractional line", similarity: 0.9 },
      { documentId: "discounts", line: "not-a-number", content: "Invalid numeric line", similarity: 0.9 },
    ]);

    const result = await searchPolicyPassages(db, ORG, QUESTION_VECTOR, {
      threshold: 0.5,
    });

    expect(result.passages).toEqual([
      expect.objectContaining({ documentId: "discounts", line: 1, content: "Valid rule" }),
    ]);
    expect(result.abstained).toBe(false);

    const rendered = renderPolicySearchText(result);
    expect(rendered).toContain("[discounts line 1]");
    expect(rendered).not.toContain("[ line 0]");
    expect(rendered).not.toContain("Empty document id");
    expect(rendered).not.toContain("Whitespace document id");
  });

  it("abstains when every passage has malformed provenance", async () => {
    const db = fakeQueryable(() => [
      { documentId: "", line: 1, content: "Bad provenance", similarity: 0.9 },
      { documentId: "discounts", line: 0, content: "Bad line", similarity: 0.9 },
    ]);

    const result = await searchPolicyPassages(db, ORG, QUESTION_VECTOR, {
      threshold: 0.5,
    });

    expect(result.abstained).toBe(true);
    expect(result.passages).toEqual([]);
    expect(result.message).toBe(POLICY_ABSTAIN_MESSAGE);

    const rendered = renderPolicySearchText(result);
    expect(rendered).not.toMatch(/\[\s*line\s/i);
  });
});

describe("product search", () => {
  it("scopes the query to the tenant and returns descriptions", async () => {
    const db = fakeQueryable((sql) =>
      sql === SEARCH_PRODUCTS_SQL
        ? [
            {
              productId: "P-001",
              name: "Cold box",
              description: "Keeps vaccines cold",
              similarity: 0.7,
            },
          ]
        : [],
    );

    const result = await searchProductsByMeaning(
      db,
      ORG,
      deterministicEmbedding("something for vaccines"),
      { threshold: 0.5 },
    );

    expect(result.abstained).toBe(false);
    expect(result.products[0]?.productId).toBe("P-001");
    expect(db.calls[0]?.params[0]).toBe(ORG);
    expect(SEARCH_PRODUCTS_SQL).toContain("org_id = $1");
  });
});

describe("replacing a document", () => {
  it("keeps every statement inside the tenant and replaces its passages", async () => {
    const db = fakeQueryable((sql) =>
      sql === UPSERT_POLICY_DOCUMENT_SQL
        ? [{ documentId: "discounts", title: "Discount policy" }]
        : [],
    );

    const result = await replacePolicyDocument(
      db,
      ORG,
      {
        documentId: "discounts",
        title: "Discount policy",
        content: "1. A rule",
      },
      [
        {
          line: 1,
          content: "A rule",
          embedding: deterministicEmbedding("A rule"),
        },
      ],
    );

    expect(result).toMatchObject({
      documentId: "discounts",
      passageCount: 1,
      lines: [1],
    });

    expect(db.calls.every((call) => call.params[0] === ORG)).toBe(true);
    expect(
      db.calls.find((call) => call.sql === DELETE_POLICY_PASSAGES_SQL)?.params,
    ).toEqual([ORG, "discounts"]);
    expect(
      db.calls.find((call) => call.sql === INSERT_POLICY_PASSAGE_SQL)?.params[0],
    ).toBe(ORG);

    for (const call of db.calls) {
      expect(call.sql).not.toContain(ORG);
    }
  });

  it("writes a product vector only inside the tenant", async () => {
    const db = fakeQueryable();
    const vector = deterministicEmbedding("rice");

    await writeProductEmbedding(db, ORG, "P-001", vector);

    expect(db.calls[0]?.sql).toBe(UPDATE_PRODUCT_EMBEDDING_SQL);
    expect(db.calls[0]?.params[0]).toBe(ORG);
    expect(db.calls[0]?.params[1]).toBe("P-001");
    expect(UPDATE_PRODUCT_EMBEDDING_SQL).toContain("org_id = $1");
  });
});

describe("tool input schemas never accept identity", () => {
  it("refuses company and user fields on all three tools", () => {
    const cases = [
      {
        schema: searchSalesPolicyInputSchema,
        valid: { question: "what is the discount policy" },
      },
      { schema: findProductsInputSchema, valid: { query: "rice" } },
      {
        schema: addPolicyDocumentInputSchema,
        valid: {
          documentId: "discounts",
          title: "Discount policy",
          content: "1. One rule.",
        },
      },
    ];

    for (const { schema, valid } of cases) {
      expect(schema.safeParse(valid).success).toBe(true);

      for (const field of [
        "orgId",
        "userId",
        "companyId",
        "organizationId",
        "tenant",
        "role",
        "tier",
        "databaseBinding",
      ]) {
        expect(
          schema.safeParse({ ...valid, [field]: "injected" }).success,
          `${field} was accepted`,
        ).toBe(false);
      }
    }
  });
});
