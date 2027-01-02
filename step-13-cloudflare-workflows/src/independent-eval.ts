/**
 * Integrity checks for the independent abstention evaluation package.
 *
 * These functions validate future author, reviewer, adjudicator and operator
 * submissions. They do not create questions or labels, and no complete
 * evaluation dataset exists in this repository yet.
 *
 * The checks are deliberately pure: no network, no database and no model call.
 * The evaluation operator runs them on files produced by other people, so the
 * only thing they may do is compare those files with the frozen corpus and with
 * each other.
 *
 * Owner decisions of 2026-12-20 that shape this file:
 * - an adjudication may record "unresolved" (F4);
 * - a prediction must name the company of every returned reference, and every
 *   reference is checked against the frozen corpus for the asking company (F9);
 * - splits are planned after adjudication, by group, from a fixed seed (F7/F19);
 * - deduplication is company-aware, so the same wording for two companies is
 *   legitimate and is reported, not rejected (F3).
 */

import { z } from "zod";

export const INDEPENDENT_COMPANIES = ["acme", "northwind"] as const;
export type IndependentCompanyId = (typeof INDEPENDENT_COMPANIES)[number];

export const INDEPENDENT_CATEGORIES = [
  "direct-answerable",
  "paraphrased-policy",
  "explicit-negative",
  "temporal-condition",
  "conditional-eligibility",
  "similar-but-unsupported",
  "ambiguous",
  "contradictory-assumption",
  "multi-condition",
  "multi-rule",
  "conversational-wording",
] as const;
export type IndependentCategory = (typeof INDEPENDENT_CATEGORIES)[number];

export const INDEPENDENT_SPLITS = ["calibration", "held-out"] as const;
export type IndependentSplit = (typeof INDEPENDENT_SPLITS)[number];

/** What a reviewer may choose. "unresolved" belongs to the adjudicator only. */
export const REVIEW_OUTCOMES = [
  "answerable",
  "unsupported",
  "contradictory",
  "ambiguous",
] as const;
export type ReviewOutcome = (typeof REVIEW_OUTCOMES)[number];

/** What an adjudicator may record, including leaving a case unresolved. */
export const ADJUDICATED_OUTCOMES = [
  "answerable",
  "unsupported",
  "contradictory",
  "ambiguous",
  "unresolved",
] as const;
export type AdjudicatedOutcome = (typeof ADJUDICATED_OUTCOMES)[number];

/** What the system under test may return. */
export const PREDICTION_OUTCOMES = [
  "supported",
  "insufficient",
  "not_covered",
  "contradicted",
  "error",
] as const;
export type PredictionOutcome = (typeof PREDICTION_OUTCOMES)[number];

export const PARTICIPANT_ROLES = [
  "author",
  "reviewer",
  "adjudicator",
  "custodian",
  "operator",
] as const;
export type ParticipantRole = (typeof PARTICIPANT_ROLES)[number];

/** Participant IDs are role-prefixed so a roster mistake is visible. */
export const PARTICIPANT_ID_PATTERN =
  /^(author|reviewer|adjudicator|custodian|operator)-[0-9]{2,3}$/;

const sha256 = z.string().regex(/^[a-f0-9]{64}$/);

/**
 * RFC 3339 date-time shape used beside `format: date-time` in the JSON
 * Schemas, matching what the Zod `dateTimeString` accepts (F18).
 */
export const RFC3339_DATE_TIME_PATTERN =
  "^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}(?:\\.\\d+)?(?:Z|[+-]\\d{2}:\\d{2})$";

/**
 * RFC 3339 date-time with a required timezone (`Z` or a numeric offset).
 * Validates the actual calendar date and clock time, not only the shape
 * (F18). The JSON Schemas carry `format: date-time` plus the same shape
 * pattern, and a test checks both against the same valid and invalid cases.
 */
export const RFC3339_DATE_TIME_MESSAGE =
  "Expected an RFC 3339 date-time such as 2026-12-20T00:00:00Z.";

const dateTimeString = z.iso.datetime({
  offset: true,
  error: RFC3339_DATE_TIME_MESSAGE,
});

export const questionSubmissionSchema = z
  .object({
    version: z.literal(1),
    questionId: z.string().regex(/^[a-z0-9][a-z0-9-]{2,100}$/),
    companyId: z.enum(INDEPENDENT_COMPANIES),
    category: z.enum(INDEPENDENT_CATEGORIES),
    question: z.string().min(5).max(500),
    topicGroup: z.string().min(3).max(120),
    ruleFamily: z.string().min(3).max(120),
    authorId: z.string().min(3).max(100),
    createdAt: dateTimeString,
    notes: z.string().max(500).optional(),
  })
  .strict();

export type QuestionSubmission = z.infer<typeof questionSubmissionSchema>;

function needsCitation(outcome: ReviewOutcome | AdjudicatedOutcome): boolean {
  return outcome === "answerable" || outcome === "contradictory";
}

export const reviewEntrySchema = z
  .object({
    reviewerId: z.string().min(3),
    companyId: z.enum(INDEPENDENT_COMPANIES),
    expectedOutcome: z.enum(REVIEW_OUTCOMES),
    expectedDocumentId: z.string().min(1).nullable().optional(),
    expectedLine: z.number().int().positive().nullable().optional(),
    requiredConditions: z.array(z.string().min(1)).max(10),
    evidenceText: z.string().min(1).max(2000),
    rationale: z.string().min(5).max(2000),
    confidence: z.enum(["high", "medium", "low"]),
    escalate: z.boolean(),
  })
  .strict()
  .superRefine((review, ctx) => {
    // An accepted or contradicted answer must say which rule it rests on, at
    // parse time, so a reviewer cannot submit a citation-free acceptance.
    if (
      needsCitation(review.expectedOutcome) &&
      (review.expectedDocumentId == null || review.expectedLine == null)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["expectedDocumentId"],
        message: `${review.expectedOutcome} requires expectedDocumentId and expectedLine.`,
      });
    }
  });

export const adjudicationSchema = z
  .object({
    adjudicatorId: z.string().min(3),
    resolvedReviewerIds: z.array(z.string()).length(2),
    finalOutcome: z.enum(ADJUDICATED_OUTCOMES),
    finalDocumentId: z.string().min(1).nullable().optional(),
    finalLine: z.number().int().positive().nullable().optional(),
    rationale: z.string().min(5).max(2000),
    /** Required when finalOutcome is "unresolved" (F4). */
    unresolvedReason: z.string().min(5).max(2000).optional(),
  })
  .strict()
  .superRefine((adjudication, ctx) => {
    if (adjudication.finalOutcome === "unresolved") {
      if (adjudication.unresolvedReason === undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["unresolvedReason"],
          message: "An unresolved adjudication must record unresolvedReason.",
        });
      }
      return;
    }
    if (
      needsCitation(adjudication.finalOutcome) &&
      (adjudication.finalDocumentId == null || adjudication.finalLine == null)
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["finalDocumentId"],
        message: `${adjudication.finalOutcome} requires finalDocumentId and finalLine.`,
      });
    }
  });

export const reviewSubmissionSchema = z
  .object({
    questionId: z.string().min(3),
    reviews: z.array(reviewEntrySchema).length(2),
    adjudication: adjudicationSchema.optional(),
  })
  .strict();

export type ReviewSubmission = z.infer<typeof reviewSubmissionSchema>;

export const returnedReferenceSchema = z
  .object({
    documentId: z.string().min(1),
    line: z.number().int().positive(),
    similarity: z.number().min(-1).max(1),
    /**
     * The company the prediction claims returned the row (F9). Both companies
     * share the same document IDs and line counts, so this claim is checked
     * against the question's company but is never trusted as proof of
     * ownership: the corpus inventory and optional passage text decide.
     */
    tenantCompanyId: z.enum(INDEPENDENT_COMPANIES),
    /**
     * Optional copy of the returned passage. When present it must equal the
     * frozen rule line for the question's company, document and line after
     * normalization, which also catches a passage copied from the other
     * company's nearly identical rule.
     */
    passageText: z.string().min(1).max(500).optional(),
  })
  .strict();

