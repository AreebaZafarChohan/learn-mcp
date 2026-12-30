import { describe, expect, it } from "vitest";
import type {
  DbEvalQuestionResult,
  DbEvalReport,
  DbEvalSummary,
} from "../src/db-retrieval-eval";
import {
  chooseCalibrationThreshold,
  OfflineAnalysisError,
  sweepThresholds,
} from "../src/offline-threshold";
import offlineSource from "../src/offline-threshold.ts?raw";

/**
 * Offline analysis tests. They read a saved-report fixture and never open a
 * connection or call a model.
 */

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

type ScoreInput = {
  questionId: string;
  split: "baseline" | "calibration" | "held-out";
  expected: DbEvalQuestionResult["expected"];
  passages: Array<{ documentId: string; line: number; similarity: number }>;
};

function result(input: ScoreInput): DbEvalQuestionResult {
  const passages = input.passages.map((passage, index) => ({
    ...passage,
    rank: index + 1,
  }));
  const bestSimilarity = passages[0]?.similarity ?? null;
  const secondBestSimilarity = passages[1]?.similarity ?? null;
  const thirdBestSimilarity = passages[2]?.similarity ?? null;

  return {
    targetId: "shared:acme",
    tier: "shared",
    orgId: "org-a",
    company: "acme",
    questionId: input.questionId,
    question: `Question ${input.questionId}`,
    split: input.split,
    expected: input.expected,
    abstained: passages.every((passage) => passage.similarity < 0.3),
    passages,
    bestSimilarity,
    secondBestSimilarity,
    thirdBestSimilarity,
    bestSecondMargin:
      bestSimilarity === null || secondBestSimilarity === null
        ? null
        : bestSimilarity - secondBestSimilarity,
    expectedMatch: false,
    falseAbstention: false,
    citationMiss: false,
    falsePositive: false,
    unexpectedReferences: [],
    crossTenantReferences: [],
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

const ANSWERABLE = (documentId = "credit", line = 1) =>
  ({ outcome: "answerable", documentId, line }) as const;
const ABSTAIN = { outcome: "abstain" } as const;

describe("saved report validation", () => {
  it("round-trips through JSON", () => {
    const saved = JSON.parse(
      JSON.stringify(
        report([
          result({
            questionId: "q1",
            split: "calibration",
            expected: ANSWERABLE(),
            passages: [{ documentId: "credit", line: 1, similarity: 0.8 }],
          }),
        ]),
      ),
    ) as unknown;

    const sweep = sweepThresholds(saved, [0.3, 0.8]);
    expect(sweep.thresholds).toEqual([0.3, 0.8]);
    expect(sweep.bySplit.calibration).toHaveLength(2);
    expect(sweep.bySplit.all).toHaveLength(2);
  });

  it("refuses a missing similarity instead of treating it as zero", () => {
    const broken = result({
      questionId: "q1",
      split: "calibration",
      expected: ANSWERABLE(),
      passages: [{ documentId: "credit", line: 1, similarity: 0.8 }],
    });
    (broken.passages[0] as { similarity?: number }).similarity = undefined;

    expect(() => sweepThresholds(report([broken]), [0.3])).toThrow(
      OfflineAnalysisError,
    );
  });

  it("refuses unordered candidates", () => {
    const broken = result({
      questionId: "q1",
      split: "calibration",
      expected: ANSWERABLE(),
      passages: [
        { documentId: "credit", line: 1, similarity: 0.5 },
        { documentId: "credit", line: 2, similarity: 0.8 },
      ],
    });

    expect(() => sweepThresholds(report([broken]), [0.3])).toThrow(
      /descending score order/,
    );
  });

  it("refuses a margin that disagrees with the passages", () => {
    const broken = result({
      questionId: "q1",
      split: "calibration",
      expected: ANSWERABLE(),
      passages: [
        { documentId: "credit", line: 1, similarity: 0.8 },
        { documentId: "credit", line: 2, similarity: 0.5 },
      ],
    });
    broken.bestSecondMargin = 0.1;

    expect(() => sweepThresholds(report([broken]), [0.3])).toThrow(
      /bestSecondMargin/,
    );
  });

  it("refuses an incomplete report", () => {
    expect(() =>
      sweepThresholds({ version: 1, dataset: "expanded" }, [0.3]),
    ).toThrow(OfflineAnalysisError);
  });
});

describe("threshold calculations", () => {
  const results = [
    result({
      questionId: "a1",
      split: "calibration",
      expected: ANSWERABLE(),
      passages: [{ documentId: "credit", line: 1, similarity: 0.8 }],
    }),
    result({
      questionId: "a2",
      split: "calibration",
      expected: ANSWERABLE(),
      passages: [{ documentId: "credit", line: 1, similarity: 0.2 }],
    }),
    result({
      questionId: "b1",
      split: "calibration",
      expected: ABSTAIN,
      passages: [{ documentId: "credit", line: 2, similarity: 0.4 }],
    }),
    result({
      questionId: "b2",
      split: "calibration",
      expected: ABSTAIN,
      passages: [{ documentId: "credit", line: 2, similarity: 0.1 }],
    }),
    result({
      questionId: "h1",
      split: "held-out",
      expected: ANSWERABLE(),
      passages: [{ documentId: "credit", line: 1, similarity: 0.9 }],
    }),
    result({
      questionId: "h2",
      split: "held-out",
      expected: ABSTAIN,
      passages: [{ documentId: "credit", line: 2, similarity: 0.2 }],
    }),
  ];

  it("computes recall, abstention and rates at one threshold", () => {
    const sweep = sweepThresholds(report(results), [0.3]);
    const metrics = sweep.bySplit.calibration![0]!;

    expect(metrics.answerable).toBe(2);
    expect(metrics.answerableExpected).toBe(1);
    expect(metrics.recall).toBe(0.5);
    expect(metrics.abstain).toBe(2);
    expect(metrics.correctAbstentions).toBe(1);
    expect(metrics.abstentionRate).toBe(0.5);
    expect(metrics.falsePositives).toBe(1);
    expect(metrics.falsePositiveRate).toBe(0.5);
    expect(metrics.falseAbstentions).toBe(1);
    expect(metrics.falseAbstentionRate).toBe(0.5);
  });

  it("keeps calibration and held-out metrics separate", () => {
    const sweep = sweepThresholds(report(results), [0.3]);
    const calibration = sweep.bySplit.calibration![0]!;
    const heldOut = sweep.bySplit["held-out"]![0]!;

    expect(calibration.questions).toBe(4);
    expect(heldOut.questions).toBe(2);
    expect(heldOut.recall).toBe(1);
    expect(heldOut.abstentionRate).toBe(1);
  });

  it("chooses from calibration only", () => {
    const sweep = sweepThresholds(report(results), [0.3, 0.5, 0.9]);
    const first = chooseCalibrationThreshold(sweep, (metrics) => metrics.recall);

    const mutated = structuredClone(sweep);
    for (const metrics of mutated.bySplit["held-out"] ?? []) {
      metrics.recall = 0;
      metrics.abstentionRate = 0;
    }
    const second = chooseCalibrationThreshold(mutated, (metrics) => metrics.recall);

    expect(first).toBe(second);
    expect(first).toBe(0.3);
  });

  it("refuses an invalid threshold", () => {
    expect(() => sweepThresholds(report(results), [Number.NaN])).toThrow();
  });

  it("refuses a sweep below the recorded execution threshold", () => {
    expect(() => sweepThresholds(report(results), [0.2])).toThrow(
      /below the recorded execution threshold/,
    );
  });

  it("can report full recall and partial abstention at the same threshold", () => {
    // Two answerable questions above 0.5, one abstention above it and one
    // below: recall is 1 while abstention is only 0.5. Full recall does not
    // mean the unsupported questions were separated.
    const mixed = [
      result({
        questionId: "a1",
        split: "calibration",
        expected: ANSWERABLE(),
        passages: [{ documentId: "credit", line: 1, similarity: 0.8 }],
      }),
      result({
        questionId: "a2",
        split: "calibration",
        expected: ANSWERABLE(),
        passages: [{ documentId: "credit", line: 1, similarity: 0.6 }],
      }),
      result({
        questionId: "b1",
        split: "calibration",
        expected: ABSTAIN,
        passages: [{ documentId: "credit", line: 2, similarity: 0.7 }],
      }),
      result({
        questionId: "b2",
        split: "calibration",
        expected: ABSTAIN,
        passages: [{ documentId: "credit", line: 2, similarity: 0.1 }],
      }),
    ];

    const metrics = sweepThresholds(report(mixed), [0.5]).bySplit
      .calibration![0]!;

    expect(metrics.recall).toBe(1);
    expect(metrics.abstentionRate).toBe(0.5);
    expect(metrics.falsePositiveRate).toBe(0.5);
    expect(metrics.falseAbstentionRate).toBe(0);
  });
});

describe("offline dependency", () => {
  it("imports no network or database runtime", () => {
    expect(offlineSource).not.toContain("fetch(");
    expect(offlineSource).not.toContain('from "pg"');
    expect(offlineSource).not.toContain("cloudflare:workers");
  });
});
