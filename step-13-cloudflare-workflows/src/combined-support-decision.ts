/**
 * EXPERIMENTAL support-gate decision, kept out of the frozen
 * `combined-decision.ts` so the Phase 6R manifest stays valid.
 *
 * It is not connected to production.
 */

import type {
  DecisionCandidate,
  DecisionCase,
  DecisionMetrics,
} from "./combined-decision.ts";
import { assessEvidenceWithSupportGuard } from "./evidence-support-gate.ts";
import type {
  EvidenceOutcome,
  EvidenceReference,
} from "./evidence-validation.ts";

export type SupportGateDecision = {
  accepted: boolean;
  reason: string;
  similarityPassed: boolean;
  bestSimilarity: number | null;
  secondBestSimilarity: number | null;
  bestSecondMargin: number | null;
  evidenceOutcome: EvidenceOutcome;
  answersNegative: boolean;
  citations: EvidenceReference[];
};

/** One decision: similarity passes and the guarded evidence accepts. */
export function decideWithSupportGate(input: {
  companyId: string;
  question: string;
  candidates: readonly DecisionCandidate[];
  threshold: number;
}): SupportGateDecision {
  if (!Number.isFinite(input.threshold) || input.threshold < -1 || input.threshold > 1) {
    throw new Error("The threshold must be a finite number from -1 to 1.");
  }

  const candidates = [...input.candidates].sort(
    (left, right) => right.similarity - left.similarity,
  );
  const best = candidates[0]?.similarity ?? null;
  const second = candidates[1]?.similarity ?? null;
  const similarityPassed = candidates.some(
    (candidate) => candidate.similarity >= input.threshold,
  );

  const evidence = assessEvidenceWithSupportGuard({
    companyId: input.companyId,
    question: input.question,
    candidates,
  });
  const evidenceAccepted =
    evidence.outcome === "supported" || evidence.answersNegative;
  const accepted = similarityPassed && evidenceAccepted;

  const evidenceReason = evidence.answersNegative
    ? "The exact policy rule answers the yes/no question negatively."
    : evidence.outcome === "supported"
      ? "The guarded evidence validator found a declared supporting rule."
      : `The guarded evidence validator returned ${evidence.outcome}.`;

  return {
    accepted,
    reason: accepted
      ? `A candidate reached the threshold and ${evidenceReason.charAt(0).toLowerCase()}${evidenceReason.slice(1)}`
      : !similarityPassed
        ? "No candidate reached the similarity threshold."
        : evidenceReason,
    similarityPassed,
    bestSimilarity: best,
    secondBestSimilarity: second,
    bestSecondMargin:
      best === null || second === null ? null : best - second,
    evidenceOutcome: evidence.outcome,
    answersNegative: evidence.answersNegative,
    citations: accepted
      ? evidence.answersNegative
        ? evidence.conflicting
        : evidence.supporting
      : [],
  };
}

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

  const correct = expected === "answerable" ? accepted : !accepted;
  if (correct) metrics.correct += 1;
  else if (expected === "abstain") metrics.falseSupport += 1;
  else metrics.falseAbstention += 1;
}

/** Aggregate for the support-gate arm only. */
export function evaluateSupportGate(
  cases: readonly DecisionCase[],
  threshold: number,
): { overall: DecisionMetrics; bySplit: Record<string, DecisionMetrics> } {
  const overall = emptyMetrics();
  const bySplit: Record<string, DecisionMetrics> = {};

  for (const item of cases) {
    const decision = decideWithSupportGate({
      companyId: item.companyId,
      question: item.question,
      candidates: item.candidates,
      threshold,
    });
    addCase(overall, item.expected, decision.accepted);
    const split = (bySplit[item.split] ??= emptyMetrics());
    addCase(split, item.expected, decision.accepted);
  }

  return { overall, bySplit };
}