export const predictionSchema = z
  .object({
    version: z.literal(1),
    questionId: z.string().min(3),
    systemVersion: z.string().min(1).max(100),
    predictedOutcome: z.enum(PREDICTION_OUTCOMES),
    returnedReferences: z.array(returnedReferenceSchema).max(3),
    decisionReason: z.string().min(1).max(1000),
    latencyMs: z.number().nonnegative(),
    additionalInferenceCount: z.number().int().nonnegative(),
  })
  .strict();

export type Prediction = z.infer<typeof predictionSchema>;

/**
 * Symbolic organization references used by the manifest for fixtures whose
 * real organization IDs stay in local ignored configuration.
 */
export const MANIFEST_SYMBOLIC_ORGANIZATION_REFS = [
  "DB_EVAL_FIXTURE_ORG_SHARED_ACME",
  "DB_EVAL_FIXTURE_ORG_SHARED_NORTHWIND",
] as const;

const tenantFixtureBase = {
  tier: z.enum(["shared", "enterprise"]),
  database: z.string().min(1),
  company: z.enum(INDEPENDENT_COMPANIES),
};

const publicTenantFixtureSchema = z
  .object({
    ...tenantFixtureBase,
    organization: z.string().min(1),
  })
  .strict();

const symbolicTenantFixtureSchema = z
  .object({
    ...tenantFixtureBase,
    organizationRef: z.enum(MANIFEST_SYMBOLIC_ORGANIZATION_REFS),
  })
  .strict();

export const corpusManifestSchema = z
  .object({
    version: z.literal(2),
    frozenOn: z.string().min(10),
    supersedes: z
      .object({
        version: z.literal(1),
        manifestSha256: sha256,
        reason: z.string().min(1),
      })
      .strict(),
    source: z.string().min(1),
    sourceCorpusHash: sha256,
    hashMethod: z.string().min(1),
    lineNumbering: z.string().min(1),
    companies: z.object({
      acme: z
        .object({
          displayName: z.string().min(1),
          documents: z
            .array(
              z
                .object({
                  documentId: z.string().min(1),
                  ruleCount: z.number().int().positive(),
                  contentHash: sha256,
                })
                .strict(),
            )
            .min(1),
        })
        .strict(),
      northwind: z
        .object({
          displayName: z.string().min(1),
          documents: z
            .array(
              z
                .object({
                  documentId: z.string().min(1),
                  ruleCount: z.number().int().positive(),
                  contentHash: sha256,
                })
                .strict(),
            )
            .min(1),
        })
        .strict(),
    }),
    tenantFixtures: z
      .array(
        z.union([publicTenantFixtureSchema, symbolicTenantFixtureSchema]),
      )
      .min(1),
    notes: z.array(z.string()).optional(),
  })
  .strict();

export type CorpusManifest = z.infer<typeof corpusManifestSchema>;

export const participantSchema = z
  .object({
    participantId: z.string().regex(PARTICIPANT_ID_PATTERN),
    role: z.enum(PARTICIPANT_ROLES),
    /**
     * Lets one person hold two role IDs while still being visible as one
     * person. Optional: absent means "no other role".
     */
    personRef: z.string().min(1).max(100).optional(),
    independent: z.boolean(),
    declaredPriorExposure: z.boolean(),
    declaredConflicts: z.boolean(),
    consentMaterial: z.boolean(),
    consentConfidentiality: z.boolean(),
    /** Set only when the owner has approved a documented role overlap. */
    overlapApproved: z.boolean().default(false),
  })
  .strict();

export const participantRosterSchema = z
  .object({
    version: z.literal(1),
    participants: z.array(participantSchema).min(1),
  })
  .strict();

export type ParticipantRoster = z.infer<typeof participantRosterSchema>;

export const answerKeyEntrySchema = z
  .object({
    questionId: z.string().min(3),
    companyId: z.enum(INDEPENDENT_COMPANIES),
    category: z.enum(INDEPENDENT_CATEGORIES),
    split: z.enum(INDEPENDENT_SPLITS),
    finalOutcome: z.enum(ADJUDICATED_OUTCOMES),
    documentId: z.string().min(1).nullable(),
    line: z.number().int().positive().nullable(),
    requiredConditions: z.array(z.string().min(1)).max(10),
    evidenceText: z.string().min(1).max(2000),
    provenance: z
      .object({
        reviewerIds: z.array(z.string().min(3)).length(2),
        adjudicated: z.boolean(),
        adjudicatorId: z.string().min(3).nullable(),
      })
      .strict(),
    unresolvedReason: z.string().min(5).max(2000).optional(),
  })
  .strict();

export const answerKeySchema = z
  .object({
    version: z.literal(1),
    sealedOn: dateTimeString,
    keyCustodianId: z.string().regex(PARTICIPANT_ID_PATTERN),
    /** Must equal the frozen manifest's sourceCorpusHash. */
    corpusSourceHash: sha256,
    entries: z.array(answerKeyEntrySchema).min(1),
  })
  .strict();

export type AnswerKey = z.infer<typeof answerKeySchema>;
export type AnswerKeyEntry = z.infer<typeof answerKeyEntrySchema>;

export const splitAssignmentFileSchema = z
  .object({
    version: z.literal(1),
    seed: z.string().min(1),
    assignments: z.record(z.string(), z.enum(INDEPENDENT_SPLITS)),
  })
  .strict();

/** Company â†’ document â†’ rule count, from the frozen manifest. */
export type CorpusInventory = Record<
  IndependentCompanyId,
  Record<string, number>
>;

/** Company â†’ document â†’ rules, in line order. Line 1 is index 0. */
export type CorpusText = Record<
  IndependentCompanyId,
  Record<string, readonly string[]>
>;

/**
 * The subset of `evals/policies.ts` these checks need. Passing the corpus in
 * keeps this module free of an import cycle and lets tests use a tiny fixture.
 */
export type PolicySource = {
  acme: {
    documents: readonly { documentId: string; rules: readonly string[] }[];
  };
  northwind: {
    documents: readonly { documentId: string; rules: readonly string[] }[];
  };
};

export class IndependentEvalError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(
      `The independent evaluation submission is invalid: ${issues.length} issue(s). ` +
        `First: ${issues[0] ?? "unknown"}`,
    );
    this.name = "IndependentEvalError";
    this.issues = issues;
  }
}

function failIf(issues: string[]): void {
  if (issues.length > 0) throw new IndependentEvalError(issues);
}

export function corpusFromPolicies(source: PolicySource): CorpusText {
  const corpus = { acme: {}, northwind: {} } as Record<
    IndependentCompanyId,
    Record<string, readonly string[]>
  >;
  for (const company of INDEPENDENT_COMPANIES) {
    for (const document of source[company].documents) {
      corpus[company][document.documentId] = [...document.rules];
    }
  }
  return corpus;
}

export function inventoryFromCorpus(corpus: CorpusText): CorpusInventory {
  const inventory = { acme: {}, northwind: {} } as CorpusInventory;
  for (const company of INDEPENDENT_COMPANIES) {
    for (const [documentId, rules] of Object.entries(corpus[company])) {
      inventory[company][documentId] = rules.length;
    }
  }
  return inventory;
}

export function inventoryFromManifest(
  manifest: CorpusManifest,
): CorpusInventory {
  const inventory = { acme: {}, northwind: {} } as CorpusInventory;

  for (const company of INDEPENDENT_COMPANIES) {
    for (const document of manifest.companies[company].documents) {
      inventory[company][document.documentId] = document.ruleCount;
    }
  }

  return inventory;
}

export function ruleAt(
  corpus: CorpusText,
  companyId: IndependentCompanyId,
  documentId: string,
  line: number,
): string | null {
  const rules = corpus[companyId]?.[documentId];
  if (rules === undefined) return null;
  return rules[line - 1] ?? null;
}

