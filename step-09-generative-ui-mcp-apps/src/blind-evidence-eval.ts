/**
 * EXPERIMENTAL blind evidence evaluation.
 *
 * This module evaluates the existing evidence validator on a separate,
 * newly authored question set. It does not change validator rules. Expected
 * labels are used only after the validator has produced its assessment, and
 * the objects handed to it contain no label, category or rationale.
 *
 * Candidates are selected locally from the policy fixtures with the
 * deterministic test embedder (top three by cosine similarity). This is a
 * documented test methodology, not real BGE-M3 retrieval.
 */

import { z } from "zod";
import { cosineSimilarity, deterministicEmbedding } from "./embeddings.ts";
import type { PolicyCorpus } from "./expanded-eval.ts";
import {
  assessEvidence,
  type EvidenceAssessment,
  type EvidenceCandidate,
  type EvidenceOutcome,
} from "./evidence-validation.ts";

export const BLIND_COMPANIES = ["acme", "northwind"] as const;
export type BlindCompanyId = (typeof BLIND_COMPANIES)[number];

export const BLIND_CATEGORIES = [
  "direct-answerable",
  "paraphrased-answerable",
  "explicit-negative",
  "temporal-condition",
  "credit-approval",
  "discount-eligibility",
  "return-replacement",
  "off-topic",
  "similar-but-unsupported",
  "missing-or-ambiguous",
] as const;
export type BlindCategory = (typeof BLIND_CATEGORIES)[number];

export const blindExpectedSchema = z.discriminatedUnion("classification", [
  z
    .object({
      classification: z.literal("supported"),
      documentId: z.string().min(1),
      line: z.number().int().positive(),
    })
    .strict(),
  z
    .object({
      classification: z.literal("negative"),
      documentId: z.string().min(1),
      line: z.number().int().positive(),
    })
    .strict(),
  z.object({ classification: z.literal("abstain") }).strict(),
]);

export const blindQuestionSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{2,100}$/),
    companyId: z.enum(BLIND_COMPANIES),
    question: z.string().min(5).max(500),
    expected: blindExpectedSchema,
    category: z.enum(BLIND_CATEGORIES),
    rationale: z.string().min(5).max(500),
  })
  .strict();

export const blindQuestionFileSchema = z
  .object({
    version: z.literal(1),
    description: z.string(),
    provenance: z.string(),
    questions: z.array(blindQuestionSchema).min(40),
  })
  .strict();

export type BlindExpected = z.infer<typeof blindExpectedSchema>;
export type BlindQuestion = z.infer<typeof blindQuestionSchema>;
export type BlindQuestionFile = z.infer<typeof blindQuestionFileSchema>;

export class BlindEvalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BlindEvalError";
  }
}

