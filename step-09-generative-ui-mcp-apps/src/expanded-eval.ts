/**
 * The expanded retrieval evaluation: schema, validation, grouped split and
 * diagnostics.
 *
 * It is separate from the original 12-question baseline, which keeps its own
 * file, threshold and runner. The split is deterministic and groups questions
 * by the policy or topic they share, so a paraphrase and its sibling never sit
 * on opposite sides of a calibration/held-out boundary.
 */

import { z } from "zod";
import { cosineSimilarity, type Embedder } from "./embeddings.ts";
import {
  rankTopCandidates,
  scoreDiagnostics,
  type RetrievalCandidate,
} from "./retrieval-eval.ts";
import { selectPassages } from "./retrieval.ts";

export const EXPANDED_COMPANIES = ["acme", "northwind"] as const;
export type ExpandedCompanyId = (typeof EXPANDED_COMPANIES)[number];

export const EXPANDED_CATEGORIES = [
  "paraphrase",
  "off-topic",
  "similar-but-unsupported",
] as const;
export type ExpandedCategory = (typeof EXPANDED_CATEGORIES)[number];

export const EXPANDED_SPLITS = ["calibration", "held-out"] as const;
export type ExpandedSplit = (typeof EXPANDED_SPLITS)[number];

export const expandedExpectedSchema = z.discriminatedUnion("outcome", [
  z
    .object({
      outcome: z.literal("answerable"),
      documentId: z.string().min(1),
      line: z.number().int().positive(),
    })
    .strict(),
  z.object({ outcome: z.literal("abstain") }).strict(),
]);

export const expandedQuestionSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{2,100}$/),
    companyId: z.enum(EXPANDED_COMPANIES),
    question: z.string().min(5).max(500),
    expected: expandedExpectedSchema,
    category: z.enum(EXPANDED_CATEGORIES),
    topicGroup: z.string().min(3).max(120),
    rationale: z.string().min(5).max(500),
  })
  .strict();

export const expandedQuestionFileSchema = z
  .object({
    version: z.literal(1),
    description: z.string().optional(),
    questions: z.array(expandedQuestionSchema).min(50),
  })
  .strict();

export type ExpandedQuestion = z.infer<typeof expandedQuestionSchema>;
export type ExpandedQuestionFile = z.infer<typeof expandedQuestionFileSchema>;
export type ExpandedExpected = ExpandedQuestion["expected"];

/** The policy shape this module needs; `EVAL_POLICIES` fits it. */
export type PolicyCorpus = Record<
  ExpandedCompanyId,
  { documents: Array<{ documentId: string; rules: string[] }> }
>;

/** A refusal that names the broken rule, never a secret. */
export class ExpandedEvalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExpandedEvalError";
  }
}

