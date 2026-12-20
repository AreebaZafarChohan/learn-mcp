import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { writeReportFile } from "../scripts/report-file";
import type {
  DbEvalQuestionResult,
  DbEvalReport,
  DbEvalSummary,
} from "../src/db-retrieval-eval";
import { validateReportOutputPath } from "../src/db-retrieval-eval";

/**
 * Real file-I/O tests for the report writer. This suite runs in Node (see
 * vitest.node.config.ts), because the Workers runtime has no filesystem.
 * The report below is clearly synthetic.
 */

function emptySummary(): DbEvalSummary {
  return {
    total: 0,
    answerable: 0,
    abstain: 0,
    expectedMatches: 0,
    falseAbstentions: 0,
    citationMisses: 0,
    falsePositives: 0,
    unexpectedReferences: 0,
    crossTenantReferences: 0,
  };
}

function result(
  overrides: Partial<DbEvalQuestionResult> = {},
): DbEvalQuestionResult {
  return {
    targetId: "shared:acme",
    tier: "shared",
    orgId: "org-a",
    company: "acme",
    questionId: "synthetic-q1",
    question: "SYNTHETIC question",
    split: "calibration",
    category: "paraphrase",
    expected: { outcome: "answerable", documentId: "credit", line: 1 },
    abstained: false,
    passages: [
      { documentId: "credit", line: 1, similarity: 0.8, rank: 1 },
      { documentId: "credit", line: 2, similarity: 0.5, rank: 2 },
    ],
    bestSimilarity: 0.8,
    secondBestSimilarity: 0.5,
    thirdBestSimilarity: null,
    bestSecondMargin: 0.30000000000000004,
    expectedMatch: true,
    falseAbstention: false,
    citationMiss: false,
    falsePositive: false,
    unexpectedReferences: [],
    crossTenantReferences: [],
    ...overrides,
  };
}

function syntheticReport(): DbEvalReport {
  return {
    version: 1,
    dataset: "expanded",
    threshold: 0.3,
    targets: [
      {
        targetId: "shared:acme",
        tier: "shared",
        orgId: "org-a",
        company: "acme",
        database: "neondb",
        results: [
          result(),
          result({
            questionId: "synthetic-q2",
            split: "held-out",
            question: "SYNTHETIC off-topic question",
            expected: { outcome: "abstain" },
            abstained: false,
            passages: [
              { documentId: "credit", line: 2, similarity: 0.4, rank: 1 },
            ],
            bestSimilarity: 0.4,
            secondBestSimilarity: null,
            thirdBestSimilarity: null,
            bestSecondMargin: null,
            expectedMatch: false,
            falsePositive: true,
          }),
        ],
        summary: emptySummary(),
        bySplit: {},
      },
    ],
    byTier: { shared: emptySummary(), enterprise: emptySummary() },
  };
}

describe("report persistence", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), "step08-report-"));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("writes valid JSON and round-trips every field", async () => {
    const path = join(directory, "report.json");
    const report = syntheticReport();

    const written = await writeReportFile(path, report, false);

    expect(written).toBe(resolve(path));
    const parsed: unknown = JSON.parse(await readFile(path, "utf8"));
    expect(parsed).toEqual(report);
  });

  it("refuses an existing file without overwrite", async () => {
    const path = join(directory, "report.json");
    const first = syntheticReport();
    await writeReportFile(path, first, false);

    await expect(
      writeReportFile(path, { ...first, threshold: 0.4 }, false),
    ).rejects.toThrow(/--overwrite/);

    expect(JSON.parse(await readFile(path, "utf8")).threshold).toBe(0.3);
  });

  it("replaces an existing file with overwrite", async () => {
    const path = join(directory, "report.json");
    const first = syntheticReport();
    await writeReportFile(path, first, false);
    await writeReportFile(path, { ...first, threshold: 0.4 }, true);

    expect(JSON.parse(await readFile(path, "utf8")).threshold).toBe(0.4);
  });

  it("rejects invalid extensions and prohibited destinations", async () => {
    const report = syntheticReport();

    await expect(
      writeReportFile(join(directory, "report.txt"), report, false),
    ).rejects.toThrow(/\.json/);
    await expect(
      writeReportFile(join(directory, ".dev.vars.json"), report, false),
    ).rejects.toThrow(/configuration or secret/);

    expect(() => validateReportOutputPath("report.txt")).toThrow();
    expect(() => validateReportOutputPath(".env.json")).toThrow();
    expect(() =>
      validateReportOutputPath("node_modules/report.json"),
    ).toThrow();
  });

  it("creates nested parent directories", async () => {
    const path = join(directory, "nested", "deeper", "report.json");
    await writeReportFile(path, syntheticReport(), false);

    expect(JSON.parse(await readFile(path, "utf8")).version).toBe(1);
  });

  it("leaves no temporary file after success", async () => {
    await writeReportFile(join(directory, "report.json"), syntheticReport(), false);

    expect(await readdir(directory)).toEqual(["report.json"]);
  });

  it("cleans the temporary file after a failed rename", async () => {
    const blocked = join(directory, "blocked.json");
    await mkdir(blocked);
    await writeFile(join(blocked, "child.txt"), "x", "utf8");

    await expect(
      writeReportFile(blocked, syntheticReport(), true),
    ).rejects.toThrow();

    const entries = await readdir(directory);
    expect(entries).toContain("blocked.json");
    expect(entries.filter((name) => name.startsWith("blocked.json.tmp-"))).toEqual(
      [],
    );
  });
});
