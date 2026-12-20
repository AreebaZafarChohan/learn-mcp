/**
 * EXPERIMENTAL product-code lookup comparison.
 *
 * It compares three local methods on the same fixture products:
 *
 * - semantic: cosine similarity between the query and each product
 *   description, using the deterministic test embedder;
 * - lexical: the product's code tokens appear contiguously in the query;
 * - hybrid: lexical matches first, then semantic results, de-duplicated.
 *
 * This is not BGE-M3 and not production `find_products`. The hybrid rule is
 * fixed in advance; it is not tuned on the three questions.
 */

import { z } from "zod";
import { cosineSimilarity, deterministicEmbedding } from "./embeddings.ts";

export const productFixtureSchema = z
  .object({
    productId: z.string().regex(/^P-\d{3}$/),
    name: z.string().min(1),
    description: z.string().min(1),
  })
  .strict();

export const productCodeQuestionSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{2,100}$/),
    question: z.string().min(3).max(300),
    productCode: z.string().regex(/^P-\d{3}$/),
    expectedProductId: z.string().regex(/^P-\d{3}$/),
    expectedName: z.string().min(1),
    sourceFixture: z.string().min(5),
    whyLexical: z.string().min(5),
  })
  .strict();

export const productCodeExperimentSchema = z
  .object({
    version: z.literal(1),
    description: z.string(),
    provenance: z.string(),
    decisionCriteria: z
      .object({
        hybridRecommendedOnlyIf: z.array(z.string()).min(1),
        otherwise: z.string(),
      })
      .strict(),
    products: z.array(productFixtureSchema).min(1),
    questions: z.array(productCodeQuestionSchema).length(3),
  })
  .strict();

export type ProductFixture = z.infer<typeof productFixtureSchema>;
export type ProductCodeQuestion = z.infer<typeof productCodeQuestionSchema>;
export type ProductCodeExperiment = z.infer<
  typeof productCodeExperimentSchema
>;

export const SEARCH_METHODS = ["semantic", "lexical", "hybrid"] as const;
export type SearchMethod = (typeof SEARCH_METHODS)[number];

export class ProductCodeExperimentError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProductCodeExperimentError";
  }
}

