import { describe, expect, it } from "vitest";
import { EVAL_POLICIES, type EvalCompanyId } from "../evals/policies";
import {
  assessEvidence,
  isYesNoPolicyQuestion,
  normalizePolicyQuestion,
  parseTemporalCondition,
  type EvidenceCandidate,
} from "../src/evidence-validation";

/**
 * Deterministic tests for the experimental validator. No Workers AI and no
 * database: the candidates are the sample policy lines themselves.
 */

function candidate(
  companyId: EvalCompanyId,
  documentId: string,
  line: number,
  similarity = 0.99,
): EvidenceCandidate {
  const document = EVAL_POLICIES[companyId].documents.find(
    (item) => item.documentId === documentId,
  );
  if (document === undefined || document.rules[line - 1] === undefined) {
    throw new Error(`No fixture at ${companyId}/${documentId}:${line}`);
  }

  return {
    companyId,
    documentId,
    line,
    content: document.rules[line - 1]!,
    similarity,
  };
}

describe("evidence sufficiency", () => {
  it("supports a directly stated policy", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "What are the standard credit terms?",
      candidates: [candidate("acme", "credit", 1)],
    });

    expect(result.outcome).toBe("supported");
    expect(result.supporting).toEqual([{ documentId: "credit", line: 1 }]);
  });

  it("reports related but unsupported evidence as insufficient", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "Do wholesale orders get a special discount?",
      candidates: [candidate("acme", "discounts", 1)],
    });

    expect(result.outcome).toBe("insufficient");
    expect(result.related).toEqual([{ documentId: "discounts", line: 1 }]);
  });

  it("reports an explicitly contradicted claim", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "Do clearance items get a discount?",
      candidates: [candidate("acme", "discounts", 4)],
    });

    expect(result.outcome).toBe("contradicted");
    expect(result.conflicting).toEqual([{ documentId: "discounts", line: 4 }]);
  });

  it("reports no relevant passage as not covered", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "What are the standard credit terms?",
      candidates: [],
    });

    expect(result.outcome).toBe("not_covered");
    expect(result.supporting).toEqual([]);
  });

  it("distinguishes a credit check from guaranteed approval", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "Does a credit check guarantee approval?",
      candidates: [candidate("acme", "credit", 2)],
    });

    expect(result.outcome).toBe("insufficient");
    expect(result.reason).toMatch(/guarantees approval/);
  });

  it("distinguishes an opened return with a receipt from one without", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "Can an opened item be returned without a receipt?",
      candidates: [candidate("acme", "returns", 1)],
    });

    expect(result.outcome).toBe("insufficient");
    expect(result.reason).toMatch(/no-receipt/);
  });

  it("does not treat a late fee as waivable", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "Can the late fee be waived?",
      candidates: [candidate("acme", "credit", 3)],
    });

    expect(result.outcome).toBe("insufficient");
    expect(result.reason).toMatch(/waived/);
  });

  it("does not treat ordinary credit policy as cryptocurrency support", () => {
    const result = assessEvidence({
      companyId: "northwind",
      question: "Can I pay with cryptocurrency?",
      candidates: [
        candidate("northwind", "credit", 2),
        candidate("northwind", "credit", 3),
      ],
    });

    expect(result.outcome).toBe("insufficient");
    expect(result.outcome).not.toBe("supported");
    expect(result.related.length).toBeGreaterThan(0);
  });

  it("does not treat sales policy as industrial installation support", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "Do you install industrial ovens?",
      candidates: [candidate("acme", "credit", 2)],
    });

    expect(result.outcome).toBe("not_covered");
    expect(result.outcome).not.toBe("supported");
  });

  it("returns insufficient when the question matches two policy concepts", () => {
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

  it("preserves exact document and line references", () => {
    const result = assessEvidence({
      companyId: "northwind",
      question: "How long is the return window for a sealed item?",
      candidates: [candidate("northwind", "returns", 2)],
    });

    expect(result.outcome).toBe("supported");
    expect(result.supporting).toEqual([{ documentId: "returns", line: 2 }]);
  });

  it("never lets similarity alone produce support", () => {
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

  it("fails safely when candidate content is missing", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "What are the standard credit terms?",
      candidates: [
        { companyId: "acme", documentId: "credit", line: 1, content: "   " },
      ],
    });

    expect(result.outcome).toBe("insufficient");
    expect(result.reason).toMatch(/usable passage content/);
  });

  it("does not mutate the retrieval candidates", () => {
    const candidates = [
      candidate("acme", "credit", 1),
      candidate("acme", "credit", 2),
    ];
    const before = structuredClone(candidates);

    assessEvidence({
      companyId: "acme",
      question: "What are the standard credit terms?",
      candidates,
    });

    expect(candidates).toEqual(before);
  });

  it("keeps candidate references inside the requested company", () => {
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
});

describe("grounded negative answers", () => {
  it("marks a yes/no question answered negatively by its exact rule", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "Can we mark down end-of-line stock?",
      candidates: [candidate("acme", "discounts", 4)],
    });

    expect(result.outcome).toBe("contradicted");
    expect(result.answersNegative).toBe(true);
    expect(result.conflicting).toEqual([{ documentId: "discounts", line: 4 }]);
  });

  it("does not treat the same contradiction as an answer to a what question", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "What discount applies to clearance items?",
      candidates: [candidate("acme", "discounts", 4)],
    });

    expect(result.outcome).toBe("contradicted");
    expect(result.answersNegative).toBe(false);
  });

  it("classifies yes/no questions without treating what questions as yes/no", () => {
    expect(isYesNoPolicyQuestion("Can clearance items be discounted?")).toBe(true);
    expect(isYesNoPolicyQuestion("Are clearance goods included?")).toBe(true);
    expect(isYesNoPolicyQuestion("What discount applies?")).toBe(false);
    expect(isYesNoPolicyQuestion("How many days do I have?")).toBe(false);
  });
});

