/**
 * EXPERIMENTAL evidence-aware abstention strategy (Strategy D).
 *
 * Similarity retrieves candidate passages; evidence sufficiency decides whether
 * they actually establish the claim. This module is NOT wired into production
 * `searchPolicyPassages`/`selectPassages`, and `DEFAULT_POLICY_SIMILARITY_THRESHOLD`
 * in `src/retrieval.ts` stays at 0.5. Any production-default change requires
 * explicit user approval after offline evaluation.
 *
 * The evidence check is the narrow, deterministic rule grammar from
 * `src/evidence-validation.ts` (Phase 6R). It is not a general natural-language
 * reasoner, and it has documented false supports and false abstentions on the
 * blind set. Passing unit tests here does not turn it into a production rule.
 *
 * Decision rule:
 *   1. Empty candidate list -> abstain (`no_passages_retrieved`).
 *   2. Every candidate malformed (bad provenance/content/similarity) -> abstain
 *      (`malformed_evidence`).
 *   3. No candidate reaches the similarity threshold -> abstain
 *      (`below_similarity_threshold`).
 *   4. Evaluator throws -> abstain (`evaluation_failed`).
 *   5. Evidence outcome `supported` -> do not abstain; cite the support.
 *   6. Evidence outcome `answersNegative` -> do not abstain (yes/no answered).
 *   7. Evidence outcome `contradicted` -> abstain (or `ambiguous_margin` when
 *      the optional margin gate also flags it).
 *   8. Evidence outcome `insufficient` -> abstain (safe fallback).
 *   9. Evidence outcome `not_covered` -> abstain (safe fallback).
 *
 * Similarity is necessary but never sufficient. A high-similarity but
 * irrelevant passage is not treated as support. Confidence is a heuristic
 * ordering aid, not a calibrated probability: no calibration evidence exists.
 */

import {
  assessEvidence,
  type EvidenceAssessment,
  type EvidenceCandidate,
  type EvidenceOutcome,
  type EvidenceReference,
} from "./evidence-validation.ts";

/** Why a decision was or was not an abstention. */
export type AbstentionReason =
  | "no_passages_retrieved"
  | "below_similarity_threshold"
  | "malformed_evidence"
  | "evaluation_failed"
  | "insufficient_evidence"
  | "contradicted_by_policy"
  | "not_covered_by_policy"
  | "ambiguous_margin"
  | "supported";

/** The single implemented strategy. */
export const ABSTENTION_STRATEGY = "evidence-aware" as const;

/** Centralized configuration for the abstention decision. */
export type AbstentionConfig = {
  /** Cosine-similarity cutoff. Defaults to the production value 0.5. */
  threshold: number;
  /** When true, the best-second score margin is assessed as a secondary gate. */
  marginAssessed?: boolean;
  /** Minimum acceptable best-second margin when `marginAssessed` is true. */
  minMargin?: number;
};

/** The evidence assessor this strategy depends on (injectable for failure tests). */
export type EvidenceAssessor = (input: {
  companyId?: string;
  question: string;
  candidates: readonly EvidenceCandidate[];
}) => EvidenceAssessment;

/** The structured result of one abstention decision. */
export type AbstentionDecision = {
  /** True when the question should be abstained from. */
  abstained: boolean;
  /** Stable, machine-readable reason. */
  reason: AbstentionReason;
  /** Human-readable explanation. */
  reasonText: string;
  /**
   * Heuristic query-level confidence from 0 (no basis) to 1 (declared rule
   * matched). It is NOT a calibrated probability.
   */
  confidence: number;
  /** Always "evidence-aware" for this module. */
  strategy: typeof ABSTENTION_STRATEGY;
  /** Structured evaluation metadata for offline analysis and audit. */
  metadata: {
    threshold: number;
    bestSimilarity: number | null;
    secondBestSimilarity: number | null;
    scoreMargin: number | null;
    marginAssessed: boolean;
    evidenceOutcome: EvidenceOutcome;
    evidenceSupported: boolean;
    candidateCount: number;
    passingCandidateCount: number;
    malformedCandidateCount: number;
    duplicateCandidateCount: number;
    evaluatorFailed: boolean;
    supporting: EvidenceReference[];
    related: EvidenceReference[];
    conflicting: EvidenceReference[];
  };
};

