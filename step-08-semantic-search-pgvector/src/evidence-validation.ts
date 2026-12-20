/**
 * EXPERIMENTAL evidence sufficiency, not production retrieval.
 *
 * Similarity says two texts are close; it does not say a passage establishes
 * the claim in a question. This module checks a small, explicitly declared set
 * of policy claims against candidate passage content and refuses everything
 * it does not understand.
 *
 * It is a deterministic prototype over this bootcamp's policy corpus, not a
 * natural-language reasoner. It does not use similarity scores, and it never
 * sees an evaluation's expected label. A caller must not treat "supported" as
 * proof for arbitrary language: only the claims in `SUPPORTED_CLAIMS` and
 * `UNSUPPORTED_CLAIMS` are recognized at all.
 */

export type EvidenceReference = {
  documentId: string;
  line: number;
};

export type EvidenceCandidate = EvidenceReference & {
  companyId?: string;
  content: string;
  similarity?: number;
};

export type EvidenceOutcome =
  | "supported"
  | "insufficient"
  | "contradicted"
  | "not_covered";

export type EvidenceAssessment = {
  outcome: EvidenceOutcome;
  reason: string;
  /** Passages that establish the claim. Empty unless supported. */
  supporting: EvidenceReference[];
  /** Passages that are on the topic but do not establish it. */
  related: EvidenceReference[];
  /** Passages that state the opposite condition. */
  conflicting: EvidenceReference[];
  /**
   * True only when a yes/no policy question is answered negatively by the
   * exact rule it matched. A bare contradiction is not an answer.
   */
  answersNegative: boolean;
};

const hasAll = (text: string, patterns: readonly RegExp[]): boolean =>
  patterns.every((pattern) => pattern.test(text));

const hasAny = (text: string, patterns: readonly RegExp[]): boolean =>
  patterns.some((pattern) => pattern.test(text));

type ClaimRule = {
  id: string;
  matches: (question: string) => boolean;
  /** The sentence that would establish the claim. */
  evidence?: RegExp;
  /** The sentence that would state the opposite. */
  contradiction?: RegExp;
  /** What makes a passage merely related. */
  related: RegExp;
  reason: string;
};

/** Claims this prototype can positively check against the sample rules. */
const SUPPORTED_CLAIMS: ClaimRule[] = [
  {
    id: "new-customer-discount",
    matches: (q) =>
      hasAll(q, [/new (customer|buyer)/, /discount|percent|off|save|cap/]) &&
      hasAny(q, [/first order/, /first purchase/, /opening order/]),
    evidence:
      /new customers? may receive a discount of up to \d+ percent on their first order/i,
    related: /discount/i,
    reason: "The new-customer discount rule states the condition and the cap.",
  },
  {
    id: "repeat-customer-discount",
    matches: (q) =>
      hasAll(q, [/repeat|returning/, /discount|markdown/]),
    evidence:
      /repeat customers? may receive a discount of up to \d+ percent/i,
    related: /discount/i,
    reason: "The repeat-customer rule states the cap for any order.",
  },
  {
    id: "discount-approval",
    matches: (q) =>
      hasAll(q, [/approv/, /discount|percent|reduction/]),
    evidence: /discount above \d+ percent requires approval/i,
    related: /discount/i,
    reason: "The approval rule names who must approve a discount above the cap.",
  },
  {
    id: "clearance-discount",
    matches: (q) =>
      hasAll(q, [/clearance|end-of-line/, /discount|mark ?down/]),
    contradiction: /discounts? do not apply to clearance/i,
    related: /discount|clearance/i,
    reason: "The clearance rule states that discounts do not apply.",
  },
  {
    id: "opened-item-return",
    matches: (q) =>
      hasAll(q, [/return/, /open/]) &&
      /receipt/.test(q) &&
      !hasAny(q, [/without (a )?receipt/, /no receipt/]),
    evidence:
      /opened items? may be returned within \d+ days with a receipt/i,
    related: /return/i,
    reason: "The opened-item rule states the window and the receipt condition.",
  },
  {
    id: "sealed-item-return",
    matches: (q) =>
      hasAll(q, [/return/, /sealed|unopened|unopened package/]),
    evidence: /sealed items? may be returned within \d+ days/i,
    related: /return/i,
    reason: "The sealed-item rule states the return window.",
  },
  {
    id: "damaged-goods",
    matches: (q) =>
      hasAny(q, [/damaged/, /broken/]) &&
      (hasAny(q, [/replace/, /replacement/, /what happens/]) ||
        /reported/.test(q)),
    evidence: /damaged goods are replaced at no cost/i,
    related: /return|damage/i,
    reason: "The damaged-goods rule states free replacement and its report window.",
  },
  {
    id: "credit-terms",
    matches: (q) =>
      hasAll(q, [/credit/, /terms|net|due|pay/]),
    evidence: /standard credit terms are net \d+ days/i,
    related: /credit/i,
    reason: "The credit-terms rule states the standard net period.",
  },
  {
    id: "credit-check",
    matches: (q) =>
      hasAll(q, [/credit check/, /when|threshold|order|amount|value|required/]) &&
      // Approval-certainty wording belongs to the unsupported rule above.
      !hasAny(q, [/approv/, /guarantee/, /automatic/]),
    evidence: /orders above [\d,]+ require a credit check/i,
    related: /credit/i,
    reason: "The credit rule states the order threshold that requires a check.",
  },
  {
    id: "late-payment-fee",
    matches: (q) =>
      hasAll(q, [/late|overdue/, /fee|charge|penalty/]) &&
      !hasAny(q, [/waiv/, /remov/, /drop/]),
    evidence: /late payments incur a [\d.]+ percent monthly fee/i,
    related: /late|credit/i,
    reason: "The credit rule states the monthly late-payment fee.",
  },
];

