import { describe, expect, it } from "vitest";
import expandedRaw from "../evals/expanded-retrieval.json?raw";
import { EVAL_POLICIES } from "../evals/policies";
import { deterministicTestEmbedder } from "../src/embeddings";
import {
  expandedQuestionFileSchema,
  runExpandedRetrievalEval,
  type ExpandedEvalDetail,
} from "../src/expanded-eval";
import { evaluateEvidenceValidator } from "../src/evidence-eval";

/**
 * Deterministic tests for the experimental evidence report. No Workers AI and
 * no database: the candidates come from the in-memory fixture corpus.
 */

const dataset = expandedQuestionFileSchema.parse(JSON.parse(expandedRaw));

async function retrievalDetails(): Promise<ExpandedEvalDetail[]> {
  const report = await runExpandedRetrievalEval({
    file: dataset,
    policies: EVAL_POLICIES,
    embedder: deterministicTestEmbedder,
    threshold: 0.3,
  });
  return report.details;
}

function synthetic(
  overrides: Partial<ExpandedEvalDetail>,
): ExpandedEvalDetail {
  return {
    id: "synthetic",
    companyId: "acme",
    category: "off-topic",
    split: "calibration",
    question: "What are the standard credit terms?",
    expected: { outcome: "abstain" },
    outcome: "false-positive",
    candidates: [
      {
        rank: 1,
        companyId: "acme",
        documentId: "credit",
        line: 1,
        content: "Standard credit terms are net 30 days.",
        similarity: 0.8,
      },
    ],
    bestSimilarity: 0.8,
    secondBestSimilarity: null,
    thirdBestSimilarity: null,
    bestSecondMargin: null,
    actualTop: { documentId: "credit", line: 1, similarity: 0.8 },
    falsePositive: true,
    falseNegative: false,
    ...overrides,
  };
}

describe("the evidence comparison report", () => {
  it("covers every expanded question in both subsets", async () => {
    const report = evaluateEvidenceValidator(await retrievalDetails());

    expect(report.cases).toHaveLength(52);

    for (const split of ["calibration", "held-out"] as const) {
      const metrics = report.bySplit[split];
      expect(metrics.overall.total).toBe(26);

      expect(
        metrics.overall.answerable + metrics.overall.abstain,
      ).toBe(metrics.overall.total);

      const companyTotal =
        metrics.byCompany.acme.total + metrics.byCompany.northwind.total;
      expect(companyTotal).toBe(26);

      const categoryTotal =
        metrics.byCategory.paraphrase.total +
        metrics.byCategory["off-topic"].total +
        metrics.byCategory["similar-but-unsupported"].total;
      expect(categoryTotal).toBe(26);

      expect(
        metrics.overall.evidence.supportedAnswerable +
          metrics.overall.evidence.unnecessaryAbstention,
      ).toBe(metrics.overall.answerable);
      expect(
        metrics.overall.evidence.correctlyRejected +
          metrics.overall.evidence.falseSupport,
      ).toBe(metrics.overall.abstain);
    }
  });

  it("counts a supported off-topic case as false support", () => {
    const report = evaluateEvidenceValidator([synthetic({})]);
    expect(report.bySplit.calibration.overall.evidence.falseSupport).toBe(1);
    expect(
      report.bySplit.calibration.overall.evidence.correctlyRejected,
    ).toBe(0);
  });

  it("counts a rejected answerable case as an unnecessary abstention", () => {
    const report = evaluateEvidenceValidator([
      synthetic({
        id: "synthetic-missed",
        category: "paraphrase",
        expected: { outcome: "answerable", documentId: "credit", line: 1 },
        outcome: "missed",
        candidates: [],
        bestSimilarity: null,
        actualTop: null,
        falsePositive: false,
        falseNegative: true,
      }),
    ]);

    expect(
      report.bySplit.calibration.overall.evidence.unnecessaryAbstention,
    ).toBe(1);
    expect(
      report.bySplit.calibration.overall.evidence.supportedAnswerable,
    ).toBe(0);
  });
});