describe("the narrowed credit rule", () => {
  it("answers when a credit check is required", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "When is a credit check required?",
      candidates: [candidate("acme", "credit", 2)],
    });

    expect(result.outcome).toBe("supported");
    expect(result.supporting).toEqual([{ documentId: "credit", line: 2 }]);
  });

  it("refuses to treat a check as guaranteed approval", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "Does passing a credit check guarantee approval?",
      candidates: [candidate("acme", "credit", 2)],
    });

    expect(result.outcome).toBe("insufficient");
    expect(result.reason).toMatch(/guarantees approval/);
  });

  it("refuses the wording that asks whether approval is automatic", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "If an order passes a credit check, is approval automatic?",
      candidates: [candidate("acme", "credit", 2)],
    });

    expect(result.outcome).toBe("insufficient");
    expect(result.reason).toMatch(/guarantees approval/);
  });

  it("does not claim that approval depends only on the check", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "Does approval depend on other conditions?",
      candidates: [candidate("acme", "credit", 2)],
    });

    expect(result.outcome).not.toBe("supported");
  });
});

describe("temporal conditions", () => {
  it("accepts a report within the stated window", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "What happens if a broken item is reported within a week?",
      candidates: [candidate("acme", "returns", 3)],
    });

    expect(result.outcome).toBe("supported");
    expect(result.supporting).toEqual([{ documentId: "returns", line: 3 }]);
  });

  it("refuses a report after the window", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "Are damaged goods replaced after the seven-day report window?",
      candidates: [candidate("acme", "returns", 3)],
    });

    expect(result.outcome).toBe("insufficient");
  });

  it("refuses a question with no temporal information", () => {
    const result = assessEvidence({
      companyId: "acme",
      question: "Are damaged goods replaced?",
      candidates: [candidate("acme", "returns", 3)],
    });

    expect(result.outcome).toBe("insufficient");
  });

  it("reads a word-number window and a wider-than-policy window", () => {
    expect(parseTemporalCondition("reported within three days")).toEqual({
      kind: "within",
      days: 3,
    });
    expect(parseTemporalCondition("after the seven-day window")).toEqual({
      kind: "after",
      days: 7,
    });
    expect(parseTemporalCondition("is it covered?")).toEqual({ kind: "unknown" });

    const wider = assessEvidence({
      companyId: "northwind",
      question: "What happens when a damaged item is reported within a week?",
      candidates: [candidate("northwind", "returns", 3)],
    });
    expect(wider.outcome).toBe("insufficient");
  });
});

describe("bounded synonyms", () => {
  it("maps the evidenced phrases", () => {
    expect(normalizePolicyQuestion("Can I send back an item?")).toContain(
      "return",
    );
    expect(normalizePolicyQuestion("first-time buyer discount")).toContain(
      "new customer",
    );
    expect(normalizePolicyQuestion("first-time customer cap")).toContain(
      "new customer",
    );
    expect(normalizePolicyQuestion("What can we save?")).toContain("discount");
    expect(normalizePolicyQuestion("invoices due date")).toContain(
      "credit terms",
    );
    expect(normalizePolicyQuestion("normal terms")).toContain("credit terms");
    expect(normalizePolicyQuestion("standard terms")).toContain("credit terms");
    expect(
      normalizePolicyQuestion("pays after the due date"),
    ).toBe("late payment");
  });

  it("does not match substrings or near-matches", () => {
    expect(normalizePolicyQuestion("send backward")).toBe("send backward");
    expect(normalizePolicyQuestion("firsttime buyer")).toBe("firsttime buyer");
    expect(normalizePolicyQuestion("saving money")).toBe("saving money");
  });

  it("lets a mapped paraphrase reach its rule", () => {
    expect(
      assessEvidence({
        companyId: "acme",
        question: "How many days to send back an opened product with a receipt?",
        candidates: [candidate("acme", "returns", 1)],
      }).outcome,
    ).toBe("supported");

    expect(
      assessEvidence({
        companyId: "acme",
        question: "How many days before invoices are due under normal terms?",
        candidates: [candidate("acme", "credit", 1)],
      }).outcome,
    ).toBe("supported");

    expect(
      assessEvidence({
        companyId: "acme",
        question: "What charge applies when an account pays after the due date?",
        candidates: [candidate("acme", "credit", 3)],
      }).outcome,
    ).toBe("supported");
  });
});
