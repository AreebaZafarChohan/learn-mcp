import { describe, expect, it } from "vitest";
import {
  canonicalQuestionIdentity,
  candidateRecall,
  deduplicateMetricCases,
  questionLevelMetrics,
  summarizeEvaluation,
  thresholdMetrics,
  wilsonInterval,
  type IdentifiedMetricCase,
  type MetricCase,
} from "../src/retrieval-metrics";

const cases: MetricCase[] = [
  {
    expected: "answerable",
    documentId: "credit",
    line: 1,
    passages: [
      { documentId: "credit", line: 1, similarity: 0.9 },
      { documentId: "credit", line: 2, similarity: 0.5 },
    ],
  },
  {
    expected: "answerable",
    documentId: "returns",
    line: 1,
    passages: [{ documentId: "returns", line: 2, similarity: 0.8 }],
  },
  {
    expected: "answerable",
    documentId: "discounts",
    line: 4,
    passages: [{ documentId: "discounts", line: 3, similarity: 0.7 }],
  },
  {
    expected: "abstain",
    passages: [{ documentId: "credit", line: 2, similarity: 0.4 }],
  },
  {
    expected: "abstain",
    passages: [{ documentId: "credit", line: 2, similarity: 0.1 }],
  },
];

describe("candidate recall", () => {
  it("separates document, line and top-1 measures", () => {
    expect(candidateRecall(cases)).toEqual({
      answerable: 3,
      available: 3,
      documentTop1: 3,
      documentTop3: 3,
      lineTop1: 1,
      lineTop3: 1,
      missingExpected: 2,
    });
  });
});

describe("threshold decisions", () => {
  it("separates correct citations from wrong ones and abstentions", () => {
    const metrics = thresholdMetrics(cases, 0.3);

    expect(metrics.truePositives).toBe(1);
    expect(metrics.falsePositives).toBe(1);
    expect(metrics.trueNegatives).toBe(1);
    expect(metrics.wrongCitation).toBe(2);
    expect(metrics.missedAnswerable).toBe(2);
    expect(metrics.precision).toBeCloseTo(0.25);
    expect(metrics.recall).toBeCloseTo(1 / 3);
    expect(metrics.falseSupportRate).toBeCloseTo(0.5);
    expect(metrics.correctAbstentionRate).toBeCloseTo(0.5);
    expect(metrics.falseAbstentionRate).toBeCloseTo(2 / 3);
  });

  it("refuses an impossible threshold", () => {
    for (const threshold of [Number.NaN, Number.POSITIVE_INFINITY, -1.1, 1.1]) {
      expect(() => thresholdMetrics(cases, threshold)).toThrow();
      expect(() => questionLevelMetrics([], threshold)).toThrow();
      expect(() => summarizeEvaluation([], threshold)).toThrow();
    }

    expect(() => thresholdMetrics(cases, -1)).not.toThrow();
    expect(() => thresholdMetrics(cases, 1)).not.toThrow();
  });

  it("uses >= at the threshold boundary", () => {
    const boundary: MetricCase[] = [
      {
        expected: "answerable",
        documentId: "credit",
        line: 1,
        passages: [{ documentId: "credit", line: 1, similarity: 0.5 }],
      },
      {
        expected: "abstain",
        passages: [{ documentId: "credit", line: 2, similarity: 0.5 }],
      },
    ];

    const metrics = thresholdMetrics(boundary, 0.5);
    expect(metrics.truePositives).toBe(1);
    expect(metrics.falsePositives).toBe(1);
    expect(metrics.trueNegatives).toBe(0);
  });

  it("changes as the threshold rises", () => {
    const metrics = thresholdMetrics(cases, 0.9);

    expect(metrics.truePositives).toBe(1);
    expect(metrics.falsePositives).toBe(0);
    expect(metrics.trueNegatives).toBe(2);
    expect(metrics.wrongCitation).toBe(0);
    expect(metrics.precision).toBe(1);
    expect(metrics.recall).toBeCloseTo(1 / 3);
    expect(metrics.falseSupportRate).toBe(0);
    expect(metrics.correctAbstentionRate).toBe(1);
  });
});

