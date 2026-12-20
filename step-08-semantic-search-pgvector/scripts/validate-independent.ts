/**
 * `npm run eval:independent:validate -- --dir <folder>`: validates real
 * independent-evaluation submissions in one folder.
 *
 * This is local validation only. It makes no network call, no model call and
 * no database query, and it never writes to the submission files: it reads
 * them, compares them with the frozen corpus and each other, and writes
 * `independent-validation-report.json` beside them as the audit trail.
 *
 * Expected files (only `questions.json` is required):
 * - questions.json  array of question submissions
 * - roster.json     participant roster
 * - reviews.json    array of review submissions
 * - splits.json     { version, seed, assignments }
 * - predictions.json array of sealed predictions
 * - key.json        the sealed answer key (never beside predictions.json)
 *
 * The key may not share a folder with predictions. That refusal is the
 * separation the protocol asks for: an operator holding predictions must not
 * be able to open the answer key from the same place.
 */

import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { EVAL_POLICIES } from "../evals/policies.ts";
import {
  answerKeySchema,
  corpusFromPolicies,
  corpusManifestSchema,
  findDuplicateFlags,
  IndependentEvalError,
  participantRosterSchema,
  predictionSchema,
  questionSubmissionSchema,
  reportDatasetTargets,
  reviewSubmissionSchema,
  splitAssignmentFileSchema,
  validateAnswerKey,
  validateParticipantRoster,
  validatePredictions,
  validateQuestionSubmissions,
  validateReviewSubmissions,
  validateRosterCoverage,
  validateSplitAssignments,
  inventoryFromCorpus,
  type AnswerKey,
  type ParticipantRoster,
  type Prediction,
  type QuestionSubmission,
  type ReviewSubmission,
} from "../src/independent-eval.ts";

const here = dirname(fileURLToPath(import.meta.url));
const manifestPath = join(here, "..", "evals", "independent", "corpus-manifest.json");

type FileRecord = { sha256: string; bytes: number };