function normalizedQuestion(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * Checks the dataset against the policy fixtures and the README's minimums.
 *
 * The schema proves the shape; this proves the labels point at real rules and
 * that each company has enough of every category.
 */
export function validateExpandedQuestionFile(
  file: ExpandedQuestionFile,
  policies: PolicyCorpus,
): void {
  const ids = new Set<string>();
  const texts = new Set<string>();

  for (const question of file.questions) {
    if (ids.has(question.id)) {
      throw new ExpandedEvalError(`Duplicate question ID "${question.id}".`);
    }
    ids.add(question.id);

    const normalized = normalizedQuestion(question.question);
    if (texts.has(normalized)) {
      throw new ExpandedEvalError(
        `Duplicate question text at "${question.id}".`,
      );
    }
    texts.add(normalized);

    const answerable = question.expected.outcome === "answerable";
    if (answerable !== (question.category === "paraphrase")) {
      throw new ExpandedEvalError(
        `"${question.id}": a paraphrase must be answerable, and an abstain category must expect abstention.`,
      );
    }

    const expected = question.expected;
    if (expected.outcome === "answerable") {
      const document = policies[question.companyId].documents.find(
        (item) => item.documentId === expected.documentId,
      );
      if (document === undefined) {
        throw new ExpandedEvalError(
          `"${question.id}" cites unknown document "${expected.documentId}".`,
        );
      }
      if (expected.line < 1 || expected.line > document.rules.length) {
        throw new ExpandedEvalError(
          `"${question.id}" cites line ${expected.line}, outside "${document.documentId}" (${document.rules.length} rules).`,
        );
      }
    }
  }

  for (const companyId of EXPANDED_COMPANIES) {
    const own = file.questions.filter((item) => item.companyId === companyId);
    const answerable = own.filter(
      (item) => item.expected.outcome === "answerable",
    ).length;
    const offTopic = own.filter((item) => item.category === "off-topic").length;
    const similar = own.filter(
      (item) => item.category === "similar-but-unsupported",
    ).length;

    if (answerable < 10) {
      throw new ExpandedEvalError(
        `Company "${companyId}" has ${answerable} answerable questions; at least 10 are required.`,
      );
    }
    if (offTopic < 10) {
      throw new ExpandedEvalError(
        `Company "${companyId}" has ${offTopic} off-topic questions; at least 10 are required.`,
      );
    }
    if (similar < 5) {
      throw new ExpandedEvalError(
        `Company "${companyId}" has ${similar} similar-but-unsupported questions; at least 5 are required.`,
      );
    }
  }
}

/**
 * Assigns each question to calibration or held-out.
 *
 * Questions are grouped by `topicGroup` first. Then, within each company and
 * category, sorted groups alternate between the two subsets. That keeps every
 * related paraphrase together and still balances companies, categories and
 * answerable/abstain outcomes.
 */
export function splitExpandedQuestions(
  questions: readonly ExpandedQuestion[],
): Map<string, ExpandedSplit> {
  const groups = new Map<string, ExpandedQuestion[]>();

  for (const question of questions) {
    const group = groups.get(question.topicGroup) ?? [];
    group.push(question);
    groups.set(question.topicGroup, group);
  }

  for (const [key, group] of groups) {
    const first = group[0]!;
    if (
      group.some(
        (item) =>
          item.companyId !== first.companyId ||
          item.category !== first.category,
      )
    ) {
      throw new ExpandedEvalError(
        `Topic group "${key}" mixes companies or categories.`,
      );
    }
  }

  const split = new Map<string, ExpandedSplit>();

  for (const companyId of EXPANDED_COMPANIES) {
    for (const category of EXPANDED_CATEGORIES) {
      const keys = [...groups.entries()]
        .filter(
          ([, group]) =>
            group[0]!.companyId === companyId &&
            group[0]!.category === category,
        )
        .map(([key]) => key)
        .sort();

      keys.forEach((key, index) => {
        const assignment: ExpandedSplit =
          index % 2 === 0 ? "calibration" : "held-out";
        for (const question of groups.get(key) ?? []) {
          split.set(question.id, assignment);
        }
      });
    }
  }

  return split;
}

/** Refuses a split that leaks a topic group or loses a company/outcome. */
export function validateExpandedSplit(
  questions: readonly ExpandedQuestion[],
  split: ReadonlyMap<string, ExpandedSplit>,
): void {
  const byGroup = new Map<string, Set<ExpandedSplit>>();

  for (const question of questions) {
    const assignment = split.get(question.id);
    if (assignment === undefined) {
      throw new ExpandedEvalError(`Question "${question.id}" has no split.`);
    }

    const seen = byGroup.get(question.topicGroup) ?? new Set();
    seen.add(assignment);
    byGroup.set(question.topicGroup, seen);
  }

  for (const [key, seen] of byGroup) {
    if (seen.size !== 1) {
      throw new ExpandedEvalError(
        `Topic group "${key}" appears in both subsets.`,
      );
    }
  }

  for (const subset of EXPANDED_SPLITS) {
    const own = questions.filter(
      (question) => split.get(question.id) === subset,
    );

    for (const companyId of EXPANDED_COMPANIES) {
      if (!own.some((question) => question.companyId === companyId)) {
        throw new ExpandedEvalError(
          `Subset "${subset}" has no question for "${companyId}".`,
        );
      }
    }

    for (const outcome of ["answerable", "abstain"] as const) {
      if (
        !own.some((question) => question.expected.outcome === outcome)
      ) {
        throw new ExpandedEvalError(
          `Subset "${subset}" has no "${outcome}" question.`,
        );
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Running the expanded set in memory
// ---------------------------------------------------------------------------

export type ExpandedEvalDetail = {
  id: string;
  companyId: ExpandedCompanyId;
  category: ExpandedCategory;
  split: ExpandedSplit;
  question: string;
  expected: ExpandedExpected;
  outcome: "found" | "missed" | "abstained" | "false-positive";
  candidates: RetrievalCandidate[];
  bestSimilarity: number | null;
  secondBestSimilarity: number | null;
  thirdBestSimilarity: number | null;
  bestSecondMargin: number | null;
  actualTop: { documentId: string; line: number; similarity: number } | null;
  falsePositive: boolean;
  falseNegative: boolean;
};

export type RateMetric = { passed: number; total: number; rate: number };

export type ExpandedGroupMetrics = {
  answerable: RateMetric;
  abstention: RateMetric;
  falsePositiveRate: number;
  falseNegativeRate: number;
};

export type ExpandedEvalReport = {
  details: ExpandedEvalDetail[];
  bySplit: Record<
    ExpandedSplit,
    {
      overall: ExpandedGroupMetrics;
      byCompany: Record<ExpandedCompanyId, ExpandedGroupMetrics>;
      byCategory: Record<ExpandedCategory, RateMetric>;
    }
  >;
};

function rate(passed: number, total: number): RateMetric {
  return { passed, total, rate: total === 0 ? 0 : passed / total };
}

function groupMetrics(details: readonly ExpandedEvalDetail[]): ExpandedGroupMetrics {
  const answerable = details.filter(
    (detail) => detail.expected.outcome === "answerable",
  );
  const abstain = details.filter(
    (detail) => detail.expected.outcome === "abstain",
  );

  const found = answerable.filter((detail) => detail.outcome === "found").length;
  const abstained = abstain.filter(
    (detail) => detail.outcome === "abstained",
  ).length;
  const falsePositives = abstain.filter(
    (detail) => detail.falsePositive,
  ).length;
  const falseNegatives = answerable.filter(
    (detail) => detail.falseNegative,
  ).length;

  return {
    answerable: rate(found, answerable.length),
    abstention: rate(abstained, abstain.length),
    falsePositiveRate: abstain.length === 0 ? 0 : falsePositives / abstain.length,
    falseNegativeRate:
      answerable.length === 0 ? 0 : falseNegatives / answerable.length,
  };
}

/**
 * Runs every expanded question against the in-memory fixture corpus.
 *
 * Ranking, thresholding and the per-company filter are the existing helpers;
 * this adds the split, category and richer metrics around them.
 */
export async function runExpandedRetrievalEval(input: {
  file: ExpandedQuestionFile;
  policies: PolicyCorpus;
  embedder: Embedder;
  threshold: number;
}): Promise<ExpandedEvalReport> {
  const split = splitExpandedQuestions(input.file.questions);
  validateExpandedSplit(input.file.questions, split);

  const cache = new Map<string, number[]>();
  const embed = async (text: string): Promise<number[]> => {
    const cached = cache.get(text);
    if (cached !== undefined) return cached;

    const [vector] = await input.embedder([text]);
    if (vector === undefined) {
      throw new ExpandedEvalError("The embedder returned no vector.");
    }
    cache.set(text, vector);
    return vector;
  };

  type CorpusPassage = {
    companyId: ExpandedCompanyId;
    documentId: string;
    line: number;
    content: string;
    embedding: number[];
  };

  const corpus: CorpusPassage[] = [];
  for (const companyId of EXPANDED_COMPANIES) {
    for (const document of input.policies[companyId].documents) {
      for (let index = 0; index < document.rules.length; index += 1) {
        const content = document.rules[index] ?? "";
        corpus.push({
          companyId,
          documentId: document.documentId,
          line: index + 1,
          content,
          embedding: await embed(content),
        });
      }
    }
  }

  const details: ExpandedEvalDetail[] = [];

  for (const question of input.file.questions) {
    const questionEmbedding = await embed(question.question);
    const own = corpus
      .filter((passage) => passage.companyId === question.companyId)
      .map((passage) => ({
        ...passage,
        similarity: cosineSimilarity(questionEmbedding, passage.embedding),
      }));

    const candidates = rankTopCandidates(own, 3);
    const scores = scoreDiagnostics(candidates);
    const selected = selectPassages(own, input.threshold, 3);
    const top = candidates[0];

    const answerableExpected =
      question.expected.outcome === "answerable" ? question.expected : null;

    const falsePositive =
      question.expected.outcome === "abstain" && !selected.abstained;
    const citationPassed =
      answerableExpected !== null &&
      selected.passages.some(
        (passage) =>
          passage.documentId === answerableExpected.documentId &&
          passage.line === answerableExpected.line,
      );
    const falseNegative = answerableExpected !== null && !citationPassed;

    details.push({
      id: question.id,
      companyId: question.companyId,
      category: question.category,
      split: split.get(question.id) ?? "calibration",
      question: question.question,
      expected: question.expected,
      outcome:
        question.expected.outcome === "abstain"
          ? falsePositive
            ? "false-positive"
            : "abstained"
          : citationPassed
            ? "found"
            : "missed",
      candidates,
      ...scores,
      actualTop:
        top === undefined
          ? null
          : {
              documentId: top.documentId,
              line: top.line,
              similarity: top.similarity,
            },
      falsePositive,
      falseNegative,
    });
  }

  const bySplit = {} as ExpandedEvalReport["bySplit"];

  for (const subset of EXPANDED_SPLITS) {
    const own = details.filter((detail) => detail.split === subset);
    const byCompany = {} as Record<ExpandedCompanyId, ExpandedGroupMetrics>;
    for (const companyId of EXPANDED_COMPANIES) {
      byCompany[companyId] = groupMetrics(
        own.filter((detail) => detail.companyId === companyId),
      );
    }

    const byCategory = {} as Record<ExpandedCategory, RateMetric>;
    for (const category of EXPANDED_CATEGORIES) {
      const items = own.filter((detail) => detail.category === category);
      const passed = items.filter((detail) =>
        category === "paraphrase"
          ? detail.outcome === "found"
          : detail.outcome === "abstained",
      ).length;
      byCategory[category] = rate(passed, items.length);
    }

    bySplit[subset] = {
      overall: groupMetrics(own),
      byCompany,
      byCategory,
    };
  }

  return { details, bySplit };
}