/**
 * Questions that reuse policy words but ask something the policies never
 * establish. They are never allowed to become "supported" just because a
 * related passage was retrieved.
 */
const UNSUPPORTED_CLAIMS: ClaimRule[] = [
  {
    id: "credit-check-guarantees-approval",
    // Only approval-certainty wording, not every mention of a credit check.
    matches: (q) =>
      hasAny(q, [/guarantee/, /automatic/, /means? approval/]) &&
      /approv/.test(q) &&
      hasAny(q, [/credit/, /order/]),
    related: /credit/i,
    reason:
      "The policies say when a credit check is required; they do not say that a passed check guarantees approval.",
  },
  {
    id: "return-without-receipt",
    matches: (q) =>
      hasAll(q, [/return/]) && hasAny(q, [/without (a )?receipt/, /no receipt/]),
    related: /return/i,
    reason:
      "The opened-item rule names a receipt; the no-receipt case is not established.",
  },
  {
    id: "late-fee-waiver",
    matches: (q) =>
      hasAll(q, [/late|fee|charge/]) &&
      hasAny(q, [/waiv/, /remov/, /drop/, /on request/]),
    related: /late|credit/i,
    reason:
      "The policies state the late fee; they do not establish that it can be waived.",
  },
  {
    id: "crypto-payment",
    matches: (q) =>
      hasAny(q, [/crypto/, /bitcoin/, /stablecoin/, /digital asset/]),
    related: /credit|payment|discount/i,
    reason:
      "No policy rule addresses cryptocurrency or digital-asset payment, even where credit or payment words are close.",
  },
  {
    id: "equipment-installation",
    matches: (q) =>
      hasAny(q, [/install/, /maintenance/, /repair/]) &&
      hasAny(q, [/oven/, /forklift/, /van/, /equipment/, /industrial/]),
    related: /install|oven|forklift|van|equipment|industrial/i,
    reason:
      "Equipment installation, maintenance and repair are outside the sales policies.",
  },
  {
    id: "stacked-discounts",
    matches: (q) =>
      hasAll(q, [/stack|combine|both/]) && /discount/.test(q),
    related: /discount/i,
    reason:
      "The discount rules are separate; the policies do not establish that they can be combined.",
  },
];

function reference(candidate: EvidenceCandidate): EvidenceReference {
  return { documentId: candidate.documentId, line: candidate.line };
}

