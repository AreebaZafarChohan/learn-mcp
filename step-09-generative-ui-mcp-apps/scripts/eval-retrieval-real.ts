/**
 * Real Workers AI retrieval evaluation with an offline-computed estimate and
 * saved evidence files.
 *
 * Safety properties:
 * - Dry run by default. Model inference happens only with `--execute`.
 * - Calls only `@cf/baai/bge-m3` (embeddings), through the existing HTTP
 *   embedder and with `maxAttempts: 1` (no automatic retry of HTTP 429/quota
 *   errors).
 * - In-memory only: no database, no Worker configuration, no deployment.
 * - Never prints the account ID, API token, headers or response bodies.
 * - Writes only under `evals/independent/` and never touches `evals/historical/`.
 *
 * Command (from the step folder):
 *   node scripts/eval-retrieval-real.ts            # dry run: estimate only
 *   node scripts/eval-retrieval-real.ts --execute  # actual BGE-M3 run
 */

import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EVAL_POLICIES, type EvalCompanyId } from "../evals/policies.ts";
import {
  chunkEmbeddingInputs,
  EMBEDDING_DIMENSIONS,
  WORKERS_AI_EMBEDDING_MODEL,
  type Embedder,
} from "../src/embeddings.ts";
import {
  renderRetrievalEvalReport,
  retrievalQuestionFileSchema,
  runRetrievalEval,
  validateQuestionSet,
  type RetrievalEvalDetail,
  type RetrievalEvalReport,
} from "../src/retrieval-eval.ts";
import { loadDevVarsStrict } from "./dev-vars.ts";
import { createHttpEmbedder } from "./workers-ai-http.ts";

/** Documented Workers AI pricing for @cf/baai/bge-m3 (checked 2026-12-25). */
const NEURONS_PER_MILLION_INPUT_TOKENS = 1_075;
const FREE_DAILY_NEURON_ALLOCATION = 10_000;
const EVALUATION_NEURON_BUDGET = 2_000;
const THRESHOLD_SWEEP = [0.30, 0.45, 0.50, 0.60, 0.70, 0.75, 0.80] as const;

const DATASET_PATH = "evals/retrieval.json";
const POLICIES_PATH = "evals/policies.ts";
const JSON_OUTPUT =
  "evals/independent/prompt-7-real-bge-m3-12-question-results.json";
const REPORT_OUTPUT =
  "evals/independent/prompt-7-real-bge-m3-12-question-report.md";

const ACCOUNT_DASHBOARD_OBSERVATION = {
  observedBy: "Project owner",
  observedAtLocal: "2026-12-25 21:15 UTC+5",
  observedAtUtc: "2026-12-25T16:15:00.000Z",
  source: "Owner report of the Cloudflare dashboard",
  plan: "Workers Free",
  model: "@cf/baai/bge-m3",
  dashboardNeuronUsage: 0.55,
  dashboardDailyAllocationNeurons: 10_000,
  usageScope:
    "Account-level dashboard usage, not verified per-request consumption",
  attribution:
    "The observed dashboard timestamp (16:15 UTC) precedes this evaluation execution at 2026-12-25T16:21:48.847Z by about six minutes, and the dashboard does not isolate per-request Neurons; the 0.55 figure is not attributed to this evaluation.",
} as const;

function sha256(text: string | Buffer): string {
  return createHash("sha256").update(text).digest("hex");
}

function round(value: number, digits = 6): number {
  return Number(value.toFixed(digits));
}

function stats(values: readonly number[]): {
  count: number;
  min: number | null;
  max: number | null;
  mean: number | null;
  median: number | null;
} {
  if (values.length === 0) {
    return { count: 0, min: null, max: null, mean: null, median: null };
  }
  const sorted = [...values].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 0
      ? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
      : (sorted[middle] ?? 0);
  const sum = sorted.reduce((total, value) => total + value, 0);
  return {
    count: sorted.length,
    min: round(sorted[0] ?? 0),
    max: round(sorted[sorted.length - 1] ?? 0),
    mean: round(sum / sorted.length),
    median: round(median),
  };
}