export function normalizeText(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeQuestionText(text: string): string {
  return normalizeText(text);
}

export function tokenSetOf(text: string): Set<string> {
  return new Set(normalizeText(text).split(" ").filter(Boolean));
}

export function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 && b.size === 0) return 1;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared += 1;
  const union = a.size + b.size - shared;
  return union === 0 ? 0 : shared / union;
}

/** Overlap relative to the smaller set, so a short quote inside a long rule counts. */
export function containment(
  a: ReadonlySet<string>,
  b: ReadonlySet<string>,
): number {
  const smallest = Math.min(a.size, b.size);
  if (smallest === 0) return 0;
  let shared = 0;
  for (const token of a) if (b.has(token)) shared += 1;
  return shared / smallest;
}

export const SHINGLE_SIZE = 5;

export function shingleSetOf(text: string, size = SHINGLE_SIZE): Set<string> {
  const tokens = normalizeText(text).split(" ").filter(Boolean);
  const shingles = new Set<string>();
  if (tokens.length < size) return shingles;
  for (let index = 0; index + size <= tokens.length; index += 1) {
    shingles.add(tokens.slice(index, index + size).join(" "));
  }
  return shingles;
}

/** Operational defaults; recorded in `dedup-policy.md` for the owner to change. */
export const NEAR_DUPLICATE_JACCARD = 0.9;
export const NEAR_DUPLICATE_SHINGLE_CONTAINMENT = 0.8;
export const MAX_REPORTED_DUPLICATE_ISSUES = 20;

export type DuplicateFlag = {
  questionIds: [string, string];
  kind: "exact" | "near";
  scope: "same-company" | "cross-company";
  jaccard: number;
  shingleContainment: number;
  /** Same-company duplicates are blocking; cross-company twins are not (F3). */
  blocking: boolean;
};

type DuplicateCandidate = {
  questionId: string;
  companyId: IndependentCompanyId;
  normalized: string;
  tokens: Set<string>;
  shingles: Set<string>;
};

/**
 * Reports exact and near duplicates. The same wording for two companies is
 * legitimate â€” it is how tenant scoping is tested â€” so it is reported with
 * `blocking: false` instead of being rejected.
 */
export function findDuplicateFlags(
  questions: readonly QuestionSubmission[],
): DuplicateFlag[] {
  const candidates: DuplicateCandidate[] = questions.map((question) => ({
    questionId: question.questionId,
    companyId: question.companyId,
    normalized: normalizeText(question.question),
    tokens: tokenSetOf(question.question),
    shingles: shingleSetOf(question.question),
  }));

  const flags: DuplicateFlag[] = [];
  for (let left = 0; left < candidates.length; left += 1) {
    for (let right = left + 1; right < candidates.length; right += 1) {
      const a = candidates[left]!;
      const b = candidates[right]!;
      const exact = a.normalized === b.normalized;
      const jaccardScore = jaccard(a.tokens, b.tokens);
      const shingleScore = containment(a.shingles, b.shingles);
      const near =
        jaccardScore >= NEAR_DUPLICATE_JACCARD ||
        shingleScore >= NEAR_DUPLICATE_SHINGLE_CONTAINMENT;
      if (!exact && !near) continue;

      const scope =
        a.companyId === b.companyId ? "same-company" : "cross-company";
      flags.push({
        questionIds: [a.questionId, b.questionId],
        kind: exact ? "exact" : "near",
        scope,
        jaccard: jaccardScore,
        shingleContainment: shingleScore,
        blocking: scope === "same-company",
      });
    }
  }
  return flags;
}

/** Checks IDs, company-scoped duplicates and known companies. */
export function validateQuestionSubmissions(
  questions: readonly QuestionSubmission[],
  inventory: CorpusInventory,
): void {
  const issues: string[] = [];
  const ids = new Set<string>();
  const texts = new Set<string>();

  for (const question of questions) {
    if (ids.has(question.questionId)) {
      issues.push(`Duplicate question ID "${question.questionId}".`);
    }
    ids.add(question.questionId);

    // Company-scoped: the same question asked of two companies is a valid
    // tenant-isolation test, not a duplicate (F3).
    const normalized = `${question.companyId}|${normalizeText(question.question)}`;
    if (texts.has(normalized)) {
      issues.push(`Duplicate normalized question at "${question.questionId}".`);
    }
    texts.add(normalized);

    if (Object.keys(inventory[question.companyId] ?? {}).length === 0) {
      issues.push(
        `"${question.questionId}" names company "${question.companyId}", which has no frozen corpus.`,
      );
    }
  }

  const blocking = findDuplicateFlags(questions).filter((flag) => flag.blocking);
  for (const flag of blocking.slice(0, MAX_REPORTED_DUPLICATE_ISSUES)) {
    issues.push(
      `Near-duplicate ${flag.kind} question pair "${flag.questionIds[0]}" and "${flag.questionIds[1]}" ` +
        `(jaccard ${flag.jaccard.toFixed(2)}, shingles ${flag.shingleContainment.toFixed(2)}).`,
    );
  }
  if (blocking.length > MAX_REPORTED_DUPLICATE_ISSUES) {
    issues.push(
      `${blocking.length - MAX_REPORTED_DUPLICATE_ISSUES} further near-duplicate pair(s) not listed.`,
    );
  }

  failIf(issues);
}

/** Token overlap below this means the quoted evidence is not the cited rule. */
export const EVIDENCE_TOKEN_OVERLAP_MIN = 0.5;

export function evidenceMatchesRule(
  evidenceText: string,
  rule: string,
): boolean {
  const evidence = normalizeText(evidenceText);
  const normalizedRule = normalizeText(rule);
  if (evidence.length === 0 || normalizedRule.length === 0) return false;
  if (normalizedRule.includes(evidence) || evidence.includes(normalizedRule)) {
    return true;
  }
  return (
    containment(tokenSetOf(evidence), tokenSetOf(normalizedRule)) >=
    EVIDENCE_TOKEN_OVERLAP_MIN
  );
}

/** The companies whose frozen inventory owns a document (F9). */
function documentOwners(
  inventory: CorpusInventory,
  documentId: string,
): IndependentCompanyId[] {
  return INDEPENDENT_COMPANIES.filter((companyId) =>
    Object.prototype.hasOwnProperty.call(inventory[companyId], documentId),
  );
}

/**
 * A returned passage is a copy of one frozen rule, so it must equal that rule
 * after normalization. Token containment is not enough here: the two companies'
 * rules share most words and differ only in the numbers (F9).
 */
function passageMatchesRule(passageText: string, rule: string): boolean {
  return normalizeText(passageText) === normalizeText(rule);
}

function validReference(
  inventory: CorpusInventory,
  companyId: IndependentCompanyId,
  documentId: string | null | undefined,
  line: number | null | undefined,
): boolean {
  if (documentId === null || documentId === undefined) return false;
  if (line === null || line === undefined) return false;
  const ruleCount = inventory[companyId][documentId];
  return ruleCount !== undefined && line >= 1 && line <= ruleCount;
}

function outcomeNeedsCitation(
  outcome: (typeof REVIEW_OUTCOMES)[number] | AdjudicatedOutcome,
): boolean {
  return needsCitation(outcome);
}

function conditionsKey(conditions: readonly string[]): string {
  return conditions
    .map((condition) => normalizeText(condition))
    .filter((condition) => condition.length > 0)
    .sort()
    .join(" + ");
}

/**
 * Requires exactly two distinct reviewers per question, matching company,
 * corpus-valid references, evidence that quotes the cited rule, and an
 * independent adjudicator whenever they disagree.
 *
 * Disagreement now includes the stated conditions, so two reviewers who agree
 * on the citation but not on the conditions still go to adjudication (F13).
 */
