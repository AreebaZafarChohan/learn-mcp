/**
 * EXPERIMENTAL combined decision prototype.
 *
 * It compares three ways to decide whether a policy question is answered by
 * retrieved passages:
 *
 * - similarity-only: at least one candidate reaches the threshold;
 * - evidence-only: the deterministic evidence validator says `supported`;
 * - combined: both of the above.
 *
 * It is not connected to production. `search_sales_policy` still uses its
 * existing threshold and abstention behavior. The validator is a narrow rule
 * grammar, and this module's metrics are diagnostics, not a guarantee.
 */

import type { DbEvalReport, DbEvalQuestionResult } from "./db-retrieval-eval.ts";
import type { PolicyCorpus } from "./expanded-eval.ts";
import {
  assessEvidence,
  type EvidenceCandidate,
  type EvidenceOutcome,
  type EvidenceReference,
} from "./evidence-validation.ts";

export const DECISION_MODES = [
  "similarity-only",
  "evidence-only",
  "combined",
] as const;
export type DecisionMode = (typeof DECISION_MODES)[number];

/** A retrieved passage plus the fixture content its reference identifies. */
export type DecisionCandidate = EvidenceCandidate & {
  similarity: number;
  rank: number;
};

export type CombinedDecision = {
  mode: DecisionMode;
  accepted: boolean;
  reason: string;
  similarityPassed: boolean;
  bestSimilarity: number | null;
  secondBestSimilarity: number | null;
  bestSecondMargin: number | null;
  evidenceOutcome: EvidenceOutcome;
  /** A yes/no question answered negatively by its exact policy rule. */
  answersNegative: boolean;
  citations: EvidenceReference[];
};

function ordered(
  candidates: readonly DecisionCandidate[],
): DecisionCandidate[] {
  return [...candidates].sort(
    (left, right) => right.similarity - left.similarity,
  );
}

/**
 * Makes one decision without any expected label.
 *
 * The passage content is the only evidence input; similarity is used only by
 * the modes that explicitly say so.
 */
export function decideRetrieval(input: {
  mode: DecisionMode;
  companyId: string;
  question: string;
  candidates: readonly DecisionCandidate[];
  threshold: number;
}): CombinedDecision {
  const candidates = ordered(input.candidates);
  const best = candidates[0]?.similarity ?? null;
  const second = candidates[1]?.similarity ?? null;
  const similarityPassed = candidates.some(
    (candidate) => candidate.similarity >= input.threshold,
  );

  const evidence = assessEvidence({
    companyId: input.companyId,
    question: input.question,
    candidates,
  });
  const evidenceAccepted =
    evidence.outcome === "supported" || evidence.answersNegative;

  const accepted =
    input.mode === "similarity-only"
      ? similarityPassed
      : input.mode === "evidence-only"
        ? evidenceAccepted
        : similarityPassed && evidenceAccepted;

  const evidenceReason = evidence.answersNegative
    ? "The exact policy rule answers the yes/no question negatively."
    : evidence.outcome === "supported"
      ? "The evidence validator found a declared supporting rule."
      : `The evidence validator returned ${evidence.outcome}.`;

  const reason =
    input.mode === "similarity-only"
      ? similarityPassed
        ? "A candidate reached the similarity threshold."
        : "No candidate reached the similarity threshold."
      : input.mode === "evidence-only"
        ? evidenceReason
        : accepted
          ? `A candidate reached the threshold and ${evidenceReason.charAt(0).toLowerCase()}${evidenceReason.slice(1)}`
          : !similarityPassed
            ? "No candidate reached the similarity threshold."
            : evidenceReason;

  const firstPassing = candidates.find(
    (candidate) => candidate.similarity >= input.threshold,
  );

  const citations: EvidenceReference[] =
    input.mode === "similarity-only"
      ? firstPassing === undefined
        ? []
        : [{ documentId: firstPassing.documentId, line: firstPassing.line }]
      : accepted
        ? evidence.answersNegative
          ? evidence.conflicting
          : evidence.supporting
        : [];

  return {
    mode: input.mode,
    accepted,
    reason,
    similarityPassed,
    bestSimilarity: best,
    secondBestSimilarity: second,
    bestSecondMargin:
      best === null || second === null ? null : best - second,
    evidenceOutcome: evidence.outcome,
    answersNegative: evidence.answersNegative,
    citations,
  };
}

// ---------------------------------------------------------------------------
// Evaluating the prototype on a saved database-backed report
// ---------------------------------------------------------------------------