type Passage = {
  companyId: EvalCompanyId;
  documentId: string;
  line: number;
  content: string;
};

function buildPassages(): Passage[] {
  const passages: Passage[] = [];
  for (const companyId of ["acme", "northwind"] as const) {
    const company = EVAL_POLICIES[companyId];
    for (const document of company.documents) {
      for (let index = 0; index < document.rules.length; index += 1) {
        passages.push({
          companyId,
          documentId: document.documentId,
          line: index + 1,
          content: document.rules[index] ?? "",
        });
      }
    }
  }
  return passages;
}

type ThresholdPoint = {
  threshold: number;
  answerable: number;
  offTopic: number;
  correctCitations: number;
  recall: number | null;
  falseAbstentions: number;
  falseAbstentionRate: number | null;
  wrongCitations: number;
  correctAbstentions: number;
  abstentionRate: number | null;
  falsePositives: number;
  falseSupportRate: number | null;
};

function rate(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : round(numerator / denominator);
}

function evaluateThreshold(
  details: readonly RetrievalEvalDetail[],
  threshold: number,
): ThresholdPoint {
  const answerable = details.filter((detail) => detail.expected !== "abstain");
  const offTopic = details.filter((detail) => detail.expected === "abstain");

  let correctCitations = 0;
  let wrongCitations = 0;
  for (const detail of answerable) {
    const expected = detail.expected;
    if (expected === "abstain") continue;
    const accepted = (detail.candidates ?? []).filter(
      (candidate) => candidate.similarity >= threshold,
    );
    const cited = accepted.some(
      (candidate) =>
        candidate.documentId === expected.documentId &&
        candidate.line === expected.line,
    );
    if (cited) correctCitations += 1;
    else if (accepted.length > 0) wrongCitations += 1;
  }

  const correctAbstentions = offTopic.filter(
    (detail) =>
      !(detail.candidates ?? []).some(
        (candidate) => candidate.similarity >= threshold,
      ),
  ).length;
  const falsePositives = offTopic.length - correctAbstentions;
  const falseAbstentions = answerable.length - correctCitations;

  return {
    threshold,
    answerable: answerable.length,
    offTopic: offTopic.length,
    correctCitations,
    recall: rate(correctCitations, answerable.length),
    falseAbstentions,
    falseAbstentionRate: rate(falseAbstentions, answerable.length),
    wrongCitations,
    correctAbstentions,
    abstentionRate: rate(correctAbstentions, offTopic.length),
    falsePositives,
    falseSupportRate: rate(falsePositives, offTopic.length),
  };
}

function candidateMetrics(details: readonly RetrievalEvalDetail[]) {
  const answerable = details.filter((detail) => detail.expected !== "abstain");
  const offTopic = details.filter((detail) => detail.expected === "abstain");

  let documentTop1 = 0;
  let documentTop3 = 0;
  let lineTop1 = 0;
  let lineTop3 = 0;
  const bestScores: number[] = [];
  const expectedLineScores: number[] = [];

  for (const detail of answerable) {
    const expected = detail.expected;
    if (expected === "abstain") continue;
    const candidates = detail.candidates ?? [];
    const top = candidates[0];
    if (top?.documentId === expected.documentId) documentTop1 += 1;
    if (candidates.some((item) => item.documentId === expected.documentId)) {
      documentTop3 += 1;
    }
    if (
      top?.documentId === expected.documentId &&
      top.line === expected.line
    ) {
      lineTop1 += 1;
    }
    if (
      candidates.some(
        (item) =>
          item.documentId === expected.documentId &&
          item.line === expected.line,
      )
    ) {
      lineTop3 += 1;
    }
    if (typeof detail.bestSimilarity === "number") {
      bestScores.push(detail.bestSimilarity);
    }
    const expectedCandidate = candidates.find(
      (item) =>
        item.documentId === expected.documentId &&
        item.line === expected.line,
    );
    if (expectedCandidate !== undefined) {
      expectedLineScores.push(expectedCandidate.similarity);
    }
  }

  const unsupportedBestScores = offTopic
    .map((detail) => detail.bestSimilarity)
    .filter((value): value is number => typeof value === "number");

  return {
    answerable: answerable.length,
    offTopic: offTopic.length,
    candidateTop1: {
      document: documentTop1,
      line: lineTop1,
      documentRate: rate(documentTop1, answerable.length),
      lineRate: rate(lineTop1, answerable.length),
    },
    candidateTop3: {
      document: documentTop3,
      line: lineTop3,
      documentRate: rate(documentTop3, answerable.length),
      lineRate: rate(lineTop3, answerable.length),
    },
    scoreDistributions: {
      answerableBest: stats(bestScores),
      answerableExpectedLine: stats(expectedLineScores),
      unsupportedBest: stats(unsupportedBestScores),
    },
    details,
  };
}

