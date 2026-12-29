/**
 * `npm run eval:analyze-report -- --input <path>`: offline threshold sweep.
 *
 * The input is a saved database-backed evaluation report. This script reads a
 * file only: no Workers AI, no Neon, no SQL and no retrieval rerun.
 */

import { readFile } from "node:fs/promises";
import { sweepThresholds } from "../src/offline-threshold.ts";

function argumentValue(name: string): string | undefined {
  const index = process.argv.indexOf(name);
  if (index < 0) return undefined;
  return process.argv[index + 1]?.trim();
}

async function main(): Promise<void> {
  const input = argumentValue("--input");
  if (input === undefined || input === "") {
    throw new Error(
      "Usage: npm run eval:analyze-report -- --input <saved-report.json> " +
        "[--thresholds 0.2,0.3,0.4]",
    );
  }

  const value: unknown = JSON.parse(await readFile(input, "utf8"));
  const recordedThreshold =
    typeof value === "object" &&
    value !== null &&
    typeof (value as { threshold?: unknown }).threshold === "number"
      ? (value as { threshold: number }).threshold
      : 0.1;

  const raw = argumentValue("--thresholds");
  const thresholds =
    raw === undefined || raw === ""
      ? Array.from(
          {
            length:
              Math.max(
                0,
                Math.floor((0.9 - recordedThreshold) / 0.05),
              ) + 1,
          },
          (_, index) => Number((recordedThreshold + index * 0.05).toFixed(2)),
        )
      : raw.split(",").map((item) => Number(item.trim()));

  const sweep = sweepThresholds(value, thresholds);

  console.log(JSON.stringify(sweep, null, 2));
}

try {
  await main();
} catch (error) {
  console.error(
    "The saved report could not be analyzed:",
    error instanceof Error ? error.message : "unknown error",
  );
  process.exitCode = 1;
}