export type DecisionCase = {
  id: string;
  companyId: "acme" | "northwind";
  category?: string;
  split: string;
  expected: "answerable" | "abstain";
  question: string;
  candidates: DecisionCandidate[];
};

export type DecisionMetrics = {
  total: number;
  answerable: number;
  abstain: number;
  accepted: number;
  correct: number;
  falseSupport: number;
  falseAbstention: number;
};

export type CombinedEvalReport = {
  threshold: number;
  cases: Array<
    DecisionCase & {
      decisions: Record<DecisionMode, boolean>;
      evidenceOutcome: EvidenceOutcome;
    }
  >;
  byMode: Record<
    DecisionMode,
    {
      overall: DecisionMetrics;
      bySplit: Record<string, DecisionMetrics>;
    }
  >;
  issues: string[];
};

function emptyMetrics(): DecisionMetrics {
  return {
    total: 0,
    answerable: 0,
    abstain: 0,
    accepted: 0,
    correct: 0,
    falseSupport: 0,
    falseAbstention: 0,
  };
}

function addCase(
  metrics: DecisionMetrics,
  expected: "answerable" | "abstain",
  accepted: boolean,
): void {
  metrics.total += 1;
  if (expected === "answerable") metrics.answerable += 1;
  else metrics.abstain += 1;
  if (accepted) metrics.accepted += 1;

  const correct =
    expected === "answerable" ? accepted : !accepted;
  if (correct) metrics.correct += 1;
  else if (expected === "abstain") metrics.falseSupport += 1;
  else metrics.falseAbstention += 1;
}

/**
 * Turns a saved database-backed report into decision cases.
 *
 * Candidate content is looked up from the fixture inventory by document and
 * line; a missing reference is reported, never invented.
 */
export function casesFromDbReport(
  report: DbEvalReport,
  policies: PolicyCorpus,
): { cases: DecisionCase[]; issues: string[] } {
  const cases: DecisionCase[] = [];
  const issues: string[] = [];

  for (const target of report.targets) {
    for (const result of target.results as DbEvalQuestionResult[]) {
      const company = policies[result.company];
      const candidates: DecisionCandidate[] = [];

      for (const passage of result.passages) {
        const document = company?.documents.find(
          (item) => item.documentId === passage.documentId,
        );
        const content = document?.rules[passage.line - 1];

        if (content === undefined) {
          issues.push(
            `${target.targetId}/${result.questionId}: no fixture content for ` +
              `${passage.documentId}:${passage.line}`,
          );
          continue;
        }

        candidates.push({
          companyId: result.company,
          documentId: passage.documentId,
          line: passage.line,
          similarity: passage.similarity,
          rank: passage.rank,
          content,
        });
      }

      cases.push({
        id: `${target.targetId}/${result.questionId}`,
        companyId: result.company,
        ...(result.category === undefined ? {} : { category: result.category }),
        split: result.split,
        expected:
          result.expected.outcome === "answerable" ? "answerable" : "abstain",
        question: result.question,
        candidates,
      });
    }
  }

  return { cases, issues };
}

/**
 * Runs all three decision modes at one threshold.
 *
 * The threshold must be at or above the report's recorded threshold; the
 * saved candidates were already filtered at that point.
 */
export function evaluateCombinedDecisions(
  cases: readonly DecisionCase[],
  threshold: number,
  issues: readonly string[] = [],
): CombinedEvalReport {
  const evaluated = cases.map((item) => {
    const decisions = {} as Record<DecisionMode, boolean>;
    let evidenceOutcome: EvidenceOutcome = "not_covered";

    for (const mode of DECISION_MODES) {
      const decision = decideRetrieval({
        mode,
        companyId: item.companyId,
        question: item.question,
        candidates: item.candidates,
        threshold,
      });
      decisions[mode] = decision.accepted;
      evidenceOutcome = decision.evidenceOutcome;
    }

    return { ...item, decisions, evidenceOutcome };
  });

  const byMode = {} as CombinedEvalReport["byMode"];

  for (const mode of DECISION_MODES) {
    const overall = emptyMetrics();
    const bySplit: Record<string, DecisionMetrics> = {};

    for (const item of evaluated) {
      addCase(overall, item.expected, item.decisions[mode]);
      const split = (bySplit[item.split] ??= emptyMetrics());
      addCase(split, item.expected, item.decisions[mode]);
    }

    byMode[mode] = { overall, bySplit };
  }

  return {
    threshold,
    cases: evaluated,
    byMode,
    issues: [...issues],
  };
}
