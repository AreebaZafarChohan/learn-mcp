import { describe, expect, it } from "vitest";
import { EVAL_POLICIES, type EvalCompanyId } from "../evals/policies";
import { assessEvidenceWithSupportGuard } from "../src/evidence-support-gate";
import type { EvidenceCandidate } from "../src/evidence-validation";

function candidate(
  companyId: EvalCompanyId,
  documentId: string,
  line: number,
): EvidenceCandidate {
  const document = EVAL_POLICIES[companyId].documents.find(
    (item) => item.documentId === documentId,
  );
  const content = document?.rules[line - 1];
  if (content === undefined) throw new Error("No fixture at that reference.");

  return {
    companyId,
    documentId,
    line,
    content,
    similarity: 0.9,
  };
}

describe("the experimental support guard", () => {
  it("downgrades a receipt question answered only by a sealed-item line", () => {
    const result = assessEvidenceWithSupportGuard({
      companyId: "acme",
      question: "Is a receipt needed for a sealed return?",
      candidates: [candidate("acme", "returns", 2)],
    });

    expect(result.outcome).toBe("insufficient");
    expect(result.reason).toMatch(/receipt/);
    expect(result.related).toContainEqual({ documentId: "returns", line: 2 });
  });

  it("keeps an opened-item answer when the line states the receipt", () => {
    const result = assessEvidenceWithSupportGuard({
      companyId: "acme",
      question: "How long do I have to return an opened item with a receipt?",
      candidates: [candidate("acme", "returns", 1)],
    });

    expect(result.outcome).toBe("supported");
  });

  it("downgrades an assumed stacking of separate discount rules", () => {
    const result = assessEvidenceWithSupportGuard({
      companyId: "acme",
      question:
        "Can a returning buyer stack the repeat markdown on the opening-order offer?",
      candidates: [candidate("acme", "discounts", 2)],
    });

    expect(result.outcome).toBe("insufficient");
    expect(result.reason).toMatch(/stacked/);
  });

  it("keeps a supported approval answer when the approval line is present", () => {
    const result = assessEvidenceWithSupportGuard({
      companyId: "acme",
      question: "Who approves a discount above the cap?",
      candidates: [candidate("acme", "discounts", 3)],
    });

    expect(result.outcome).toBe("supported");
    expect(result.supporting).toEqual([{ documentId: "discounts", line: 3 }]);
  });

  it("does not treat a discount line alone as approval evidence", () => {
    const result = assessEvidenceWithSupportGuard({
      companyId: "acme",
      question: "Who approves a discount above the cap?",
      candidates: [candidate("acme", "discounts", 1)],
    });

    expect(result.outcome).toBe("insufficient");
  });

  it("ignores a candidate from another company", () => {
    const result = assessEvidenceWithSupportGuard({
      companyId: "acme",
      question: "What are the standard credit terms?",
      candidates: [
        candidate("acme", "credit", 1),
        candidate("northwind", "credit", 2),
      ],
    });

    expect(result.outcome).toBe("supported");
    expect(result.supporting).toEqual([{ documentId: "credit", line: 1 }]);
  });

  it("keeps an explicit contradiction when related candidates conflict", () => {
    const result = assessEvidenceWithSupportGuard({
      companyId: "acme",
      question: "Can clearance stock be discounted?",
      candidates: [
        candidate("acme", "discounts", 2),
        candidate("acme", "discounts", 4),
      ],
    });

    expect(result.outcome).toBe("contradicted");
    expect(result.answersNegative).toBe(true);
    expect(result.conflicting).toEqual([{ documentId: "discounts", line: 4 }]);
    expect(result.supporting).toEqual([]);
  });

  it("does not change a directly supported rule", () => {
    const result = assessEvidenceWithSupportGuard({
      companyId: "acme",
      question: "What are the standard credit terms?",
      candidates: [candidate("acme", "credit", 1)],
    });

    expect(result.outcome).toBe("supported");
    expect(result.supporting).toEqual([{ documentId: "credit", line: 1 }]);
  });

  it("does not change a grounded negative", () => {
    const result = assessEvidenceWithSupportGuard({
      companyId: "acme",
      question: "Can clearance stock be discounted?",
      candidates: [candidate("acme", "discounts", 4)],
    });

    expect(result.outcome).toBe("contradicted");
    expect(result.answersNegative).toBe(true);
  });
});
