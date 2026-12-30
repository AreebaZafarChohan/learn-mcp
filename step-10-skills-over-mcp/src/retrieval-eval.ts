/**
 * The fixed retrieval question set, run in memory.
 *
 * It measures the retrieval rules (ranking, the threshold and abstention)
 * against the sample policies, using whichever embedder is supplied. CI uses
 * the deterministic test embedder; a measured run uses the real model. It does
 * not prove PostgreSQL's SQL or RLS; the integration suites do that when a
 * disposable database exists.
 *
 * The corpus holds both companies, and every question is ranked only over its
 * own company's passages, the same filter the SQL applies. A returned passage
 * from another company is reported as a failure.
 */

import { z } from "zod";
import {
  cosineSimilarity,
  type Embedder,
} from "./embeddings.ts";
import { selectPassages } from "./retrieval.ts";
import type {
  EvalCompanyId,
  EvalCompanyPolicies,
} from "../evals/policies.ts";

/** One expected source, or an explicit abstention. */
export const retrievalExpectedSchema = z.union([
  z.literal("abstain"),
  z.object({
    documentId: z.string().min(1),
    line: z.number().int().positive(),
  }),
]);

export const retrievalQuestionSchema = z
  .object({
    companyId: z.enum(["acme", "northwind"]),
    question: z.string().min(3),
    expected: retrievalExpectedSchema,
  })
  .strict();

export const retrievalQuestionFileSchema = z
  .object({
    threshold: z.number().min(-1).max(1),
    minimums: z
      .object({
        foundInTop3: z.number().int().nonnegative(),
        abstention: z.number().int().nonnegative(),
      })
      .strict(),
    questions: z.array(retrievalQuestionSchema).length(12),
  })
  .strict();

export type RetrievalQuestion = z.infer<typeof retrievalQuestionSchema>;
export type RetrievalQuestionFile = z.infer<
  typeof retrievalQuestionFileSchema
>;

export class RetrievalEvalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RetrievalEvalError";
  }
}

/**
 * Checks the README's shape: six per company, five answerable and one
 * off-topic, so a question set cannot quietly shrink or lose its abstentions.
 */
export function validateQuestionSet(
  questions: readonly RetrievalQuestion[],
): void {
  for (const companyId of ["acme", "northwind"] as const) {
    const own = questions.filter((item) => item.companyId === companyId);
    if (own.length !== 6) {
      throw new RetrievalEvalError(
        `Company "${companyId}" must have exactly 6 questions, not ${own.length}.`,
      );
    }

    const abstain = own.filter((item) => item.expected === "abstain").length;
    if (abstain !== 1) {
      throw new RetrievalEvalError(
        `Company "${companyId}" must have exactly 1 off-topic question, not ${abstain}.`,
      );
    }
  }
}

type CorpusPassage = {
  companyId: EvalCompanyId;
  documentId: string;
  line: number;
  content: string;
  embedding: number[];
};

/** One ranked candidate, kept before the threshold removes anything. */
export type RetrievalCandidate = {
  rank: number;
  companyId: EvalCompanyId;
  documentId: string;
  line: number;
  content: string;
  similarity: number;
};

/** Scores and the gap between the first and second candidate. */
export type ScoreDiagnostics = {
  bestSimilarity: number | null;
  secondBestSimilarity: number | null;
  thirdBestSimilarity: number | null;
  /** Null when there is no second candidate; never zero as a stand-in. */
  bestSecondMargin: number | null;
};

export type RetrievalEvalDetail = ScoreDiagnostics & {
  companyId: EvalCompanyId;
  question: string;
  expected: RetrievalQuestion["expected"];
  outcome: "found" | "missed" | "abstained" | "should_have_abstained";
  /** The top three candidates before threshold filtering. */
  candidates: RetrievalCandidate[];
  /** The top candidate, or null when the corpus was empty. */
  actualTop: {
    documentId: string;
    line: number;
    similarity: number;
  } | null;
  /** Passages the existing threshold rule actually returned. */
  returned: Array<{ companyId: EvalCompanyId; documentId: string; line: number }>;
  abstained: boolean;
  /** Answerable questions only. */
  expectedDocumentInTop3?: boolean;
  expectedLineInTop3?: boolean;
  citationPassed?: boolean;
  falseNegative?: boolean;
  /** Off-topic questions only. */
  falsePositive?: boolean;
};

export type RetrievalEvalReport = {
  threshold: number;
  totalQuestions: number;
  foundInTop3: { passed: number; total: number; minimum: number };
  abstention: { passed: number; total: number; minimum: number };
  falsePositives: number;
  falseNegatives: number;
  crossCompanyLeaks: number;
  passed: boolean;
  details: RetrievalEvalDetail[];
};

