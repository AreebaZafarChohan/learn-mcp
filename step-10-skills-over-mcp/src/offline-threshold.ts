/**
 * Offline threshold analysis over a saved database-backed evaluation report.
 *
 * It reads only recorded candidate scores from the JSON file. It makes no
 * Workers AI request, opens no database connection and runs no SQL. A
 * threshold is applied to the recorded top-three passages: a question returns
 * a passage when its similarity is at or above the threshold.
 *
 * A missing or malformed score is an error, never a zero. Held-out metrics are
 * reported, but `chooseCalibrationThreshold` reads only the calibration split.
 */

import type {
  DbEvalQuestionResult,
  DbEvalReport,
} from "./db-retrieval-eval.ts";

export type OfflineIssue = {
  targetId: string;
  questionId: string;
  issue: string;
};

export class OfflineAnalysisError extends Error {
  readonly issues: OfflineIssue[];

  constructor(issues: OfflineIssue[]) {
    const first = issues[0];
    super(
      `The saved report is not usable: ${issues.length} issue(s).` +
        (first === undefined
          ? ""
          : ` First: ${first.targetId}/${first.questionId}: ${first.issue}`),
    );
    this.name = "OfflineAnalysisError";
    this.issues = issues;
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * Checks the saved report's shape and the score invariants.
 *
 * It never repairs a value: a missing score, an unordered candidate list or a
 * margin that disagrees with its passages makes the report unusable.
 */
export function validateSavedReport(value: unknown): DbEvalReport {
  const issues: OfflineIssue[] = [];
  const add = (targetId: string, questionId: string, issue: string): void => {
    issues.push({ targetId, questionId, issue });
  };

  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new OfflineAnalysisError([
      { targetId: "-", questionId: "-", issue: "The report is not an object." },
    ]);
  }

  const report = value as Partial<DbEvalReport>;
  if (report.version !== 1) {
    add("-", "-", "version must be 1.");
  }
  if (report.dataset !== "baseline" && report.dataset !== "expanded") {
    add("-", "-", "dataset must be baseline or expanded.");
  }
  if (!isFiniteNumber(report.threshold)) {
    add("-", "-", "threshold is missing or not a finite number.");
  }
  if (!Array.isArray(report.targets)) {
    add("-", "-", "targets is not an array.");
  }

  for (const target of Array.isArray(report.targets) ? report.targets : []) {
    const targetId = isNonEmptyString(target?.targetId) ? target.targetId : "-";
    if (!Array.isArray(target?.results)) {
      add(targetId, "-", "results is not an array.");
      continue;
    }

    for (const result of target.results as DbEvalQuestionResult[]) {
      const questionId = isNonEmptyString(result?.questionId)
        ? result.questionId
        : "-";

      if (!isNonEmptyString(result?.questionId)) {
        add(targetId, questionId, "questionId is missing.");
      }
      if (!["baseline", "calibration", "held-out"].includes(result?.split)) {
        add(targetId, questionId, "split is not recognized.");
      }
      if (result?.expected?.outcome === "answerable") {
        if (!isNonEmptyString(result.expected.documentId)) {
          add(targetId, questionId, "expected documentId is missing.");
        }
        if (!isPositiveInteger(result.expected.line)) {
          add(targetId, questionId, "expected line is missing or invalid.");
        }
      } else if (result?.expected?.outcome !== "abstain") {
        add(targetId, questionId, "expected outcome is missing.");
      }

      if (!Array.isArray(result?.passages)) {
        add(targetId, questionId, "passages is not an array.");
        continue;
      }

      result.passages.forEach((passage, index) => {
        if (!isNonEmptyString(passage?.documentId)) {
          add(targetId, questionId, `passage ${index + 1} has no documentId.`);
        }
        if (!isPositiveInteger(passage?.line)) {
          add(targetId, questionId, `passage ${index + 1} has no valid line.`);
        }
        if (!isFiniteNumber(passage?.similarity)) {
          add(targetId, questionId, `passage ${index + 1} has no finite similarity.`);
        }
        if (passage?.rank !== index + 1) {
          add(targetId, questionId, `passage ${index + 1} has the wrong rank.`);
        }
        if (
          index > 0 &&
          isFiniteNumber(passage?.similarity) &&
          isFiniteNumber(result.passages[index - 1]?.similarity) &&
          passage.similarity > result.passages[index - 1]!.similarity
        ) {
          add(targetId, questionId, "passages are not in descending score order.");
        }
      });

      const expectedBest = result.passages[0]?.similarity ?? null;
      const expectedSecond = result.passages[1]?.similarity ?? null;
      const expectedThird = result.passages[2]?.similarity ?? null;
      const expectedMargin =
        expectedBest === null || expectedSecond === null
          ? null
          : expectedBest - expectedSecond;

      if (result.bestSimilarity !== expectedBest) {
        add(targetId, questionId, "bestSimilarity disagrees with the passages.");
      }
      if (result.secondBestSimilarity !== expectedSecond) {
        add(targetId, questionId, "secondBestSimilarity disagrees with the passages.");
      }
      if (result.thirdBestSimilarity !== expectedThird) {
        add(targetId, questionId, "thirdBestSimilarity disagrees with the passages.");
      }
      if (result.bestSecondMargin !== expectedMargin) {
        add(targetId, questionId, "bestSecondMargin disagrees with the passages.");
      }
    }
  }

  if (issues.length > 0) throw new OfflineAnalysisError(issues);
  return value as DbEvalReport;
}

export type ThresholdMetrics = {
  threshold: number;
  split: string;
  questions: number;
  answerable: number;
  answerableExpected: number;
  recall: number | null;
  abstain: number;
  correctAbstentions: number;
  abstentionRate: number | null;
  falsePositives: number;
  falsePositiveRate: number | null;
  falseAbstentions: number;
  falseAbstentionRate: number | null;
};

export type ThresholdSweep = {
  thresholds: number[];
  bySplit: Record<string, ThresholdMetrics[]>;
};

function rate(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : numerator / denominator;
}

/**
 * Applies one threshold.
 *
 * An answerable question succeeds only if the expected document and line are
 * among the recorded passages at or above the threshold. An abstain question
 * succeeds only if no recorded passage reaches it. Because only the top three
 * are recorded, a correct rule ranked fourth counts as a miss; this is stated
 * rather than guessed.
 */
export function evaluateThreshold(
  results: readonly DbEvalQuestionResult[],
  threshold: number,
  split: string,
): ThresholdMetrics {
  const answerable = results.filter(
    (result) => result.expected.outcome === "answerable",
  );
  const abstain = results.filter(
    (result) => result.expected.outcome === "abstain",
  );

  const answerableExpected = answerable.filter((result) => {
    const expected = result.expected;
    if (expected.outcome !== "answerable") return false;
    return result.passages.some(
      (passage) =>
        passage.similarity >= threshold &&
        passage.documentId === expected.documentId &&
        passage.line === expected.line,
    );
  }).length;

  const correctAbstentions = abstain.filter(
    (result) =>
      !result.passages.some((passage) => passage.similarity >= threshold),
  ).length;

  const falseAbstentions = answerable.length - answerableExpected;
  const falsePositives = abstain.length - correctAbstentions;

  return {
    threshold,
    split,
    questions: results.length,
    answerable: answerable.length,
    answerableExpected,
    recall: rate(answerableExpected, answerable.length),
    abstain: abstain.length,
    correctAbstentions,
    abstentionRate: rate(correctAbstentions, abstain.length),
    falsePositives,
    falsePositiveRate: rate(falsePositives, abstain.length),
    falseAbstentions,
    falseAbstentionRate: rate(falseAbstentions, answerable.length),
  };
}

/**
 * Sweeps thresholds over every recorded split.
 *
 * Thresholds are validated and de-duplicated. The report is validated first,
 * so a missing score stops the sweep instead of becoming zero.
 */
export function sweepThresholds(
  value: unknown,
  thresholds: readonly number[],
): ThresholdSweep {
  const report = validateSavedReport(value);

  const unique = [...new Set(thresholds)].sort((left, right) => left - right);
  for (const threshold of unique) {
    if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
      throw new Error("Every threshold must be a finite number from 0 to 1.");
    }
    // The run recorded only passages that passed its own threshold. A lower
    // sweep point would silently miss candidates, so it is refused.
    if (threshold < report.threshold) {
      throw new Error(
        `Threshold ${threshold} is below the recorded execution threshold ` +
          `${report.threshold}; this report cannot evaluate it.`,
      );
    }
  }
  if (unique.length === 0) {
    throw new Error("At least one threshold is required.");
  }

  const results = report.targets.flatMap((target) => target.results);
  const splits = [
    ...new Set(results.map((result) => result.split)),
    "all",
  ];

  const bySplit: Record<string, ThresholdMetrics[]> = {};
  for (const split of splits) {
    const own =
      split === "all"
        ? results
        : results.filter((result) => result.split === split);
    bySplit[split] = unique.map((threshold) =>
      evaluateThreshold(own, threshold, split),
    );
  }

  return { thresholds: unique, bySplit };
}

/**
 * Chooses a threshold from calibration metrics only.
 *
 * The held-out array is never read. A tie keeps the lower threshold, and a
 * metric that is null or not finite is skipped.
 */
export function chooseCalibrationThreshold(
  sweep: ThresholdSweep,
  score: (metrics: ThresholdMetrics) => number | null,
): number | null {
  let best: number | null = null;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const metrics of sweep.bySplit.calibration ?? []) {
    const value = score(metrics);
    if (value === null || !Number.isFinite(value)) continue;
    if (value > bestScore) {
      best = metrics.threshold;
      bestScore = value;
    }
  }

  return best;
}
