import { describe, expect, it } from "vitest";
import { EVAL_POLICIES } from "../evals/policies";
import {
  casesFromDbReport,
  decideRetrieval,
  evaluateCombinedDecisions,
  type DecisionCandidate,
} from "../src/combined-decision";
import type { DbEvalQuestionResult, DbEvalReport, DbEvalSummary } from "../src/db-retrieval-eval";

/**
 * Experimental combined-decision tests. No Workers AI and no database: the
 * candidates are the sample policy lines.
 */

function candidate(
  companyId: "acme" | "northwind",
  documentId: string,
  line: number,
  similarity: number,
): DecisionCandidate {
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
    similarity,
    rank: 1,
  };
}

describe("decision modes", () => {
  const supported = {
    companyId: "acme",
    question: "What are the standard credit terms?",
    candidates: [candidate("acme", "credit", 1, 0.8)],
    threshold: 0.5,
  };

  it("accepts a supported, similar passage in every mode", () => {
    for (const mode of ["similarity-only", "evidence-only", "combined"] as const) {
      expect(decideRetrieval({ ...supported, mode }).accepted).toBe(true);
    }
  });

  it("rejects an unsupported passage even at high similarity", () => {
    const input = {
      companyId: "acme",
      question: "Can I pay with cryptocurrency?",
      candidates: [candidate("acme", "credit", 2, 0.95)],
      threshold: 0.5,
    };

    expect(decideRetrieval({ ...input, mode: "similarity-only" }).accepted).toBe(
      true,
    );
    expect(decideRetrieval({ ...input, mode: "evidence-only" }).accepted).toBe(
      false,
    );
    expect(decideRetrieval({ ...input, mode: "combined" }).accepted).toBe(
      false,
    );
  });

  it("rejects a supported passage below the similarity threshold in combined mode", () => {
    const input = {
      companyId: "acme",
      question: "What are the standard credit terms?",
      candidates: [candidate("acme", "credit", 1, 0.2)],
      threshold: 0.5,
    };

    expect(decideRetrieval({ ...input, mode: "similarity-only" }).accepted).toBe(
      false,
    );
    expect(decideRetrieval({ ...input, mode: "evidence-only" }).accepted).toBe(
      true,
    );
    expect(decideRetrieval({ ...input, mode: "combined" }).accepted).toBe(
      false,
    );
  });

  it("accepts a grounded negative answer in combined mode", () => {
    const decision = decideRetrieval({
      mode: "combined",
      companyId: "acme",
      question: "Do clearance items get a discount?",
      candidates: [candidate("acme", "discounts", 4, 0.99)],
      threshold: 0.5,
    });

    expect(decision.evidenceOutcome).toBe("contradicted");
    expect(decision.answersNegative).toBe(true);
    expect(decision.accepted).toBe(true);
    expect(decision.citations).toEqual([{ documentId: "discounts", line: 4 }]);
  });

  it("still rejects a contradiction that does not answer a what question", () => {
    const decision = decideRetrieval({
      mode: "combined",
      companyId: "acme",
      question: "What discount applies to clearance items?",
      candidates: [candidate("acme", "discounts", 4, 0.99)],
      threshold: 0.5,
    });

    expect(decision.evidenceOutcome).toBe("contradicted");
    expect(decision.answersNegative).toBe(false);
    expect(decision.accepted).toBe(false);
  });

  it("preserves exact citations and does not mutate candidates", () => {
    const candidates = [candidate("acme", "credit", 1, 0.8)];
    const before = structuredClone(candidates);

    const decision = decideRetrieval({
      mode: "combined",
      companyId: "acme",
      question: "What are the standard credit terms?",
      candidates,
      threshold: 0.5,
    });

    expect(decision.citations).toEqual([{ documentId: "credit", line: 1 }]);
    expect(candidates).toEqual(before);
  });
});

function summary(): DbEvalSummary {
  return {
    total: 0,
    answerable: 0,
    abstain: 0,
    expectedMatches: 0,
    falseAbstentions: 0,
    citationMisses: 0,
    falsePositives: 0,
    unexpectedReferences: 0,
    crossTenantReferences: 0,
  };
}

function result(
  overrides: Partial<DbEvalQuestionResult>,
): DbEvalQuestionResult {
  return {
    targetId: "shared:acme",
    tier: "shared",
    orgId: "org-a",
    company: "acme",
    questionId: "q1",
    question: "What are the standard credit terms?",
    split: "calibration",
    category: "paraphrase",
    expected: { outcome: "answerable", documentId: "credit", line: 1 },
    abstained: false,
    passages: [
      { documentId: "credit", line: 1, similarity: 0.8, rank: 1 },
    ],
    bestSimilarity: 0.8,
    secondBestSimilarity: null,
    thirdBestSimilarity: null,
    bestSecondMargin: null,
    expectedMatch: true,
    falseAbstention: false,
    citationMiss: false,
    falsePositive: false,
    unexpectedReferences: [],
    crossTenantReferences: [],
    ...overrides,
  };
}

function report(results: DbEvalQuestionResult[]): DbEvalReport {
  return {
    version: 1,
    dataset: "expanded",
    threshold: 0.3,
    targets: [
      {
        targetId: "shared:acme",
        tier: "shared",
        orgId: "org-a",
        company: "acme",
        database: "neondb",
        results,
        summary: summary(),
        bySplit: {},
      },
    ],
    byTier: { shared: summary(), enterprise: summary() },
  };
}

describe("evaluating saved reports", () => {
  it("maps candidate references to fixture content and reports missing ones", () => {
    const { cases, issues } = casesFromDbReport(
      report([
        result({}),
        result({
          questionId: "q2",
          passages: [
            { documentId: "not-a-doc", line: 1, similarity: 0.4, rank: 1 },
          ],
          bestSimilarity: 0.4,
        }),
      ]),
      EVAL_POLICIES,
    );

    expect(cases).toHaveLength(2);
    expect(cases[0]?.candidates[0]?.content).toContain("Standard credit terms");
    expect(cases[1]?.candidates).toEqual([]);
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatch(/no fixture content/);
  });

  it("compares the three modes on calibration and held-out cases", () => {
    const { cases, issues } = casesFromDbReport(
      report([
        result({}),
        result({
          questionId: "q2",
          split: "held-out",
          category: "off-topic",
          question: "Can I pay with cryptocurrency?",
          expected: { outcome: "abstain" },
          passages: [
            { documentId: "credit", line: 2, similarity: 0.7, rank: 1 },
          ],
          bestSimilarity: 0.7,
          expectedMatch: false,
          falsePositive: true,
        }),
      ]),
      EVAL_POLICIES,
    );

    const evaluated = evaluateCombinedDecisions(cases, 0.5, issues);

    expect(evaluated.byMode["similarity-only"].overall).toMatchObject({
      total: 2,
      correct: 1,
      falseSupport: 1,
      falseAbstention: 0,
    });
    expect(evaluated.byMode["evidence-only"].overall).toMatchObject({
      total: 2,
      correct: 2,
      falseSupport: 0,
      falseAbstention: 0,
    });
    expect(evaluated.byMode.combined.overall).toMatchObject({
      total: 2,
      correct: 2,
      falseSupport: 0,
      falseAbstention: 0,
    });

    expect(evaluated.byMode.combined.bySplit.calibration?.total).toBe(1);
    expect(evaluated.byMode.combined.bySplit["held-out"]?.total).toBe(1);
    expect(evaluated.issues).toEqual(issues);
  });
});