/**
 * Sorts and keeps the top candidates for diagnostics.
 *
 * It uses the same comparator as `selectPassages` (similarity only, so ties
 * keep their original order) but does not filter by the threshold.
 */
export function rankTopCandidates(
  passages: ReadonlyArray<{
    companyId: EvalCompanyId;
    documentId: string;
    line: number;
    content: string;
    similarity: number;
  }>,
  limit = 3,
): RetrievalCandidate[] {
  return [...passages]
    .sort((left, right) => right.similarity - left.similarity)
    .slice(0, limit)
    .map((passage, index) => ({
      rank: index + 1,
      companyId: passage.companyId,
      documentId: passage.documentId,
      line: passage.line,
      content: passage.content,
      similarity: passage.similarity,
    }));
}

/** Reads the first three scores and the best-versus-second margin. */
export function scoreDiagnostics(
  candidates: readonly RetrievalCandidate[],
): ScoreDiagnostics {
  const best = candidates[0]?.similarity ?? null;
  const second = candidates[1]?.similarity ?? null;
  const third = candidates[2]?.similarity ?? null;

  return {
    bestSimilarity: best,
    secondBestSimilarity: second,
    thirdBestSimilarity: third,
    bestSecondMargin:
      best === null || second === null ? null : best - second,
  };
}

export type RetrievalEvalInput = {
  policies: Record<EvalCompanyId, EvalCompanyPolicies>;
  questionFile: RetrievalQuestionFile;
  embedder: Embedder;
};

/**
 * Runs every question and reports the two README numbers: found in the top
 * three, and correct abstentions. It passes only when both reach their
 * minimums and no passage crossed a company boundary.
 */
export async function runRetrievalEval(
  input: RetrievalEvalInput,
): Promise<RetrievalEvalReport> {
  const { questionFile } = input;
  validateQuestionSet(questionFile.questions);

  const cache = new Map<string, number[]>();
  const embed = async (text: string): Promise<number[]> => {
    const cached = cache.get(text);
    if (cached !== undefined) return cached;

    const [vector] = await input.embedder([text]);
    if (vector === undefined) {
      throw new RetrievalEvalError("The embedder returned no vector.");
    }
    cache.set(text, vector);
    return vector;
  };

  const corpus: CorpusPassage[] = [];
  for (const company of Object.values(input.policies)) {
    for (const document of company.documents) {
      for (let index = 0; index < document.rules.length; index += 1) {
        const content = document.rules[index] ?? "";
        corpus.push({
          companyId: company.companyId,
          documentId: document.documentId,
          line: index + 1,
          content,
          embedding: await embed(content),
        });
      }
    }
  }

  const details: RetrievalEvalDetail[] = [];
  let foundCount = 0;
  let abstainCount = 0;
  let crossCompanyLeaks = 0;
  let falsePositives = 0;
  let falseNegatives = 0;

  for (const item of questionFile.questions) {
    const questionEmbedding = await embed(item.question);
    const own = corpus
      .filter((passage) => passage.companyId === item.companyId)
      .map((passage) => ({
        ...passage,
        similarity: cosineSimilarity(questionEmbedding, passage.embedding),
      }));

    // Kept before the threshold removes anything, so a false positive still
    // shows what was close and how close it was.
    const candidates = rankTopCandidates(own, 3);
    const scores = scoreDiagnostics(candidates);
    const top = candidates[0];
    const actualTop =
      top === undefined
        ? null
        : {
            documentId: top.documentId,
            line: top.line,
            similarity: top.similarity,
          };

    const selected = selectPassages(own, questionFile.threshold, 3);
    const returned = selected.passages.map((passage) => ({
      companyId: passage.companyId,
      documentId: passage.documentId,
      line: passage.line,
    }));

    if (returned.some((passage) => passage.companyId !== item.companyId)) {
      crossCompanyLeaks += 1;
    }

    let outcome: RetrievalEvalDetail["outcome"];

    if (item.expected === "abstain") {
      const falsePositive = !selected.abstained;
      if (falsePositive) {
        falsePositives += 1;
        outcome = "should_have_abstained";
      } else {
        abstainCount += 1;
        outcome = "abstained";
      }

      details.push({
        companyId: item.companyId,
        question: item.question,
        expected: item.expected,
        outcome,
        ...scores,
        candidates,
        actualTop,
        returned,
        abstained: selected.abstained,
        falsePositive,
      });
    } else {
      const expected = item.expected;
      const citationPassed = selected.passages.some(
        (passage) =>
          passage.documentId === expected.documentId &&
          passage.line === expected.line,
      );
      const expectedDocumentInTop3 = candidates.some(
        (candidate) => candidate.documentId === expected.documentId,
      );
      const expectedLineInTop3 = candidates.some(
        (candidate) =>
          candidate.documentId === expected.documentId &&
          candidate.line === expected.line,
      );

      if (citationPassed) {
        foundCount += 1;
        outcome = "found";
      } else {
        falseNegatives += 1;
        outcome = "missed";
      }

      details.push({
        companyId: item.companyId,
        question: item.question,
        expected: item.expected,
        outcome,
        ...scores,
        candidates,
        actualTop,
        returned,
        abstained: selected.abstained,
        expectedDocumentInTop3,
        expectedLineInTop3,
        citationPassed,
        falseNegative: !citationPassed,
      });
    }
  }

  const answerable = questionFile.questions.filter(
    (item) => item.expected !== "abstain",
  ).length;
  const offTopic = questionFile.questions.length - answerable;

  const passed =
    foundCount >= questionFile.minimums.foundInTop3 &&
    abstainCount >= questionFile.minimums.abstention &&
    crossCompanyLeaks === 0;

  return {
    threshold: questionFile.threshold,
    totalQuestions: questionFile.questions.length,
    foundInTop3: {
      passed: foundCount,
      total: answerable,
      minimum: questionFile.minimums.foundInTop3,
    },
    abstention: {
      passed: abstainCount,
      total: offTopic,
      minimum: questionFile.minimums.abstention,
    },
    falsePositives,
    falseNegatives,
    crossCompanyLeaks,
    passed,
    details,
  };
}

