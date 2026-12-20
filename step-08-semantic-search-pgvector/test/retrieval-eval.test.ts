import { describe, expect, it } from "vitest";
import questionsRaw from "../evals/retrieval.json?raw";
import { EVAL_POLICIES } from "../evals/policies";
import { deterministicTestEmbedder } from "../src/embeddings";
import {
  rankTopCandidates,
  renderRetrievalEvalReport,
  RetrievalEvalError,
  retrievalQuestionFileSchema,
  runRetrievalEval,
  scoreDiagnostics,
  validateQuestionSet,
  type RetrievalEvalDetail,
  type RetrievalEvalReport,
} from "../src/retrieval-eval";

/**
 * CI integration for the fixed question set: `npm test` fails when either
 * README number drops, using the deterministic embedder and no network.
 */

const questionFile = retrievalQuestionFileSchema.parse(
  JSON.parse(questionsRaw),
);

describe("the fixed retrieval question set", () => {
  it("has 12 questions, six per company, five answerable and one off-topic", () => {
    expect(questionFile.questions).toHaveLength(12);
    expect(() => validateQuestionSet(questionFile.questions)).not.toThrow();

    for (const companyId of ["acme", "northwind"] as const) {
      const own = questionFile.questions.filter(
        (item) => item.companyId === companyId,
      );
      expect(own).toHaveLength(6);
      expect(own.filter((item) => item.expected === "abstain")).toHaveLength(1);
    }
  });

  it("passes found-in-top-3 and abstention with the test embedder", async () => {
    const report = await runRetrievalEval({
      policies: EVAL_POLICIES,
      questionFile,
      embedder: deterministicTestEmbedder,
    });

    expect(report.foundInTop3.passed).toBeGreaterThanOrEqual(
      report.foundInTop3.minimum,
    );
    expect(report.abstention.passed).toBeGreaterThanOrEqual(
      report.abstention.minimum,
    );
    expect(report.crossCompanyLeaks).toBe(0);
    expect(report.passed).toBe(true);
  });

  it("refuses a set that lost a company's off-topic question", () => {
    const withoutAbstain = questionFile.questions.filter(
      (item) => !(item.companyId === "acme" && item.expected === "abstain"),
    );

    expect(() => validateQuestionSet(withoutAbstain)).toThrow(
      RetrievalEvalError,
    );
  });
});

const CANDIDATES = [
  {
    companyId: "acme" as const,
    documentId: "a",
    line: 1,
    content: "low",
    similarity: 0.2,
  },
  {
    companyId: "acme" as const,
    documentId: "b",
    line: 2,
    content: "high",
    similarity: 0.9,
  },
  {
    companyId: "acme" as const,
    documentId: "c",
    line: 3,
    content: "middle",
    similarity: 0.5,
  },
  {
    companyId: "acme" as const,
    documentId: "d",
    line: 4,
    content: "fourth",
    similarity: 0.1,
  },
];

describe("candidate diagnostics", () => {
  it("ranks three candidates and discards the fourth", () => {
    const ranked = rankTopCandidates(CANDIDATES);

    expect(ranked).toHaveLength(3);
    expect(
      ranked.map((item) => [item.rank, item.documentId, item.line, item.similarity]),
    ).toEqual([
      [1, "b", 2, 0.9],
      [2, "c", 3, 0.5],
      [3, "a", 1, 0.2],
    ]);
  });

  it("handles one and two candidates", () => {
    expect(rankTopCandidates(CANDIDATES.slice(0, 1))).toHaveLength(1);
    expect(rankTopCandidates(CANDIDATES.slice(0, 2))).toHaveLength(2);
  });

  it("computes the best-versus-second margin", () => {
    const scores = scoreDiagnostics(rankTopCandidates(CANDIDATES));

    expect(scores.bestSimilarity).toBe(0.9);
    expect(scores.secondBestSimilarity).toBe(0.5);
    expect(scores.thirdBestSimilarity).toBe(0.2);
    expect(scores.bestSecondMargin).toBeCloseTo(0.4);
  });

  it("reports a null margin for a single candidate", () => {
    const scores = scoreDiagnostics(rankTopCandidates(CANDIDATES.slice(0, 1)));
    expect(scores.bestSecondMargin).toBeNull();
    expect(scores.secondBestSimilarity).toBeNull();
    expect(scores.thirdBestSimilarity).toBeNull();
  });

  it("does not mutate the original passages", () => {
    const before = CANDIDATES.map((item) => ({ ...item }));
    const ranked = rankTopCandidates(CANDIDATES);

    expect(CANDIDATES).toEqual(before);
    expect(ranked).not.toBe(CANDIDATES);
    expect(ranked[0]).not.toBe(CANDIDATES[1]);
  });
});

