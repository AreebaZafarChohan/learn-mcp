/**
 * Reproducible retrieval metrics for saved evaluation reports.
 *
 * Candidate recall (was the expected rule retrieved at rank 1 or in the top
 * three) is separate from the threshold decision (was it accepted, and did it
 * cite the expected line). No database or model is called.
 */

export type RetrievedPassage = {
  documentId: string;
  line: number;
  similarity: number;
};

export type MetricCase =
  | {
      expected: "answerable";
      documentId: string;
      line: number;
      passages: readonly RetrievedPassage[];
    }
  | {
      expected: "abstain";
      passages: readonly RetrievedPassage[];
    };

export type CandidateRecall = {
  answerable: number;
  available: number;
  documentTop1: number;
  documentTop3: number;
  lineTop1: number;
  lineTop3: number;
  missingExpected: number;
};

/** Measures whether the expected rule reached the candidate set at all. */
export function candidateRecall(
  cases: readonly MetricCase[],
): CandidateRecall {
  const answerable = cases.filter(
    (item): item is Extract<MetricCase, { expected: "answerable" }> =>
      item.expected === "answerable",
  );

  let available = 0;
  let documentTop1 = 0;
  let documentTop3 = 0;
  let lineTop1 = 0;
  let lineTop3 = 0;

  for (const item of answerable) {
    if (item.passages.length > 0) available += 1;
    const top = item.passages[0];
    if (top?.documentId === item.documentId) documentTop1 += 1;
    if (
      item.passages.some((passage) => passage.documentId === item.documentId)
    ) {
      documentTop3 += 1;
    }
    if (top?.documentId === item.documentId && top.line === item.line) {
      lineTop1 += 1;
    }
    if (
      item.passages.some(
        (passage) =>
          passage.documentId === item.documentId && passage.line === item.line,
      )
    ) {
      lineTop3 += 1;
    }
  }

  return {
    answerable: answerable.length,
    available,
    documentTop1,
    documentTop3,
    lineTop1,
    lineTop3,
    missingExpected: answerable.length - lineTop3,
  };
}

export type ThresholdDecisionMetrics = {
  threshold: number;
  cases: number;
  answerable: number;
  abstain: number;
  truePositives: number;
  falsePositives: number;
  trueNegatives: number;
  missedAnswerable: number;
  wrongCitation: number;
  precision: number | null;
  recall: number | null;
  falseSupportRate: number | null;
  correctAbstentionRate: number | null;
  falseAbstentionRate: number | null;
};

function rate(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator;
}

/** Refuses an impossible similarity threshold instead of scoring nonsense. */
function assertThreshold(threshold: number): void {
  if (!Number.isFinite(threshold) || threshold < -1 || threshold > 1) {
    throw new Error("The threshold must be a finite number from -1 to 1.");
  }
}

/**
 * Applies one threshold to recorded passages.
 *
 * An answerable case is a true positive only when the expected document and
 * line are among passages at or above the threshold. A returned but wrong
 * citation is recorded separately and also counts as a missed answerable case.
 */
export function thresholdMetrics(
  cases: readonly MetricCase[],
  threshold: number,
): ThresholdDecisionMetrics {
  assertThreshold(threshold);
  let answerable = 0;
  let abstain = 0;
  let truePositives = 0;
  let falsePositives = 0;
  let trueNegatives = 0;
  let wrongCitation = 0;

  for (const item of cases) {
    const accepted = item.passages.filter(
      (passage) => passage.similarity >= threshold,
    );

    if (item.expected === "abstain") {
      abstain += 1;
      if (accepted.length > 0) falsePositives += 1;
      else trueNegatives += 1;
      continue;
    }

    answerable += 1;
    const cited = accepted.some(
      (passage) =>
        passage.documentId === item.documentId && passage.line === item.line,
    );
    if (cited) truePositives += 1;
    else if (accepted.length > 0) wrongCitation += 1;
  }

  const missedAnswerable = answerable - truePositives;
  const acceptedTotal = truePositives + falsePositives + wrongCitation;

  return {
    threshold,
    cases: cases.length,
    answerable,
    abstain,
    truePositives,
    falsePositives,
    trueNegatives,
    missedAnswerable,
    wrongCitation,
    precision: rate(truePositives, acceptedTotal),
    recall: rate(truePositives, answerable),
    falseSupportRate: rate(falsePositives, abstain),
    correctAbstentionRate: rate(trueNegatives, abstain),
    falseAbstentionRate: rate(missedAnswerable, answerable),
  };
}