export function validateReviewSubmissions(
  questions: readonly QuestionSubmission[],
  submissions: readonly ReviewSubmission[],
  corpus: CorpusText,
): void {
  const issues: string[] = [];
  const inventory = inventoryFromCorpus(corpus);
  const byId = new Map(
    questions.map((question) => [question.questionId, question]),
  );
  const seen = new Set<string>();

  for (const submission of submissions) {
    const question = byId.get(submission.questionId);
    if (question === undefined) {
      issues.push(`Review for unknown question "${submission.questionId}".`);
      continue;
    }
    if (seen.has(submission.questionId)) {
      issues.push(
        `More than one review submission for "${submission.questionId}".`,
      );
    }
    seen.add(submission.questionId);

    const reviewerIds = submission.reviews.map((review) => review.reviewerId);
    if (new Set(reviewerIds).size !== 2) {
      issues.push(`"${submission.questionId}" needs two distinct reviewers.`);
    }

    for (const review of submission.reviews) {
      if (review.companyId !== question.companyId) {
        issues.push(
          `"${submission.questionId}" has a review for a different company.`,
        );
      }
      if (
        outcomeNeedsCitation(review.expectedOutcome) &&
        !validReference(
          inventory,
          review.companyId,
          review.expectedDocumentId,
          review.expectedLine,
        )
      ) {
        issues.push(
          `"${submission.questionId}" has a ${review.expectedOutcome} review without a valid document and line.`,
        );
        continue;
      }
      if (
        outcomeNeedsCitation(review.expectedOutcome) &&
        review.expectedDocumentId !== null &&
        review.expectedDocumentId !== undefined &&
        review.expectedLine !== null &&
        review.expectedLine !== undefined
      ) {
        const rule = ruleAt(
          corpus,
          review.companyId,
          review.expectedDocumentId,
          review.expectedLine,
        );
        if (rule === null) {
          issues.push(
            `"${submission.questionId}" cites a rule that is not in the frozen corpus.`,
          );
        } else if (!evidenceMatchesRule(review.evidenceText, rule)) {
          issues.push(
            `"${submission.questionId}" evidence does not match the rule at ${review.expectedDocumentId} line ${review.expectedLine}.`,
          );
        }
      }
    }

    const keys = new Set(
      submission.reviews.map(
        (review) =>
          `${review.expectedOutcome}|${review.expectedDocumentId ?? ""}|${review.expectedLine ?? ""}|${conditionsKey(review.requiredConditions)}`,
      ),
    );
    const disagreement = keys.size > 1;

    if (disagreement && submission.adjudication === undefined) {
      issues.push(
        `"${submission.questionId}" has disagreeing reviews and no adjudication.`,
      );
    }
    if (!disagreement && submission.adjudication !== undefined) {
      issues.push(
        `"${submission.questionId}" has an adjudication but the reviews agree.`,
      );
    }

    const adjudication = submission.adjudication;
    if (adjudication !== undefined) {
      if (reviewerIds.includes(adjudication.adjudicatorId)) {
        issues.push(
          `"${submission.questionId}" was adjudicated by one of its reviewers.`,
        );
      }
      if (
        [...adjudication.resolvedReviewerIds].sort().join(",") !==
        [...reviewerIds].sort().join(",")
      ) {
        issues.push(
          `"${submission.questionId}" adjudication does not resolve both reviewers.`,
        );
      }
      if (
        outcomeNeedsCitation(adjudication.finalOutcome) &&
        !validReference(
          inventory,
          question.companyId,
          adjudication.finalDocumentId,
          adjudication.finalLine,
        )
      ) {
        issues.push(
          `"${submission.questionId}" adjudication lacks a valid final document and line.`,
        );
      }
      if (
        adjudication.finalOutcome === "unresolved" &&
        adjudication.unresolvedReason === undefined
      ) {
        issues.push(
          `"${submission.questionId}" is unresolved without a reason.`,
        );
      }
    }
  }

  for (const question of questions) {
    if (!seen.has(question.questionId)) {
      issues.push(`Question "${question.questionId}" has no review submission.`);
    }
  }

  failIf(issues);
}

/**
 * Requires one prediction per question, descending candidate scores, a company
 * on every returned reference, references that exist for the asking company,
 * and a citation whenever the system asserts an answer.
 *
 * The question's company is authoritative. A reference's `tenantCompanyId` is
 * only a claim to verify, never proof of ownership: every reference must name
 * a document and line in the frozen inventory for the asking company, and a
 * supplied `passageText` must equal that frozen rule line (F9).
 */
export function validatePredictions(
  questions: readonly QuestionSubmission[],
  predictions: readonly Prediction[],
  corpus: CorpusText,
): void {
  const issues: string[] = [];
  const inventory = inventoryFromCorpus(corpus);
  const byId = new Map(
    questions.map((question) => [question.questionId, question]),
  );
  const expected = new Set(questions.map((question) => question.questionId));
  const seen = new Set<string>();

  for (const prediction of predictions) {
    const question = byId.get(prediction.questionId);
    if (question === undefined) {
      issues.push(`Prediction for unknown question "${prediction.questionId}".`);
    }
    if (seen.has(prediction.questionId)) {
      issues.push(`Duplicate prediction for "${prediction.questionId}".`);
    }
    seen.add(prediction.questionId);

    for (let index = 1; index < prediction.returnedReferences.length; index += 1) {
      if (
        prediction.returnedReferences[index]!.similarity >
        prediction.returnedReferences[index - 1]!.similarity
      ) {
        issues.push(
          `"${prediction.questionId}" references are not in descending score order.`,
        );
      }
    }

    if (
      (prediction.predictedOutcome === "supported" ||
        prediction.predictedOutcome === "contradicted") &&
      prediction.returnedReferences.length === 0
    ) {
      issues.push(
        `"${prediction.questionId}" asserts ${prediction.predictedOutcome} with no citation.`,
      );
    }

    if (question === undefined) continue;

    for (const reference of prediction.returnedReferences) {
      // The asking company is authoritative. The claimed tenant is checked,
      // but is never used to look up the corpus or to choose a rule.
      if (reference.tenantCompanyId !== question.companyId) {
        issues.push(
          `"${prediction.questionId}" returned a ${reference.tenantCompanyId} reference for a ${question.companyId} question.`,
        );
      }

      const owners = documentOwners(inventory, reference.documentId);
      if (owners.length === 0) {
        issues.push(
          `"${prediction.questionId}" returned document "${reference.documentId}", which is not in the frozen corpus.`,
        );
        continue;
      }
      if (!owners.includes(question.companyId)) {
        issues.push(
          `"${prediction.questionId}" returned document "${reference.documentId}" owned by ${owners.join(", ")}, not ${question.companyId}.`,
        );
        continue;
      }

      const ruleCount = inventory[question.companyId][reference.documentId]!;
      if (reference.line > ruleCount) {
        issues.push(
          `"${prediction.questionId}" returned ${reference.documentId} line ${reference.line}, which does not exist for ${question.companyId} (${ruleCount} line(s) in the frozen corpus).`,
        );
        continue;
      }

      const rule = ruleAt(
        corpus,
        question.companyId,
        reference.documentId,
        reference.line,
      );
      if (rule === null) {
        issues.push(
          `"${prediction.questionId}" returned ${reference.documentId} line ${reference.line}, which does not exist for ${question.companyId} in the frozen corpus.`,
        );
        continue;
      }

      if (
        reference.passageText !== undefined &&
        !passageMatchesRule(reference.passageText, rule)
      ) {
        issues.push(
          `"${prediction.questionId}" returned passage text that is not ${reference.documentId} line ${reference.line} for ${question.companyId}.`,
        );
      }
    }
  }

  for (const questionId of expected) {
    if (!seen.has(questionId)) {
      issues.push(`Question "${questionId}" has no sealed prediction.`);
    }
  }

  failIf(issues);
}