/** Default configuration: production similarity threshold, margin not assessed. */
export const DEFAULT_ABSTENTION_CONFIG: AbstentionConfig = {
  threshold: 0.5,
  marginAssessed: false,
  minMargin: 0.05,
};

function resolveConfig(
  overrides: Partial<AbstentionConfig> | undefined,
): AbstentionConfig {
  const config: AbstentionConfig = {
    ...DEFAULT_ABSTENTION_CONFIG,
    ...overrides,
  };

  if (
    typeof config.threshold !== "number" ||
    !Number.isFinite(config.threshold) ||
    config.threshold < -1 ||
    config.threshold > 1
  ) {
    throw new Error("The abstention threshold must be a finite number from -1 to 1.");
  }
  if (
    config.marginAssessed !== undefined &&
    typeof config.marginAssessed !== "boolean"
  ) {
    throw new Error("marginAssessed must be a boolean.");
  }
  if (
    config.minMargin !== undefined &&
    (typeof config.minMargin !== "number" ||
      !Number.isFinite(config.minMargin) ||
      config.minMargin < 0)
  ) {
    throw new Error("minMargin must be a finite number from 0 upward.");
  }
  if (config.marginAssessed === true && config.minMargin === undefined) {
    throw new Error("minMargin is required when marginAssessed is true.");
  }

  return {
    threshold: config.threshold,
    marginAssessed: config.marginAssessed === true,
    minMargin: config.minMargin,
  };
}

function isValidCandidate(value: unknown): value is EvidenceCandidate {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  if (typeof item.documentId !== "string" || item.documentId.trim() === "") {
    return false;
  }
  if (
    typeof item.line !== "number" ||
    !Number.isInteger(item.line) ||
    item.line <= 0
  ) {
    return false;
  }
  if (typeof item.content !== "string" || item.content.trim() === "") {
    return false;
  }
  if (typeof item.similarity !== "number" || !Number.isFinite(item.similarity)) {
    return false;
  }
  if (item.companyId !== undefined && typeof item.companyId !== "string") {
    return false;
  }
  return true;
}

/**
 * Drops malformed candidates and collapses duplicate document/line references
 * to the highest-similarity copy. Malformed provenance must never be cited or
 * offered to the evidence assessor.
 */
export function sanitizeEvidenceCandidates(candidates: readonly unknown[]): {
  valid: EvidenceCandidate[];
  malformedCount: number;
  duplicateCount: number;
} {
  const byReference = new Map<string, EvidenceCandidate>();
  let malformedCount = 0;
  let duplicateCount = 0;

  for (const value of candidates) {
    if (!isValidCandidate(value)) {
      malformedCount += 1;
      continue;
    }
    // The same document ID and line in two companies is not the same
    // reference. Tenant scoping happens inside assessEvidence; keeping the
    // company in the dedup key prevents a foreign copy from shadowing ours.
    const company = value.companyId ?? "";
    const key = `${company}\u0000${value.documentId.trim()}\u0000${value.line}`;
    const existing = byReference.get(key);
    if (existing === undefined) {
      byReference.set(key, value);
      continue;
    }
    duplicateCount += 1;
    if ((value.similarity ?? 0) > (existing.similarity ?? 0)) {
      byReference.set(key, value);
    }
  }

  return {
    valid: [...byReference.values()],
    malformedCount,
    duplicateCount,
  };
}

