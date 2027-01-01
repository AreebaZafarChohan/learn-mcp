/**
 * `npm run eval:evidence:analyze -- --input <saved-report.json>`
 *
 * Compares the four decision modes offline from a saved database-backed
 * report. It makes no Workers AI call and opens no database connection.
 */

import { readFile } from "node:fs/promises";
import { EVAL_POLICIES } from "../evals/policies.ts";
import {
  casesFromDbReport,
  DECISION_MODES,
  evaluateCombinedDecisions,
} from "../src/combined-decision.ts";
import { evaluateSupportGate } from "../src/combined-support-decision.ts";
import { validateSavedReport } from "../src/offline-threshold.ts";

function argumentValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  return index < 0 ? undefined : process.argv[index + 1]?.trim();
}

async function main(): Promise<void> {
  const input = argumentValue("--input");
  if (input === undefined || input === "") {
    throw new Error(
      "Usage: npm run eval:evidence:analyze -- --input <saved-report.json> [--threshold 0.3]",
    );
  }

  const raw = argumentValue("--threshold");
  const threshold = raw === undefined ? 0.3 : Number(raw);
  if (!Number.isFinite(threshold) || threshold < -1 || threshold > 1) {
    throw new Error("--threshold must be a finite number from -1 to 1.");
  }

  const report = validateSavedReport(
    JSON.parse(await readFile(input, "utf8")) as unknown,
  );
  const { cases, issues } = casesFromDbReport(report, EVAL_POLICIES);
  const evaluated = evaluateCombinedDecisions(cases, threshold, issues);

  const summary = Object.fromEntries([
    ...DECISION_MODES.map((mode) => [
      mode,
      {
        overall: evaluated.byMode[mode].overall,
        bySplit: evaluated.byMode[mode].bySplit,
      },
    ]),
    ["combined-support-gate", evaluateSupportGate(cases, threshold)],
  ]);

  console.log(
    JSON.stringify(
      {
        threshold,
        cases: cases.length,
        issues,
        summary,
      },
      null,
      2,
    ),
  );
}

try {
  await main();
} catch (error) {
  console.error(
    "The evidence decision analysis could not run:",
    error instanceof Error ? error.message : "unknown error",
  );
  process.exitCode = 1;
}
