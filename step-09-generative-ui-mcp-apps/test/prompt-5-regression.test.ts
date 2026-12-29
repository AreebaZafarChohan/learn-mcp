import { describe, expect, it } from "vitest";
import { EVAL_POLICIES, type EvalCompanyId } from "../evals/policies";
import { assessEvidence, type EvidenceCandidate } from "../src/evidence-validation";
import { assessEvidenceWithSupportGuard } from "../src/evidence-support-gate";
import { deterministicEmbedding } from "../src/embeddings";
import { searchPolicyPassages, searchProductsByMeaning } from "../src/retrieval";
import type { Queryable, SqlRow } from "../src/sales-db";

function fakeQueryable(
  handler: (sql: string, params: unknown[]) => SqlRow[] = () => [],
): Queryable & { calls: { sql: string; params: unknown[] }[] } {
  const calls: { sql: string; params: unknown[] }[] = [];
  return {
    calls,
    async query(sql, params = []) {
      calls.push({ sql, params });
      return { rows: handler(sql, params) };
    },
  };
}

// Regression suite for Prompt 5 (Search That Cites or Abstains). These tests
// exercise both false-support (an unsupported claim must not be accepted) and
// false-abstention (a directly supported claim must be accepted) at the
// experimental evidence-gate layer and at the production retrieval layer.
// They intentionally do not import ground-truth labels as runtime inputs.

function candidate(
  companyId: EvalCompanyId,
  documentId: string,
  line: number,
  similarity = 0.9,
): EvidenceCandidate {
  const document = EVAL_POLICIES[companyId].documents.find(
    (item) => item.documentId === documentId,
  );
  const content = document?.rules[line - 1];
  if (content === undefined) throw new Error("No fixture at that reference.");
  return { companyId, documentId, line, content, similarity };
}

