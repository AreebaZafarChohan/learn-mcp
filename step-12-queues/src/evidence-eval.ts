/**
 * EXPERIMENTAL comparison report for the evidence validator.
 *
 * It joins the retrieval diagnostics (one `ExpandedEvalDetail` per question)
 * with the validator's assessment and, for offline scoring only, the
 * question's expected label. The validator itself never receives that label.
 *
 * This report is not part of production retrieval and nothing here changes a
 * threshold or a tool.
 */

import type {
  ExpandedCategory,
  ExpandedCompanyId,
  ExpandedEvalDetail,
  ExpandedSplit,
} from "./expanded-eval.ts";
import { EXPANDED_SPLITS } from "./expanded-eval.ts";
import {
  assessEvidence,
  type EvidenceOutcome,
} from "./evidence-validation.ts";

export type EvidenceCaseResult = {
  id: string;
  companyId: ExpandedCompanyId;
  category: ExpandedCategory;
  split: ExpandedSplit;
  expected: "answerable" | "abstain";
  /** What threshold-only retrieval did. */
  similarityReturned: boolean;
  /** What the evidence validator decided. */
  evidenceOutcome: EvidenceOutcome;
  similarityCorrect: boolean;
  evidenceCorrect: boolean;
  falseSupport: boolean;
  unnecessaryAbstention: boolean;
};

export type EvidenceCounts = {
  total: number;
  answerable: number;
  abstain: number;
  similarity: {
    answerableCorrect: number;
    abstainCorrect: number;
    falsePositive: number;
    falseNegative: number;
  };
  evidence: {
    supportedAnswerable: number;
    correctlyRejected: number;
    falseSupport: number;
    unnecessaryAbstention: number;
  };
};

export type EvidenceEvalReport = {
  cases: EvidenceCaseResult[];
  bySplit: Record<
    ExpandedSplit,
    {
      overall: EvidenceCounts;
      byCompany: Record<ExpandedCompanyId, EvidenceCounts>;
      byCategory: Record<ExpandedCategory, EvidenceCounts>;
    }
  >;
};

function emptyCounts(): EvidenceCounts {
  return {
    total: 0,
    answerable: 0,
    abstain: 0,
    similarity: {
      answerableCorrect: 0,
      abstainCorrect: 0,
      falsePositive: 0,
      falseNegative: 0,
    },
    evidence: {
      supportedAnswerable: 0,
      correctlyRejected: 0,
      falseSupport: 0,
      unnecessaryAbstention: 0,
    },
  };
}

function add(counts: EvidenceCounts, item: EvidenceCaseResult): void {
  counts.total += 1;

  if (item.expected === "answerable") {
    counts.answerable += 1;
    if (item.similarityCorrect) counts.similarity.answerableCorrect += 1;
    else counts.similarity.falseNegative += 1;

    if (item.evidenceCorrect) counts.evidence.supportedAnswerable += 1;
    else counts.evidence.unnecessaryAbstention += 1;
  } else {
    counts.abstain += 1;
    if (item.similarityCorrect) counts.similarity.abstainCorrect += 1;
    else counts.similarity.falsePositive += 1;

    if (item.evidenceCorrect) counts.evidence.correctlyRejected += 1;
    else counts.evidence.falseSupport += 1;
  }
}

/**
 * Scores both decisions against the labels for offline analysis.
 *
 * The validator gets the question and the retrieved candidates only. The
 * expected label is used afterwards, in this function, to count outcomes.
 */
export function evaluateEvidenceValidator(
  details: readonly ExpandedEvalDetail[],
): EvidenceEvalReport {
  const cases: EvidenceCaseResult[] = details.map((detail) => {
    const expected =
      detail.expected.outcome === "answerable" ? "answerable" : "abstain";
    const assessment = assessEvidence({
      companyId: detail.companyId,
      question: detail.question,
      candidates: detail.candidates,
    });
    const similarityReturned =
      detail.outcome === "found" || detail.outcome === "false-positive";
    const similarityCorrect =
      expected === "answerable"
        ? detail.outcome === "found"
        : detail.outcome === "abstained";
    const evidenceAccepted =
      assessment.outcome === "supported" || assessment.answersNegative;
    const evidenceCorrect =
      expected === "answerable" ? evidenceAccepted : !evidenceAccepted;

    return {
      id: detail.id,
      companyId: detail.companyId,
      category: detail.category,
      split: detail.split,
      expected,
      similarityReturned,
      evidenceOutcome: assessment.outcome,
      similarityCorrect,
      evidenceCorrect,
      falseSupport: expected === "abstain" && evidenceAccepted,
      unnecessaryAbstention: expected === "answerable" && !evidenceAccepted,
    };
  });

  const bySplit = {} as EvidenceEvalReport["bySplit"];

  for (const split of EXPANDED_SPLITS) {
    const own = cases.filter((item) => item.split === split);
    const overall = emptyCounts();
    const byCompany = {
      acme: emptyCounts(),
      northwind: emptyCounts(),
    };
    const byCategory = {
      paraphrase: emptyCounts(),
      "off-topic": emptyCounts(),
      "similar-but-unsupported": emptyCounts(),
    };

    for (const item of own) {
      add(overall, item);
      add(byCompany[item.companyId], item);
      add(byCategory[item.category], item);
    }

    bySplit[split] = { overall, byCompany, byCategory };
  }

  return { cases, bySplit };
}