/**
 * Exact-phrase synonyms, applied with word boundaries.
 *
 * This is a bounded vocabulary aid, not a parser. Only the listed phrases
 * change, and the original text is never mutated.
 */
const POLICY_SYNONYMS: Array<[RegExp, string]> = [
  [/\bfirst-time (buyer|customer)\b/gi, "new customer"],
  [/\bsend back\b/gi, "return"],
  [/\binvoices? due\b/gi, "credit terms"],
  [/\b(normal|standard) terms\b/gi, "credit terms"],
  [/\bpays? after the due date\b/gi, "late payment"],
  [/\bsave\b/gi, "discount"],
];

/** Lowercases, normalizes punctuation and applies the bounded synonyms. */
export function normalizePolicyQuestion(text: string): string {
  let normalized = text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[’]/g, "'");

  for (const [pattern, replacement] of POLICY_SYNONYMS) {
    normalized = normalized.replace(pattern, replacement);
  }

  return normalized.replace(/\s+/g, " ").trim();
}

/**
 * True for a yes/no policy question.
 *
 * A what/how/when question is not yes/no even if it contains "applies", so
 * the wh-word check comes first.
 */
export function isYesNoPolicyQuestion(text: string): boolean {
  const question = normalizePolicyQuestion(text);
  if (/^(what|how|when|where|who|which|why)\b/.test(question)) return false;

  return (
    /^(can|could|do|does|did|is|are|was|were|will|would|should|has|have|may|might)\b/.test(
      question,
    ) ||
    /\b(eligible|included|allowed|covered|waived|guaranteed)\b/.test(question)
  );
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

const DAY_NUMBER = "(\\d+|one|two|three|four|five|six|seven|eight|nine|ten)";

function daysFrom(value: string | undefined): number | undefined {
  if (value === undefined) return undefined;
  return /^\d+$/.test(value) ? Number(value) : NUMBER_WORDS[value];
}

export type TemporalCondition =
  | { kind: "within" | "after"; days: number }
  | { kind: "unknown" };

/**
 * Reads a reporting window from a question.
 *
 * Both "within" and "after" are recognized; if the text contains both, the
 * condition is ambiguous and returns unknown. A missing window is unknown.
 */
export function parseTemporalCondition(text: string): TemporalCondition {
  const question = normalizePolicyQuestion(text);

  const withinWeek = /\bwithin\s+(?:a|one)\s+week\b/.exec(question);
  const withinDays = new RegExp(
    `\\bwithin\\s+${DAY_NUMBER}\\s+days?\\b`,
  ).exec(question);
  const afterDays = new RegExp(
    `\\bafter\\s+(?:the\\s+)?${DAY_NUMBER}[-\\s]day(?:s)?\\b`,
  ).exec(question);
  const afterWeek = /\bafter\s+(?:the\s+)?(?:one[-\s])?week\b/.exec(question);

  const within: TemporalCondition | undefined =
    withinWeek !== null
      ? { kind: "within", days: 7 }
      : withinDays !== null
        ? { kind: "within", days: daysFrom(withinDays[1]) ?? 0 }
        : undefined;
  const after: TemporalCondition | undefined =
    afterDays !== null
      ? { kind: "after", days: daysFrom(afterDays[1]) ?? 0 }
      : afterWeek !== null
        ? { kind: "after", days: 7 }
        : undefined;

  if (within !== undefined && after !== undefined) return { kind: "unknown" };
  return within ?? after ?? { kind: "unknown" };
}

function assessment(
  outcome: EvidenceOutcome,
  reason: string,
  parts: Partial<
    Pick<
      EvidenceAssessment,
      "supporting" | "related" | "conflicting" | "answersNegative"
    >
  > = {},
): EvidenceAssessment {
  return {
    outcome,
    reason,
    supporting: parts.supporting ?? [],
    related: parts.related ?? [],
    conflicting: parts.conflicting ?? [],
    answersNegative: parts.answersNegative ?? false,
  };
}

/**
 * Assesses whether the candidates establish the question's claim.
 *
 * Only content is used. Similarity is ignored, so a very close vector can
 * never make an assessment supported. Candidates from another company are
 * dropped when both IDs are present.
 */
export function assessEvidence(input: {
  companyId?: string;
  question: string;
  candidates: readonly EvidenceCandidate[];
}): EvidenceAssessment {
  const question = normalizePolicyQuestion(input.question);

  const candidates = input.candidates.filter((candidate) => {
    if (typeof candidate.content !== "string") return false;
    if (candidate.content.trim() === "") return false;
    if (
      input.companyId !== undefined &&
      candidate.companyId !== undefined &&
      candidate.companyId !== input.companyId
    ) {
      return false;
    }
    return true;
  });

  if (input.candidates.length > 0 && candidates.length === 0) {
    return assessment(
      "insufficient",
      "No usable passage content from this company was provided, so nothing can be established.",
    );
  }

  if (candidates.length === 0) {
    return assessment(
      "not_covered",
      "No candidate passage was retrieved, so the question is not covered.",
    );
  }

  const unsupported = UNSUPPORTED_CLAIMS.find((rule) => rule.matches(question));
  if (unsupported !== undefined) {
    const related = candidates
      .filter((candidate) => unsupported.related.test(candidate.content))
      .map(reference);

    return assessment(
      related.length > 0 ? "insufficient" : "not_covered",
      unsupported.reason,
      { related },
    );
  }

  const matched = SUPPORTED_CLAIMS.filter((rule) => rule.matches(question));

  if (matched.length > 1) {
    return assessment(
      "insufficient",
      "The question matches more than one policy concept, so the evidence is ambiguous.",
      {
        related: candidates
          .filter((candidate) => /discount|return|credit|fee/i.test(candidate.content))
          .map(reference),
      },
    );
  }

  const rule = matched[0];
  if (rule !== undefined) {
    // The replacement rule has an explicit reporting window; a question about
    // a later report, a wider window or no window is not established by it.
    if (rule.id === "damaged-goods") {
      const damagedPassage = candidates.find((candidate) =>
        /damaged goods are replaced/i.test(candidate.content),
      );
      const windowDays =
        damagedPassage === undefined
          ? undefined
          : Number(
              /within\s+(\d+)\s+days?/i.exec(damagedPassage.content)?.[1] ??
                Number.NaN,
            );
      const temporal = parseTemporalCondition(question);

      const outsideWindow =
        temporal.kind === "unknown" ||
        !Number.isFinite(windowDays) ||
        temporal.kind === "after" ||
        (temporal.kind === "within" &&
          windowDays !== undefined &&
          temporal.days > windowDays);

      if (outsideWindow) {
        return assessment(
          "insufficient",
          Number.isFinite(windowDays)
            ? `The rule covers reports within ${windowDays} days; the question's window is after it, wider or missing.`
            : "The policy's reporting window could not be read, so replacement cannot be confirmed.",
          {
            related: candidates
              .filter((candidate) => rule.related.test(candidate.content))
              .map(reference),
          },
        );
      }
    }

    if (rule.contradiction !== undefined) {
      const conflicting = candidates
        .filter((candidate) => rule.contradiction!.test(candidate.content))
        .map(reference);
      if (conflicting.length > 0) {
        const answersNegative = isYesNoPolicyQuestion(question);
        return assessment(
          "contradicted",
          answersNegative
            ? `${rule.reason} That rule answers the yes/no question negatively.`
            : rule.reason,
          { conflicting, answersNegative },
        );
      }
    }

    if (rule.evidence !== undefined) {
      const supporting = candidates
        .filter((candidate) => rule.evidence!.test(candidate.content))
        .map(reference);
      if (supporting.length > 0) {
        return assessment("supported", rule.reason, { supporting });
      }
    }

    const related = candidates
      .filter((candidate) => rule.related.test(candidate.content))
      .map(reference);

    return assessment(
      related.length > 0 ? "insufficient" : "not_covered",
      "No passage states the requested condition and outcome.",
      { related },
    );
  }

  const related = candidates
    .filter((candidate) =>
      /discount|return|credit|payment|fee|clearance/i.test(candidate.content),
    )
    .map(reference);

  return assessment(
    related.length > 0 ? "insufficient" : "not_covered",
    "The question is not one this prototype understands, so it makes no claim.",
    { related },
  );
}