/** Case-folds, normalizes and turns every punctuation run into one space. */
export function normalizeSearchText(text: string): string {
  return text
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function tokenizeSearchText(text: string): string[] {
  const normalized = normalizeSearchText(text);
  return normalized === "" ? [] : normalized.split(" ");
}

/** True when `needle` appears as one contiguous token sequence. */
function containsSequence(
  haystack: readonly string[],
  needle: readonly string[],
): boolean {
  if (needle.length === 0 || needle.length > haystack.length) return false;

  for (let start = 0; start <= haystack.length - needle.length; start += 1) {
    if (needle.every((token, offset) => haystack[start + offset] === token)) {
      return true;
    }
  }
  return false;
}

/**
 * Exact product-code search.
 *
 * The code is split into tokens (`P-005` becomes `p`, `005`), and those tokens
 * must appear contiguously in the query. No substring or fuzzy match is used.
 */
export function lexicalSearch(
  products: readonly ProductFixture[],
  query: string,
): ProductFixture[] {
  const queryTokens = tokenizeSearchText(query);

  return products
    .filter((product) =>
      containsSequence(queryTokens, tokenizeSearchText(product.productId)),
    )
    .sort((left, right) => left.productId.localeCompare(right.productId));
}

export type SemanticMatch = { product: ProductFixture; similarity: number };

/** The existing "search descriptions by meaning" idea, with the test embedder. */
export function semanticSearch(
  products: readonly ProductFixture[],
  query: string,
  limit = 3,
): SemanticMatch[] {
  const queryEmbedding = deterministicEmbedding(query);

  return products
    .map((product) => ({
      product,
      similarity: cosineSimilarity(
        queryEmbedding,
        deterministicEmbedding(product.description),
      ),
    }))
    .sort(
      (left, right) =>
        right.similarity - left.similarity ||
        left.product.productId.localeCompare(right.product.productId),
    )
    .slice(0, limit);
}

/**
 * The fixed hybrid rule: exact lexical matches first (by product ID), then
 * semantic matches not already included, capped at `limit`.
 */
export function hybridSearch(
  products: readonly ProductFixture[],
  query: string,
  limit = 3,
): ProductFixture[] {
  const result: ProductFixture[] = [];
  const seen = new Set<string>();

  for (const product of [
    ...lexicalSearch(products, query),
    ...semanticSearch(products, query, limit).map((match) => match.product),
  ]) {
    if (seen.has(product.productId)) continue;
    seen.add(product.productId);
    result.push(product);
    if (result.length >= limit) break;
  }

  return result;
}

export type MethodAggregate = {
  method: SearchMethod;
  total: number;
  top1: number;
  top3: number;
  falseMatches: number;
  missing: number;
};

export type ExperimentReport = {
  semanticEmbedder: "deterministic-test-embedder";
  questions: Array<{
    id: string;
    expectedProductId: string;
    methods: Record<
      SearchMethod,
      {
        ranked: string[];
        expectedRank: number | null;
        top1: boolean;
        top3: boolean;
        falseMatches: string[];
        missing: boolean;
      }
    >;
  }>;
  aggregates: Record<SearchMethod, MethodAggregate>;
  decision: {
    hybridJustified: boolean;
    criteria: Record<string, boolean>;
  };
};

/** Rejects duplicate or inconsistent experiment records before any run. */
export function validateProductCodeExperiment(
  file: ProductCodeExperiment,
): void {
  const questionIds = new Set<string>();
  const questionTexts = new Set<string>();
  const productIds = new Set(file.products.map((product) => product.productId));

  if (productIds.size !== file.products.length) {
    throw new ProductCodeExperimentError("Duplicate product ID in the fixture.");
  }

  const codes = new Set<string>();

  for (const question of file.questions) {
    if (questionIds.has(question.id)) {
      throw new ProductCodeExperimentError(
        `Duplicate question ID "${question.id}".`,
      );
    }
    questionIds.add(question.id);

    const normalized = normalizeSearchText(question.question);
    if (questionTexts.has(normalized)) {
      throw new ProductCodeExperimentError(
        `Duplicate normalized question at "${question.id}".`,
      );
    }
    questionTexts.add(normalized);
    codes.add(question.productCode);

    const product = file.products.find(
      (item) => item.productId === question.productCode,
    );
    if (product === undefined) {
      throw new ProductCodeExperimentError(
        `"${question.id}" names product code "${question.productCode}", which is not in the fixture.`,
      );
    }
    if (question.expectedProductId !== question.productCode) {
      throw new ProductCodeExperimentError(
        `"${question.id}" expects a different product than its code.`,
      );
    }
    if (question.expectedName !== product.name) {
      throw new ProductCodeExperimentError(
        `"${question.id}" expects a name that does not match the fixture.`,
      );
    }
  }

  if (codes.size !== 3) {
    throw new ProductCodeExperimentError(
      "The three questions must use three distinct product codes.",
    );
  }
}

function emptyAggregate(method: SearchMethod): MethodAggregate {
  return {
    method,
    total: 0,
    top1: 0,
    top3: 0,
    falseMatches: 0,
    missing: 0,
  };
}

/** Runs all three methods and applies the pre-registered hybrid criteria. */
export function runProductCodeExperiment(
  file: ProductCodeExperiment,
): ExperimentReport {
  validateProductCodeExperiment(file);

  const questions: ExperimentReport["questions"] = [];
  const aggregates = {
    semantic: emptyAggregate("semantic"),
    lexical: emptyAggregate("lexical"),
    hybrid: emptyAggregate("hybrid"),
  } satisfies Record<SearchMethod, MethodAggregate>;

  for (const question of file.questions) {
    const rankedByMethod: Record<SearchMethod, string[]> = {
      semantic: semanticSearch(file.products, question.question).map(
        (match) => match.product.productId,
      ),
      lexical: lexicalSearch(file.products, question.question).map(
        (product) => product.productId,
      ),
      hybrid: hybridSearch(file.products, question.question).map(
        (product) => product.productId,
      ),
    };

    const methods = {} as ExperimentReport["questions"][number]["methods"];

    for (const method of SEARCH_METHODS) {
      const ranked = rankedByMethod[method];
      const index = ranked.indexOf(question.expectedProductId);
      const expectedRank = index < 0 ? null : index + 1;
      const falseMatches = ranked.filter(
        (id) => id !== question.expectedProductId,
      );
      const entry = {
        ranked,
        expectedRank,
        top1: expectedRank === 1,
        top3: expectedRank !== null && expectedRank <= 3,
        falseMatches,
        missing: expectedRank === null,
      };
      methods[method] = entry;

      const aggregate = aggregates[method];
      aggregate.total += 1;
      if (entry.top1) aggregate.top1 += 1;
      if (entry.top3) aggregate.top3 += 1;
      aggregate.falseMatches += falseMatches.length;
      if (entry.missing) aggregate.missing += 1;
    }

    questions.push({
      id: question.id,
      expectedProductId: question.expectedProductId,
      methods,
    });
  }

  const semantic = aggregates.semantic;
  const lexical = aggregates.lexical;
  const hybrid = aggregates.hybrid;

  const criteria = {
    "semantic misses at least two at top 1": semantic.top1 <= 1,
    "lexical finds all three at top 1": lexical.top1 === 3,
    "hybrid finds all three at top 1": hybrid.top1 === 3,
    "lexical has no more false matches than semantic":
      lexical.falseMatches <= semantic.falseMatches,
    "hybrid has no more false matches than semantic":
      hybrid.falseMatches <= semantic.falseMatches,
    "hybrid top-1 is not worse than semantic": hybrid.top1 >= semantic.top1,
    "hybrid top-3 is not worse than semantic": hybrid.top3 >= semantic.top3,
  };

  return {
    semanticEmbedder: "deterministic-test-embedder",
    questions,
    aggregates,
    decision: {
      hybridJustified: Object.values(criteria).every(Boolean),
      criteria,
    },
  };
}
