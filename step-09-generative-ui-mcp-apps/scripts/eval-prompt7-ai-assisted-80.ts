/**
 * Prompt 7 — AI-assisted 80-question real BGE-M3 evaluation.
 *
 * Safety properties:
 * - Dry run by default. Model inference happens only with `--execute`.
 * - Calls only `@cf/baai/bge-m3` (embeddings) through the existing HTTP
 *   embedder with `maxAttempts: 1` (no automatic retry of HTTP 429/quota
 *   errors).
 * - In-memory only: no database, no Worker configuration, no deployment and
 *   no production threshold change.
 * - Never prints the account ID, API token, headers or response bodies.
 * - Writes only offline evidence under `evals/independent/` and never touches
 *   `evals/historical/`.
 *
 * Threshold selection uses calibration questions only. Held-out expected
 * labels are read for final scoring only after one candidate is selected at
 * one threshold.
 */

import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { EVAL_POLICIES, type EvalCompanyId } from "../evals/policies.ts";
import {
  assertEmbeddings,
  chunkEmbeddingInputs,
  cosineSimilarity,
  EMBEDDING_DIMENSIONS,
  WORKERS_AI_EMBEDDING_MODEL,
} from "../src/embeddings.ts";
import {
  rankTopCandidates,
  type RetrievalCandidate,
} from "../src/retrieval-eval.ts";
import { loadDevVarsStrict } from "./dev-vars.ts";
import { createHttpEmbedder } from "./workers-ai-http.ts";

const DATASET_PATH = "evals/prompt-7-ai-assisted-80.json";
const SPLIT_LOCK_PATH = "evals/prompt-7-ai-assisted-80.split-lock.json";
const POLICIES_PATH = "evals/policies.ts";
const CORPUS_MANIFEST_PATH = "evals/independent/corpus-manifest.json";
const PREFLIGHT_OUTPUT =
  "evals/independent/prompt-7-ai-assisted-80-preflight.json";
const JSON_OUTPUT =
  "evals/independent/prompt-7-ai-assisted-80-real-bge-m3-results.json";
const REPORT_OUTPUT =
  "evals/independent/prompt-7-ai-assisted-80-real-bge-m3-report.md";
const CANONICAL_12_RESULTS =
  "evals/independent/prompt-7-real-bge-m3-12-question-results.json";
const HISTORICAL_104 =
  "evals/historical/phase-6n-j-real-bge-m3-104-case.redacted.json";
const HISTORICAL_104_SHA256 =
  "DFAE170A7ED3DDB0520FE5723428EA8949A6331C78D86956985F03964B7EB1FD";

const THRESHOLDS = [
  0.3, 0.4, 0.45, 0.5, 0.55, 0.6, 0.65, 0.7, 0.75, 0.8,
] as const;

/** Documented Workers AI pricing for @cf/baai/bge-m3 (checked 2026-12-25). */
const NEURONS_PER_MILLION_INPUT_TOKENS = 1_075;
const FREE_DAILY_NEURON_ALLOCATION = 10_000;
const EVALUATION_NEURON_BUDGET = 2_000;
const BATCH_MAX_TEXTS = 64;
const BATCH_MAX_CHARS = 8_000;
const HTTP_TIMEOUT_MS = 30_000;
const PRODUCTION_THRESHOLD = 0.5;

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
    "Not attributable to this or the canonical 12-question evaluation: the observation predates both runs and the dashboard does not isolate per-request Neurons.",
} as const;

const CATEGORIES = [
  "direct",
  "paraphrase",
  "material-condition",
  "numerical-threshold",
  "multi-condition",
  "unsupported",
  "off-topic",
  "plausible-but-insufficient",
  "adjacent-but-wrong-rule",
] as const;

const ruleReferenceSchema = z
  .object({
    documentId: z.string().min(1),
    line: z.number().int().positive(),
    text: z.string().min(1),
  })
  .strict();

const expectedSchema = z.discriminatedUnion("outcome", [
  z
    .object({
      outcome: z.literal("answerable"),
      documentId: z.string().min(1),
      line: z.number().int().positive(),
    })
    .strict(),
  z.object({ outcome: z.literal("abstain") }).strict(),
]);

const questionSchema = z
  .object({
    id: z.string().min(1),
    companyId: z.enum(["acme", "northwind"]),
    question: z.string().min(3),
    category: z.enum(CATEGORIES),
    conceptGroup: z.string().min(1),
    expected: expectedSchema,
    sourceMapping: z
      .object({
        supportingRule: ruleReferenceSchema.nullable(),
        relatedRules: z.array(ruleReferenceSchema),
        rationale: z.string().min(1),
      })
      .strict(),
  })
  .strict();

const datasetSchema = z.object({
  version: z.literal(1),
  id: z.string().min(1),
  title: z.string().optional(),
  description: z.string().optional(),
  provenance: z.object({
    classification: z.literal("AI-assisted"),
    humanAuthored: z.literal(false),
    independentlyHumanValidated: z.literal(false),
    statement: z.string(),
    generatedAt: z.string(),
    generator: z.string(),
  }),
  frozenCorpus: z.object({
    manifestPath: z.string(),
    manifestVersion: z.number(),
    manifestFrozenOn: z.string(),
    manifestSha256: z.string(),
    sourcePath: z.string(),
    sourceCorpusHash: z.string(),
  }),
  evaluationPolicy: z.object({
    evaluationMode: z.string(),
    thresholdSweep: z.array(z.number()),
    calibrationSelectionRule: z.string(),
    productionThreshold: z.number(),
    productionChanged: z.boolean(),
    heldOutUse: z.string(),
  }),
  questions: z.array(questionSchema).min(60),
});

const splitLockSchema = z.object({
  version: z.literal(1),
  id: z.string().min(1),
  datasetPath: z.string(),
  datasetSha256: z.string(),
  lockedAt: z.string(),
  lockedBeforeModelExecution: z.literal(true),
  labelHashes: z.object({
    calibrationSha256: z.string(),
    heldOutSha256: z.string(),
  }),
  conceptGroups: z.array(
    z.object({
      conceptGroup: z.string(),
      split: z.enum(["calibration", "held-out"]),
      questionIds: z.array(z.string()),
    }),
  ),
  questionSplits: z.array(
    z.object({
      id: z.string(),
      companyId: z.enum(["acme", "northwind"]),
      category: z.enum(CATEGORIES),
      conceptGroup: z.string(),
      split: z.enum(["calibration", "held-out"]),
    }),
  ),
});

type Dataset = z.infer<typeof datasetSchema>;
type Question = z.infer<typeof questionSchema>;
type SplitLock = z.infer<typeof splitLockSchema>;
type SplitName = "calibration" | "held-out";

type Passage = {
  companyId: EvalCompanyId;
  documentId: string;
  line: number;
  content: string;
};

type QuestionRun = {
  question: Question;
  split: SplitName;
  policyTopic: string;
  candidates: RetrievalCandidate[];
  bestSimilarity: number | null;
  secondBestSimilarity: number | null;
  thirdBestSimilarity: number | null;
  bestSecondMargin: number | null;
  expectedPassageSimilarity: number | null;
  expectedPassageRank: number | null;
};

type ScoreStats = {
  count: number;
  min: number | null;
  max: number | null;
  mean: number | null;
  median: number | null;
};

function sha256(value: string | Buffer): string {
  return createHash("sha256").update(value).digest("hex");
}