describe("Prompt 5 regression suite", () => {
  it("1. accepts a correct first-purchase discount (no false abstention)", () => {
    const result = assessEvidenceWithSupportGuard({
      companyId: "acme",
      question: "What discount applies to a new customer's first order?",
      candidates: [candidate("acme", "discounts", 1)],
    });
    expect(result.outcome).toBe("supported");
    expect(result.supporting).toEqual([{ documentId: "discounts", line: 1 }]);
  });

  it("2. accepts a correct sealed-item return window (no false abstention)", () => {
    const result = assessEvidenceWithSupportGuard({
      companyId: "acme",
      question: "How long do I have to return a sealed item?",
      candidates: [candidate("acme", "returns", 2)],
    });
    expect(result.outcome).toBe("supported");
    expect(result.supporting).toEqual([{ documentId: "returns", line: 2 }]);
  });

  it("3. rejects cryptocurrency payment as unsupported (no false support)", () => {
    const result = assessEvidenceWithSupportGuard({
      companyId: "northwind",
      question: "Can I pay with cryptocurrency?",
      candidates: [
        candidate("northwind", "credit", 2),
        candidate("northwind", "credit", 3),
      ],
    });
    expect(result.outcome).not.toBe("supported");
    expect(result.outcome).not.toBe("contradicted");
  });

  it("4. rejects a return without a receipt (no false support)", () => {
    const result = assessEvidenceWithSupportGuard({
      companyId: "acme",
      question: "Can an opened item be returned without a receipt?",
      candidates: [candidate("acme", "returns", 1)],
    });
    expect(result.outcome).toBe("insufficient");
    expect(result.reason).toMatch(/no-receipt/);
  });

  it("5. rejects assumed discount stacking (no false support)", () => {
    const result = assessEvidenceWithSupportGuard({
      companyId: "acme",
      question:
        "Can a returning buyer stack the repeat markdown on the opening-order offer?",
      candidates: [candidate("acme", "discounts", 2)],
    });
    expect(result.outcome).toBe("insufficient");
    expect(result.reason).toMatch(/stacked/);
  });

  it("6. rejects a late damaged-goods report (no false support)", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "Are damaged goods replaced after the seven-day report window?",
      candidates: [candidate("acme", "returns", 3)],
    });
    expect(result.outcome).toBe("insufficient");
  });

  it("7. excludes clearance items from discounts (grounded negative)", () => {
    const result = assessEvidenceWithSupportGuard({
      companyId: "acme",
      question: "Can clearance stock be discounted?",
      candidates: [candidate("acme", "discounts", 4)],
    });
    expect(result.outcome).toBe("contradicted");
    expect(result.answersNegative).toBe(true);
  });

  it("8. rejects a credit-check-guarantees-approval claim (no false support)", () => {
    const result = assessEvidenceWithSupportGuard({
      companyId: "acme",
      question: "Does a credit check guarantee approval?",
      candidates: [candidate("acme", "credit", 2)],
    });
    expect(result.outcome).toBe("insufficient");
    expect(result.reason).toMatch(/guarantees approval/);
  });

  it("9. does not support a high-similarity but irrelevant passage", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "What are the standard credit terms?",
      candidates: [
        {
          companyId: "acme",
          documentId: "unrelated",
          line: 1,
          content: "We sell office supplies.",
          similarity: 0.999,
        },
      ],
    });
    expect(result.outcome).not.toBe("supported");
  });

  it("10. is insufficient when passages carry different material conditions", () => {
    const result = assessEvidence({
      companyId: "acme",
      question:
        "Can a new customer also use the repeat discount on their first order?",
      candidates: [
        candidate("acme", "discounts", 1),
        candidate("acme", "discounts", 2),
      ],
    });
    expect(result.outcome).toBe("insufficient");
    expect(result.reason).toMatch(/ambiguous/);
  });

  it("11. detects contradictory evidence", () => {
    const result = assessEvidenceWithSupportGuard({
      companyId: "acme",
      question: "Can clearance stock be discounted?",
      candidates: [
        candidate("acme", "discounts", 2),
        candidate("acme", "discounts", 4),
      ],
    });
    expect(result.outcome).toBe("contradicted");
    expect(result.conflicting).toEqual([{ documentId: "discounts", line: 4 }]);
  });

  it("12. reports missing evidence as not covered", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "What are the standard credit terms?",
      candidates: [],
    });
    expect(result.outcome).toBe("not_covered");
    expect(result.supporting).toEqual([]);
  });

  it("13. drops malformed citation provenance at the retrieval boundary", async () => {
    const db = fakeQueryable(() => [
      { documentId: "discounts", line: 1, content: "Valid rule", similarity: 0.9 },
      { documentId: "", line: 1, content: "Empty document id", similarity: 0.9 },
      { documentId: "discounts", line: 0, content: "Zero line", similarity: 0.9 },
      { documentId: "discounts", line: 1.5, content: "Fractional line", similarity: 0.9 },
    ]);
    const result = await searchPolicyPassages(db, "org-under-test", deterministicEmbedding("q"), {
      threshold: 0.5,
    });
    // malformed provenance must never reach the returned passages
    expect(result.passages).toEqual([
      expect.objectContaining({ documentId: "discounts", line: 1 }),
    ]);
    expect(result.abstained).toBe(false);
  });

  it("14. keeps company references inside the requested tenant", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "What are the standard credit terms?",
      candidates: [
        candidate("acme", "credit", 1),
        candidate("northwind", "credit", 2),
      ],
    });
    expect(result.outcome).toBe("supported");
    expect(result.supporting).toEqual([{ documentId: "credit", line: 1 }]);
    expect(result.supporting).not.toContainEqual({
      documentId: "credit",
      line: 2,
    });
  });

  it("15. keeps policy and product search on separate paths", async () => {
    const db = fakeQueryable((sql) =>
      sql.includes("policy_passages")
        ? [{ documentId: "discounts", line: 1, content: "A rule", similarity: 0.8 }]
        : sql.includes("products")
          ? [{ productId: "P-001", name: "Cold box", description: "Keeps vaccines cold", similarity: 0.7 }]
          : [],
    );
    const policy = await searchPolicyPassages(db, "org-under-test", deterministicEmbedding("q"), {
      threshold: 0.5,
    });
    const product = await searchProductsByMeaning(db, "org-under-test", deterministicEmbedding("q"), {
      threshold: 0.5,
    });
    // Neither result leaks the other's shape: policy has passages, product has products.
    expect(Array.isArray(policy.passages)).toBe(true);
    expect(Array.isArray(product.products)).toBe(true);
    expect((policy as { products?: unknown }).products).toBeUndefined();
    expect((product as { passages?: unknown }).passages).toBeUndefined();
  });
});