describe("expected versus actual diagnostics", () => {
  it("reports the expected and top-ranked document and line", async () => {
    const report = await runRetrievalEval({
      policies: EVAL_POLICIES,
      questionFile,
      embedder: deterministicTestEmbedder,
    });
    const detail = report.details[0]!;

    expect(detail.expected).toEqual({ documentId: "discounts", line: 1 });
    expect(detail.actualTop?.documentId).toBe("discounts");
    expect(detail.actualTop?.line).toBe(1);
    expect(detail.expectedDocumentInTop3).toBe(true);
    expect(detail.expectedLineInTop3).toBe(true);
    expect(detail.citationPassed).toBe(true);
    expect(detail.falseNegative).toBe(false);
  });

  it("reports a correct off-topic abstention", async () => {
    const report = await runRetrievalEval({
      policies: EVAL_POLICIES,
      questionFile,
      embedder: deterministicTestEmbedder,
    });
    const offTopic = report.details.find(
      (detail) => detail.expected === "abstain",
    )!;

    expect(offTopic.abstained).toBe(true);
    expect(offTopic.falsePositive).toBe(false);
  });

  it("keeps the existing pass/fail criterion", async () => {
    const passing = await runRetrievalEval({
      policies: EVAL_POLICIES,
      questionFile,
      embedder: deterministicTestEmbedder,
    });
    expect(passing.passed).toBe(true);
    expect(passing.falsePositives).toBe(0);
    expect(passing.falseNegatives).toBe(0);

    const altered = structuredClone(questionFile);
    altered.questions[0]!.expected = { documentId: "credit", line: 99 };

    const failing = await runRetrievalEval({
      policies: EVAL_POLICIES,
      questionFile: altered,
      embedder: deterministicTestEmbedder,
    });

    expect(failing.passed).toBe(false);
    expect(failing.falseNegatives).toBe(1);
    expect(failing.foundInTop3.passed).toBe(
      failing.foundInTop3.minimum - 1,
    );
  });
});

describe("diagnostic rendering", () => {
  const baseDetail: RetrievalEvalDetail = {
    companyId: "acme",
    question: "A question",
    expected: "abstain",
    outcome: "abstained",
    bestSimilarity: null,
    secondBestSimilarity: null,
    thirdBestSimilarity: null,
    bestSecondMargin: null,
    candidates: [],
    actualTop: null,
    returned: [],
    abstained: true,
    falsePositive: false,
  };

  const baseReport: RetrievalEvalReport = {
    threshold: 0.3,
    totalQuestions: 1,
    foundInTop3: { passed: 0, total: 0, minimum: 0 },
    abstention: { passed: 1, total: 1, minimum: 1 },
    falsePositives: 0,
    falseNegatives: 0,
    crossCompanyLeaks: 0,
    passed: true,
    details: [baseDetail],
  };

  it("shows an off-topic false positive with its best candidate", () => {
    const rendered = renderRetrievalEvalReport({
      ...baseReport,
      passed: false,
      abstention: { passed: 0, total: 1, minimum: 1 },
      falsePositives: 1,
      details: [
        {
          ...baseDetail,
          outcome: "should_have_abstained",
          abstained: false,
          falsePositive: true,
          bestSimilarity: 0.571,
          candidates: [
            {
              rank: 1,
              companyId: "northwind",
              documentId: "credit",
              line: 2,
              content: "A candidate",
              similarity: 0.571,
            },
          ],
          actualTop: {
            documentId: "credit",
            line: 2,
            similarity: 0.571,
          },
          returned: [
            { companyId: "northwind", documentId: "credit", line: 2 },
          ],
        },
      ],
    });

    expect(rendered).toContain("false positive: yes");
    expect(rendered).toContain("credit:2 (0.571)");
    expect(rendered).toContain("margin n/a");
    expect(rendered).toContain("FAIL");
  });

  it("does not crash when candidate data is missing", () => {
    const rendered = renderRetrievalEvalReport({
      ...baseReport,
      details: [baseDetail],
    });

    expect(rendered).toContain("candidates: none");
    expect(rendered).toContain("best n/a");
    expect(rendered).toContain("PASS");
  });
});