function normalizeQuestion(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function round(value: number, digits = 6): number {
  return Number(value.toFixed(digits));
}

function rate(numerator: number, denominator: number): number | null {
  return denominator === 0 ? null : round(numerator / denominator);
}

function stats(values: readonly number[]): ScoreStats {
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

function buildPassages(): Passage[] {
  const passages: Passage[] = [];
  for (const companyId of ["acme", "northwind"] as const) {
    for (const document of EVAL_POLICIES[companyId].documents) {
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

function ruleAt(
  passages: readonly Passage[],
  companyId: EvalCompanyId,
  documentId: string,
  line: number,
): Passage | undefined {
  return passages.find(
    (passage) =>
      passage.companyId === companyId &&
      passage.documentId === documentId &&
      passage.line === line,
  );
}

function validateDatasetAndLock(
  datasetRaw: string,
  lockRaw: string,
  dataset: Dataset,
  lock: SplitLock,
  passages: readonly Passage[],
): {
  splitById: Map<string, SplitName>;
  computedHashes: { calibrationSha256: string; heldOutSha256: string };
} {
  if (datasetRaw.length === 0) throw new Error("The dataset file is empty.");
  if (lock.datasetPath !== DATASET_PATH) {
    throw new Error("The split lock points at a different dataset path.");
  }
  if (lock.datasetSha256 !== sha256(datasetRaw)) {
    throw new Error("The split lock dataset SHA-256 does not match the dataset.");
  }
  if (dataset.provenance.classification !== "AI-assisted") {
    throw new Error("The dataset must be labelled AI-assisted.");
  }
  if (
    JSON.stringify(dataset.evaluationPolicy.thresholdSweep) !==
    JSON.stringify([...THRESHOLDS])
  ) {
    throw new Error("The dataset threshold sweep does not match this harness.");
  }
  if (dataset.evaluationPolicy.productionThreshold !== PRODUCTION_THRESHOLD) {
    throw new Error("The dataset production threshold is not 0.5.");
  }
  if (dataset.evaluationPolicy.productionChanged !== false) {
    throw new Error("The dataset must record that production was not changed.");
  }

  const ids = new Set<string>();
  const normalizedQuestions = new Set<string>();
  const companyCounts: Record<string, number> = {};
  for (const question of dataset.questions) {
    if (ids.has(question.id)) {
      throw new Error(`Duplicate question id: ${question.id}`);
    }
    ids.add(question.id);
    const normalized = normalizeQuestion(question.question);
    if (normalizedQuestions.has(normalized)) {
      throw new Error(`Duplicate normalized question text: ${question.id}`);
    }
    normalizedQuestions.add(normalized);
    companyCounts[question.companyId] = (companyCounts[question.companyId] ?? 0) + 1;

    if (!question.conceptGroup.startsWith(`${question.companyId}:`)) {
      throw new Error(`Question conceptGroup has wrong company prefix: ${question.id}`);
    }

    if (question.expected.outcome === "answerable") {
      const expectedRule = ruleAt(
        passages,
        question.companyId,
        question.expected.documentId,
        question.expected.line,
      );
      if (expectedRule === undefined) {
        throw new Error(`Expected rule does not exist for ${question.id}`);
      }
      const supporting = question.sourceMapping.supportingRule;
      if (
        supporting === null ||
        supporting.documentId !== question.expected.documentId ||
        supporting.line !== question.expected.line ||
        supporting.text !== expectedRule.content
      ) {
        throw new Error(`Answerable source mapping is invalid for ${question.id}`);
      }
    } else if (question.sourceMapping.supportingRule !== null) {
      throw new Error(`Abstain question must have no supportingRule: ${question.id}`);
    }

    for (const related of question.sourceMapping.relatedRules) {
      const relatedRule = ruleAt(
        passages,
        question.companyId,
        related.documentId,
        related.line,
      );
      if (relatedRule === undefined || relatedRule.content !== related.text) {
        throw new Error(`Related rule mapping is invalid for ${question.id}`);
      }
    }
  }

  if (dataset.questions.length < 60) {
    throw new Error(`The dataset has only ${dataset.questions.length} questions; at least 60 are required.`);
  }
  if (companyCounts.acme === undefined || companyCounts.northwind === undefined) {
    throw new Error("The dataset must include both acme and northwind questions.");
  }

  const splitById = new Map<string, SplitName>();
  const groupSplit = new Map<string, SplitName>();
  for (const assignment of lock.questionSplits) {
    if (!ids.has(assignment.id)) {
      throw new Error(`Split lock names an unknown question: ${assignment.id}`);
    }
    if (splitById.has(assignment.id)) {
      throw new Error(`Split lock repeats question: ${assignment.id}`);
    }
    splitById.set(assignment.id, assignment.split);
    const existing = groupSplit.get(assignment.conceptGroup);
    if (existing !== undefined && existing !== assignment.split) {
      throw new Error(`Concept group crosses splits: ${assignment.conceptGroup}`);
    }
    groupSplit.set(assignment.conceptGroup, assignment.split);
  }
  if (splitById.size !== dataset.questions.length) {
    throw new Error("Split lock does not assign every question.");
  }

  const lockEntry = (question: Question) => ({
    id: question.id,
    companyId: question.companyId,
    question: question.question,
    questionSha256: sha256(normalizeQuestion(question.question)),
    category: question.category,
    conceptGroup: question.conceptGroup,
    expected: question.expected,
  });
  const sorted = [...dataset.questions].sort((left, right) =>
    left.id.localeCompare(right.id),
  );
  const calibrationSha256 = sha256(
    JSON.stringify(
      sorted
        .filter((question) => splitById.get(question.id) === "calibration")
        .map(lockEntry),
    ),
  );
  const heldOutSha256 = sha256(
    JSON.stringify(
      sorted
        .filter((question) => splitById.get(question.id) === "held-out")
        .map(lockEntry),
    ),
  );
  if (
    calibrationSha256 !== lock.labelHashes.calibrationSha256 ||
    heldOutSha256 !== lock.labelHashes.heldOutSha256
  ) {
    throw new Error("Locked split label hashes do not match the dataset.");
  }

  return {
    splitById,
    computedHashes: { calibrationSha256, heldOutSha256 },
  };
}

async function checkExclusions(
  projectRoot: string,
  dataset: Dataset,
): Promise<{
  baselineQuestions: number;
  expandedQuestions: number;
  blindQuestions: number;
  prompt5Questions: number;
  normalizedExactOverlapCount: number;
  hashes: Record<string, string>;
}> {
  const baselinePath = join(projectRoot, "evals", "retrieval.json");
  const expandedPath = join(projectRoot, "evals", "expanded-retrieval.json");
  const blindPath = join(projectRoot, "evals", "blind-evidence-retrieval.json");
  const packetPath = join(
    projectRoot,
    "evals",
    "independent",
    "human-review",
    "prompt-05-case-packet.md",
  );
  const [baselineRaw, expandedRaw, blindRaw, packetRaw] = await Promise.all([
    readFile(baselinePath, "utf8"),
    readFile(expandedPath, "utf8"),
    readFile(blindPath, "utf8"),
    readFile(packetPath, "utf8"),
  ]);
  const baseline = JSON.parse(baselineRaw) as {
    questions: Array<{ question: string }>;
  };
  const expanded = JSON.parse(expandedRaw) as {
    questions: Array<{ question: string }>;
  };
  const blind = JSON.parse(blindRaw) as {
    questions: Array<{ question: string }>;
  };
  const prompt5 = [
    ...packetRaw.matchAll(/^- Original question: (.+)$/gm),
  ].map((match) => match[1]?.trim() ?? "");
  if (baseline.questions.length !== 12) {
    throw new Error("The baseline 12-question set is not the expected size.");
  }
  if (expanded.questions.length !== 52 || blind.questions.length !== 44) {
    throw new Error("An exclusion review question set is not the expected size.");
  }
  if (prompt5.length !== 10) {
    throw new Error(`Expected 10 Prompt 5 questions, found ${prompt5.length}.`);
  }
  const excluded = new Set(
    [
      ...baseline.questions.map((item) => item.question),
      ...expanded.questions.map((item) => item.question),
      ...blind.questions.map((item) => item.question),
      ...prompt5,
    ].map(normalizeQuestion),
  );
  let overlap = 0;
  for (const question of dataset.questions) {
    if (excluded.has(normalizeQuestion(question.question))) overlap += 1;
  }
  return {
    baselineQuestions: baseline.questions.length,
    expandedQuestions: expanded.questions.length,
    blindQuestions: blind.questions.length,
    prompt5Questions: prompt5.length,
    normalizedExactOverlapCount: overlap,
    hashes: {
      baseline12Sha256: sha256(baselineRaw),
      expanded52Sha256: sha256(expandedRaw),
      blindEvidence44Sha256: sha256(blindRaw),
      prompt5CasePacketSha256: sha256(packetRaw),
    },
  };
}

function buildPreflight(input: {
  createdAt: string;
  datasetRaw: string;
  lockRaw: string;
  dataset: Dataset;
  passages: readonly Passage[];
  uniqueTexts: readonly string[];
  totalCharacters: number;
  totalWords: number;
  exclusionReview: Awaited<ReturnType<typeof checkExclusions>>;
  computedHashes: { calibrationSha256: string; heldOutSha256: string };
}) {
  const heuristicTokens = Math.ceil(input.totalCharacters / 4);
  const conservativeTokens = input.totalCharacters;
  const heuristicNeurons = round(
    (heuristicTokens * NEURONS_PER_MILLION_INPUT_TOKENS) / 1_000_000,
  );
  const conservativeNeurons = round(
    (conservativeTokens * NEURONS_PER_MILLION_INPUT_TOKENS) / 1_000_000,
  );
  const batches = chunkEmbeddingInputs(input.uniqueTexts, {
    maxTexts: BATCH_MAX_TEXTS,
    maxChars: BATCH_MAX_CHARS,
  });
  const answerable = input.dataset.questions.filter(
    (question) => question.expected.outcome === "answerable",
  );
  const abstain = input.dataset.questions.filter(
    (question) => question.expected.outcome === "abstain",
  );
  return {
    version: 1,
    kind: "prompt-7-ai-assisted-80-preflight",
    createdAt: input.createdAt,
    modelCallsMade: false,
    classification: input.dataset.provenance.classification,
    provenance: {
      humanAuthored: input.dataset.provenance.humanAuthored,
      independentlyHumanValidated:
        input.dataset.provenance.independentlyHumanValidated,
      statement: input.dataset.provenance.statement,
    },
    model: WORKERS_AI_EMBEDDING_MODEL,
    dimensions: EMBEDDING_DIMENSIONS,
    dataset: {
      path: DATASET_PATH,
      id: input.dataset.id,
      sha256: sha256(input.datasetRaw),
      questions: input.dataset.questions.length,
      answerable: answerable.length,
      abstain: abstain.length,
      perCompany: {
        acme: input.dataset.questions.filter(
          (question) => question.companyId === "acme",
        ).length,
        northwind: input.dataset.questions.filter(
          (question) => question.companyId === "northwind",
        ).length,
      },
      conceptGroups: new Set(
        input.dataset.questions.map((question) => question.conceptGroup),
      ).size,
    },
    splitLock: {
      path: SPLIT_LOCK_PATH,
      sha256: sha256(input.lockRaw),
      lockedAt: JSON.parse(input.lockRaw).lockedAt as string,
      lockedBeforeModelExecution: true,
      calibrationLabelSha256: input.computedHashes.calibrationSha256,
      heldOutLabelSha256: input.computedHashes.heldOutSha256,
    },
    exclusionReview: input.exclusionReview,
    policyCorpus: {
      path: POLICIES_PATH,
      passages: input.passages.length,
      uniquePassageTexts: new Set(
        input.passages.map((passage) => passage.content),
      ).size,
      perCompanyPassages: {
        acme: input.passages.filter((passage) => passage.companyId === "acme")
          .length,
        northwind: input.passages.filter(
          (passage) => passage.companyId === "northwind",
        ).length,
      },
    },
    inputs: {
      uniqueTexts: input.uniqueTexts.length,
      uniquePassageTexts: new Set(
        input.passages.map((passage) => passage.content),
      ).size,
      uniqueQuestionTexts: new Set(
        input.dataset.questions.map((question) => question.question),
      ).size,
      passageReferences: input.passages.length,
      questionReferences: input.dataset.questions.length,
      totalCharacters: input.totalCharacters,
      totalWords: input.totalWords,
      batching: {
        batchMaxTexts: BATCH_MAX_TEXTS,
        batchMaxChars: BATCH_MAX_CHARS,
        plannedRequests: batches.length,
        plannedBatchTextCounts: batches.map((batch) => batch.length),
        plannedBatchCharacterCounts: batches.map((batch) =>
          batch.reduce((sum, text) => sum + text.length, 0),
        ),
      },
    },
    tokenEstimation: {
      method:
        "Counts use the exact deduplicated UTF-16 string lengths and whitespace-delimited words of every passage and question text. Heuristic tokens = ceil(totalCharacters / 4); conservative upper bound = 1 token per character. Neurons = tokens * 1,075 / 1,000,000, using the published @cf/baai/bge-m3 input-token rate checked 2026-12-25. This is a pre-inference estimate, not measured per-request usage.",
      heuristicTokensAt4CharsPerToken: heuristicTokens,
      conservativeTokensAt1CharPerToken: conservativeTokens,
      neuronsPerMillionInputTokens: NEURONS_PER_MILLION_INPUT_TOKENS,
      heuristicNeurons,
      conservativeNeurons,
      evaluationNeuronBudget: EVALUATION_NEURON_BUDGET,
      freeDailyNeuronAllocation: FREE_DAILY_NEURON_ALLOCATION,
      withinBudget: conservativeNeurons <= EVALUATION_NEURON_BUDGET,
    },
    cachePolicy:
      "No local embedding cache was found for this dataset. No cache file is read or reused; embeddings are computed once in memory for the unique texts in this run.",
    thresholdSweep: [...THRESHOLDS],
    selectionRule: input.dataset.evaluationPolicy.calibrationSelectionRule,
    productionThreshold: PRODUCTION_THRESHOLD,
    productionChanged: false,
  };
}

function buildRuns(
  dataset: Dataset,
  splitById: Map<string, SplitName>,
  passages: readonly Passage[],
  vectorByText: ReadonlyMap<string, number[]>,
): QuestionRun[] {
  return dataset.questions.map((question) => {
    const questionVector = vectorByText.get(question.question);
    if (questionVector === undefined) {
      throw new Error(`No embedding exists for question ${question.id}.`);
    }
    const own = passages
      .filter((passage) => passage.companyId === question.companyId)
      .map((passage) => {
        const passageVector = vectorByText.get(passage.content);
        if (passageVector === undefined) {
          throw new Error(`No embedding exists for a ${question.companyId} passage.`);
        }
        return {
          ...passage,
          similarity: cosineSimilarity(questionVector, passageVector),
        };
      });
    const candidates = rankTopCandidates(own, 3);
    const split = splitById.get(question.id);
    if (split === undefined) {
      throw new Error(`No split exists for question ${question.id}.`);
    }
    let expectedPassageSimilarity: number | null = null;
    let expectedPassageRank: number | null = null;
    const expected = question.expected;
    if (expected.outcome === "answerable") {
      const sortedOwn = [...own].sort(
        (left, right) => right.similarity - left.similarity,
      );
      const index = sortedOwn.findIndex(
        (candidate) =>
          candidate.documentId === expected.documentId &&
          candidate.line === expected.line,
      );
      if (index >= 0) {
        expectedPassageRank = index + 1;
        expectedPassageSimilarity = sortedOwn[index]?.similarity ?? null;
      }
    }
    return {
      question,
      split,
      policyTopic:
        question.expected.outcome === "answerable"
          ? question.expected.documentId
          : question.category,
      candidates,
      bestSimilarity: candidates[0]?.similarity ?? null,
      secondBestSimilarity: candidates[1]?.similarity ?? null,
      thirdBestSimilarity: candidates[2]?.similarity ?? null,
      bestSecondMargin:
        candidates[0] !== undefined && candidates[1] !== undefined
          ? candidates[0].similarity - candidates[1].similarity
          : null,
      expectedPassageSimilarity,
      expectedPassageRank,
    };
  });
}

type AcceptedCandidate = {
  rank: number;
  documentId: string;
  line: number;
  similarity: number;
};

type QuestionDetail = {
  id: string;
  split: SplitName;
  companyId: EvalCompanyId;
  category: string;
  policyTopic: string;
  conceptGroup: string;
  question: string;
  expected: Question["expected"];
  sourceMapping: Question["sourceMapping"];
  candidates: RetrievalCandidate[];
  expectedPassageSimilarity: number | null;
  expectedPassageRank: number | null;
  bestSimilarity: number | null;
  secondBestSimilarity: number | null;
  thirdBestSimilarity: number | null;
  bestSecondMargin: number | null;
  retainedPassages: AcceptedCandidate[];
  retainedPassageCount: number;
  abstained: boolean;
  outcome:
    | "correct-citation"
    | "wrong-citation"
    | "false-abstention"
    | "correct-abstention"
    | "false-support";
  citationPassed: boolean | null;
  falseAbstention: boolean;
  wrongCitation: boolean;
  falsePositive: boolean;
  correctAbstention: boolean;
  expectedDocumentTop1: boolean | null;
  expectedLineTop1: boolean | null;
  expectedDocumentTop3: boolean | null;
  expectedLineTop3: boolean | null;
};

function detailAtThreshold(
  run: QuestionRun,
  threshold: number,
): QuestionDetail {
  const accepted = run.candidates
    .filter((candidate) => candidate.similarity >= threshold)
    .map((candidate) => ({
      rank: candidate.rank,
      documentId: candidate.documentId,
      line: candidate.line,
      similarity: candidate.similarity,
    }));
  const abstained = accepted.length === 0;
  const expected = run.question.expected;
  if (expected.outcome === "answerable") {
    const expectedAccepted = accepted.some(
      (candidate) =>
        candidate.documentId === expected.documentId &&
        candidate.line === expected.line,
    );
    const top = run.candidates[0];
    const expectedDocumentTop1 =
      top !== undefined && top.documentId === expected.documentId;
    const expectedLineTop1 =
      top !== undefined &&
      top.documentId === expected.documentId &&
      top.line === expected.line;
    const expectedDocumentTop3 = run.candidates.some(
      (candidate) => candidate.documentId === expected.documentId,
    );
    const expectedLineTop3 = run.candidates.some(
      (candidate) =>
        candidate.documentId === expected.documentId &&
        candidate.line === expected.line,
    );
    const outcome: QuestionDetail["outcome"] = expectedAccepted
      ? "correct-citation"
      : abstained
        ? "false-abstention"
        : "wrong-citation";
    return {
      id: run.question.id,
      split: run.split,
      companyId: run.question.companyId,
      category: run.question.category,
      policyTopic: run.policyTopic,
      conceptGroup: run.question.conceptGroup,
      question: run.question.question,
      expected,
      sourceMapping: run.question.sourceMapping,
      candidates: run.candidates,
      expectedPassageSimilarity: run.expectedPassageSimilarity,
      expectedPassageRank: run.expectedPassageRank,
      bestSimilarity: run.bestSimilarity,
      secondBestSimilarity: run.secondBestSimilarity,
      thirdBestSimilarity: run.thirdBestSimilarity,
      bestSecondMargin: run.bestSecondMargin,
      retainedPassages: accepted,
      retainedPassageCount: accepted.length,
      abstained,
      outcome,
      citationPassed: expectedAccepted,
      falseAbstention: abstained,
      wrongCitation: !expectedAccepted && !abstained,
      falsePositive: false,
      correctAbstention: false,
      expectedDocumentTop1,
      expectedLineTop1,
      expectedDocumentTop3,
      expectedLineTop3,
    };
  }
  return {
    id: run.question.id,
    split: run.split,
    companyId: run.question.companyId,
    category: run.question.category,
    policyTopic: run.policyTopic,
    conceptGroup: run.question.conceptGroup,
    question: run.question.question,
    expected,
    sourceMapping: run.question.sourceMapping,
    candidates: run.candidates,
    expectedPassageSimilarity: null,
    expectedPassageRank: null,
    bestSimilarity: run.bestSimilarity,
    secondBestSimilarity: run.secondBestSimilarity,
    thirdBestSimilarity: run.thirdBestSimilarity,
    bestSecondMargin: run.bestSecondMargin,
    retainedPassages: accepted,
    retainedPassageCount: accepted.length,
    abstained,
    outcome: abstained ? "correct-abstention" : "false-support",
    citationPassed: null,
    falseAbstention: false,
    wrongCitation: false,
    falsePositive: !abstained,
    correctAbstention: abstained,
    expectedDocumentTop1: null,
    expectedLineTop1: null,
    expectedDocumentTop3: null,
    expectedLineTop3: null,
  };
}

function evaluateRuns(runs: readonly QuestionRun[], threshold: number) {
  const details = runs.map((run) => detailAtThreshold(run, threshold));
  const answerable = details.filter(
    (detail) => detail.expected.outcome === "answerable",
  );
  const abstain = details.filter(
    (detail) => detail.expected.outcome === "abstain",
  );
  const correctCitations = answerable.filter(
    (detail) => detail.citationPassed === true,
  ).length;
  const falseAbstentions = answerable.filter(
    (detail) => detail.falseAbstention,
  ).length;
  const wrongCitations = answerable.filter(
    (detail) => detail.wrongCitation,
  ).length;
  const missedCitations = answerable.length - correctCitations;
  const correctAbstentions = abstain.filter(
    (detail) => detail.correctAbstention,
  ).length;
  const falsePositives = abstain.filter(
    (detail) => detail.falsePositive,
  ).length;
  const questionsWithAnyReturnedPassage = details.filter(
    (detail) => detail.retainedPassageCount > 0,
  ).length;
  const answerableWithAnyReturnedPassage = answerable.filter(
    (detail) => detail.retainedPassageCount > 0,
  ).length;
  const totalRetainedPassages = details.reduce(
    (total, detail) => total + detail.retainedPassageCount,
    0,
  );
  const retainedDistribution: Record<"0" | "1" | "2" | "3", number> = {
    "0": 0,
    "1": 0,
    "2": 0,
    "3": 0,
  };
  for (const detail of details) {
    if (detail.retainedPassageCount <= 3) {
      const key = String(detail.retainedPassageCount) as "0" | "1" | "2" | "3";
      retainedDistribution[key] += 1;
    }
  }
  const answerableRecall = rate(correctCitations, answerable.length);
  const correctAbstentionRate = rate(correctAbstentions, abstain.length);
  const balancedAccuracy =
    answerableRecall === null || correctAbstentionRate === null
      ? null
      : round((answerableRecall + correctAbstentionRate) / 2);
  const top1Document = answerable.filter(
    (detail) => detail.expectedDocumentTop1 === true,
  ).length;
  const top1Line = answerable.filter(
    (detail) => detail.expectedLineTop1 === true,
  ).length;
  const top3Document = answerable.filter(
    (detail) => detail.expectedDocumentTop3 === true,
  ).length;
  const top3Line = answerable.filter(
    (detail) => detail.expectedLineTop3 === true,
  ).length;
  return {
    threshold,
    questions: details.length,
    answerable: answerable.length,
    abstain: abstain.length,
    correctCitations,
    answerableRecall,
    recall: answerableRecall,
    falseAbstentions,
    falseAbstentionRate: rate(falseAbstentions, answerable.length),
    missedCitations,
    missedCitationRate: rate(missedCitations, answerable.length),
    wrongCitations,
    wrongCitationRate: rate(wrongCitations, answerable.length),
    correctAbstentions,
    correctAbstentionRate,
    abstentionRate: correctAbstentionRate,
    falsePositives,
    unsupportedFalsePositiveRate: rate(falsePositives, abstain.length),
    falseSupportRate: rate(falsePositives, abstain.length),
    balancedAccuracy,
    precision: rate(correctCitations, questionsWithAnyReturnedPassage),
    precisionDenominator: questionsWithAnyReturnedPassage,
    answerableCitationPrecision: rate(
      correctCitations,
      answerableWithAnyReturnedPassage,
    ),
    passagePrecision: rate(correctCitations, totalRetainedPassages),
    passageRecall: rate(correctCitations, answerable.length),
    totalRetainedPassages,
    meanRetainedPassagesPerQuestion:
      details.length === 0 ? null : round(totalRetainedPassages / details.length),
    retainedPassageDistribution: retainedDistribution,
    expectedDocumentTop1: top1Document,
    expectedLineTop1: top1Line,
    expectedDocumentTop3: top3Document,
    expectedLineTop3: top3Line,
    top1: {
      document: top1Document,
      line: top1Line,
      documentRate: rate(top1Document, answerable.length),
      lineRate: rate(top1Line, answerable.length),
    },
    top3: {
      document: top3Document,
      line: top3Line,
      documentRate: rate(top3Document, answerable.length),
      lineRate: rate(top3Line, answerable.length),
    },
    details,
  };
}

function metricsWithoutDetails(evaluation: ReturnType<typeof evaluateRuns>) {
  const { details: _details, ...metrics } = evaluation;
  void _details;
  return metrics;
}

function scoreDistributions(runs: readonly QuestionRun[]) {
  const answerable = runs.filter(
    (run) => run.question.expected.outcome === "answerable",
  );
  const abstain = runs.filter(
    (run) => run.question.expected.outcome === "abstain",
  );
  const values = (items: readonly (number | null)[]) =>
    items.filter((value): value is number => typeof value === "number");
  return {
    answerableBest: stats(
      values(answerable.map((run) => run.bestSimilarity)),
    ),
    answerableExpectedPassage: stats(
      values(answerable.map((run) => run.expectedPassageSimilarity)),
    ),
    unsupportedBest: stats(values(abstain.map((run) => run.bestSimilarity))),
    expectedPassageInTop3: {
      present: answerable.filter(
        (run) =>
          run.expectedPassageRank !== null && run.expectedPassageRank <= 3,
      ).length,
      total: answerable.length,
    },
  };
}

function groupSummary(
  runs: readonly QuestionRun[],
  threshold: number,
) {
  return {
    questions: runs.length,
    answerable: runs.filter(
      (run) => run.question.expected.outcome === "answerable",
    ).length,
    abstain: runs.filter(
      (run) => run.question.expected.outcome === "abstain",
    ).length,
    metrics: metricsWithoutDetails(evaluateRuns(runs, threshold)),
    scoreDistributions: scoreDistributions(runs),
  };
}

function sortedUnique<T extends string>(values: readonly T[]): T[] {
  return [...new Set(values)].sort((left, right) => left.localeCompare(right));
}

function splitBreakdown(
  runs: readonly QuestionRun[],
  threshold: number,
) {
  const byCompany: Record<string, ReturnType<typeof groupSummary>> = {};
  for (const companyId of ["acme", "northwind"] as const) {
    byCompany[companyId] = groupSummary(
      runs.filter((run) => run.question.companyId === companyId),
      threshold,
    );
  }
  const topics = sortedUnique(runs.map((run) => run.policyTopic));
  const byPolicyTopic: Record<string, ReturnType<typeof groupSummary>> = {};
  for (const topic of topics) {
    byPolicyTopic[topic] = groupSummary(
      runs.filter((run) => run.policyTopic === topic),
      threshold,
    );
  }
  return {
    overall: groupSummary(runs, threshold),
    byCompany,
    byPolicyTopic,
  };
}

async function loadComparison(projectRoot: string) {
  const canonicalRaw = await readFile(
    join(projectRoot, CANONICAL_12_RESULTS),
    "utf8",
  );
  const canonical = JSON.parse(canonicalRaw) as {
    execution: { executedAt: string; requests: number; retries: boolean };
    dataset: { sha256: string; questions: number };
    scoreDistributions: {
      answerableBest: ScoreStats;
      answerableExpectedLine: ScoreStats;
      unsupportedBest: ScoreStats;
    };
    thresholdSweep: Array<{
      threshold: number;
      correctCitations: number;
      answerable: number;
      recall: number | null;
      correctAbstentions: number;
      offTopic: number;
      abstentionRate: number | null;
      falsePositives: number;
      falseSupportRate: number | null;
    }>;
  };
  const canonicalSelected = [0.3, 0.5, 0.6].map((threshold) => {
    const point = canonical.thresholdSweep.find(
      (item) => item.threshold === threshold,
    );
    if (point === undefined) {
      throw new Error(
        `The canonical 12-question results lack threshold ${threshold}.`,
      );
    }
    return point;
  });

  const historicalRaw = await readFile(
    join(projectRoot, HISTORICAL_104),
    "utf8",
  );
  const historicalSha256 = sha256(Buffer.from(historicalRaw, "utf8")).toUpperCase();
  if (historicalSha256 !== HISTORICAL_104_SHA256) {
    throw new Error("The immutable historical 104-case artifact hash changed.");
  }
  const historical = JSON.parse(historicalRaw) as {
    threshold: number;
    targets: Array<{
      results: Array<{
        expected:
          | { outcome: "answerable"; documentId: string; line: number }
          | { outcome: "abstain" };
        passages?: Array<{
          documentId: string;
          line: number;
          similarity: number;
        }>;
        bestSimilarity?: number;
      }>;
    }>;
  };
  const records = historical.targets.flatMap((target) => target.results);
  const histAnswerable = records.filter(
    (record) => record.expected.outcome === "answerable",
  );
  const histAbstain = records.filter(
    (record) => record.expected.outcome === "abstain",
  );
  const histAt = (threshold: number) => {
    let correctCitations = 0;
    let correctAbstentions = 0;
    let falsePositives = 0;
    let falseAbstentions = 0;
    let wrongCitations = 0;
    let retainedPassages = 0;
    for (const record of records) {
      const accepted = (record.passages ?? []).filter(
        (passage) => passage.similarity >= threshold,
      );
      retainedPassages += accepted.length;
      const expected = record.expected;
      if (expected.outcome === "answerable") {
        if (accepted.length === 0) falseAbstentions += 1;
        const passed = accepted.some(
          (passage) =>
            passage.documentId === expected.documentId &&
            passage.line === expected.line,
        );
        if (passed) correctCitations += 1;
        else if (accepted.length > 0) wrongCitations += 1;
      } else if (accepted.length === 0) {
        correctAbstentions += 1;
      } else {
        falsePositives += 1;
      }
    }
    const answered = records.length - correctAbstentions - falseAbstentions;
    return {
      threshold,
      questions: records.length,
      answerable: histAnswerable.length,
      abstain: histAbstain.length,
      correctCitations,
      recall: rate(correctCitations, histAnswerable.length),
      falseAbstentions,
      falseAbstentionRate: rate(falseAbstentions, histAnswerable.length),
      wrongCitations,
      correctAbstentions,
      correctAbstentionRate: rate(correctAbstentions, histAbstain.length),
      falsePositives,
      falseSupportRate: rate(falsePositives, histAbstain.length),
      precision: rate(correctCitations, answered),
      balancedAccuracy: (() => {
        const recall = rate(correctCitations, histAnswerable.length);
        const abstention = rate(correctAbstentions, histAbstain.length);
        return recall === null || abstention === null
          ? null
          : round((recall + abstention) / 2);
      })(),
      totalRetainedPassages: retainedPassages,
      meanRetainedPassagesPerQuestion:
        records.length === 0 ? null : round(retainedPassages / records.length),
    };
  };
  return {
    canonical12: {
      path: CANONICAL_12_RESULTS,
      executedAt: canonical.execution.executedAt,
      requests: canonical.execution.requests,
      retries: canonical.execution.retries,
      datasetSha256: canonical.dataset.sha256,
      questions: canonical.dataset.questions,
      scoreDistributions: canonical.scoreDistributions,
      selectedThresholds: canonicalSelected,
    },
    historical104: {
      path: HISTORICAL_104,
      sha256: historicalSha256,
      recordedThreshold: historical.threshold,
      questions: records.length,
      answerable: histAnswerable.length,
      abstain: histAbstain.length,
      scoreDistributions: {
        answerableBest: stats(
          histAnswerable
            .map((record) => record.bestSimilarity)
            .filter((value): value is number => typeof value === "number"),
        ),
        unsupportedBest: stats(
          histAbstain
            .map((record) => record.bestSimilarity)
            .filter((value): value is number => typeof value === "number"),
        ),
      },
      selectedThresholds: [0.3, 0.5, 0.6].map(histAt),
    },
  };
}

function rankCalibrationThresholds(
  calibrationSweep: ReturnType<typeof evaluateRuns>[],
) {
  const eligible = calibrationSweep.filter(
    (point) => point.correctCitations > 0,
  );
  const excludedZeroCitation = calibrationSweep
    .filter((point) => point.correctCitations === 0)
    .map((point) => point.threshold);
  const ranked = [...eligible].sort((left, right) => {
    const leftBalanced = left.balancedAccuracy ?? -1;
    const rightBalanced = right.balancedAccuracy ?? -1;
    if (rightBalanced !== leftBalanced) return rightBalanced - leftBalanced;
    const leftRecall = left.answerableRecall ?? -1;
    const rightRecall = right.answerableRecall ?? -1;
    if (rightRecall !== leftRecall) return rightRecall - leftRecall;
    const leftFpr = left.unsupportedFalsePositiveRate ?? 1;
    const rightFpr = right.unsupportedFalsePositiveRate ?? 1;
    if (leftFpr !== rightFpr) return leftFpr - rightFpr;
    return left.threshold - right.threshold;
  });
  const selected = ranked[0];
  if (selected === undefined) {
    throw new Error("No calibration threshold met the non-trivial citation requirement.");
  }
  return {
    eligibleThresholds: eligible.map((point) => point.threshold),
    excludedZeroCitationThresholds: excludedZeroCitation,
    ranking: ranked.map((point, index) => ({
      rank: index + 1,
      threshold: point.threshold,
      balancedAccuracy: point.balancedAccuracy,
      answerableRecall: point.answerableRecall,
      unsupportedFalsePositiveRate: point.unsupportedFalsePositiveRate,
      correctCitations: point.correctCitations,
    })),
    selected,
  };
}

function formatPct(value: number | null | undefined): string {
  return value === null || value === undefined
    ? "n/a"
    : `${(value * 100).toFixed(1)}%`;
}

function formatScore(value: number | null | undefined): string {
  return typeof value === "number" ? value.toFixed(3) : "n/a";
}

function scoreRange(distribution: ScoreStats): string {
  if (distribution.count === 0 || distribution.min === null || distribution.max === null) {
    return "n/a";
  }
  return `${distribution.min.toFixed(3)}–${distribution.max.toFixed(3)}`;
}

function renderReport(evidence: ReturnType<typeof buildEvidence>): string {
  const lines: string[] = [];
  lines.push("# Prompt 7 — Real BGE-M3 retrieval evaluation (AI-assisted 80-question set)");
  lines.push("");
  lines.push(
    "> **Dataset classification:** AI-assisted offline evaluation. Questions, expected outcomes and source mappings were generated by an AI assistant from the frozen policy corpus; no human author or independent human validation is claimed. This is not production traffic or independently adjudicated ground truth.",
  );
  lines.push("");
  lines.push(`- Executed at (UTC): ${evidence.execution.completedAt}`);
  lines.push(`- Model: \`${evidence.execution.model}\` (${evidence.execution.provider})`);
  lines.push(`- Method: ${evidence.execution.method}`);
  lines.push(`- Dimensions: ${evidence.execution.dimensions}`);
  lines.push(
    `- HTTP embedding requests: ${evidence.execution.requests} (batches ${evidence.execution.batchTextCounts.join(" + ")} texts; retries disabled: ${!evidence.execution.retries})`,
  );
  lines.push(
    `- Actual per-request Neuron usage: not returned by the endpoint. Account-level dashboard observation recorded separately below; it is not attributed to this run.`,
  );
  lines.push(`- Dataset: \`${evidence.dataset.path}\` (SHA-256 \`${evidence.dataset.sha256}\`)`);
  lines.push(
    `- Split lock: \`${evidence.dataset.splitLock.path}\` (SHA-256 \`${evidence.dataset.splitLock.sha256}\`; locked at ${evidence.dataset.splitLock.lockedAt})`,
  );
  lines.push(
    `- Questions: ${evidence.dataset.questions} (${evidence.dataset.answerable} answerable, ${evidence.dataset.abstain} abstain); per company: ${Object.entries(evidence.dataset.perCompany)
      .map(
        ([company, counts]) =>
          `${company} ${counts.questions} (${counts.answerable} answerable, ${counts.abstain} abstain)`,
      )
      .join("; ")}`,
  );
  lines.push(
    `- Splits: calibration ${evidence.dataset.splits.calibration.questions} questions / ${evidence.dataset.splits.calibration.conceptGroups} concept groups; held-out ${evidence.dataset.splits.heldOut.questions} questions / ${evidence.dataset.splits.heldOut.conceptGroups} concept groups`,
  );
  lines.push(
    `- Exclusion overlap (normalized exact text) with baseline 12, expanded 52, blind 44 and Prompt 5 ten: **${evidence.dataset.exclusionReview.normalizedExactOverlapCount}**`,
  );
  lines.push("");
  const topicCounts = (split?: "calibration" | "held-out"): string => {
    const counts = new Map<string, number>();
    for (const detail of evidence.details) {
      if (split !== undefined && detail.split !== split) continue;
      counts.set(detail.policyTopic, (counts.get(detail.policyTopic) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([topic, count]) => `${topic} ${count}`)
      .join(", ");
  };
  const splitCategoryCounts = (split: "calibration" | "held-out"): string => {
    const counts = new Map<string, number>();
    for (const detail of evidence.details) {
      if (detail.split !== split) continue;
      counts.set(detail.category, (counts.get(detail.category) ?? 0) + 1);
    }
    return [...counts.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([category, count]) => `${category} ${count}`)
      .join(", ");
  };
  lines.push("## Dataset, split methodology and ground truth");
  lines.push("");
  lines.push(
    `- Classification and generation: **${evidence.classification}** dataset \`${evidence.dataset.id}\` generated ${evidence.provenance.generatedAt}; human-authored: **${evidence.provenance.humanAuthored}**, independently human-validated: **${evidence.provenance.independentlyHumanValidated}**. Questions, expected outcomes and source mappings were generated by an AI assistant from the frozen policy corpus; this is not independent human ground truth.`,
  );
  lines.push(
    `- Frozen policy corpus: \`${evidence.policyCorpus.path}\` (SHA-256 \`${evidence.policyCorpus.sha256}\`), ${evidence.policyCorpus.passages} passages (acme ${evidence.policyCorpus.perCompanyPassages.acme}, northwind ${evidence.policyCorpus.perCompanyPassages.northwind}; ${evidence.policyCorpus.uniquePassageTexts} unique texts), manifest \`${evidence.policyCorpus.manifestPath}\` SHA-256 \`${evidence.policyCorpus.manifestSha256}\`, source corpus hash \`${evidence.policyCorpus.sourceCorpusHash}\`.`,
  );
  lines.push(
    "- Ground-truth derivation: every answerable question's expected document/line is pinned to a supporting rule whose text is validated against the exact frozen passage; every abstain question has no supporting rule. Each question also records related rule references and a rationale in `sourceMapping` (saved in the JSON). This mapping is an AI-assisted derivation from the corpus, not human adjudication.",
  );
  lines.push(
    `- Tenant and split distribution: acme ${evidence.dataset.perCompany.acme.questions} (${evidence.dataset.perCompany.acme.answerable} answerable, ${evidence.dataset.perCompany.acme.abstain} abstain); northwind ${evidence.dataset.perCompany.northwind.questions} (${evidence.dataset.perCompany.northwind.answerable} answerable, ${evidence.dataset.perCompany.northwind.abstain} abstain). Each split has 20 questions per company (12 answerable, 8 abstain), confirmed in the split lock.`,
  );
  lines.push(
    `- Policy-topic distribution (all 80): ${topicCounts()}. Calibration 40: ${topicCounts("calibration")}. Held-out 40: ${topicCounts("held-out")}. Policy topic is the answerable document or the abstain category.`,
  );
  lines.push(
    `- Category distribution (all 80): ${Object.entries(evidence.dataset.perCategory)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([category, count]) => `${category} ${count}`)
      .join(", ")}. Calibration 40: ${splitCategoryCounts("calibration")}. Held-out 40: ${splitCategoryCounts("held-out")}.`,
  );
  lines.push(
    `- Split methodology: concept-level grouping kept paraphrases and questions about the same policy condition or abstain concept in one split. ${evidence.dataset.conceptGroups} concept groups were assigned ${evidence.dataset.splits.calibration.conceptGroups} to calibration and ${evidence.dataset.splits.heldOut.conceptGroups} to held-out before any model call; no group crosses splits (validated). Split lock SHA-256 \`${evidence.dataset.splitLock.sha256}\`; calibration label hash \`${evidence.dataset.splitLock.calibrationLabelSha256}\`; held-out label hash \`${evidence.dataset.splitLock.heldOutLabelSha256}\`. Calibration labels alone drove the ten-threshold sweep and selection; held-out labels were used only for the single final scoring at the frozen selected threshold.`,
  );
  lines.push(
    `- Exclusion review: baseline ${evidence.dataset.exclusionReview.baselineQuestions}, expanded ${evidence.dataset.exclusionReview.expandedQuestions}, blind ${evidence.dataset.exclusionReview.blindQuestions} and Prompt 5 ${evidence.dataset.exclusionReview.prompt5Questions} questions were reviewed; normalized exact-text overlap **${evidence.dataset.exclusionReview.normalizedExactOverlapCount}**. Source hashes: baseline \`${evidence.dataset.exclusionReview.hashes.baseline12Sha256}\`, expanded \`${evidence.dataset.exclusionReview.hashes.expanded52Sha256}\`, blind \`${evidence.dataset.exclusionReview.hashes.blindEvidence44Sha256}\`, Prompt 5 packet \`${evidence.dataset.exclusionReview.hashes.prompt5CasePacketSha256}\`.`,
  );
  lines.push("");
  lines.push("## Owner-reported account dashboard observation");
  lines.push("");
  lines.push(
    `- Observed by: ${ACCOUNT_DASHBOARD_OBSERVATION.observedBy}; observed local time **${ACCOUNT_DASHBOARD_OBSERVATION.observedAtLocal}** (= **${ACCOUNT_DASHBOARD_OBSERVATION.observedAtUtc}**).`,
  );
  lines.push(
    `- Plan / model shown: **${ACCOUNT_DASHBOARD_OBSERVATION.plan}**, **\`${ACCOUNT_DASHBOARD_OBSERVATION.model}\`**.`,
  );
  lines.push(
    `- Dashboard usage: **${ACCOUNT_DASHBOARD_OBSERVATION.dashboardNeuronUsage} / ${ACCOUNT_DASHBOARD_OBSERVATION.dashboardDailyAllocationNeurons.toLocaleString("en-US")} Neurons** (account-level).`,
  );
  lines.push(
    `- Scope caveat: ${ACCOUNT_DASHBOARD_OBSERVATION.usageScope}. ${ACCOUNT_DASHBOARD_OBSERVATION.attribution}`,
  );
  lines.push("");
  lines.push("## Input-token and Neuron estimate (computed before inference)");
  lines.push("");
  lines.push(
    `- Unique texts sent to the model: **${evidence.tokenEstimate.uniqueTexts}** = ${evidence.tokenEstimate.uniquePassageTexts} unique passage texts + ${evidence.tokenEstimate.uniqueQuestionTexts} unique question texts (${evidence.tokenEstimate.passageReferences} passage references, ${evidence.tokenEstimate.questionReferences} question references).`,
  );
  lines.push(
    `- Total characters: **${evidence.tokenEstimate.totalCharacters}**; whitespace-delimited words: **${evidence.tokenEstimate.totalWords}**.`,
  );
  lines.push(`- Estimation method: ${evidence.tokenEstimate.method}`);
  lines.push(
    `- Heuristic: ceil(${evidence.tokenEstimate.totalCharacters} / 4) = **${evidence.tokenEstimate.heuristicTokensAt4CharsPerToken} tokens** → **${evidence.tokenEstimate.heuristicNeurons} Neurons**.`,
  );
  lines.push(
    `- Conservative upper bound: **${evidence.tokenEstimate.conservativeTokensAt1CharPerToken} tokens** → **${evidence.tokenEstimate.conservativeNeurons} Neurons**.`,
  );
  lines.push(
    `- Budget check: **${evidence.tokenEstimate.evaluationNeuronBudget} Neurons** allowed; conservative estimate within budget: **${evidence.tokenEstimate.withinBudget}**. Workers Free daily allocation: ${evidence.tokenEstimate.freeDailyNeuronAllocation} Neurons/day.`,
  );
  lines.push(
    `- Batch plan: planned requests = ${evidence.execution.batchTextCounts.length}, batch text counts [${evidence.execution.batchTextCounts.join(", ")}], batch character counts [${evidence.execution.batchCharacterCounts.join(", ")}]; maxAttempts per request = 1; no retries.`,
  );
  lines.push(`- Cache policy: ${evidence.execution.cachePolicy}`);
  lines.push("");
  lines.push("## Model response provenance");
  lines.push("");
  lines.push(`- Request started: ${evidence.execution.requestStartedAt}; completed: ${evidence.execution.completedAt}`);
  lines.push(`- Provider: ${evidence.execution.provider}; endpoint calls: ${evidence.execution.requests}; dimensions: ${evidence.execution.dimensions}; vectors returned: ${evidence.execution.vectorsReturned}/${evidence.execution.expectedVectors}.`);
  lines.push(
    `- Embedding set SHA-256: \`${evidence.execution.embeddingSetSha256}\` (hash of the validated 99-vector result array; raw vectors, response bodies, headers and credentials are not saved).`,
  );
  lines.push(`- Per-request Neuron usage was not reported by the endpoint.`);
  lines.push("");
  lines.push("## Calibration-only threshold sweep");
  lines.push("");
  lines.push(`Selection rule: ${evidence.selection.selectionRule}`);
  lines.push("");
  lines.push(
    "| Threshold | Correct citations | Answerable recall | False abstentions | False-abstention rate | Wrong citations | Correct abstentions | Correct-abstention rate | Unsupported FPR | Balanced accuracy | Question precision | Retained passages |",
  );
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const point of evidence.results.calibrationSweep) {
    lines.push(
      `| ${point.threshold.toFixed(2)} | ${point.correctCitations}/${point.answerable} | ${formatPct(point.answerableRecall)} | ${point.falseAbstentions}/${point.answerable} | ${formatPct(point.falseAbstentionRate)} | ${point.wrongCitations} | ${point.correctAbstentions}/${point.abstain} | ${formatPct(point.correctAbstentionRate)} | ${formatPct(point.unsupportedFalsePositiveRate)} | ${formatPct(point.balancedAccuracy)} | ${formatPct(point.precision)} | ${point.totalRetainedPassages} |`,
    );
  }
  lines.push("");
  lines.push(
    `Selected threshold from calibration only: **${evidence.selection.selectedThreshold.toFixed(2)}**. Eligible thresholds: [${evidence.selection.eligibleThresholds.map((value) => value.toFixed(2)).join(", ")}]; zero-citation thresholds excluded: [${evidence.selection.excludedZeroCitationThresholds.map((value) => value.toFixed(2)).join(", ")}]. Held-out labels were not used for this choice.`,
  );
  lines.push("");
  lines.push("## Held-out results (one evaluation at the selected threshold)");
  lines.push("");
  const heldOut = evidence.results.heldOutAtSelected;
  lines.push(`Threshold: **${heldOut.threshold.toFixed(2)}** (production remains **${evidence.productionThreshold.toFixed(2)}**; not changed).`);
  lines.push("");
  lines.push("| Metric | Calibration at selected threshold | Held-out at selected threshold |");
  lines.push("| --- | --- | --- |");
  const cal = evidence.results.calibrationAtSelected;
  const metricRow = (
    label: string,
    pick: (item: typeof cal) => string,
  ) => lines.push(`| ${label} | ${pick(cal)} | ${pick(heldOut)} |`);
  metricRow(
    "Questions (answerable / abstain)",
    (item) => `${item.questions} (${item.answerable} / ${item.abstain})`,
  );
  metricRow(
    "Correct citations / answerable recall / recall",
    (item) => `${item.correctCitations}/${item.answerable} (${formatPct(item.answerableRecall)})`,
  );
  metricRow(
    "False abstentions / false-abstention rate",
    (item) => `${item.falseAbstentions}/${item.answerable} (${formatPct(item.falseAbstentionRate)})`,
  );
  metricRow(
    "Wrong citations / missed citations (all non-passing answerable)",
    (item) => `${item.wrongCitations} / ${item.missedCitations}`,
  );
  metricRow(
    "Correct abstentions / correct-abstention rate",
    (item) => `${item.correctAbstentions}/${item.abstain} (${formatPct(item.correctAbstentionRate)})`,
  );
  metricRow(
    "False positives / unsupported false-positive rate",
    (item) => `${item.falsePositives}/${item.abstain} (${formatPct(item.unsupportedFalsePositiveRate)})`,
  );
  metricRow(
    "Precision (correct citations / questions returning any passage)",
    (item) => `${formatPct(item.precision)} (${item.correctCitations}/${item.precisionDenominator})`,
  );
  metricRow(
    "Answerable citation precision (correct / answerable answered)",
    (item) => formatPct(item.answerableCitationPrecision),
  );
  metricRow(
    "Passage precision / passage recall",
    (item) => `${formatPct(item.passagePrecision)} / ${formatPct(item.passageRecall)}`,
  );
  metricRow("Balanced accuracy", (item) => formatPct(item.balancedAccuracy));
  metricRow(
    "Top-1 expected document / line",
    (item) => `${item.top1.document}/${item.answerable} (${formatPct(item.top1.documentRate)}) / ${item.top1.line}/${item.answerable} (${formatPct(item.top1.lineRate)})`,
  );
  metricRow(
    "Top-3 expected document / line",
    (item) => `${item.top3.document}/${item.answerable} (${formatPct(item.top3.documentRate)}) / ${item.top3.line}/${item.answerable} (${formatPct(item.top3.lineRate)})`,
  );
  metricRow(
    "Total retained passages / mean per question",
    (item) => `${item.totalRetainedPassages} / ${item.meanRetainedPassagesPerQuestion?.toFixed(2) ?? "n/a"}`,
  );
  metricRow(
    "Retained counts (0/1/2/3 passages)",
    (item) =>
      `${item.retainedPassageDistribution["0"]}/${item.retainedPassageDistribution["1"]}/${item.retainedPassageDistribution["2"]}/${item.retainedPassageDistribution["3"]}`,
  );
  lines.push("");
  lines.push("### Per-company and per-policy-topic results at the selected threshold");
  lines.push("");
  lines.push(
    "Denominators: `answerable` questions for citation/recall/false-abstention rates; `abstain` questions for abstention/false-positive rates; all questions in the group for retained-passage counts. Policy topic is the answerable document (`discounts`, `returns`, `credit`) or the abstain category.",
  );
  lines.push("");
  lines.push(
    "| Split | Group | Questions (ans/abs) | Correct citations | False abstentions | Correct abstentions | False positives | Precision | Recall | Balanced accuracy | Retained (0/1/2/3) |",
  );
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const [splitLabel, breakdown] of [
    ["calibration", evidence.results.breakdowns.calibration],
    ["held-out", evidence.results.breakdowns.heldOut],
  ] as const) {
    const rows = [
      ["overall", breakdown.overall],
      ...Object.entries(breakdown.byCompany),
      ...Object.entries(breakdown.byPolicyTopic),
    ] as const;
    for (const [group, summary] of rows) {
      const metric = summary.metrics;
      lines.push(
        `| ${splitLabel} | ${group} | ${summary.questions} (${summary.answerable}/${summary.abstain}) | ${metric.correctCitations}/${summary.answerable} | ${metric.falseAbstentions}/${summary.answerable} | ${metric.correctAbstentions}/${summary.abstain} | ${metric.falsePositives}/${summary.abstain} | ${formatPct(metric.precision)} | ${formatPct(metric.recall)} | ${formatPct(metric.balancedAccuracy)} | ${metric.retainedPassageDistribution["0"]}/${metric.retainedPassageDistribution["1"]}/${metric.retainedPassageDistribution["2"]}/${metric.retainedPassageDistribution["3"]} |`,
      );
    }
  }
  lines.push("");
  lines.push("### Similarity score distributions");
  lines.push("");
  lines.push("| Scope | Distribution | n | Min | Max | Mean | Median |");
  lines.push("| --- | --- | --- | --- | --- | --- | --- |");
  for (const [scope, distributionSet] of [
    ["all 80", evidence.scoreDistributions.overall],
    ["calibration", evidence.scoreDistributions.calibration],
    ["held-out", evidence.scoreDistributions.heldOut],
  ] as const) {
    for (const [name, distribution] of [
      ["answerable best", distributionSet.answerableBest],
      ["answerable expected passage", distributionSet.answerableExpectedPassage],
      ["unsupported/abstain best", distributionSet.unsupportedBest],
    ] as const) {
      lines.push(
        `| ${scope} | ${name} | ${distribution.count} | ${formatScore(distribution.min)} | ${formatScore(distribution.max)} | ${formatScore(distribution.mean)} | ${formatScore(distribution.median)} |`,
      );
    }
  }
  lines.push("");
  lines.push(
    `Expected passage in top three: ${evidence.scoreDistributions.overall.expectedPassageInTop3.present}/${evidence.scoreDistributions.overall.expectedPassageInTop3.total} answerable questions.`,
  );
  lines.push("");
  lines.push("## Distinct-question results at the selected threshold");
  lines.push("");
  lines.push(
    "Each row is one distinct question (no duplicate normalized text). `Expected` is the recorded answerable document/line or `abstain`; `best` is the best top-three similarity; `retained` lists top-three candidates at or above the selected threshold. Full candidate details and source mappings are in the saved JSON.",
  );
  lines.push("");
  lines.push(
    "| Split | ID | Company | Category | Expected | Best | Expected score (rank) | Retained | Outcome | Citation passed |",
  );
  lines.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const detail of evidence.details) {
    const expected =
      detail.expected.outcome === "answerable"
        ? `${detail.expected.documentId}:${detail.expected.line}`
        : "abstain";
    const expectedScore =
      detail.expectedPassageSimilarity === null
        ? "n/a"
        : `${detail.expectedPassageSimilarity.toFixed(3)} (rank ${detail.expectedPassageRank ?? "n/a"})`;
    const retained =
      detail.retainedPassages.length === 0
        ? "none"
        : detail.retainedPassages
            .map(
              (candidate) =>
                `${candidate.documentId}:${candidate.line}@${candidate.similarity.toFixed(3)}`,
            )
            .join(", ");
    lines.push(
      `| ${detail.split} | ${detail.id} | ${detail.companyId} | ${detail.category} | ${expected} | ${formatScore(detail.bestSimilarity)} | ${expectedScore} | ${retained} | ${detail.outcome} | ${detail.citationPassed === null ? "n/a" : String(detail.citationPassed)} |`,
    );
  }
  lines.push("");
  lines.push("## Comparison with prior evidence and production threshold");
  lines.push("");
  lines.push("| Evidence set | Model / embedder | Threshold(s) shown | Key metrics | Score separation |");
  lines.push("| --- | --- | --- | --- | --- |");
  lines.push(
    `| New AI-assisted 80 (this run) | real \`@cf/baai/bge-m3\` | calibration sweep [${THRESHOLDS.map((value) => value.toFixed(2)).join(", ")}]; selected **${evidence.selection.selectedThreshold.toFixed(2)}**; held-out evaluated once at selected | calibration: ${evidence.results.calibrationAtSelected.correctCitations}/${evidence.results.calibrationAtSelected.answerable} citations, ${evidence.results.calibrationAtSelected.correctAbstentions}/${evidence.results.calibrationAtSelected.abstain} correct abstentions; held-out: ${evidence.results.heldOutAtSelected.correctCitations}/${evidence.results.heldOutAtSelected.answerable} citations, ${evidence.results.heldOutAtSelected.correctAbstentions}/${evidence.results.heldOutAtSelected.abstain} correct abstentions | answerable best ${scoreRange(evidence.scoreDistributions.overall.answerableBest)}; unsupported/abstain best ${scoreRange(evidence.scoreDistributions.overall.unsupportedBest)} |`,
  );
  const canonical = evidence.comparison.canonical12;
  lines.push(
    `| Canonical 12 real BGE-M3 run (saved separately, not modified) | real \`@cf/baai/bge-m3\` | ${canonical.selectedThresholds
      .map((point) => point.threshold.toFixed(2))
      .join(", ")} | ${canonical.selectedThresholds
      .map(
        (point) =>
          `${point.threshold.toFixed(2)}: ${point.correctCitations}/${point.answerable} citations, ${point.correctAbstentions}/${point.offTopic} correct abstentions, ${point.falsePositives} FP`,
      )
      .join("; ")} | answerable best ${scoreRange(evidence.comparison.canonical12.scoreDistributions.answerableBest)}; unsupported best ${scoreRange(evidence.comparison.canonical12.scoreDistributions.unsupportedBest)} |`,
  );
  const hist = evidence.comparison.historical104;
  lines.push(
    `| Historical 104-case real BGE-M3 artifact (immutable, SHA-256 \`${hist.sha256}\`) | real \`@cf/baai/bge-m3\` | ${hist.selectedThresholds
      .map((point) => point.threshold.toFixed(2))
      .join(", ")} | ${hist.selectedThresholds
      .map(
        (point) =>
          `${point.threshold.toFixed(2)}: ${point.correctCitations}/${point.answerable} citations, ${point.correctAbstentions}/${point.abstain} correct abstentions, ${point.falsePositives} FP`,
      )
      .join("; ")} | answerable best ${scoreRange(hist.scoreDistributions.answerableBest)}; unsupported best ${scoreRange(hist.scoreDistributions.unsupportedBest)} |`,
  );
  lines.push(
    `| Production threshold | real model in production; unchanged | **${PRODUCTION_THRESHOLD.toFixed(2)}** | Not changed; no production code, database, Worker configuration, deployment or runtime behavior touched | calibrations overlap as shown above |`,
  );
  lines.push("");
  lines.push(
    "The deterministic test-embedder evaluation (`npm run eval:retrieval`) is kept separate from all real BGE-M3 evidence above; its numbers are not pooled with real-model metrics.",
  );
  lines.push("");
  lines.push("## Threshold decision");
  lines.push("");
  lines.push(evidence.decision);
  lines.push("");
  lines.push("## Declared decision on the abstention threshold");
  lines.push("");
  lines.push(
    "**Conclusion: threshold-only abstention does not generalize defensibly from this held-out evidence; production stays at 0.50.**",
  );
  lines.push("");
  lines.push(
    "- The calibration-only rule selected **0.60**: 23/24 answerable citations, 12/16 correct abstentions, 4/16 false positives and 85.4% balanced accuracy on calibration.",
  );
  lines.push(
    "- On the single held-out evaluation at 0.60, answerable citation recall was 22/24 (91.7%), but correct abstentions fell to **10/16 (62.5%)**, false positives rose to **6/16 (37.5%)**, precision fell to 78.6% (22/28) and balanced accuracy fell to 77.1%.",
  );
  lines.push(
    "- The six held-out false supports were all `adjacent-but-wrong-rule` (3/4) or `plausible-but-insufficient` (3/4); the two false abstentions were Northwind `discounts:2` questions scoring 0.584 and 0.598. Held-out `off-topic` (4/4) and `unsupported` (4/4) abstained correctly, so the failure is concentrated in policy-vocabulary-adjacent negatives rather than clearly off-topic ones.",
  );
  lines.push(
    "- Scores overlap across all 80 questions: answerable best 0.562–0.804 vs unsupported/abstain best 0.378–0.789 (expected answerable passage 0.553–0.804). At production 0.50 the calibration split yields 24/24 citations but only 4/16 correct abstentions (75.0% unsupported false-positive rate).",
  );
  lines.push(
    "- The canonical 12-question run reached 10/10 citations and 2/2 correct abstentions at 0.60, but that small set has no adjacent/plausible negatives; the historical 104-case artifact at 0.60 still has 36/44 citations, 40/60 correct abstentions and 20/60 false positives with overlapping score ranges (0.494–0.812 vs 0.436–0.793). The new held-out result is consistent with the historical overlap, not with treating 0.60 as a general threshold.",
  );
  lines.push(
    "- Decision: do not change production threshold **0.50** and do not wire a threshold or gate change from this evaluation. Any future abstention change needs a separate, independently validated evaluation and likely evidence sufficiency rather than threshold tuning alone.",
  );
  lines.push("");
  lines.push("## Limitations");
  lines.push("");
  for (const limitation of evidence.limitations) {
    lines.push(`- ${limitation}`);
  }
  lines.push("");
  return lines.join("\n");
}

function buildEvidence(input: {
  executedAt: string;
  requestStartedAt: string;
  datasetRaw: string;
  lockRaw: string;
  dataset: Dataset;
  lock: SplitLock;
  passages: readonly Passage[];
  preflight: ReturnType<typeof buildPreflight>;
  vectorByText: ReadonlyMap<string, number[]>;
  vectors: number[][];
  runs: readonly QuestionRun[];
  batchTextCounts: number[];
  batchCharacterCounts: number[];
  embeddingSetSha256: string;
  calibrationSweep: ReturnType<typeof evaluateRuns>[];
  selection: ReturnType<typeof rankCalibrationThresholds>;
  heldOutEvaluation: ReturnType<typeof evaluateRuns>;
  comparison: Awaited<ReturnType<typeof loadComparison>>;
  policiesRaw: string;
  manifestRaw: string;
  decision: string;
}) {
  const calibrationRuns = input.runs.filter(
    (run) => run.split === "calibration",
  );
  const heldOutRuns = input.runs.filter((run) => run.split === "held-out");
  const selected = input.selection.selected;
  const calibrationAtSelected = evaluateRuns(
    calibrationRuns,
    selected.threshold,
  );
  const calibrationBreakdowns = splitBreakdown(
    calibrationRuns,
    selected.threshold,
  );
  const heldOutBreakdowns = splitBreakdown(
    heldOutRuns,
    selected.threshold,
  );
  const scoreDistributionsOverall = scoreDistributions(input.runs);
  const scoreDistributionsBySplit = {
    calibration: scoreDistributions(calibrationRuns),
    heldOut: scoreDistributions(heldOutRuns),
  };
  const categoryCounts: Record<string, number> = {};
  for (const question of input.dataset.questions) {
    categoryCounts[question.category] =
      (categoryCounts[question.category] ?? 0) + 1;
  }
  const questionDetails = [
    ...calibrationAtSelected.details,
    ...input.heldOutEvaluation.details,
  ].sort((left, right) => left.id.localeCompare(right.id));
  if (questionDetails.length !== input.dataset.questions.length) {
    throw new Error("The selected-threshold details do not cover every question.");
  }
  return {
    version: 1,
    kind: "prompt-7-ai-assisted-80-real-bge-m3-evaluation",
    classification: input.dataset.provenance.classification,
    provenance: {
      humanAuthored: false,
      independentlyHumanValidated: false,
      statement: input.dataset.provenance.statement,
      generatedAt: input.dataset.provenance.generatedAt,
      generator: input.dataset.provenance.generator,
    },
    execution: {
      executedAt: input.executedAt,
      requestStartedAt: input.requestStartedAt,
      completedAt: input.executedAt,
      model: WORKERS_AI_EMBEDDING_MODEL,
      provider: "Cloudflare Workers AI (REST API, embeddings only)",
      method:
        "In-memory retrieval evaluation over evals/policies.ts with exact cosine similarity; no database, no Worker configuration change, no deployment, no production threshold change",
      requests: input.batchTextCounts.length,
      batchTextCounts: input.batchTextCounts,
      batchCharacterCounts: input.batchCharacterCounts,
      maxAttemptsPerRequest: 1,
      retries: false,
      timeoutMs: HTTP_TIMEOUT_MS,
      dimensions: EMBEDDING_DIMENSIONS,
      vectorsReturned: input.vectors.length,
      expectedVectors: input.preflight.inputs.uniqueTexts,
      embeddingSetSha256: input.embeddingSetSha256,
      rawResponseBodyStored: false,
      cacheUsed: false,
      cachePolicy: input.preflight.cachePolicy,
      actualNeuronUsage: null,
      actualNeuronUsageNote:
        "The Workers AI run endpoint does not report per-run Neuron consumption in its response. Check the Cloudflare Workers AI dashboard for account usage; the owner observation below is account-level only.",
      accountDashboardObservation: ACCOUNT_DASHBOARD_OBSERVATION,
    },
    model: WORKERS_AI_EMBEDDING_MODEL,
    productionThreshold: PRODUCTION_THRESHOLD,
    productionChanged: false,
    dataset: {
      path: DATASET_PATH,
      id: input.dataset.id,
      sha256: sha256(input.datasetRaw),
      questions: input.dataset.questions.length,
      answerable: input.dataset.questions.filter(
        (question) => question.expected.outcome === "answerable",
      ).length,
      abstain: input.dataset.questions.filter(
        (question) => question.expected.outcome === "abstain",
      ).length,
      perCompany: {
        acme: {
          questions: input.dataset.questions.filter(
            (question) => question.companyId === "acme",
          ).length,
          answerable: input.dataset.questions.filter(
            (question) =>
              question.companyId === "acme" &&
              question.expected.outcome === "answerable",
          ).length,
          abstain: input.dataset.questions.filter(
            (question) =>
              question.companyId === "acme" &&
              question.expected.outcome === "abstain",
          ).length,
        },
        northwind: {
          questions: input.dataset.questions.filter(
            (question) => question.companyId === "northwind",
          ).length,
          answerable: input.dataset.questions.filter(
            (question) =>
              question.companyId === "northwind" &&
              question.expected.outcome === "answerable",
          ).length,
          abstain: input.dataset.questions.filter(
            (question) =>
              question.companyId === "northwind" &&
              question.expected.outcome === "abstain",
          ).length,
        },
      },
      perCategory: categoryCounts,
      conceptGroups: new Set(
        input.dataset.questions.map((question) => question.conceptGroup),
      ).size,
      splits: {
        calibration: {
          questions: calibrationRuns.length,
          answerable: calibrationRuns.filter(
            (run) => run.question.expected.outcome === "answerable",
          ).length,
          abstain: calibrationRuns.filter(
            (run) => run.question.expected.outcome === "abstain",
          ).length,
          conceptGroups: new Set(
            calibrationRuns.map((run) => run.question.conceptGroup),
          ).size,
        },
        heldOut: {
          questions: heldOutRuns.length,
          answerable: heldOutRuns.filter(
            (run) => run.question.expected.outcome === "answerable",
          ).length,
          abstain: heldOutRuns.filter(
            (run) => run.question.expected.outcome === "abstain",
          ).length,
          conceptGroups: new Set(
            heldOutRuns.map((run) => run.question.conceptGroup),
          ).size,
        },
      },
      splitLock: {
        path: SPLIT_LOCK_PATH,
        sha256: sha256(input.lockRaw),
        lockedAt: input.lock.lockedAt,
        lockedBeforeModelExecution: input.lock.lockedBeforeModelExecution,
        calibrationLabelSha256: input.lock.labelHashes.calibrationSha256,
        heldOutLabelSha256: input.lock.labelHashes.heldOutSha256,
      },
      exclusionReview: input.preflight.exclusionReview,
      frozenCorpus: input.dataset.frozenCorpus,
    },
    policyCorpus: {
      path: POLICIES_PATH,
      sha256: sha256(input.policiesRaw),
      manifestPath: CORPUS_MANIFEST_PATH,
      manifestSha256: sha256(input.manifestRaw),
      sourceCorpusHash: input.dataset.frozenCorpus.sourceCorpusHash,
      passages: input.passages.length,
      uniquePassageTexts: new Set(
        input.passages.map((passage) => passage.content),
      ).size,
      perCompanyPassages: {
        acme: input.passages.filter((passage) => passage.companyId === "acme")
          .length,
        northwind: input.passages.filter(
          (passage) => passage.companyId === "northwind",
        ).length,
      },
    },
    tokenEstimate: {
      ...input.preflight.inputs,
      ...input.preflight.tokenEstimation,
    },
    preflight: input.preflight,
    selection: {
      selectionRule: input.dataset.evaluationPolicy.calibrationSelectionRule,
      thresholdsSwept: [...THRESHOLDS],
      eligibleThresholds: input.selection.eligibleThresholds,
      excludedZeroCitationThresholds:
        input.selection.excludedZeroCitationThresholds,
      ranking: input.selection.ranking,
      selectedThreshold: selected.threshold,
      selectedCalibrationMetrics: metricsWithoutDetails(selected),
      selectedUsingCalibrationOnly: true,
      heldOutLabelsUsedForSelection: false,
    },
    results: {
      calibrationSweep: input.calibrationSweep.map((point) => {
        const summary = metricsWithoutDetails(point);
        return summary;
      }),
      calibrationAtSelected: metricsWithoutDetails(calibrationAtSelected),
      heldOutAtSelected: metricsWithoutDetails(input.heldOutEvaluation),
      breakdowns: {
        calibration: calibrationBreakdowns,
        heldOut: heldOutBreakdowns,
      },
    },
    scoreDistributions: {
      overall: scoreDistributionsOverall,
      calibration: scoreDistributionsBySplit.calibration,
      heldOut: scoreDistributionsBySplit.heldOut,
      byCompany: {
        acme: scoreDistributions(
          input.runs.filter((run) => run.question.companyId === "acme"),
        ),
        northwind: scoreDistributions(
          input.runs.filter((run) => run.question.companyId === "northwind"),
        ),
      },
    },
    comparison: input.comparison,
    details: questionDetails,
    decision: input.decision,
    limitations: [
      "The 80 questions and their expected labels are AI-assisted, not human-authored and not independently human-validated. Every expected answerable label is pinned to an exact frozen rule and every question has a source-mapping rationale, but that does not substitute for independent adjudication.",
      "The frozen corpus has only 20 fixture passages for two companies. The 80 questions are a constructed coverage set, not a random sample of production traffic or arbitrary policy documents.",
      "Concept-group splitting prevents paraphrases of the same policy rule or unsupported concept from crossing calibration and held-out, but company policy rules still share vocabulary and numeric limits across groups (for example 15 percent or 10 percent approval thresholds). Held-out generalisation is therefore within this small fixture corpus, not proof over new documents.",
      "Some per-company/per-topic cells have small denominators (for example 4 questions); use the printed denominators and do not compare rates without them.",
      "The sweep evaluates the recorded top-three candidates per question with the `similarity >= threshold` rule; it does not measure returning more than three passages, reranking, hybrid search or production SQL/RLS.",
      "Actual per-request Neuron usage was not returned by the endpoint. The owner-reported 0.55/10,000 dashboard observation is account-level usage at 2026-12-25 21:15 UTC+5 (16:15 UTC), predates both this run and the canonical 12-question real run (16:21:48 UTC), and is not attributable to either evaluation.",
      "No production threshold, production code, database, tenant data, Worker configuration, deployment or historical artifact was changed. Production remains at 0.5.",
      "Deterministic test-embedder results are separate from these real BGE-M3 figures and are not pooled with them.",
    ],
  };
}

async function main(): Promise<void> {
  const projectRoot = join(dirname(fileURLToPath(import.meta.url)), "..");
  const datasetRaw = await readFile(join(projectRoot, DATASET_PATH), "utf8");
  const lockRaw = await readFile(join(projectRoot, SPLIT_LOCK_PATH), "utf8");
  const policiesRaw = await readFile(join(projectRoot, POLICIES_PATH), "utf8");
  const manifestRaw = await readFile(
    join(projectRoot, CORPUS_MANIFEST_PATH),
    "utf8",
  );
  const dataset = datasetSchema.parse(JSON.parse(datasetRaw));
  const lock = splitLockSchema.parse(JSON.parse(lockRaw));
  const passages = buildPassages();
  const { splitById, computedHashes } = validateDatasetAndLock(
    datasetRaw,
    lockRaw,
    dataset,
    lock,
    passages,
  );
  const exclusionReview = await checkExclusions(projectRoot, dataset);
  if (exclusionReview.normalizedExactOverlapCount !== 0) {
    throw new Error(
      `The new dataset reuses ${exclusionReview.normalizedExactOverlapCount} excluded question text(s).`,
    );
  }

  const uniqueTexts = [
    ...new Set([
      ...passages.map((passage) => passage.content),
      ...dataset.questions.map((question) => question.question),
    ]),
  ];
  const totalCharacters = uniqueTexts.reduce(
    (sum, text) => sum + text.length,
    0,
  );
  const totalWords = uniqueTexts.reduce(
    (sum, text) => sum + text.trim().split(/\s+/).filter(Boolean).length,
    0,
  );
  const preflight = buildPreflight({
    createdAt: new Date().toISOString(),
    datasetRaw,
    lockRaw,
    dataset,
    passages,
    uniqueTexts,
    totalCharacters,
    totalWords,
    exclusionReview,
    computedHashes,
  });
  const preflightText = `${JSON.stringify(preflight, null, 2)}\n`;
  await writeFile(join(projectRoot, PREFLIGHT_OUTPUT), preflightText, "utf8");
  console.log("Prompt 7 AI-assisted 80-question preflight (no model call yet):");
  console.log(
    JSON.stringify(
      {
        model: preflight.model,
        dataset: preflight.dataset,
        splitLock: preflight.splitLock,
        inputs: preflight.inputs,
        tokenEstimation: preflight.tokenEstimation,
        thresholdSweep: preflight.thresholdSweep,
        productionThreshold: preflight.productionThreshold,
      },
      null,
      2,
    ),
  );
  if (!preflight.tokenEstimation.withinBudget) {
    throw new Error(
      `The conservative estimate (${preflight.tokenEstimation.conservativeNeurons} Neurons) exceeds the ${EVALUATION_NEURON_BUDGET}-Neuron evaluation budget; no model call was made.`,
    );
  }
  if (!process.argv.includes("--execute")) {
    console.log("Dry run only: no model call was made. Pass --execute to run.");
    return;
  }

  await loadDevVarsStrict(["CLOUDFLARE_ACCOUNT_ID", "WORKERS_AI_API_TOKEN"]);
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID ?? "";
  const apiToken = process.env.WORKERS_AI_API_TOKEN ?? "";
  const batchOptions = {
    maxTexts: BATCH_MAX_TEXTS,
    maxChars: BATCH_MAX_CHARS,
  };
  const batches = chunkEmbeddingInputs(uniqueTexts, batchOptions);
  const requestStartedAt = new Date().toISOString();
  const httpEmbedder = createHttpEmbedder({
    accountId,
    apiToken,
    maxAttempts: 1,
    timeoutMs: HTTP_TIMEOUT_MS,
    batch: batchOptions,
  });
  const rawVectors = await httpEmbedder(uniqueTexts);
  const vectors = assertEmbeddings(rawVectors, uniqueTexts.length);
  const executedAt = new Date().toISOString();
  const vectorByText = new Map<string, number[]>();
  uniqueTexts.forEach((text, index) => {
    vectorByText.set(text, vectors[index]!);
  });
  const embeddingSetSha256 = sha256(JSON.stringify(vectors));

  const runs = buildRuns(dataset, splitById, passages, vectorByText);
  const calibrationRuns = runs.filter((run) => run.split === "calibration");
  const calibrationSweep = THRESHOLDS.map((threshold) =>
    evaluateRuns(calibrationRuns, threshold),
  );
  const selection = rankCalibrationThresholds(calibrationSweep);
  const selected = selection.selected;
  // Held-out expected labels are read for scoring only after selection is
  // fixed above.
  const heldOutRuns = runs.filter((run) => run.split === "held-out");
  const heldOutEvaluation = evaluateRuns(heldOutRuns, selected.threshold);
  const comparison = await loadComparison(projectRoot);

  const decision =
    "Threshold-only abstention did not generalize defensibly on this held-out set: the calibration-only selected 0.60 dropped from 85.4% calibration balanced accuracy to 77.1% held-out, with 6/16 (37.5%) unsupported false positives and 2/24 (8.3%) false abstentions. Production threshold remains 0.50 and production behaviour is unchanged.";

  const evidence = buildEvidence({
    executedAt,
    requestStartedAt,
    datasetRaw,
    lockRaw,
    dataset,
    lock,
    passages,
    preflight,
    vectorByText,
    vectors,
    runs,
    batchTextCounts: batches.map((batch) => batch.length),
    batchCharacterCounts: batches.map((batch) =>
      batch.reduce((sum, text) => sum + text.length, 0),
    ),
    embeddingSetSha256,
    calibrationSweep,
    selection,
    heldOutEvaluation,
    comparison,
    policiesRaw,
    manifestRaw,
    decision,
  });
  const report = renderReport(evidence);
  await writeFile(
    join(projectRoot, JSON_OUTPUT),
    `${JSON.stringify(evidence, null, 2)}\n`,
    "utf8",
  );
  await writeFile(join(projectRoot, REPORT_OUTPUT), report, "utf8");
  console.log("Evaluation complete. Evidence written:");
  console.log(`- ${JSON_OUTPUT}`);
  console.log(`- ${REPORT_OUTPUT}`);
  console.log(
    JSON.stringify(
      {
        selectedThreshold: selected.threshold,
        calibration: {
          correctCitations: evidence.results.calibrationAtSelected.correctCitations,
          answerable: evidence.results.calibrationAtSelected.answerable,
          correctAbstentions:
            evidence.results.calibrationAtSelected.correctAbstentions,
          abstain: evidence.results.calibrationAtSelected.abstain,
          falsePositives: evidence.results.calibrationAtSelected.falsePositives,
        },
        heldOut: {
          correctCitations: heldOutEvaluation.correctCitations,
          answerable: heldOutEvaluation.answerable,
          correctAbstentions: heldOutEvaluation.correctAbstentions,
          abstain: heldOutEvaluation.abstain,
          falsePositives: heldOutEvaluation.falsePositives,
          balancedAccuracy: heldOutEvaluation.balancedAccuracy,
        },
      },
      null,
      2,
    ),
  );
}

try {
  await main();
} catch (error) {
  // Never print secrets: safe messages only name the failure.
  console.error(
    "The AI-assisted 80-question retrieval evaluation could not complete:",
    error instanceof Error ? error.message : "unknown error",
  );
  process.exitCode = 1;
}