/** A short human report, one line per question plus the two totals. */
export function renderRetrievalEvalReport(
  report: RetrievalEvalReport,
): string {
  const score = (value: number | null | undefined): string =>
    value === null || value === undefined ? "n/a" : value.toFixed(3);
  const excerpt = (text: string): string =>
    text.length <= 120 ? text : `${text.slice(0, 119)}…`;

  const lines = [`Retrieval eval at threshold ${report.threshold}`];

  for (const detail of report.details) {
    const expected =
      detail.expected === "abstain"
        ? "abstain"
        : `${detail.expected.documentId}:${detail.expected.line}`;
    const candidates = detail.candidates ?? [];
    const returned = detail.returned ?? [];

    lines.push(`- [${detail.companyId}] ${detail.question}`);
    lines.push(
      `  expected ${expected} | outcome ${detail.outcome} | ` +
        `abstained ${detail.abstained}`,
    );
    lines.push(
      `  scores: best ${score(detail.bestSimilarity)}, ` +
        `2nd ${score(detail.secondBestSimilarity)}, ` +
        `3rd ${score(detail.thirdBestSimilarity)}, ` +
        `margin ${score(detail.bestSecondMargin)}`,
    );

    if (candidates.length === 0) {
      lines.push("  candidates: none");
    } else {
      for (const candidate of candidates) {
        lines.push(
          `  #${candidate.rank} ${candidate.documentId}:${candidate.line} ` +
            `${candidate.similarity.toFixed(3)} | ${excerpt(candidate.content)}`,
        );
      }
    }

    if (detail.expected === "abstain") {
      const top = detail.actualTop;
      lines.push(
        `  false positive: ${detail.falsePositive === true ? "yes" : "no"} | ` +
          `best candidate: ${top === null || top === undefined ? "none" : `${top.documentId}:${top.line} (${top.similarity.toFixed(3)})`}`,
      );
    } else {
      const top = detail.actualTop;
      lines.push(
        `  top: ${top === null || top === undefined ? "none" : `${top.documentId}:${top.line} (${top.similarity.toFixed(3)})`} | ` +
          `doc in top3: ${detail.expectedDocumentInTop3 ?? "n/a"} | ` +
          `line in top3: ${detail.expectedLineInTop3 ?? "n/a"} | ` +
          `citation passed: ${detail.citationPassed ?? "n/a"} | ` +
          `false negative: ${detail.falseNegative === true ? "yes" : "no"}`,
      );
    }

    lines.push(
      `  returned: ${
        returned.length === 0
          ? "nothing"
          : returned
              .map((item) => `${item.companyId}/${item.documentId}:${item.line}`)
              .join(", ")
      }`,
    );
  }

  lines.push(`Total questions: ${report.totalQuestions}`);
  lines.push(
    `Found in top 3: ${report.foundInTop3.passed}/${report.foundInTop3.total} ` +
      `(minimum ${report.foundInTop3.minimum})`,
  );
  lines.push(
    `Correct expected document/line matches: ` +
      `${report.foundInTop3.passed}/${report.foundInTop3.total}`,
  );
  lines.push(
    `Correct abstentions: ${report.abstention.passed}/${report.abstention.total} ` +
      `(minimum ${report.abstention.minimum})`,
  );
  lines.push(`False positives: ${report.falsePositives}`);
  lines.push(`False negatives: ${report.falseNegatives}`);
  lines.push(`Cross-company passages returned: ${report.crossCompanyLeaks}`);
  lines.push(report.passed ? "PASS" : "FAIL");

  return lines.join("\n");
}