export type IdentifiedMetricCase = MetricCase & {
  /** The underlying question. Tenant copies share it. */
  questionId?: string;
  /**
   * The company scope. It joins the canonical key when present, because a
   * question ID may be reused by different companies. The tenant never does.
   */
  companyId?: string;
  /** Optional record identity, for reporting only. */
  recordId?: string;
  /** Optional fixture identity, never part of the canonical key. */
  tenantId?: string;
};

/**
 * The canonical identity: `companyId::questionId` when company is present,
 * otherwise `questionId`. Tenant and fixture are deliberately excluded.
 */
export function canonicalQuestionIdentity(record: {
  questionId?: string;
  companyId?: string;
}): string | null {
  const questionId = record.questionId?.trim();
  if (questionId === undefined || questionId === "") return null;
  const companyId = record.companyId?.trim();
  return companyId === undefined || companyId === ""
    ? questionId
    : `${companyId}::${questionId}`;
}

function expectedSignature(item: MetricCase): string {
  return item.expected === "abstain"
    ? "abstain"
    : `answerable:${item.documentId}:${item.line}`;
}

export type DeduplicatedQuestion = {
  identity: string;
  questionId: string;
  signature: string;
  signatures: string[];
  conflict: boolean;
  records: IdentifiedMetricCase[];
};

export type MetricDeduplication = {
  rawRecordCount: number;
  distinctQuestionCount: number;
  nonConflictingQuestionCount: number;
  duplicateRecordCount: number;
  conflictingQuestionCount: number;
  missingIdentityCount: number;
  excludedRecordCount: number;
  questions: DeduplicatedQuestion[];
  missingIdentity: IdentifiedMetricCase[];
};

/**
 * Groups records by the canonical question identity.
 *
 * The key is `companyId::questionId` when a company is present, otherwise
 * `questionId`. The tenant is deliberately not part of it. A group whose records
 * disagree on expected outcome, document or line is a conflict: it is reported
 * and excluded from downstream metrics rather than silently resolved. A record
 * with no question ID is rejected for the same reason.
 */
export function deduplicateMetricCases(
  records: readonly IdentifiedMetricCase[],
): MetricDeduplication {
  const groups = new Map<string, IdentifiedMetricCase[]>();
  const missingIdentity: IdentifiedMetricCase[] = [];

  for (const record of records) {
    const identity = canonicalQuestionIdentity(record);
    if (identity === null) {
      missingIdentity.push(record);
      continue;
    }
    const group = groups.get(identity) ?? [];
    group.push(record);
    groups.set(identity, group);
  }

  const questions: DeduplicatedQuestion[] = [...groups.entries()]
    .map(([identity, group]) => {
      const signatures = [...new Set(group.map(expectedSignature))].sort();
      return {
        identity,
        questionId: group[0]!.questionId!.trim(),
        signature: signatures[0]!,
        signatures,
        conflict: signatures.length > 1,
        records: group,
      };
    })
    .sort((left, right) => left.identity.localeCompare(right.identity));

  const conflictingQuestionCount = questions.filter(
    (question) => question.conflict,
  ).length;
  const identifiedRecordCount = records.length - missingIdentity.length;
  const excludedRecords = questions
    .filter((question) => question.conflict)
    .reduce((sum, question) => sum + question.records.length, 0);

  return {
    rawRecordCount: records.length,
    distinctQuestionCount: questions.length,
    nonConflictingQuestionCount: questions.length - conflictingQuestionCount,
    duplicateRecordCount: identifiedRecordCount - questions.length,
    conflictingQuestionCount,
    missingIdentityCount: missingIdentity.length,
    excludedRecordCount: missingIdentity.length + excludedRecords,
    questions,
    missingIdentity,
  };
}

export type QuestionLevelMetrics = {
  threshold: number;
  supportedQuestions: number;
  unsupportedQuestions: number;
  fixtureRecords: number;
  supportedAnsweredInAny: number;
  supportedAnsweredInAll: number;
  unsupportedRejectedInAll: number;
  unsupportedAcceptedInAny: number;
  recallAny: number | null;
  recallAll: number | null;
  abstentionAll: number | null;
  falseSupportAny: number | null;
  conflictsExcluded: number;
  missingIdentityExcluded: number;
};