/** Case, punctuation and whitespace insensitive, for duplicate detection. */
export function normalizeBlindQuestion(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Validates references, labels and per-company category coverage.
 *
 * It never calls the validator and never reads a candidate.
 */
export function validateBlindQuestionFile(
  file: BlindQuestionFile,
  policies: PolicyCorpus,
): void {
  const ids = new Set<string>();
  const texts = new Set<string>();

  for (const question of file.questions) {
    if (ids.has(question.id)) {
      throw new BlindEvalError(`Duplicate question ID "${question.id}".`);
    }
    ids.add(question.id);

    const normalized = normalizeBlindQuestion(question.question);
    if (texts.has(normalized)) {
      throw new BlindEvalError(`Duplicate question text at "${question.id}".`);
    }
    texts.add(normalized);

    const expected = question.expected;
    if (expected.classification !== "abstain") {
      const document = policies[question.companyId].documents.find(
        (item) => item.documentId === expected.documentId,
      );
      if (document === undefined) {
        throw new BlindEvalError(
          `"${question.id}" cites unknown document "${expected.documentId}".`,
        );
      }
      if (expected.line < 1 || expected.line > document.rules.length) {
        throw new BlindEvalError(
          `"${question.id}" cites line ${expected.line}, outside "${document.documentId}".`,
        );
      }
    }

    if (
      (question.category === "off-topic" ||
        question.category === "missing-or-ambiguous") &&
      expected.classification !== "abstain"
    ) {
      throw new BlindEvalError(
        `"${question.id}" is ${question.category} but does not expect abstention.`,
      );
    }
    if (
      question.category === "explicit-negative" &&
      expected.classification !== "negative"
    ) {
      throw new BlindEvalError(
        `"${question.id}" is explicit-negative but is not labelled negative.`,
      );
    }
  }

  for (const companyId of BLIND_COMPANIES) {
    const own = file.questions.filter((item) => item.companyId === companyId);
    for (const category of BLIND_CATEGORIES) {
      if (!own.some((item) => item.category === category)) {
        throw new BlindEvalError(
          `Company "${companyId}" has no "${category}" question.`,
        );
      }
    }
  }
}

/** Keeps the first question for each normalized text. */
export function deduplicateBlindQuestions(
  questions: readonly BlindQuestion[],
): {
  unique: BlindQuestion[];
  duplicates: Array<{ kept: string; dropped: string }>;
} {
  const seen = new Map<string, BlindQuestion>();
  const unique: BlindQuestion[] = [];
  const duplicates: Array<{ kept: string; dropped: string }> = [];

  for (const question of questions) {
    const key = normalizeBlindQuestion(question.question);
    const existing = seen.get(key);
    if (existing !== undefined) {
      duplicates.push({ kept: existing.id, dropped: question.id });
      continue;
    }
    seen.set(key, question);
    unique.push(question);
  }

  return { unique, duplicates };
}

export type BlindCandidate = EvidenceCandidate & {
  similarity: number;
  rank: number;
};

/**
 * The label-free object handed to `assessEvidence`.
 *
 * Only company, question text and candidate fields are included; a test
 * asserts that no expected label or category can appear here.
 */
export function toEvidenceInput(
  question: BlindQuestion,
  candidates: readonly BlindCandidate[],
): { companyId: string; question: string; candidates: EvidenceCandidate[] } {
  return {
    companyId: question.companyId,
    question: question.question,
    candidates: candidates.map((candidate) => ({
      companyId: candidate.companyId,
      documentId: candidate.documentId,
      line: candidate.line,
      content: candidate.content,
      similarity: candidate.similarity,
    })),
  };
}

/** Selects the top three fixture passages with the deterministic embedder. */
export function selectBlindCandidates(
  question: BlindQuestion,
  policies: PolicyCorpus,
): BlindCandidate[] {
  const company = policies[question.companyId];
  if (company === undefined) {
    throw new BlindEvalError(
      `No policy fixture exists for "${question.companyId}".`,
    );
  }

  const questionEmbedding = deterministicEmbedding(question.question);
  const scored = company.documents.flatMap((document) =>
    document.rules.map((content, index) => ({
      companyId: question.companyId,
      documentId: document.documentId,
      line: index + 1,
      content,
      similarity: cosineSimilarity(
        questionEmbedding,
        deterministicEmbedding(content),
      ),
    })),
  );

  return scored
    .sort((left, right) => right.similarity - left.similarity)
    .slice(0, 3)
    .map((candidate, index) => ({ ...candidate, rank: index + 1 }));
}

export const DECISION_MODES = [
  "validator",
  "similarity",
  "combined",
] as const;
export type BlindMode = (typeof DECISION_MODES)[number];

export type BlindCaseResult = {
  id: string;
  companyId: BlindCompanyId;
  category: BlindCategory;
  expected: BlindExpected["classification"];
  candidateSource: "deterministic-test-embedder-top3" | "unavailable";
  candidates: Array<{ documentId: string; line: number; similarity: number }>;
  bestSimilarity: number | null;
  bestSecondMargin: number | null;
  evidenceOutcome: EvidenceOutcome | "unavailable";
  answersNegative: boolean;
  accepted: Record<BlindMode, boolean>;
  correct: Record<BlindMode, boolean>;
  falseSupport: boolean;
  falseAbstention: boolean;
  correctNegative: boolean;
  incorrectNegative: boolean;
  unsupportedAccepted: boolean;
  supportedRejected: boolean;
  unavailable: boolean;
};

export type BlindMetrics = {
  total: number;
  correct: number;
  falseSupport: number;
  falseAbstention: number;
  correctNegative: number;
  incorrectNegative: number;
  unsupportedAccepted: number;
  supportedRejected: number;
  unavailable: number;
};

function emptyMetrics(): BlindMetrics {
  return {
    total: 0,
    correct: 0,
    falseSupport: 0,
    falseAbstention: 0,
    correctNegative: 0,
    incorrectNegative: 0,
    unsupportedAccepted: 0,
    supportedRejected: 0,
    unavailable: 0,
  };
}

function addMetrics(
  metrics: BlindMetrics,
  result: BlindCaseResult,
  mode: BlindMode,
): void {
  metrics.total += 1;
  if (result.unavailable) {
    metrics.unavailable += 1;
    return;
  }
  if (result.correct[mode]) metrics.correct += 1;

  // These counters are derived for the mode under test, not copied from the
  // validator's flags: a mode can accept a case for a different reason.
  const falseSupport =
    result.expected === "abstain" && result.accepted[mode];
  const falseAbstention =
    result.expected === "supported" && !result.accepted[mode];

  if (falseSupport) {
    metrics.falseSupport += 1;
    metrics.unsupportedAccepted += 1;
  }
  if (falseAbstention) {
    metrics.falseAbstention += 1;
    metrics.supportedRejected += 1;
  }
  if (result.expected === "negative") {
    if (result.correct[mode]) metrics.correctNegative += 1;
    else metrics.incorrectNegative += 1;
  }
}

export function metricsFor(
  results: readonly BlindCaseResult[],
  mode: BlindMode,
): BlindMetrics {
  const metrics = emptyMetrics();
  for (const result of results) addMetrics(metrics, result, mode);
  return metrics;
}

export type BlindEvalReport = {
  protocol: {
    command: string;
    threshold: number;
    embedder: "deterministic-test-embedder";
    candidateMethod: "top-three-cosine-over-policy-fixtures";
    manifestVerified: boolean;
  };
  dataset: {
    raw: number;
    unique: number;
    byCompany: Record<BlindCompanyId, number>;
    byCategory: Record<BlindCategory, number>;
    duplicates: Array<{ kept: string; dropped: string }>;
  };
  metrics: Record<BlindMode, BlindMetrics>;
  uniqueMetrics: Record<BlindMode, BlindMetrics>;
  byCompany: Record<BlindCompanyId, Record<BlindMode, BlindMetrics>>;
  byCategory: Record<BlindCategory, Record<BlindMode, BlindMetrics>>;
  results: BlindCaseResult[];
};

function evaluateCase(question: BlindQuestion, policies: PolicyCorpus): BlindCaseResult {
  const candidates = selectBlindCandidates(question, policies);
  const unavailable = candidates.length === 0;
  const input = toEvidenceInput(question, candidates);
  const evidence: EvidenceAssessment = assessEvidence(input);

  const validatorAccepted =
    evidence.outcome === "supported" || evidence.answersNegative;
  const similarityAccepted = candidates.some(
    (candidate) => candidate.similarity >= 0.3,
  );
  const combinedAccepted = similarityAccepted && validatorAccepted;

  const accepted: Record<BlindMode, boolean> = {
    validator: validatorAccepted,
    similarity: similarityAccepted,
    combined: combinedAccepted,
  };

  const negativeCorrect: Record<BlindMode, boolean> = {
    validator: evidence.answersNegative,
    similarity: similarityAccepted,
    combined: similarityAccepted && evidence.answersNegative,
  };

  const correct: Record<BlindMode, boolean> = {
    validator:
      question.expected.classification === "abstain"
        ? !validatorAccepted
        : question.expected.classification === "supported"
          ? evidence.outcome === "supported"
          : evidence.answersNegative,
    similarity:
      question.expected.classification === "abstain"
        ? !similarityAccepted
        : similarityAccepted,
    combined:
      question.expected.classification === "abstain"
        ? !combinedAccepted
        : question.expected.classification === "supported"
          ? combinedAccepted
          : negativeCorrect.combined,
  };

  const best = candidates[0]?.similarity ?? null;
  const second = candidates[1]?.similarity ?? null;

  return {
    id: question.id,
    companyId: question.companyId,
    category: question.category,
    expected: question.expected.classification,
    candidateSource: unavailable
      ? "unavailable"
      : "deterministic-test-embedder-top3",
    candidates: candidates.map((candidate) => ({
      documentId: candidate.documentId,
      line: candidate.line,
      similarity: candidate.similarity,
    })),
    bestSimilarity: best,
    bestSecondMargin: best === null || second === null ? null : best - second,
    evidenceOutcome: unavailable ? "unavailable" : evidence.outcome,
    answersNegative: evidence.answersNegative,
    accepted,
    correct,
    falseSupport:
      question.expected.classification === "abstain" && validatorAccepted,
    falseAbstention:
      question.expected.classification === "supported" && !validatorAccepted,
    correctNegative:
      question.expected.classification === "negative" &&
      negativeCorrect.validator,
    incorrectNegative:
      question.expected.classification === "negative" &&
      !negativeCorrect.validator,
    unsupportedAccepted:
      question.expected.classification === "abstain" && validatorAccepted,
    supportedRejected:
      question.expected.classification === "supported" && !validatorAccepted,
    unavailable,
  };
}

/**
 * Runs the blind evaluation. Expected labels are read only by `evaluateCase`
 * after `assessEvidence` has returned.
 */
export function runBlindEvidenceEval(
  file: BlindQuestionFile,
  policies: PolicyCorpus,
  options: { manifestVerified: boolean },
): BlindEvalReport {
  validateBlindQuestionFile(file, policies);

  const { unique, duplicates } = deduplicateBlindQuestions(file.questions);
  const results = file.questions.map((question) =>
    evaluateCase(question, policies),
  );
  const uniqueResults = unique.map((question) =>
    evaluateCase(question, policies),
  );

  const metrics = {} as Record<BlindMode, BlindMetrics>;
  const uniqueMetrics = {} as Record<BlindMode, BlindMetrics>;
  for (const mode of DECISION_MODES) {
    metrics[mode] = metricsFor(results, mode);
    uniqueMetrics[mode] = metricsFor(uniqueResults, mode);
  }

  const byCompany = {} as Record<
    BlindCompanyId,
    Record<BlindMode, BlindMetrics>
  >;
  for (const companyId of BLIND_COMPANIES) {
    const own = results.filter((result) => result.companyId === companyId);
    byCompany[companyId] = {} as Record<BlindMode, BlindMetrics>;
    for (const mode of DECISION_MODES) {
      byCompany[companyId][mode] = metricsFor(own, mode);
    }
  }

  const byCategory = {} as Record<
    BlindCategory,
    Record<BlindMode, BlindMetrics>
  >;
  for (const category of BLIND_CATEGORIES) {
    const own = results.filter((result) => result.category === category);
    byCategory[category] = {} as Record<BlindMode, BlindMetrics>;
    for (const mode of DECISION_MODES) {
      byCategory[category][mode] = metricsFor(own, mode);
    }
  }

  const countBy = <T extends string>(
    values: readonly T[],
    keys: readonly T[],
  ): Record<T, number> => {
    const counts = {} as Record<T, number>;
    for (const key of keys) {
      counts[key] = values.filter((value) => value === key).length;
    }
    return counts;
  };

  return {
    protocol: {
      command: "npm run eval:evidence:blind",
      threshold: 0.3,
      embedder: "deterministic-test-embedder",
      candidateMethod: "top-three-cosine-over-policy-fixtures",
      manifestVerified: options.manifestVerified,
    },
    dataset: {
      raw: file.questions.length,
      unique: unique.length,
      byCompany: countBy(
        file.questions.map((item) => item.companyId),
        BLIND_COMPANIES,
      ),
      byCategory: countBy(
        file.questions.map((item) => item.category),
        BLIND_CATEGORIES,
      ),
      duplicates,
    },
    metrics,
    uniqueMetrics,
    byCompany,
    byCategory,
    results,
  };
}