/**
 * Requires one split per question, both companies per split, no group leak and
 * one rule family per topic group.
 *
 * Topic groups are company-scoped: Acme's "discount" group and Northwind's are
 * separate groups, because they rest on different rules.
 */
export function validateSplitAssignments(
  questions: readonly QuestionSubmission[],
  assignments: Readonly<Record<string, IndependentSplit>>,
): void {
  const issues: string[] = [];
  const known = new Set(questions.map((question) => question.questionId));

  for (const question of questions) {
    if (assignments[question.questionId] === undefined) {
      issues.push(`Question "${question.questionId}" has no split.`);
    }
  }
  for (const id of Object.keys(assignments)) {
    if (!known.has(id)) {
      issues.push(`Split assignment for unknown question "${id}".`);
    }
  }

  const groups = new Map<string, Set<IndependentSplit>>();
  const families = new Map<string, Set<string>>();
  for (const question of questions) {
    const split = assignments[question.questionId];
    if (split === undefined) continue;
    const groupKey = `${question.companyId}::${question.topicGroup}`;
    const set = groups.get(groupKey) ?? new Set<IndependentSplit>();
    set.add(split);
    groups.set(groupKey, set);

    const familySet = families.get(groupKey) ?? new Set<string>();
    familySet.add(question.ruleFamily);
    families.set(groupKey, familySet);
  }
  for (const [group, splits] of groups) {
    if (splits.size > 1) issues.push(`Topic group "${group}" crosses splits.`);
  }
  for (const [group, familySet] of families) {
    if (familySet.size > 1) {
      issues.push(`Topic group "${group}" has more than one rule family.`);
    }
  }

  for (const split of INDEPENDENT_SPLITS) {
    const own = questions.filter(
      (question) => assignments[question.questionId] === split,
    );
    for (const company of INDEPENDENT_COMPANIES) {
      if (!own.some((question) => question.companyId === company)) {
        issues.push(`Split "${split}" has no "${company}" question.`);
      }
    }
  }

  failIf(issues);
}

// ---------------------------------------------------------------------------
// F7 / F19: deterministic, group-aware split planning
// ---------------------------------------------------------------------------

export const SPLIT_SEED = "stockroom-STEP09-split-v1";
export const CALIBRATION_FRACTION = 1 / 3;

const FNV_OFFSET = 0xcbf29ce484222325n;
const FNV_PRIME = 0x100000001b3n;
const MASK_64 = 0xffffffffffffffffn;

/**
 * FNV-1a 64-bit. Pure and identical in Node and Workers, so the split can be
 * reproduced years later without a crypto import. Recorded in `split-rule.md`.
 */
export function stableDigest(input: string): string {
  let hash = FNV_OFFSET;
  for (const byte of new TextEncoder().encode(input)) {
    hash ^= BigInt(byte);
    hash = (hash * FNV_PRIME) & MASK_64;
  }
  return hash.toString(16).padStart(16, "0");
}

export const TARGET_CLASSES = ["supported", "unsupported", "excluded"] as const;
export type TargetClass = (typeof TARGET_CLASSES)[number];

/**
 * How an adjudicated label enters the 300/300 target (F6). "unresolved" is
 * excluded from scoring and counted separately.
 */
export function targetClassOf(outcome: AdjudicatedOutcome): TargetClass {
  if (outcome === "answerable") return "supported";
  if (outcome === "unresolved") return "excluded";
  return "unsupported";
}

export type SplitPlanInput = {
  questionId: string;
  companyId: IndependentCompanyId;
  topicGroup: string;
  ruleFamily: string;
  outcome: AdjudicatedOutcome;
};

export type SplitPlanGroup = {
  key: string;
  companyId: IndependentCompanyId;
  topicGroup: string;
  ruleFamily: string;
  questionIds: string[];
  dominantClass: TargetClass;
  mixed: boolean;
};

export type SplitPlan = {
  seed: string;
  calibrationFraction: number;
  assignments: Record<string, IndependentSplit>;
  groups: SplitPlanGroup[];
  notes: string[];
};

type WorkingGroup = SplitPlanGroup & {
  digest: string;
  classCounts: Record<TargetClass, number>;
};

const CLASS_TIE_ORDER: TargetClass[] = ["unsupported", "supported", "excluded"];

