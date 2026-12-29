import { describe, expect, it } from "vitest";
import { EVAL_POLICIES } from "../evals/policies";
import { decideRetrieval, type DecisionCase } from "../src/combined-decision";
import {
  decideWithSupportGate,
  evaluateSupportGate,
} from "../src/combined-support-decision";

function candidate(
  companyId: "acme" | "northwind",
  documentId: string,
  line: number,
  similarity: number,
) {
  const document = EVAL_POLICIES[companyId].documents.find(
    (item) => item.documentId === documentId,
  );
  const content = document?.rules[line - 1];
  if (content === undefined) throw new Error("No fixture at that reference.");

  return { companyId, documentId, line, content, similarity, rank: 1 };
}

describe("the experimental support-gate decision", () => {
  it("rejects a sealed-receipt claim that the combined mode accepts", () => {
    const input = {
      companyId: "acme",
      question: "Is a receipt needed for a sealed return?",
      candidates: [candidate("acme", "returns", 2, 0.9)],
      threshold: 0.5,
    };

    expect(decideRetrieval({ ...input, mode: "combined" }).accepted).toBe(true);
    expect(decideWithSupportGate(input).accepted).toBe(false);
  });

  it("keeps direct support", () => {
    const decision = decideWithSupportGate({
      companyId: "acme",
      question: "What are the standard credit terms?",
      candidates: [candidate("acme", "credit", 1, 0.8)],
      threshold: 0.5,
    });

    expect(decision.accepted).toBe(true);
    expect(decision.citations).toEqual([{ documentId: "credit", line: 1 }]);
  });

  it("keeps a grounded negative answer", () => {
    const decision = decideWithSupportGate({
      companyId: "acme",
      question: "Can clearance stock be discounted?",
      candidates: [candidate("acme", "discounts", 4, 0.9)],
      threshold: 0.5,
    });

    expect(decision.accepted).toBe(true);
    expect(decision.answersNegative).toBe(true);
    expect(decision.citations).toEqual([{ documentId: "discounts", line: 4 }]);
  });

  it("uses the threshold boundary inclusively", () => {
    const atBoundary = decideWithSupportGate({
      companyId: "acme",
      question: "What are the standard credit terms?",
      candidates: [candidate("acme", "credit", 1, 0.5)],
      threshold: 0.5,
    });
    const below = decideWithSupportGate({
      companyId: "acme",
      question: "What are the standard credit terms?",
      candidates: [candidate("acme", "credit", 1, 0.4999)],
      threshold: 0.5,
    });

    expect(atBoundary.accepted).toBe(true);
    expect(below.accepted).toBe(false);
  });

  it("treats conflicting clearance evidence as a grounded negative", () => {
    const decision = decideWithSupportGate({
      companyId: "acme",
      question: "Can clearance stock be discounted?",
      candidates: [
        candidate("acme", "discounts", 2, 0.9),
        candidate("acme", "discounts", 4, 0.8),
      ],
      threshold: 0.5,
    });

    expect(decision.accepted).toBe(true);
    expect(decision.answersNegative).toBe(true);
    expect(decision.citations).toEqual([{ documentId: "discounts", line: 4 }]);
  });

  it("aggregates a corrected false support", () => {
    const cases: DecisionCase[] = [
      {
        id: "supported",
        companyId: "acme",
        split: "calibration",
        expected: "answerable",
        question: "What are the standard credit terms?",
        candidates: [candidate("acme", "credit", 1, 0.8)],
      },
      {
        id: "false-support",
        companyId: "acme",
        split: "calibration",
        expected: "abstain",
        question: "Is a receipt needed for a sealed return?",
        candidates: [candidate("acme", "returns", 2, 0.9)],
      },
    ];

    const result = evaluateSupportGate(cases, 0.5);
    expect(result.overall).toMatchObject({
      total: 2,
      accepted: 1,
      correct: 2,
      falseSupport: 0,
      falseAbstention: 0,
    });
    expect(result.bySplit.calibration?.correct).toBe(2);
  });
});