/** Deterministic descending order: score, then document ID, then line. */
function orderedBySimilarity(
  candidates: readonly EvidenceCandidate[],
): EvidenceCandidate[] {
  return [...candidates].sort((left, right) => {
    const score =
      (right.similarity ?? 0) - (left.similarity ?? 0);
    if (score !== 0) return score;
    const document =
      left.documentId.localeCompare(right.documentId);
    if (document !== 0) return document;
    return left.line - right.line;
  });
}

function confidenceFor(
  outcome: EvidenceOutcome,
  relatedCount: number,
): number {
  if (outcome === "supported") return 0.9;
  if (outcome === "contradicted") return 0.85;
  if (outcome === "insufficient") {
    return relatedCount > 0 ? 0.45 : 0.25;
  }
  // not_covered
  return relatedCount > 0 ? 0.2 : 0.05;
}

/**
 * Makes one abstention decision for a question given retrieved candidates.
 *
 * Candidates are expected to be pre-scored with a similarity. Malformed
 * candidates (invalid provenance, empty content or non-finite score) are
 * dropped before ranking. Duplicate references collapse to one candidate.
 * Only candidates at or above `config.threshold` are offered to the evidence
 * validator.
 */
export function decideAbstention(input: {
  companyId: string;
  question: string;
  candidates: readonly EvidenceCandidate[];
  config?: Partial<AbstentionConfig>;
  /** Injectable evidence assessor; defaults to the frozen Phase 6R validator. */
  assess?: EvidenceAssessor;
}): AbstentionDecision {
  const config = resolveConfig(input.config);
  const sanitized = sanitizeEvidenceCandidates(input.candidates ?? []);
  const passingCandidates = orderedBySimilarity(sanitized.valid);

  const best = passingCandidates[0]?.similarity ?? null;
  const second = passingCandidates[1]?.similarity ?? null;
  const scoreMargin =
    best === null || second === null ? null : best - second;

  const metadata = (input: {
    evidenceOutcome: EvidenceOutcome;
    evidenceSupported: boolean;
    passingCandidateCount: number;
    evaluatorFailed?: boolean;
    evidence?: EvidenceAssessment;
  }): AbstentionDecision["metadata"] => ({
    threshold: config.threshold,
    bestSimilarity: best,
    secondBestSimilarity: second,
    scoreMargin,
    marginAssessed: config.marginAssessed === true,
    evidenceOutcome: input.evidenceOutcome,
    evidenceSupported: input.evidenceSupported,
    candidateCount: sanitized.valid.length,
    passingCandidateCount: input.passingCandidateCount,
    malformedCandidateCount: sanitized.malformedCount,
    duplicateCandidateCount: sanitized.duplicateCount,
    evaluatorFailed: input.evaluatorFailed === true,
    supporting: input.evidence?.supporting ?? [],
    related: input.evidence?.related ?? [],
    conflicting: input.evidence?.conflicting ?? [],
  });

  // 1. No candidates at all -> abstain.
  if ((input.candidates ?? []).length === 0) {
    return {
      abstained: true,
      reason: "no_passages_retrieved",
      reasonText: "No candidate passage was retrieved, so nothing can be cited.",
      confidence: 0,
      strategy: ABSTENTION_STRATEGY,
      metadata: metadata({
        evidenceOutcome: "not_covered",
        evidenceSupported: false,
        passingCandidateCount: 0,
      }),
    };
  }

  // 2. Every supplied candidate was malformed -> safe abstention, never cite.
  if (sanitized.valid.length === 0) {
    return {
      abstained: true,
      reason: "malformed_evidence",
      reasonText:
        "No candidate carried valid citation provenance, content and a " +
        "finite score, so nothing can be cited.",
      confidence: 0,
      strategy: ABSTENTION_STRATEGY,
      metadata: metadata({
        evidenceOutcome: "insufficient",
        evidenceSupported: false,
        passingCandidateCount: 0,
      }),
    };
  }

  const passing = passingCandidates.filter(
    (candidate) =>
      candidate.similarity !== undefined && candidate.similarity >= config.threshold,
  );

  // 3. No candidates pass the similarity threshold -> abstain.
  if (passing.length === 0) {
    return {
      abstained: true,
      reason: "below_similarity_threshold",
      reasonText:
        "No retrieved passage reaches the similarity threshold, so nothing can be cited.",
      confidence: 0,
      strategy: ABSTENTION_STRATEGY,
      metadata: metadata({
        evidenceOutcome: "not_covered",
        evidenceSupported: false,
        passingCandidateCount: 0,
      }),
    };
  }

  // 4. Ask the evidence validator whether the passing passages establish the claim.
  const assess = input.assess ?? assessEvidence;
  let evidence: EvidenceAssessment;
  try {
    evidence = assess({
      companyId: input.companyId,
      question: input.question,
      candidates: passing,
    });
  } catch {
    return {
      abstained: true,
      reason: "evaluation_failed",
      reasonText:
        "The evidence evaluator could not complete, so the question is " +
        "abstained from safely.",
      confidence: 0,
      strategy: ABSTENTION_STRATEGY,
      metadata: metadata({
        evidenceOutcome: "insufficient",
        evidenceSupported: false,
        passingCandidateCount: passing.length,
        evaluatorFailed: true,
      }),
    };
  }

  const evidenceSupported =
    evidence.outcome === "supported" || evidence.answersNegative;
  const relatedCount = evidence.related.length;

  // Safe fallback: margin ambiguity plus non-supported evidence -> abstain.
  const marginAmbiguous =
    config.marginAssessed === true &&
    config.minMargin !== undefined &&
    scoreMargin !== null &&
    scoreMargin < config.minMargin;

  if (!evidenceSupported && marginAmbiguous) {
    return {
      abstained: true,
      reason: "ambiguous_margin",
      reasonText:
        "The top two passages are too close in score and the evidence does not " +
        "establish the claim, so the question is abstained from.",
      confidence: 0.3,
      strategy: ABSTENTION_STRATEGY,
      metadata: metadata({
        evidenceOutcome: evidence.outcome,
        evidenceSupported: false,
        passingCandidateCount: passing.length,
        evidence,
      }),
    };
  }

  // 5/6. Evidence supports (or answers negatively) -> do not abstain.
  if (evidenceSupported) {
    return {
      abstained: false,
      reason: "supported",
      reasonText: evidence.answersNegative
        ? "The policy rule answers the yes/no question negatively."
        : "A retrieved passage establishes the claim and is cited.",
      confidence: 0.9,
      strategy: ABSTENTION_STRATEGY,
      metadata: metadata({
        evidenceOutcome: evidence.outcome,
        evidenceSupported: true,
        passingCandidateCount: passing.length,
        evidence,
      }),
    };
  }

  // 7/8/9. Non-supported outcomes all abstain, each with its own reason.
  // `answersNegative` is unreachable here: it is treated as supported above.
  type NonSupportedOutcome = Exclude<
    EvidenceOutcome,
    "supported" | "answersNegative"
  >;
  const reasonMap: Record<NonSupportedOutcome, AbstentionReason> = {
    insufficient: "insufficient_evidence",
    contradicted: "contradicted_by_policy",
    not_covered: "not_covered_by_policy",
  };
  const reasonTexts: Record<NonSupportedOutcome, string> = {
    insufficient:
      "The retrieved passages are on the topic but do not establish the claim.",
    contradicted:
      "A retrieved policy rule states the opposite condition.",
    not_covered:
      "No retrieved passage establishes the claim; the question is not covered.",
  };
  const outcome: NonSupportedOutcome =
    evidence.outcome === "supported" ? "insufficient" : evidence.outcome;

  return {
    abstained: true,
    reason: reasonMap[outcome],
    reasonText: reasonTexts[outcome],
    confidence: confidenceFor(outcome, relatedCount),
    strategy: ABSTENTION_STRATEGY,
    metadata: metadata({
      evidenceOutcome: outcome,
      evidenceSupported: false,
      passingCandidateCount: passing.length,
      evidence,
    }),
  };
}