function dominantClassOf(
  counts: Record<TargetClass, number>,
): TargetClass {
  let best: TargetClass = "supported";
  let bestCount = -1;
  for (const klass of CLASS_TIE_ORDER) {
    const count = counts[klass];
    if (count > bestCount) {
      best = klass;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Plans the calibration/held-out split after adjudication and before any model
 * run. Groups are never split; the per-class quota uses largest-remainder so
 * the total is as close to `calibrationFraction` as whole groups allow.
 */
export function planSplits(
  items: readonly SplitPlanInput[],
  options: { seed?: string; calibrationFraction?: number } = {},
): SplitPlan {
  const seed = options.seed ?? SPLIT_SEED;
  const calibrationFraction = options.calibrationFraction ?? CALIBRATION_FRACTION;
  const notes: string[] = [];

  const grouped = new Map<string, WorkingGroup>();
  for (const item of items) {
    const key = `${item.companyId}::${item.topicGroup}`;
    let group = grouped.get(key);
    if (group === undefined) {
      group = {
        key,
        companyId: item.companyId,
        topicGroup: item.topicGroup,
        ruleFamily: item.ruleFamily,
        questionIds: [],
        dominantClass: "supported",
        mixed: false,
        digest: stableDigest(`${seed}|${item.companyId}|${item.topicGroup}`),
        classCounts: { supported: 0, unsupported: 0, excluded: 0 },
      };
      grouped.set(key, group);
    }
    if (group.ruleFamily !== item.ruleFamily) {
      notes.push(
        `Topic group "${key}" mixes rule families "${group.ruleFamily}" and "${item.ruleFamily}".`,
      );
    }
    group.questionIds.push(item.questionId);
    group.classCounts[targetClassOf(item.outcome)] += 1;
  }

  const groups = [...grouped.values()].sort((a, b) =>
    a.digest === b.digest
      ? a.key.localeCompare(b.key)
      : a.digest.localeCompare(b.digest),
  );
  for (const group of groups) {
    group.dominantClass = dominantClassOf(group.classCounts);
    const total = group.questionIds.length;
    group.mixed = group.classCounts[group.dominantClass] !== total;
    if (group.mixed) {
      notes.push(
        `Topic group "${group.key}" mixes target classes; it was assigned to "${group.dominantClass}".`,
      );
    }
  }

  const assignments: Record<string, IndependentSplit> = {};

  for (const company of INDEPENDENT_COMPANIES) {
    const companyGroups = groups.filter((group) => group.companyId === company);
    if (companyGroups.length === 0) {
      notes.push(`Company "${company}" has no groups to split.`);
      continue;
    }

    const classTotals: Record<TargetClass, number> = {
      supported: 0,
      unsupported: 0,
      excluded: 0,
    };
    for (const group of companyGroups) {
      for (const klass of TARGET_CLASSES) {
        classTotals[klass] += group.classCounts[klass];
      }
    }

    const companyTotal = TARGET_CLASSES.reduce(
      (sum, klass) => sum + classTotals[klass],
      0,
    );
    const companyQuota = Math.round(calibrationFraction * companyTotal);

    // Largest remainder across classes, so per-class quotas add up.
    const raw: Record<TargetClass, number> = {
      supported: calibrationFraction * classTotals.supported,
      unsupported: calibrationFraction * classTotals.unsupported,
      excluded: calibrationFraction * classTotals.excluded,
    };
    const quotas: Record<TargetClass, number> = {
      supported: Math.floor(raw.supported),
      unsupported: Math.floor(raw.unsupported),
      excluded: Math.floor(raw.excluded),
    };
    let assigned = TARGET_CLASSES.reduce(
      (sum, klass) => sum + quotas[klass],
      0,
    );
    const remainders = TARGET_CLASSES.map((klass) => ({
      klass,
      remainder: raw[klass] - quotas[klass],
    })).sort((a, b) => b.remainder - a.remainder);
    for (const { klass } of remainders) {
      if (assigned >= companyQuota) break;
      quotas[klass] += 1;
      assigned += 1;
    }

    const taken = new Set<string>();
    for (const klass of TARGET_CLASSES) {
      let filled = 0;
      for (const group of companyGroups) {
        if (group.dominantClass !== klass) continue;
        if (filled >= quotas[klass]) break;
        taken.add(group.key);
        filled += group.questionIds.length;
      }
      if (filled > quotas[klass] && quotas[klass] > 0) {
        notes.push(
          `"${company}" ${klass} calibration overshot its quota by ${filled - quotas[klass]} question(s) to keep a group whole.`,
        );
      }
    }

    for (const group of companyGroups) {
      const split: IndependentSplit = taken.has(group.key)
        ? "calibration"
        : "held-out";
      for (const questionId of group.questionIds) {
        assignments[questionId] = split;
      }
    }

    const calibrationCount = companyGroups
      .filter((group) => taken.has(group.key))
      .reduce((sum, group) => sum + group.questionIds.length, 0);
    if (calibrationCount !== companyQuota) {
      notes.push(
        `"${company}" calibration has ${calibrationCount} question(s) against a target of ${companyQuota}.`,
      );
    }
  }

  return {
    seed,
    calibrationFraction,
    assignments,
    groups: groups.map(({ digest: _digest, classCounts: _counts, ...rest }) => rest),
    notes,
  };
}

// ---------------------------------------------------------------------------
// F10 / F11: dataset targets and balance, reported as shortfalls
// ---------------------------------------------------------------------------

export const DATASET_TARGETS = {
  calibration: { supported: 150, unsupported: 150 },
  heldOut: { supported: 300, unsupported: 300 },
} as const;

export const MIN_HELD_OUT_PER_ELIGIBLE_PAIR = 30;
export const COMPANY_SHARE_MIN = 0.4;
export const COMPANY_SHARE_MAX = 0.6;

/**
 * Which adjudicated outcomes each category can meaningfully carry (F11). The
 * 30-case minimum applies only to these pairs; forcing an outcome into a
 * category where it cannot occur would manufacture a fake balance.
 */
export const CATEGORY_OUTCOME_ELIGIBILITY: Record<
  IndependentCategory,
  readonly AdjudicatedOutcome[]
> = {
  "direct-answerable": ["answerable"],
  "paraphrased-policy": ["answerable"],
  // An explicit negative is still answered by the corpus: the rule says "no".
  "explicit-negative": ["answerable"],
  "temporal-condition": ["answerable", "unsupported"],
  "conditional-eligibility": ["answerable", "unsupported"],
  "similar-but-unsupported": ["unsupported"],
  "ambiguous": ["ambiguous"],
  "contradictory-assumption": ["contradictory", "unsupported"],
  "multi-condition": ["answerable", "unsupported"],
  "multi-rule": ["answerable", "unsupported"],
  "conversational-wording": ["answerable", "unsupported", "ambiguous"],
};

export type SplitClassCount = {
  total: number;
  byCompany: Record<IndependentCompanyId, number>;
};

export type TargetReport = {
  counts: Record<IndependentSplit, Record<TargetClass, SplitClassCount>>;
  pairCounts: {
    category: IndependentCategory;
    outcome: AdjudicatedOutcome;
    count: number;
  }[];
  unresolved: number;
  shortfalls: string[];
};

function emptySplitCounts(): Record<TargetClass, SplitClassCount> {
  const make = (): SplitClassCount => ({
    total: 0,
    byCompany: { acme: 0, northwind: 0 },
  });
  return { supported: make(), unsupported: make(), excluded: make() };
}

/**
 * Compares a dataset with the targets and returns every shortfall instead of
 * throwing, because with a 20-rule corpus the targets may not be reachable and
 * that has to be reported, not hidden (F2).
 */
export function reportDatasetTargets(
  questions: readonly QuestionSubmission[],
  assignments: Readonly<Record<string, IndependentSplit>>,
  key: AnswerKey,
): TargetReport {
  const counts: Record<IndependentSplit, Record<TargetClass, SplitClassCount>> =
    { calibration: emptySplitCounts(), "held-out": emptySplitCounts() };
  const shortfalls: string[] = [];

  const entryByQuestion = new Map(
    key.entries.map((entry) => [entry.questionId, entry]),
  );
  const questionById = new Map(
    questions.map((question) => [question.questionId, question]),
  );

  let unresolved = 0;
  const pairMap = new Map<string, number>();

  for (const [questionId, entry] of entryByQuestion) {
    const question = questionById.get(questionId);
    if (question === undefined) {
      shortfalls.push(`Answer key names unknown question "${questionId}".`);
      continue;
    }
    const split = assignments[questionId];
    if (split === undefined) {
      shortfalls.push(`Question "${questionId}" has no split.`);
      continue;
    }
    if (entry.split !== split) {
      shortfalls.push(
        `Answer key split "${entry.split}" differs from the assignment "${split}" for "${questionId}".`,
      );
    }
    if (entry.companyId !== question.companyId) {
      shortfalls.push(
        `Answer key company differs from the question for "${questionId}".`,
      );
    }

    const klass = targetClassOf(entry.finalOutcome);
    const bucket = counts[split][klass];
    bucket.total += 1;
    bucket.byCompany[question.companyId] += 1;

    if (entry.finalOutcome === "unresolved") {
      unresolved += 1;
    } else if (split === "held-out") {
      const pairKey = `${question.category}|${entry.finalOutcome}`;
      pairMap.set(pairKey, (pairMap.get(pairKey) ?? 0) + 1);
    }
  }

  for (const question of questions) {
    if (!entryByQuestion.has(question.questionId)) {
      shortfalls.push(`Question "${question.questionId}" is missing from the answer key.`);
    }
  }

  for (const [split, targets] of [
    ["calibration", DATASET_TARGETS.calibration],
    ["held-out", DATASET_TARGETS.heldOut],
  ] as const) {
    for (const klass of ["supported", "unsupported"] as const) {
      const target = targets[klass];
      const actual = counts[split][klass].total;
      if (actual < target) {
        shortfalls.push(
          `${split} has ${actual} ${klass} question(s); the target is ${target}.`,
        );
      }
      if (actual > 0) {
        for (const company of INDEPENDENT_COMPANIES) {
          const share = counts[split][klass].byCompany[company] / actual;
          if (share < COMPANY_SHARE_MIN || share > COMPANY_SHARE_MAX) {
            shortfalls.push(
              `${split} ${klass} is ${(share * 100).toFixed(0)}% ${company}; expected ${COMPANY_SHARE_MIN * 100}-${COMPANY_SHARE_MAX * 100}%.`,
            );
          }
        }
      }
    }
  }

  const pairCounts = [...pairMap.entries()]
    .map(([pairKey, count]) => {
      const [category, outcome] = pairKey.split("|") as [
        IndependentCategory,
        AdjudicatedOutcome,
      ];
      return { category, outcome, count };
    })
    .sort((a, b) =>
      a.category === b.category
        ? a.outcome.localeCompare(b.outcome)
        : a.category.localeCompare(b.category),
    );

  for (const category of INDEPENDENT_CATEGORIES) {
    for (const outcome of CATEGORY_OUTCOME_ELIGIBILITY[category]) {
      const found = pairCounts.find(
        (pair) => pair.category === category && pair.outcome === outcome,
      );
      const count = found?.count ?? 0;
      if (count < MIN_HELD_OUT_PER_ELIGIBLE_PAIR) {
        shortfalls.push(
          `held-out "${category}" / "${outcome}" has ${count} case(s); the minimum is ${MIN_HELD_OUT_PER_ELIGIBLE_PAIR}.`,
        );
      }
    }
  }

  return { counts, pairCounts, unresolved, shortfalls };
}

// ---------------------------------------------------------------------------
// F15: participant roster and coverage
// ---------------------------------------------------------------------------

const REQUIRED_ROLE_COUNTS: Record<ParticipantRole, number> = {
  author: 1,
  reviewer: 2,
  adjudicator: 1,
  custodian: 1,
  operator: 1,
};

export function validateParticipantRoster(roster: ParticipantRoster): void {
  const issues: string[] = [];
  const ids = new Set<string>();
  const byRole = new Map<ParticipantRole, string[]>();

  for (const participant of roster.participants) {
    if (ids.has(participant.participantId)) {
      issues.push(`Duplicate participant ID "${participant.participantId}".`);
    }
    ids.add(participant.participantId);

    const prefix = participant.participantId.split("-")[0];
    if (prefix !== participant.role) {
      issues.push(
        `Participant "${participant.participantId}" has a "${prefix}" prefix but the role "${participant.role}".`,
      );
    }
    if (!participant.consentMaterial || !participant.consentConfidentiality) {
      issues.push(
        `Participant "${participant.participantId}" has not given both consents.`,
      );
    }

    const list = byRole.get(participant.role) ?? [];
    list.push(participant.participantId);
    byRole.set(participant.role, list);
  }

  for (const role of PARTICIPANT_ROLES) {
    const count = byRole.get(role)?.length ?? 0;
    if (count < REQUIRED_ROLE_COUNTS[role]) {
      issues.push(
        `The roster has ${count} ${role}(s); ${REQUIRED_ROLE_COUNTS[role]} required.`,
      );
    }
  }

  // Authorship and adjudication must not share a person, and neither must
  // review and adjudication, unless the owner documented the overlap.
  const personRef = (id: string): string =>
    roster.participants.find((participant) => participant.participantId === id)
      ?.personRef ?? id;
  const adjudicators = byRole.get("adjudicator") ?? [];
  const excludedRoles = [
    ...(byRole.get("author") ?? []),
    ...(byRole.get("reviewer") ?? []),
  ];
  for (const adjudicator of adjudicators) {
    const adjudicatorRecord = roster.participants.find(
      (participant) => participant.participantId === adjudicator,
    );
    for (const other of excludedRoles) {
      if (personRef(adjudicator) !== personRef(other)) continue;
      const otherRecord = roster.participants.find(
        (participant) => participant.participantId === other,
      );
      const approved =
        adjudicatorRecord?.overlapApproved === true &&
        otherRecord?.overlapApproved === true;
      if (!approved) {
        issues.push(
          `"${adjudicator}" and "${other}" are the same person; authorship or review and adjudication need a documented, approved overlap.`,
        );
      }
    }
  }

  failIf(issues);
}

/** Every ID used in a submission must exist in the roster with the right role. */
export function validateRosterCoverage(
  questions: readonly QuestionSubmission[],
  submissions: readonly ReviewSubmission[],
  roster: ParticipantRoster,
): void {
  const issues: string[] = [];
  const roleById = new Map(
    roster.participants.map((participant) => [
      participant.participantId,
      participant.role,
    ]),
  );

  const check = (id: string, role: ParticipantRole, where: string): void => {
    const actual = roleById.get(id);
    if (actual === undefined) {
      issues.push(`${where} uses "${id}", which is not in the roster.`);
      return;
    }
    if (actual !== role) {
      issues.push(
        `${where} uses "${id}" as ${role}, but the roster records ${actual}.`,
      );
    }
  };

  for (const question of questions) {
    check(question.authorId, "author", `Question "${question.questionId}"`);
  }
  for (const submission of submissions) {
    for (const review of submission.reviews) {
      check(
        review.reviewerId,
        "reviewer",
        `Review of "${submission.questionId}"`,
      );
    }
    if (submission.adjudication !== undefined) {
      check(
        submission.adjudication.adjudicatorId,
        "adjudicator",
        `Adjudication of "${submission.questionId}"`,
      );
    }
  }

  failIf(issues);
}

// ---------------------------------------------------------------------------
// F5: sealed answer key
// ---------------------------------------------------------------------------

export function validateAnswerKey(
  key: AnswerKey,
  manifest: CorpusManifest,
): void {
  const issues: string[] = [];
  const inventory = inventoryFromManifest(manifest);

  if (key.corpusSourceHash !== manifest.sourceCorpusHash) {
    issues.push(
      "The answer key was built from a different corpus hash than the frozen manifest.",
    );
  }

  const seen = new Set<string>();
  for (const entry of key.entries) {
    if (seen.has(entry.questionId)) {
      issues.push(`Duplicate answer key entry "${entry.questionId}".`);
    }
    seen.add(entry.questionId);

    if (
      (entry.finalOutcome === "answerable" ||
        entry.finalOutcome === "contradictory") &&
      !validReference(
        inventory,
        entry.companyId,
        entry.documentId,
        entry.line,
      )
    ) {
      issues.push(
        `"${entry.questionId}" is ${entry.finalOutcome} without a valid document and line.`,
      );
    }
    if (entry.finalOutcome === "unresolved" && entry.unresolvedReason === undefined) {
      issues.push(`"${entry.questionId}" is unresolved without a reason.`);
    }
    if (new Set(entry.provenance.reviewerIds).size !== 2) {
      issues.push(`"${entry.questionId}" does not name two distinct reviewers.`);
    }
    if (entry.provenance.adjudicated !== (entry.provenance.adjudicatorId !== null)) {
      issues.push(
        `"${entry.questionId}" provenance disagrees about whether it was adjudicated.`,
      );
    }
    if (
      entry.provenance.adjudicatorId !== null &&
      entry.provenance.reviewerIds.includes(entry.provenance.adjudicatorId)
    ) {
      issues.push(`"${entry.questionId}" was adjudicated by one of its reviewers.`);
    }
  }

  failIf(issues);
}

// ---------------------------------------------------------------------------
// F6: scoring map, verdicts and metrics
// ---------------------------------------------------------------------------

export type DecisionVerdict =
  | "correct"
  | "citation-mismatch"
  | "false-support"
  | "wrong-abstention"
  | "wrong-assertion"
  | "error"
  | "excluded";

export type Citation = { documentId: string; line: number };

/**
 * The owner's mapping of 2026-12-20, in code. `error` is never correct and is
 * never counted as a correct abstention.
 */
export function classifyDecision(input: {
  label: AdjudicatedOutcome;
  predicted: PredictionOutcome;
  expectedDocumentId: string | null;
  expectedLine: number | null;
  returnedReferences: readonly Citation[];
}): DecisionVerdict {
  if (input.label === "unresolved") return "excluded";
  if (input.predicted === "error") return "error";

  const accepted = input.predicted === "supported";
  const abstained =
    input.predicted === "insufficient" || input.predicted === "not_covered";
  const contradicts = input.predicted === "contradicted";
  const cites =
    input.expectedDocumentId !== null &&
    input.expectedLine !== null &&
    input.returnedReferences.some(
      (reference) =>
        reference.documentId === input.expectedDocumentId &&
        reference.line === input.expectedLine,
    );

  if (input.label === "answerable") {
    if (accepted) return cites ? "correct" : "citation-mismatch";
    if (contradicts) return "wrong-assertion";
    return "wrong-abstention";
  }

  if (input.label === "contradictory") {
    if (contradicts) return "correct";
    if (accepted) return "false-support";
    return "wrong-abstention";
  }

  // unsupported or ambiguous: the corpus does not establish the claim.
  if (accepted) return "false-support";
  if (contradicts) return "wrong-assertion";
  if (abstained) return "correct";
  return "wrong-abstention";
}

export function wilsonInterval(
  successes: number,
  total: number,
  z = 1.96,
): { lower: number; upper: number } | null {
  if (total <= 0) return null;
  const proportion = successes / total;
  const denominator = 1 + (z * z) / total;
  const center = (proportion + (z * z) / (2 * total)) / denominator;
  const margin =
    (z * Math.sqrt((proportion * (1 - proportion)) / total + (z * z) / (4 * total * total))) /
    denominator;
  return {
    lower: Math.max(0, center - margin),
    upper: Math.min(1, center + margin),
  };
}

export type ScoreEntry = {
  questionId: string;
  companyId: IndependentCompanyId;
  split: IndependentSplit;
  category: IndependentCategory;
  label: AdjudicatedOutcome;
  predicted: PredictionOutcome;
  expectedDocumentId: string | null;
  expectedLine: number | null;
  returnedReferences: readonly Citation[];
};

export type MetricBlock = {
  questions: number;
  answerable: number;
  unsupported: number;
  contradictory: number;
  ambiguous: number;
  unresolved: number;
  correct: number;
  /** Correct decisions per label, so a rate never divides by the wrong pool. */
  answerableCorrect: number;
  unsupportedCorrect: number;
  contradictoryCorrect: number;
  ambiguousCorrect: number;
  falseSupport: number;
  citationMismatch: number;
  wrongAbstention: number;
  wrongAssertion: number;
  error: number;
  falseSupportRate: number | null;
  falseSupportUpper95: number | null;
  supportedRecall: number | null;
  unsupportedRejectionRate: number | null;
  contradictoryDetectionRate: number | null;
  ambiguousRejectionRate: number | null;
  citationAccuracy: number | null;
  errorRate: number | null;
};

function ratio(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator;
}

function emptyBlock(): MetricBlock {
  return {
    questions: 0,
    answerable: 0,
    unsupported: 0,
    contradictory: 0,
    ambiguous: 0,
    unresolved: 0,
    correct: 0,
    answerableCorrect: 0,
    unsupportedCorrect: 0,
    contradictoryCorrect: 0,
    ambiguousCorrect: 0,
    falseSupport: 0,
    citationMismatch: 0,
    wrongAbstention: 0,
    wrongAssertion: 0,
    error: 0,
    falseSupportRate: null,
    falseSupportUpper95: null,
    supportedRecall: null,
    unsupportedRejectionRate: null,
    contradictoryDetectionRate: null,
    ambiguousRejectionRate: null,
    citationAccuracy: null,
    errorRate: null,
  };
}

function accumulate(block: MetricBlock, entry: ScoreEntry): void {
  const verdict = classifyDecision({
    label: entry.label,
    predicted: entry.predicted,
    expectedDocumentId: entry.expectedDocumentId,
    expectedLine: entry.expectedLine,
    returnedReferences: entry.returnedReferences,
  });

  block.questions += 1;
  if (entry.label === "answerable") block.answerable += 1;
  if (entry.label === "unsupported") block.unsupported += 1;
  if (entry.label === "contradictory") block.contradictory += 1;
  if (entry.label === "ambiguous") block.ambiguous += 1;
  if (entry.label === "unresolved") block.unresolved += 1;

  if (verdict === "correct") {
    block.correct += 1;
    if (entry.label === "answerable") block.answerableCorrect += 1;
    if (entry.label === "unsupported") block.unsupportedCorrect += 1;
    if (entry.label === "contradictory") block.contradictoryCorrect += 1;
    if (entry.label === "ambiguous") block.ambiguousCorrect += 1;
  }
  if (verdict === "false-support") block.falseSupport += 1;
  if (verdict === "citation-mismatch") block.citationMismatch += 1;
  if (verdict === "wrong-abstention") block.wrongAbstention += 1;
  if (verdict === "wrong-assertion") block.wrongAssertion += 1;
  if (verdict === "error") block.error += 1;
}

function finalize(block: MetricBlock): MetricBlock {
  // The must-not-answer pool: every question the corpus does not establish.
  const mustNotAnswer = block.unsupported + block.contradictory + block.ambiguous;
  const interval = wilsonInterval(block.falseSupport, mustNotAnswer);
  const scored = block.questions - block.unresolved;

  block.falseSupportRate = ratio(block.falseSupport, mustNotAnswer);
  block.falseSupportUpper95 = interval?.upper ?? null;
  block.supportedRecall = ratio(block.answerableCorrect, block.answerable);
  block.unsupportedRejectionRate = ratio(
    block.unsupportedCorrect,
    block.unsupported,
  );
  block.contradictoryDetectionRate = ratio(
    block.contradictoryCorrect,
    block.contradictory,
  );
  block.ambiguousRejectionRate = ratio(
    block.ambiguousCorrect,
    block.ambiguous,
  );
  block.citationAccuracy = ratio(
    block.answerableCorrect,
    block.answerableCorrect + block.citationMismatch,
  );
  block.errorRate = ratio(block.error, scored);
  return block;
}

export type ScoreReport = {
  overall: MetricBlock;
  calibration: MetricBlock;
  heldOut: MetricBlock;
  perCompany: Record<IndependentSplit, Record<IndependentCompanyId, MetricBlock>>;
  excluded: { questionId: string; reason: string }[];
};

/**
 * Scores locked predictions against the sealed key. Run only after the key is
 * released; the CLI refuses to read a key beside a prediction file.
 */
export function scorePredictions(entries: readonly ScoreEntry[]): ScoreReport {
  const overall = emptyBlock();
  const calibration = emptyBlock();
  const heldOut = emptyBlock();
  const perCompany = {
    calibration: { acme: emptyBlock(), northwind: emptyBlock() },
    "held-out": { acme: emptyBlock(), northwind: emptyBlock() },
  } as Record<IndependentSplit, Record<IndependentCompanyId, MetricBlock>>;
  const excluded: { questionId: string; reason: string }[] = [];

  for (const entry of entries) {
    accumulate(overall, entry);
    accumulate(entry.split === "calibration" ? calibration : heldOut, entry);
    accumulate(perCompany[entry.split][entry.companyId], entry);
    if (entry.label === "unresolved") {
      excluded.push({
        questionId: entry.questionId,
        reason: "Adjudicated unresolved; excluded from primary scoring.",
      });
    }
  }

  return {
    overall: finalize(overall),
    calibration: finalize(calibration),
    heldOut: finalize(heldOut),
    perCompany: {
      calibration: {
        acme: finalize(perCompany.calibration.acme),
        northwind: finalize(perCompany.calibration.northwind),
      },
      "held-out": {
        acme: finalize(perCompany["held-out"].acme),
        northwind: finalize(perCompany["held-out"].northwind),
      },
    },
    excluded,
  };
}

/**
 * Cohen's kappa between the two reviewers, the cheapest evidence that the
 * reviews were independent rather than copied (F16). Returns null when there
 * are too few labels to say anything.
 */
export function cohensKappa(
  pairs: readonly (readonly [string, string])[],
): number | null {
  if (pairs.length === 0) return null;
  const labels = new Set<string>();
  for (const [left, right] of pairs) {
    labels.add(left);
    labels.add(right);
  }
  if (labels.size < 2) return null;

  let agreements = 0;
  const leftCounts = new Map<string, number>();
  const rightCounts = new Map<string, number>();
  for (const [left, right] of pairs) {
    if (left === right) agreements += 1;
    leftCounts.set(left, (leftCounts.get(left) ?? 0) + 1);
    rightCounts.set(right, (rightCounts.get(right) ?? 0) + 1);
  }

  const observed = agreements / pairs.length;
  let expected = 0;
  for (const label of labels) {
    expected +=
      ((leftCounts.get(label) ?? 0) / pairs.length) *
      ((rightCounts.get(label) ?? 0) / pairs.length);
  }
  if (expected >= 1) return null;
  return (observed - expected) / (1 - expected);
}

/** Simple percent agreement, reported beside kappa. */
export function percentAgreement(
  pairs: readonly (readonly [string, string])[],
): number | null {
  if (pairs.length === 0) return null;
  const agreements = pairs.filter(([left, right]) => left === right).length;
  return agreements / pairs.length;
}