/**
 * Measures independent questions, not tenant copies.
 *
 * A supported question counts as answered in *any* fixture or in *all* fixtures,
 * reported separately so an optimistic and a conservative reading cannot be
 * confused. An unsupported question counts as rejected only if every fixture
 * rejects it; accepting it in any fixture is reported as false support.
 */
export function questionLevelMetrics(
  records: readonly IdentifiedMetricCase[],
  threshold: number,
): QuestionLevelMetrics {
  assertThreshold(threshold);
  const deduplication = deduplicateMetricCases(records);
  const questions = deduplication.questions.filter(
    (question) => !question.conflict,
  );

  const supported = questions.filter(
    (question) => question.records[0]!.expected === "answerable",
  );
  const unsupported = questions.filter(
    (question) => question.records[0]!.expected === "abstain",
  );

  const citationPasses = (record: IdentifiedMetricCase): boolean => {
    if (record.expected !== "answerable") return false;
    return record.passages.some(
      (passage) =>
        passage.similarity >= threshold &&
        passage.documentId === record.documentId &&
        passage.line === record.line,
    );
  };
  const anyAccepted = (record: IdentifiedMetricCase): boolean =>
    record.passages.some((passage) => passage.similarity >= threshold);

  const supportedAnsweredInAny = supported.filter((question) =>
    question.records.some(citationPasses),
  ).length;
  const supportedAnsweredInAll = supported.filter((question) =>
    question.records.every(citationPasses),
  ).length;
  const unsupportedRejectedInAll = unsupported.filter((question) =>
    question.records.every((record) => !anyAccepted(record)),
  ).length;
  const unsupportedAcceptedInAny = unsupported.filter((question) =>
    question.records.some(anyAccepted),
  ).length;

  return {
    threshold,
    supportedQuestions: supported.length,
    unsupportedQuestions: unsupported.length,
    fixtureRecords: records.length,
    supportedAnsweredInAny,
    supportedAnsweredInAll,
    unsupportedRejectedInAll,
    unsupportedAcceptedInAny,
    recallAny: rate(supportedAnsweredInAny, supported.length),
    recallAll: rate(supportedAnsweredInAll, supported.length),
    abstentionAll: rate(unsupportedRejectedInAll, unsupported.length),
    falseSupportAny: rate(unsupportedAcceptedInAny, unsupported.length),
    conflictsExcluded: deduplication.conflictingQuestionCount,
    missingIdentityExcluded: deduplication.missingIdentityCount,
  };
}

export type EvaluationSummary = {
  threshold: number;
  rawRecordCount: number;
  distinctQuestionCount: number;
  conflictingQuestionCount: number;
  missingIdentityCount: number;
  fixtureMetrics: ThresholdDecisionMetrics;
  questionMetrics: QuestionLevelMetrics;
  candidateRecall: CandidateRecall;
};

/**
 * One reproducible summary for a saved report.
 *
 * It keeps fixture-level and independent-question metrics side by side and
 * never silently drops conflicts or missing identities: their counts are in the
 * result and they are excluded only from the question-level denominators.
 */
export function summarizeEvaluation(
  records: readonly IdentifiedMetricCase[],
  threshold: number,
): EvaluationSummary {
  assertThreshold(threshold);
  const deduplication = deduplicateMetricCases(records);

  return {
    threshold,
    rawRecordCount: deduplication.rawRecordCount,
    distinctQuestionCount: deduplication.distinctQuestionCount,
    conflictingQuestionCount: deduplication.conflictingQuestionCount,
    missingIdentityCount: deduplication.missingIdentityCount,
    fixtureMetrics: thresholdMetrics(records, threshold),
    questionMetrics: questionLevelMetrics(records, threshold),
    candidateRecall: candidateRecall(records),
  };
}

/**
 * Wilson score interval for a proportion.
 *
 * Returns null for an empty sample. It is not a guarantee about a future run.
 */
export function wilsonInterval(
  successes: number,
  total: number,
  z = 1.96,
): { low: number; high: number } | null {
  if (total <= 0) return null;
  if (!Number.isInteger(successes) || successes < 0 || successes > total) {
    throw new Error("successes must be a whole number from 0 to total.");
  }

  const p = successes / total;
  const denominator = 1 + (z * z) / total;
  const centre = (p + (z * z) / (2 * total)) / denominator;
  const margin =
    (z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total))) /
    denominator;

  return {
    low: Math.max(0, centre - margin),
    high: Math.min(1, centre + margin),
  };
}
