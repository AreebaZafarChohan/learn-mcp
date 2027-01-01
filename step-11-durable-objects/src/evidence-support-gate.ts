/**
 * EXPERIMENTAL post-processing guard for evidence assessments.
 *
 * It wraps the frozen `assessEvidence` result without editing that module or
 * its manifest. A `supported` result is downgraded to `insufficient` when the
 * question asks about a material condition the retrieved passages never state,
 * or when it assumes that separate discount rules can be stacked.
 *
 * This is not wired into production and does not claim to solve abstention.
 */

import {
  assessEvidence,
  type EvidenceAssessment,
  type EvidenceCandidate,
} from "./evidence-validation.ts";

export type SupportGuardInput = {
  companyId?: string;
  question: string;
  candidates: readonly EvidenceCandidate[];
};

/**
 * The guard's declared condition terms. Each is general to the policy family,
 * not specific to one question ID.
 */
export const GUARDED_CONDITIONS = [
  { question: /\breceipt\b/i, evidence: /\breceipt\b/i, name: "a receipt condition" },
  { question: /\bapprov/i, evidence: /\bapprov/i, name: "an approval requirement" },
] as const;

/**
 * Assesses with the frozen validator, then applies the narrow guard.
 *
 * Only a `supported` result can be downgraded. Contradictions, grounded
 * negatives, ambiguous results and not-covered results are returned unchanged.
 */
export function assessEvidenceWithSupportGuard(
  input: SupportGuardInput,
): EvidenceAssessment {
  const base = assessEvidence(input);
  if (base.outcome !== "supported") return base;

  const question = input.question.normalize("NFKC").toLowerCase();
  const usable = input.candidates.filter(
    (candidate) =>
      typeof candidate.content === "string" && candidate.content.trim() !== "",
  );

  const missing: string[] = [];
  for (const condition of GUARDED_CONDITIONS) {
    if (
      condition.question.test(question) &&
      !usable.some((candidate) => condition.evidence.test(candidate.content))
    ) {
      missing.push(condition.name);
    }
  }

  if (
    /\b(stack|combine|both)\b/i.test(question) &&
    /\b(discount|markdown)\b/i.test(question)
  ) {
    missing.push("that separate discount rules may be stacked");
  }

  if (missing.length === 0) return base;

  return {
    ...base,
    outcome: "insufficient",
    reason:
      `${base.reason} Guard: no retrieved passage establishes ` +
      `${missing.join(" or ")}.`,
    supporting: [],
    related: [...base.supporting, ...base.related],
  };
}