function companySummary(
  report: RetrievalEvalReport,
  companyId: EvalCompanyId,
) {
  const details = report.details.filter(
    (detail) => detail.companyId === companyId,
  );
  const answerable = details.filter((detail) => detail.expected !== "abstain");
  const offTopic = details.filter((detail) => detail.expected === "abstain");
  const recorded = evaluateThreshold(details, report.threshold);
  const candidates = candidateMetrics(details);
  return {
    companyId,
    questions: details.length,
    answerable: answerable.length,
    offTopic: offTopic.length,
    atRecordedThreshold: recorded,
    candidateRetrieval: {
      top1: candidates.candidateTop1,
      top3: candidates.candidateTop3,
    },
    scoreDistributions: candidates.scoreDistributions,
    thresholdSweep: THRESHOLD_SWEEP.map((threshold) =>
      evaluateThreshold(details, threshold),
    ),
    details,
  };
}

function pct(value: number | null): string {
  return value === null ? "n/a" : `${(value * 100).toFixed(1)}%`;
}

function score(value: number | null | undefined): string {
  return typeof value === "number" ? value.toFixed(3) : "n/a";
}

function renderEvidenceReport(
  evidence: Record<string, unknown>,
): string {
  const dataset = evidence.dataset as {
    path: string;
    sha256: string;
    questions: number;
    perCompany: Record<string, { questions: number; answerable: number; offTopic: number }>;
  };
  const estimate = evidence.tokenEstimate as {
    uniqueTexts: number;
    passageReferences: number;
    questionReferences: number;
    totalCharacters: number;
    totalWords: number;
    heuristicTokensAt4CharsPerToken: number;
    conservativeTokensAt1CharPerToken: number;
    neuronsPerMillionTokens: number;
    heuristicNeurons: number;
    conservativeNeurons: number;
    evaluationNeuronBudget: number;
    withinBudget: boolean;
  };
  const summary = evidence.summary as {
    totalQuestions: number;
    answerable: number;
    offTopic: number;
    recordedThreshold: number;
    foundInTop3: { passed: number; total: number; minimum: number };
    correctAbstentions: { passed: number; total: number; minimum: number };
    falsePositives: number;
    falseNegatives: number;
    crossCompanyLeaks: number;
    passedAtRecordedThreshold: boolean;
  };
  const candidate = evidence.candidateRetrieval as {
    top1: { document: number; line: number; documentRate: number | null; lineRate: number | null };
    top3: { document: number; line: number; documentRate: number | null; lineRate: number | null };
  };
  const sweep = evidence.thresholdSweep as ThresholdPoint[];
  const byCompany = evidence.byCompany as Record<
    string,
    {
      companyId: string;
      questions: number;
      answerable: number;
      offTopic: number;
      atRecordedThreshold: ThresholdPoint;
      candidateRetrieval: {
        top1: { document: number; line: number; documentRate: number | null; lineRate: number | null };
        top3: { document: number; line: number; documentRate: number | null; lineRate: number | null };
      };
      scoreDistributions: {
        answerableBest: ReturnType<typeof stats>;
        answerableExpectedLine: ReturnType<typeof stats>;
        unsupportedBest: ReturnType<typeof stats>;
      };
      thresholdSweep: ThresholdPoint[];
    }
  >;
  const distributions = evidence.scoreDistributions as {
    answerableBest: ReturnType<typeof stats>;
    answerableExpectedLine: ReturnType<typeof stats>;
    unsupportedBest: ReturnType<typeof stats>;
  };
  const execution = evidence.execution as {
    executedAt: string;
    model: string;
    provider: string;
    method: string;
    requests: number;
    retries: boolean;
    dimensions: number;
    actualNeuronUsage: number | null;
    actualNeuronUsageNote: string;
  };
  const details = evidence.details as RetrievalEvalDetail[];
  const render = evidence.renderedReport as string;

  const lines: string[] = [
    "# Prompt 7 — Real BGE-M3 retrieval evaluation (12-question canonical dataset)",
    "",
    `- Executed at (UTC): ${execution.executedAt}`,
    `- Model: \`${execution.model}\` (${execution.provider})`,
    `- Method: ${execution.method}`,
    `- Dimensions: ${execution.dimensions}`,
    `- HTTP embedding requests: ${execution.requests} (retries disabled: ${!execution.retries})`,
    `- Actual Neuron usage: ${execution.actualNeuronUsage === null ? "not returned by the endpoint" : execution.actualNeuronUsage}`,
    `- Neuron usage note: ${execution.actualNeuronUsageNote}`,
    `- Owner-reported account dashboard observation: **${ACCOUNT_DASHBOARD_OBSERVATION.dashboardNeuronUsage} / ${ACCOUNT_DASHBOARD_OBSERVATION.dashboardDailyAllocationNeurons.toLocaleString("en-US")} Neurons** on **${ACCOUNT_DASHBOARD_OBSERVATION.plan}** for \`${ACCOUNT_DASHBOARD_OBSERVATION.model}\`, observed **${ACCOUNT_DASHBOARD_OBSERVATION.observedAtLocal}** (= **${ACCOUNT_DASHBOARD_OBSERVATION.observedAtUtc}**).`,
    `- Dashboard observation scope and attribution: **${ACCOUNT_DASHBOARD_OBSERVATION.usageScope}**. The observed time is about six minutes before this evaluation ran (\`2026-12-25T16:21:48.847Z\`), and the dashboard does not isolate per-request Neurons; the 0.55 figure is not attributed to this evaluation. Per-request usage remains unavailable from the endpoint.`,
    `- Dataset: \`${dataset.path}\` (SHA-256 \`${dataset.sha256}\`)`,
    `- Questions: ${dataset.questions} total; per company: ${Object.entries(dataset.perCompany)
      .map(([company, counts]) => `${company} ${counts.questions} (${counts.answerable} answerable, ${counts.offTopic} off-topic)`)
      .join("; ")}`,
    "",
    "## Input-token and Neuron estimate (computed before inference)",
    "",
    `- Unique texts sent to the model: **${estimate.uniqueTexts}** (${estimate.passageReferences} passage references and ${estimate.questionReferences} question references, deduplicated by exact text)`,
    `- Total characters: **${estimate.totalCharacters}**; whitespace-delimited words: **${estimate.totalWords}**`,
    `- Heuristic tokens at 4 chars/token: **${estimate.heuristicTokensAt4CharsPerToken}**`,
    `- Conservative upper bound at 1 char = 1 token: **${estimate.conservativeTokensAt1CharPerToken}**`,
    `- Published \`@cf/baai/bge-m3\` rate: **${estimate.neuronsPerMillionTokens} Neurons per 1,000,000 input tokens**`,
    `- Estimated Neurons: heuristic **${estimate.heuristicNeurons}**, conservative upper bound **${estimate.conservativeNeurons}**`,
    `- Evaluation budget: **${estimate.evaluationNeuronBudget} Neurons**; within budget: **${estimate.withinBudget}**`,
    `- Workers Free daily allocation: **${FREE_DAILY_NEURON_ALLOCATION} Neurons/day**`,
    "",
    "The endpoint did not return a per-run Neuron count, so actual consumption is not asserted. Check the Cloudflare Workers AI dashboard for the account's actual usage after the run.",
    "",
    "## Headline results at the recorded threshold",
    "",
    `Recorded evaluation threshold: **${summary.recordedThreshold}** (production default remains **0.5** and was not changed).`,
    "",
    "| Metric | Result |",
    "| --- | --- |",
    `| Questions | ${summary.totalQuestions} (${summary.answerable} answerable, ${summary.offTopic} off-topic) |`,
    `| Found in top three (expected document/line returned) | **${summary.foundInTop3.passed}/${summary.foundInTop3.total}** (minimum ${summary.foundInTop3.minimum}) |`,
    `| Correct abstentions | **${summary.correctAbstentions.passed}/${summary.correctAbstentions.total}** (minimum ${summary.correctAbstentions.minimum}) |`,
    `| False positives (off-topic not abstained) | **${summary.falsePositives}** |`,
    `| False negatives (answerable expected citation missed) | **${summary.falseNegatives}** |`,
    `| Cross-company passages returned | **${summary.crossCompanyLeaks}** |`,
    `| Passed the recorded-threshold checklist | **${summary.passedAtRecordedThreshold ? "yes" : "no"}** |`,
    "",
    "### Candidate retrieval before threshold filtering",
    "",
    "| Scope | Top-1 expected document | Top-1 expected line | Top-3 expected document | Top-3 expected line |",
    "| --- | --- | --- | --- | --- |",
    `| Overall | ${candidate.top1.document}/${summary.answerable} (${pct(candidate.top1.documentRate)}) | ${candidate.top1.line}/${summary.answerable} (${pct(candidate.top1.lineRate)}) | ${candidate.top3.document}/${summary.answerable} (${pct(candidate.top3.documentRate)}) | ${candidate.top3.line}/${summary.answerable} (${pct(candidate.top3.lineRate)}) |`,
    ...Object.values(byCompany).map(
      (company) =>
        `| ${company.companyId} | ${company.candidateRetrieval.top1.document}/${company.answerable} (${pct(company.candidateRetrieval.top1.documentRate)}) | ${company.candidateRetrieval.top1.line}/${company.answerable} (${pct(company.candidateRetrieval.top1.lineRate)}) | ${company.candidateRetrieval.top3.document}/${company.answerable} (${pct(company.candidateRetrieval.top3.documentRate)}) | ${company.candidateRetrieval.top3.line}/${company.answerable} (${pct(company.candidateRetrieval.top3.lineRate)}) |`,
    ),
    "",
    "### Similarity score distributions",
    "",
    "| Distribution | n | Min | Max | Mean | Median |",
    "| --- | --- | --- | --- | --- | --- |",
    `| Answerable best candidate | ${distributions.answerableBest.count} | ${score(distributions.answerableBest.min)} | ${score(distributions.answerableBest.max)} | ${score(distributions.answerableBest.mean)} | ${score(distributions.answerableBest.median)} |`,
    `| Answerable expected-line candidate | ${distributions.answerableExpectedLine.count} | ${score(distributions.answerableExpectedLine.min)} | ${score(distributions.answerableExpectedLine.max)} | ${score(distributions.answerableExpectedLine.mean)} | ${score(distributions.answerableExpectedLine.median)} |`,
    `| Unsupported best candidate | ${distributions.unsupportedBest.count} | ${score(distributions.unsupportedBest.min)} | ${score(distributions.unsupportedBest.max)} | ${score(distributions.unsupportedBest.mean)} | ${score(distributions.unsupportedBest.median)} |`,
    "",
    "## Threshold sweep",
    "",
    "The sweep applies each threshold to the recorded top-three candidate scores (pre-threshold rankings); it is an offline re-analysis of this run's actual BGE-M3 scores, not a new model call.",
    "",
    "| Threshold | Correct citations | Recall | False abstentions | Wrong citations | Correct abstentions | Abstention rate | False positives | False-support rate |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
    ...sweep.map(
      (point) =>
        `| ${point.threshold.toFixed(2)} | ${point.correctCitations}/${point.answerable} | ${pct(point.recall)} | ${point.falseAbstentions}/${point.answerable} | ${point.wrongCitations} | ${point.correctAbstentions}/${point.offTopic} | ${pct(point.abstentionRate)} | ${point.falsePositives}/${point.offTopic} | ${pct(point.falseSupportRate)} |`,
    ),
    "",
    "## Per-company results",
    "",
    ...Object.values(byCompany).flatMap((company) => [
      `### ${company.companyId}`,
      "",
      `Questions: ${company.questions} (${company.answerable} answerable, ${company.offTopic} off-topic).`,
      "",
      "| Threshold | Correct citations | Recall | False abstentions | Correct abstentions | False positives |",
      "| --- | --- | --- | --- | --- | --- |",
      ...company.thresholdSweep.map(
        (point) =>
          `| ${point.threshold.toFixed(2)} | ${point.correctCitations}/${point.answerable} | ${pct(point.recall)} | ${point.falseAbstentions}/${point.answerable} | ${point.correctAbstentions}/${point.offTopic} | ${point.falsePositives}/${point.offTopic} |`,
      ),
      "",
    ]),
    "## Per-question details (actual BGE-M3 scores)",
    "",
    "```text",
    render,
    "```",
    "",
    "## Limitations",
    "",
    "- This is a small 12-question hand-written evaluation over fixture policies for two companies. It is not a representative sample of production traffic or arbitrary policy documents.",
    "- The sweep uses the top-three candidates recorded per question. It matches a top-three return limit but does not measure the effect of returning more than three passages.",
    "- Actual Neuron consumption was not returned by the endpoint and is recorded as unavailable; the saved estimate is derived from the documented rate and text size before inference.",
    "- No production threshold was changed: production remains at 0.5. A threshold is not recommended from this run alone without a pre-registered decision rule and independent evidence.",
    "- Prompt 8 client testing (Claude/ChatGPT) and any other step requirements are out of scope for this evaluation.",
    "",
  ];

  // Keep the details array referenced for the JSON shape; markdown embeds the
  // rendered human report from runRetrievalEval.
  void details;
  return lines.join("\n");
}