describe("tenant deduplication", () => {
  const tenantCopies: IdentifiedMetricCase[] = [
    {
      questionId: "q1",
      tenantId: "tenant-a",
      expected: "answerable",
      documentId: "credit",
      line: 1,
      passages: [{ documentId: "credit", line: 1, similarity: 0.9 }],
    },
    {
      questionId: "q1",
      tenantId: "tenant-b",
      expected: "answerable",
      documentId: "credit",
      line: 1,
      passages: [{ documentId: "credit", line: 1, similarity: 0.2 }],
    },
    {
      questionId: "q2",
      tenantId: "tenant-a",
      expected: "abstain",
      passages: [{ documentId: "credit", line: 2, similarity: 0.5 }],
    },
    {
      questionId: "q2",
      tenantId: "tenant-b",
      expected: "abstain",
      passages: [{ documentId: "credit", line: 2, similarity: 0.1 }],
    },
  ];

  it("deduplicates tenant copies without using the tenant as identity", () => {
    const result = deduplicateMetricCases(tenantCopies);

    expect(result.rawRecordCount).toBe(4);
    expect(result.distinctQuestionCount).toBe(2);
    expect(result.nonConflictingQuestionCount).toBe(2);
    expect(result.duplicateRecordCount).toBe(2);
    expect(result.conflictingQuestionCount).toBe(0);
    expect(result.missingIdentityCount).toBe(0);
  });

  it("does not merge the same question ID across companies", () => {
    const result = deduplicateMetricCases([
      {
        questionId: "shared-id",
        companyId: "acme",
        expected: "abstain",
        passages: [],
      },
      {
        questionId: "shared-id",
        companyId: "northwind",
        expected: "abstain",
        passages: [],
      },
    ]);

    expect(result.distinctQuestionCount).toBe(2);
    expect(result.conflictingQuestionCount).toBe(0);
    expect(canonicalQuestionIdentity({ questionId: "shared-id", companyId: "acme" })).toBe(
      "acme::shared-id",
    );
    expect(canonicalQuestionIdentity({ questionId: "shared-id" })).toBe(
      "shared-id",
    );
    expect(canonicalQuestionIdentity({ questionId: "  " })).toBeNull();
  });

  it("quarantines conflicting labels and citations", () => {
    const conflicting: IdentifiedMetricCase[] = [
      {
        questionId: "q3",
        expected: "answerable",
        documentId: "credit",
        line: 1,
        passages: [],
      },
      {
        questionId: "q3",
        expected: "abstain",
        passages: [],
      },
      {
        questionId: "q4",
        expected: "answerable",
        documentId: "credit",
        line: 1,
        passages: [],
      },
      {
        questionId: "q4",
        expected: "answerable",
        documentId: "credit",
        line: 2,
        passages: [],
      },
    ];

    const result = deduplicateMetricCases(conflicting);
    expect(result.conflictingQuestionCount).toBe(2);
    expect(result.nonConflictingQuestionCount).toBe(0);
    expect(result.excludedRecordCount).toBe(4);
    expect(result.questions.every((question) => question.conflict)).toBe(true);
  });

  it("rejects records with no canonical question ID", () => {
    const result = deduplicateMetricCases([
      { expected: "abstain", passages: [] },
      { questionId: "   ", expected: "abstain", passages: [] },
      { questionId: "q1", expected: "abstain", passages: [] },
    ]);

    expect(result.missingIdentityCount).toBe(2);
    expect(result.distinctQuestionCount).toBe(1);
  });

  it("keeps fixture-level and question-level metrics distinct", () => {
    const fixture = thresholdMetrics(tenantCopies, 0.3);
    const independent = questionLevelMetrics(tenantCopies, 0.3);

    expect(fixture.answerable).toBe(2);
    expect(fixture.truePositives).toBe(1);
    expect(fixture.recall).toBe(0.5);

    expect(independent.supportedQuestions).toBe(1);
    expect(independent.supportedAnsweredInAny).toBe(1);
    expect(independent.supportedAnsweredInAll).toBe(0);
    expect(independent.recallAny).toBe(1);
    expect(independent.recallAll).toBe(0);

    expect(independent.unsupportedQuestions).toBe(1);
    expect(independent.unsupportedRejectedInAll).toBe(0);
    expect(independent.unsupportedAcceptedInAny).toBe(1);
    expect(independent.abstentionAll).toBe(0);
    expect(independent.falseSupportAny).toBe(1);
  });

  it("summarizes fixture and unique-question metrics together", () => {
    const summary = summarizeEvaluation(tenantCopies, 0.3);

    expect(summary.rawRecordCount).toBe(4);
    expect(summary.distinctQuestionCount).toBe(2);
    expect(summary.conflictingQuestionCount).toBe(0);
    expect(summary.missingIdentityCount).toBe(0);
    expect(summary.fixtureMetrics.recall).toBe(0.5);
    expect(summary.questionMetrics.recallAny).toBe(1);
    expect(summary.questionMetrics.recallAll).toBe(0);
    expect(summary.questionMetrics.abstentionAll).toBe(0);
    expect(summary.questionMetrics.falseSupportAny).toBe(1);
    expect(summary.candidateRecall.answerable).toBe(2);
    expect(summary.candidateRecall.lineTop3).toBe(2);
  });

  it("handles an empty dataset without dividing by zero", () => {
    const result = deduplicateMetricCases([]);
    expect(result.rawRecordCount).toBe(0);
    expect(result.distinctQuestionCount).toBe(0);

    const metrics = questionLevelMetrics([], 0.3);
    expect(metrics.supportedQuestions).toBe(0);
    expect(metrics.recallAny).toBeNull();
    expect(metrics.abstentionAll).toBeNull();
  });
});

describe("Wilson intervals", () => {
  it("widens as the sample shrinks", () => {
    const large = wilsonInterval(0, 300);
    const small = wilsonInterval(0, 60);

    expect(large).not.toBeNull();
    expect(small).not.toBeNull();
    expect(large!.low).toBe(0);
    expect(small!.low).toBe(0);
    expect(small!.high).toBeGreaterThan(large!.high);
    expect(large!.high).toBeLessThan(0.02);
    expect(small!.high).toBeGreaterThan(0.05);
  });

  it("returns null for an empty sample and refuses impossible counts", () => {
    expect(wilsonInterval(0, 0)).toBeNull();
    expect(() => wilsonInterval(2, 1)).toThrow();
  });
});