function sha256Of(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

async function readOptionalText(directory: string, name: string): Promise<string | null> {
  try {
    return await readFile(join(directory, name), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

function parseJson(text: string, name: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${name} is not valid JSON.`);
  }
}

function parseOrReport<T>(
  schema: { safeParse: (value: unknown) => { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[]; message: string }[] } } },
  value: unknown,
  name: string,
  issues: string[],
): T | null {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  for (const issue of result.error.issues.slice(0, 10)) {
    issues.push(
      `${name}: ${issue.path.map(String).join(".") || "(root)"} — ${issue.message}`,
    );
  }
  return null;
}

function directoryArgument(argv: readonly string[]): string {
  const index = argv.indexOf("--dir");
  if (index === -1 || argv[index + 1] === undefined) {
    throw new Error("Pass the submission folder as: --dir <folder>");
  }
  return resolve(argv[index + 1]!);
}

async function main(): Promise<void> {
  const directory = directoryArgument(process.argv.slice(2));
  const manifest = corpusManifestSchema.parse(
    JSON.parse(await readFile(manifestPath, "utf8")),
  );
  const corpus = corpusFromPolicies(EVAL_POLICIES);
  const inventory = inventoryFromCorpus(corpus);

  const issues: string[] = [];
  const files: Record<string, FileRecord> = {};
  const notes: string[] = [];

  const texts: Record<string, string | null> = {
    "questions.json": await readOptionalText(directory, "questions.json"),
    "roster.json": await readOptionalText(directory, "roster.json"),
    "reviews.json": await readOptionalText(directory, "reviews.json"),
    "splits.json": await readOptionalText(directory, "splits.json"),
    "predictions.json": await readOptionalText(directory, "predictions.json"),
    "key.json": await readOptionalText(directory, "key.json"),
  };

  for (const [name, text] of Object.entries(texts)) {
    if (text !== null) {
      files[name] = { sha256: sha256Of(text), bytes: Buffer.byteLength(text) };
    }
  }

  if (texts["questions.json"] === null) {
    throw new Error(`questions.json is required in ${directory}`);
  }

  // Separation rule: predictions and the key must never be co-located.
  if (texts["predictions.json"] !== null && texts["key.json"] !== null) {
    issues.push(
      "key.json sits beside predictions.json in the same folder. The sealed answer key must be stored separately and released only after the prediction hash is recorded.",
    );
  }

  const questionValues = parseJson(texts["questions.json"]!, "questions.json");
  if (!Array.isArray(questionValues)) {
    throw new Error("questions.json must be a JSON array.");
  }
  const questions: QuestionSubmission[] = [];
  for (const [index, value] of questionValues.entries()) {
    const parsed = parseOrReport(
      questionSubmissionSchema,
      value,
      `questions.json[${index}]`,
      issues,
    );
    if (parsed !== null) questions.push(parsed);
  }

  let roster: ParticipantRoster | null = null;
  if (texts["roster.json"] !== null) {
    roster = parseOrReport(
      participantRosterSchema,
      parseJson(texts["roster.json"]!, "roster.json"),
      "roster.json",
      issues,
    );
    if (roster !== null) {
      try {
        validateParticipantRoster(roster);
      } catch (error) {
        if (error instanceof IndependentEvalError) issues.push(...error.issues);
        else throw error;
      }
    }
  }

  let reviews: ReviewSubmission[] | null = null;
  if (texts["reviews.json"] !== null) {
    const values = parseJson(texts["reviews.json"]!, "reviews.json");
    if (!Array.isArray(values)) throw new Error("reviews.json must be a JSON array.");
    const parsed: ReviewSubmission[] = [];
    for (const [index, value] of values.entries()) {
      const submission = parseOrReport(
        reviewSubmissionSchema,
        value,
        `reviews.json[${index}]`,
        issues,
      );
      if (submission !== null) parsed.push(submission);
    }
    reviews = parsed;
  }

  let predictions: Prediction[] | null = null;
  if (texts["predictions.json"] !== null) {
    const values = parseJson(texts["predictions.json"]!, "predictions.json");
    if (!Array.isArray(values)) {
      throw new Error("predictions.json must be a JSON array.");
    }
    const parsed: Prediction[] = [];
    for (const [index, value] of values.entries()) {
      const prediction = parseOrReport(
        predictionSchema,
        value,
        `predictions.json[${index}]`,
        issues,
      );
      if (prediction !== null) parsed.push(prediction);
    }
    predictions = parsed;
  }

  let answerKey: AnswerKey | null = null;
  if (texts["key.json"] !== null) {
    answerKey = parseOrReport(
      answerKeySchema,
      parseJson(texts["key.json"]!, "key.json"),
      "key.json",
      issues,
    );
    if (answerKey !== null) {
      try {
        validateAnswerKey(answerKey, manifest);
      } catch (error) {
        if (error instanceof IndependentEvalError) issues.push(...error.issues);
        else throw error;
      }
    }
  }

  let assignments: Record<string, "calibration" | "held-out"> | null = null;
  if (texts["splits.json"] !== null) {
    const parsed = parseOrReport(
      splitAssignmentFileSchema,
      parseJson(texts["splits.json"]!, "splits.json"),
      "splits.json",
      issues,
    );
    if (parsed !== null) assignments = parsed.assignments;
  }

  const run = (check: () => void): void => {
    try {
      check();
    } catch (error) {
      if (error instanceof IndependentEvalError) issues.push(...error.issues);
      else throw error;
    }
  };

  run(() => validateQuestionSubmissions(questions, inventory));
  if (roster !== null) {
    run(() => validateRosterCoverage(questions, reviews ?? [], roster));
  } else {
    notes.push("No roster.json: participant IDs were not checked against a roster.");
  }
  if (reviews !== null) {
    run(() => validateReviewSubmissions(questions, reviews, corpus));
  }
  if (predictions !== null) {
    run(() => validatePredictions(questions, predictions, corpus));
  }
  if (assignments !== null) {
    run(() => validateSplitAssignments(questions, assignments));
  }
  if (texts["key.json"] !== null && texts["predictions.json"] === null) {
    notes.push("key.json is present without predictions.json; no prediction check ran.");
  }

  const flags = findDuplicateFlags(questions);
  const targetReport =
    assignments !== null && answerKey !== null
      ? reportDatasetTargets(questions, assignments, answerKey)
      : null;
  if (targetReport !== null) {
    issues.push(...targetReport.shortfalls);
  }

  const report = {
    generatedAt: new Date().toISOString(),
    directory,
    manifestSourceCorpusHash: manifest.sourceCorpusHash,
    files,
    issues,
    ok: issues.length === 0,
    nearDuplicates: {
      blocking: flags.filter((flag) => flag.blocking).length,
      informational: flags.filter((flag) => !flag.blocking).length,
      pairs: flags,
    },
    targets: targetReport,
    notes,
  };

  const reportPath = join(directory, "independent-validation-report.json");
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, "utf8");

  console.log(`Validated ${questions.length} question(s) in ${directory}`);
  console.log(
    `Near-duplicate pairs: ${report.nearDuplicates.blocking} blocking, ${report.nearDuplicates.informational} informational`,
  );
  if (targetReport !== null) {
    console.log(
      `Held-out: ${targetReport.counts["held-out"].supported.total} supported, ` +
        `${targetReport.counts["held-out"].unsupported.total} unsupported, ` +
        `${targetReport.counts["held-out"].excluded.total} excluded`,
    );
  }
  if (issues.length > 0) {
    console.error(`${issues.length} issue(s):`);
    for (const issue of issues.slice(0, 30)) console.error(`  - ${issue}`);
    if (issues.length > 30) console.error(`  ... and ${issues.length - 30} more`);
    process.exitCode = 1;
    return;
  }
  console.log("OK: no issues.");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 2;
});