async function main(): Promise<void> {
  const projectRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
  const datasetRaw = await readFile(join(projectRoot, DATASET_PATH), "utf8");
  const policiesRaw = await readFile(join(projectRoot, POLICIES_PATH));
  const questionFile = retrievalQuestionFileSchema.parse(JSON.parse(datasetRaw));
  validateQuestionSet(questionFile.questions);

  const passages = buildPassages();
  const passageByCompany = new Map<EvalCompanyId, Passage[]>();
  for (const companyId of ["acme", "northwind"] as const) {
    passageByCompany.set(
      companyId,
      passages.filter((passage) => passage.companyId === companyId),
    );
  }

  for (const question of questionFile.questions) {
    const expected = question.expected;
    if (expected === "abstain") continue;
    const exists = passageByCompany
      .get(question.companyId)
      ?.some(
        (passage) =>
          passage.documentId === expected.documentId &&
          passage.line === expected.line,
      );
    if (exists !== true) {
      throw new Error(
        `The expected label for "${question.question}" does not exist in the ${question.companyId} policy corpus.`,
      );
    }
  }

  const texts = [
    ...passages.map((passage) => passage.content),
    ...questionFile.questions.map((question) => question.question),
  ];
  const uniqueTexts = [...new Set(texts)];
  const totalCharacters = uniqueTexts.reduce(
    (sum, text) => sum + text.length,
    0,
  );
  const totalWords = uniqueTexts.reduce(
    (sum, text) => sum + text.trim().split(/\s+/).filter(Boolean).length,
    0,
  );
  const heuristicTokens = Math.ceil(totalCharacters / 4);
  const conservativeTokens = totalCharacters;
  const heuristicNeurons = round(
    (heuristicTokens * NEURONS_PER_MILLION_INPUT_TOKENS) / 1_000_000,
  );
  const conservativeNeurons = round(
    (conservativeTokens * NEURONS_PER_MILLION_INPUT_TOKENS) / 1_000_000,
  );
  const withinBudget = conservativeNeurons <= EVALUATION_NEURON_BUDGET;

  const perCompanyDataset = {
    acme: {
      questions: questionFile.questions.filter((q) => q.companyId === "acme").length,
      answerable: questionFile.questions.filter(
        (q) => q.companyId === "acme" && q.expected !== "abstain",
      ).length,
      offTopic: questionFile.questions.filter(
        (q) => q.companyId === "acme" && q.expected === "abstain",
      ).length,
    },
    northwind: {
      questions: questionFile.questions.filter((q) => q.companyId === "northwind").length,
      answerable: questionFile.questions.filter(
        (q) => q.companyId === "northwind" && q.expected !== "abstain",
      ).length,
      offTopic: questionFile.questions.filter(
        (q) => q.companyId === "northwind" && q.expected === "abstain",
      ).length,
    },
  };

  const tokenEstimate = {
    uniqueTexts: uniqueTexts.length,
    passageReferences: passages.length,
    questionReferences: questionFile.questions.length,
    totalCharacters,
    totalWords,
    heuristicTokensAt4CharsPerToken: heuristicTokens,
    conservativeTokensAt1CharPerToken: conservativeTokens,
    neuronsPerMillionTokens: NEURONS_PER_MILLION_INPUT_TOKENS,
    heuristicNeurons,
    conservativeNeurons,
    evaluationNeuronBudget: EVALUATION_NEURON_BUDGET,
    freeDailyNeuronAllocation: FREE_DAILY_NEURON_ALLOCATION,
    withinBudget,
  };

  console.log("Prompt 7 real BGE-M3 evaluation preflight");
  console.log(
    JSON.stringify(
      {
        model: WORKERS_AI_EMBEDDING_MODEL,
        dimensions: EMBEDDING_DIMENSIONS,
        dataset: DATASET_PATH,
        datasetSha256: sha256(datasetRaw),
        policiesSha256: sha256(policiesRaw),
        perCompanyDataset,
        policyPassages: passages.length,
        tokenEstimate,
        sweepThresholds: THRESHOLD_SWEEP,
      },
      null,
      2,
    ),
  );

  if (conservativeNeurons > EVALUATION_NEURON_BUDGET) {
    throw new Error(
      `The estimated usage (${conservativeNeurons} Neurons conservative) exceeds the ${EVALUATION_NEURON_BUDGET}-Neuron evaluation budget, so no model call was made.`,
    );
  }

  if (!process.argv.includes("--execute")) {
    console.log("Dry run only: no model call was made. Pass --execute to run.");
    return;
  }

  await loadDevVarsStrict([
    "CLOUDFLARE_ACCOUNT_ID",
    "WORKERS_AI_API_TOKEN",
  ]);

  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID ?? "";
  const apiToken = process.env.WORKERS_AI_API_TOKEN ?? "";
  const batchOptions = {
    maxTexts: uniqueTexts.length,
    maxChars: 8_000,
  };
  const requestCount = chunkEmbeddingInputs(uniqueTexts, batchOptions).length;
  const httpEmbedder = createHttpEmbedder({
    accountId,
    apiToken,
    maxAttempts: 1,
    timeoutMs: 30_000,
    batch: batchOptions,
  });

  const vectors = await httpEmbedder(uniqueTexts);
  if (vectors.length !== uniqueTexts.length) {
    throw new Error(
      "The model returned a different number of vectors than unique texts; nothing was evaluated.",
    );
  }
  const byText = new Map<string, number[]>();
  uniqueTexts.forEach((text, index) => {
    byText.set(text, vectors[index]!);
  });
  const cachedEmbedder: Embedder = async (inputTexts) =>
    inputTexts.map((text) => {
      const vector = byText.get(text);
      if (vector === undefined) {
        throw new Error("An unevaluated text reached the embedding cache.");
      }
      return vector;
    });

  const report = await runRetrievalEval({
    policies: EVAL_POLICIES,
    questionFile,
    embedder: cachedEmbedder,
  });

  const answerable = report.details.filter(
    (detail) => detail.expected !== "abstain",
  );
  const offTopic = report.details.filter(
    (detail) => detail.expected === "abstain",
  );
  const overallCandidate = candidateMetrics(report.details);
  const overallSweep = THRESHOLD_SWEEP.map((threshold) =>
    evaluateThreshold(report.details, threshold),
  );

  const executedAt = new Date().toISOString();
  const execution = {
    executedAt,
    model: WORKERS_AI_EMBEDDING_MODEL,
    provider: "Cloudflare Workers AI (REST API, embeddings only)",
    method:
      "In-memory retrieval evaluation over evals/policies.ts with exact cosine similarity; no database, no Worker configuration change, no deployment",
    requests: requestCount,
    retries: false,
    dimensions: EMBEDDING_DIMENSIONS,
    actualNeuronUsage: null,
    actualNeuronUsageNote:
      "The Workers AI run endpoint does not report per-run Neuron consumption in its response. Check the Cloudflare Workers AI dashboard for actual account usage.",
    accountDashboardObservation: ACCOUNT_DASHBOARD_OBSERVATION,
  };

  const evidence: Record<string, unknown> = {
    version: 1,
    kind: "prompt-7-real-bge-m3-evaluation",
    execution,
    model: WORKERS_AI_EMBEDDING_MODEL,
    productionThreshold: 0.5,
    recordedThreshold: questionFile.threshold,
    dataset: {
      path: DATASET_PATH,
      sha256: sha256(datasetRaw),
      questions: questionFile.questions.length,
      perCompany: perCompanyDataset,
      threshold: questionFile.threshold,
      minimums: questionFile.minimums,
    },
    policyCorpus: {
      path: POLICIES_PATH,
      sha256: sha256(policiesRaw),
      passages: passages.length,
      uniquePassageTexts: new Set(passages.map((passage) => passage.content)).size,
      perCompanyPassages: {
        acme: passageByCompany.get("acme")?.length ?? 0,
        northwind: passageByCompany.get("northwind")?.length ?? 0,
      },
    },
    tokenEstimate,
    summary: {
      totalQuestions: report.totalQuestions,
      answerable: answerable.length,
      offTopic: offTopic.length,
      recordedThreshold: report.threshold,
      foundInTop3: report.foundInTop3,
      correctAbstentions: report.abstention,
      falsePositives: report.falsePositives,
      falseNegatives: report.falseNegatives,
      crossCompanyLeaks: report.crossCompanyLeaks,
      passedAtRecordedThreshold: report.passed,
    },
    candidateRetrieval: {
      top1: overallCandidate.candidateTop1,
      top3: overallCandidate.candidateTop3,
    },
    scoreDistributions: overallCandidate.scoreDistributions,
    thresholdSweep: overallSweep,
    byCompany: {
      acme: companySummary(report, "acme"),
      northwind: companySummary(report, "northwind"),
    },
    details: report.details,
    renderedReport: renderRetrievalEvalReport(report),
    limitations: [
      "Small hand-written 12-question set over fixture policies for two companies; not representative of production traffic or arbitrary policy documents.",
      "The threshold sweep applies each threshold to the recorded top-three candidate scores (pre-threshold ranking). It matches a top-three return limit and does not measure returning more than three passages.",
      "Actual Neuron consumption was not returned by the endpoint and is recorded as unavailable; the estimate uses the documented @cf/baai/bge-m3 rate (1,075 Neurons per 1,000,000 input tokens).",
      "No production threshold change was made or recommended from this run alone; production remains at 0.5.",
      "No database, tenant data, historical artifact, Worker configuration or deployment was touched.",
    ],
  };

  const reportMarkdown = renderEvidenceReport(evidence);
  const outputDir = join(projectRoot, "evals", "independent");
  await writeFile(
    join(projectRoot, JSON_OUTPUT),
    `${JSON.stringify(evidence, null, 2)}\n`,
    "utf8",
  );
  await writeFile(
    join(projectRoot, REPORT_OUTPUT),
    reportMarkdown,
    "utf8",
  );

  console.log("Evaluation complete. Evidence written:");
  console.log(`- ${JSON_OUTPUT}`);
  console.log(`- ${REPORT_OUTPUT}`);
  console.log(JSON.stringify(evidence.summary, null, 2));
}

try {
  await main();
} catch (error) {
  // Never print secrets: safe messages only name the failure.
  console.error(
    "The real retrieval evaluation could not complete:",
    error instanceof Error ? error.message : "unknown error",
  );
  process.exitCode = 1;
}
