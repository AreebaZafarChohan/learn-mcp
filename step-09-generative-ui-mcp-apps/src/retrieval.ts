/**
 * Search by meaning inside one company's database.
 *
 * Every statement here takes the company as `$1`, from the verified tenant
 * context, and every table it touches is under forced row-level security. The
 * explicit `org_id` predicate is the first guard; RLS is the second. No
 * function accepts a company ID from a tool argument.
 *
 * The question is embedded before this module runs (an AI call must not hold a
 * database transaction open), and the vector is checked for exactly
 * `EMBEDDING_DIMENSIONS` numbers before it becomes a SQL parameter.
 */

import { z } from "zod";
import {
  assertEmbedding,
  EMBEDDING_DIMENSIONS,
} from "./embeddings.ts";
import type { Queryable, SqlRow, SqlValue } from "./sales-db.ts";
import { ToolInputError } from "./tool-inputs.ts";

/** The most passages one search returns. */
export const POLICY_SEARCH_LIMIT = 3;

/** The most products one search returns. */
export const PRODUCT_SEARCH_LIMIT = 5;

/** Rules per document, and characters per rule, are bounded on purpose. */
export const MAX_POLICY_RULES = 100;
export const MAX_POLICY_RULE_LENGTH = 4_000;
export const MAX_POLICY_DOCUMENT_LENGTH = 50_000;

/**
 * The default abstention threshold, on cosine similarity from -1 to 1.
 *
 * It is a starting value, not a measured one: the retrieval question set with
 * the real `bge-m3` model is what tunes it. A deployment can override it with
 * the `POLICY_SIMILARITY_THRESHOLD` binding once that binding is approved.
 */
export const DEFAULT_POLICY_SIMILARITY_THRESHOLD = 0.5;

/** The same idea for product descriptions. */
export const DEFAULT_PRODUCT_SIMILARITY_THRESHOLD = 0.45;

/** A bad threshold setting: an operator problem, never silently ignored. */
export class RetrievalConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RetrievalConfigError";
  }
}

/**
 * Reads a threshold from configuration text, or the default when unset.
 *
 * A set-but-invalid value is refused: falling back would hide a typo and
 * search with a different rule than the operator believes.
 */
export function resolveSimilarityThreshold(
  value: unknown,
  fallback: number,
): number {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value !== "string" && typeof value !== "number") {
    throw new RetrievalConfigError(
      "The similarity threshold setting must be a number.",
    );
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < -1 || parsed > 1) {
    throw new RetrievalConfigError(
      "The similarity threshold setting must be a number from -1 to 1.",
    );
  }

  return parsed;
}

/** The explicit message returned when nothing is close enough. */
export const POLICY_ABSTAIN_MESSAGE =
  "The company's policy documents do not cover this question. Say plainly " +
  "that the policies do not cover it and suggest asking a manager. Do not " +
  "answer from general knowledge and do not cite anything.";

/** The instruction returned with a successful policy match. */
export const POLICY_CITE_MESSAGE =
  "Answer only from these passages and cite each one by document and line.";

/** The explicit message returned when no product is close enough. */
export const PRODUCT_ABSTAIN_MESSAGE =
  "No product matches that description closely enough. Say so and suggest " +
  "different words; do not invent a product.";

/** One rule of a document, with the line it came from. */
export type PolicyPassageInput = {
  line: number;
  content: string;
};

/** A rule ready to store: its text and its validated vector. */
export type EmbeddedPolicyPassage = PolicyPassageInput & {
  embedding: number[];
};

/** One passage a search returned. */
export type PolicyPassageMatch = {
  documentId: string;
  line: number;
  content: string;
  similarity: number;
};

/** The result of a policy search, after the threshold is applied. */
export type PolicySearchResult = {
  abstained: boolean;
  threshold: number;
  passages: PolicyPassageMatch[];
  message: string;
};

/** One product a search returned. */
export type ProductMatch = {
  productId: string;
  name: string;
  description: string;
  similarity: number;
};

/** The result of a product search, after the threshold is applied. */
export type ProductSearchResult = {
  abstained: boolean;
  threshold: number;
  products: ProductMatch[];
  message: string;
};

// ---------------------------------------------------------------------------
// Input and output schemas
// ---------------------------------------------------------------------------

export const searchSalesPolicyInputSchema = z
  .object({
    question: z
      .string()
      .min(3, "Ask a question of at least 3 characters.")
      .max(1_000, "The question must be 1,000 characters or fewer.")
      .describe(
        "The customer's policy question, in their own words. The company comes " +
          "from the signed-in connection, never from this argument.",
      ),
  })
  .strict();

export const findProductsInputSchema = z
  .object({
    query: z
      .string()
      .min(2, "Describe the product in at least 2 characters.")
      .max(500, "The description must be 500 characters or fewer.")
      .describe(
        "What the product is or does, in ordinary words, such as 'something " +
          "for keeping vaccines cold'.",
      ),
    limit: z
      .number()
      .int("Limit must be a whole number.")
      .min(1)
      .max(PRODUCT_SEARCH_LIMIT)
      .optional()
      .describe(`Products to return, 1-${PRODUCT_SEARCH_LIMIT}. Defaults to 5.`),
  })
  .strict();

export const addPolicyDocumentInputSchema = z
  .object({
    documentId: z
      .string()
      .regex(
        /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/,
        "Use 1-64 letters, digits, dots, underscores or hyphens, starting with a letter or digit.",
      )
      .describe(
        "A stable ID for this document, such as discounts or returns. " +
          "Adding the same ID again replaces the previous version.",
      ),
    title: z
      .string()
      .min(1, "Give the document a title.")
      .max(200, "The title must be 200 characters or fewer.")
      .describe("A short human title, such as Discount policy."),
    content: z
      .string()
      .min(1, "The document is empty.")
      .max(
        MAX_POLICY_DOCUMENT_LENGTH,
        `The document must be ${MAX_POLICY_DOCUMENT_LENGTH} characters or fewer.`,
      )
      .describe(
        "One rule per line, for example '1. New customers get up to 10 percent ' " +
          "on their first order.' Each non-empty line becomes one citable passage.",
      ),
  })
  .strict();

export const policyPassageMatchSchema = z.object({
  documentId: z.string(),
  line: z.number().int().positive(),
  content: z.string(),
  similarity: z.number().min(-1).max(1),
});

export const policySearchOutputSchema = z.object({
  abstained: z.boolean(),
  threshold: z.number().min(-1).max(1),
  passages: z.array(policyPassageMatchSchema),
  message: z.string(),
});

export const productMatchSchema = z.object({
  productId: z.string(),
  name: z.string(),
  description: z.string(),
  similarity: z.number().min(-1).max(1),
});

export const productSearchOutputSchema = z.object({
  abstained: z.boolean(),
  threshold: z.number().min(-1).max(1),
  products: z.array(productMatchSchema),
  message: z.string(),
});

export const addPolicyDocumentOutputSchema = z.object({
  documentId: z.string(),
  title: z.string(),
  passageCount: z.number().int().nonnegative(),
  lines: z.array(z.number().int().positive()),
});

export type AddPolicyDocumentInput = z.infer<
  typeof addPolicyDocumentInputSchema
>;
export type AddPolicyDocumentResult = z.infer<
  typeof addPolicyDocumentOutputSchema
>;

// ---------------------------------------------------------------------------
// SQL. Every statement names the company as $1.
// ---------------------------------------------------------------------------

/**
 * The nearest passages for one company.
 *
 * `<=>` is pgvector's cosine distance, so `1 - distance` is the similarity the
 * threshold compares. The company predicate is explicit even though RLS also
 * enforces it.
 */
export const SEARCH_POLICY_PASSAGES_SQL = `
SELECT document_id AS "documentId",
       line,
       content,
       1 - (embedding <=> $2::vector) AS similarity
FROM public.policy_passages
WHERE org_id = $1
ORDER BY embedding <=> $2::vector
LIMIT $3
`.trim();

/** Products in one company whose description is closest to the query. */
export const SEARCH_PRODUCTS_SQL = `
SELECT product_id AS "productId",
       name,
       COALESCE(description, '') AS description,
       1 - (description_embedding <=> $2::vector) AS similarity
FROM public.products
WHERE org_id = $1
  AND description_embedding IS NOT NULL
ORDER BY description_embedding <=> $2::vector
LIMIT $3
`.trim();

/** Serializes replacement of one company's document against itself. */
export const REPLACE_POLICY_LOCK_SQL =
  "SELECT pg_advisory_xact_lock(hashtext('policy_document'), hashtext($1 || ':' || $2))";

/** The document row; its title is the only mutable part. */
export const UPSERT_POLICY_DOCUMENT_SQL = `
INSERT INTO public.policy_documents (org_id, document_id, title)
VALUES ($1, $2, $3)
ON CONFLICT (org_id, document_id)
DO UPDATE SET title = EXCLUDED.title, updated_at = now()
RETURNING document_id AS "documentId", title
`.trim();

/** Removes the previous version's rules before the new ones are inserted. */
export const DELETE_POLICY_PASSAGES_SQL =
  "DELETE FROM public.policy_passages WHERE org_id = $1 AND document_id = $2";

/** One rule. `$5` is the validated vector literal, cast by PostgreSQL. */
export const INSERT_POLICY_PASSAGE_SQL = `
INSERT INTO public.policy_passages
  (org_id, document_id, line, content, embedding)
VALUES ($1, $2, $3, $4, $5::vector)
`.trim();

/** Products whose description exists but whose vector does not yet. */
export const PRODUCTS_WITHOUT_EMBEDDINGS_SQL = `
SELECT product_id AS "productId", description
FROM public.products
WHERE org_id = $1
  AND description IS NOT NULL
  AND description_embedding IS NULL
ORDER BY product_id
LIMIT $2
`.trim();

/** Fills one product's description vector inside its company. */
export const UPDATE_PRODUCT_EMBEDDING_SQL = `
UPDATE public.products
SET description_embedding = $3::vector
WHERE org_id = $1 AND product_id = $2
`.trim();

// ---------------------------------------------------------------------------
// Splitting and vector literals
// ---------------------------------------------------------------------------

const LIST_MARKER = /^\s*(?:[-*]|\d+[.)])\s+/;

/**
 * Splits a document into one passage per rule, keeping the original line.
 *
 * Line numbers are 1-based positions in the supplied text, so a citation stays
 * stable when the same document is read by a person. Blank lines and markdown
 * headings are skipped; each remaining line is one rule.
 */
export function splitPolicyDocument(content: string): PolicyPassageInput[] {
  const passages: PolicyPassageInput[] = [];
  const lines = content.split(/\r?\n/);

  for (let index = 0; index < lines.length; index += 1) {
    const text = (lines[index] ?? "").replace(LIST_MARKER, "").trim();
    if (text === "" || text.startsWith("#")) continue;

    if (text.length > MAX_POLICY_RULE_LENGTH) {
      throw new ToolInputError(
        `Line ${index + 1} is longer than ${MAX_POLICY_RULE_LENGTH} characters. ` +
          "Split it into shorter rules.",
      );
    }

    passages.push({ line: index + 1, content: text });
  }

  if (passages.length === 0) {
    throw new ToolInputError(
      "The document has no rules. Put one rule on each non-empty line.",
    );
  }
  if (passages.length > MAX_POLICY_RULES) {
    throw new ToolInputError(
      `The document has ${passages.length} rules, but at most ` +
        `${MAX_POLICY_RULES} are allowed. Split it into several documents.`,
    );
  }

  return passages;
}

/**
 * The text form pgvector reads for a parameter, such as `[0.1,0.2,...]`.
 *
 * The vector is validated first, so a caller cannot pass a shorter or longer
 * list and have PostgreSQL coerce it.
 */
export function vectorLiteral(embedding: readonly number[]): string {
  const vector = assertEmbedding(embedding);
  return `[${vector.join(",")}]`;
}

// ---------------------------------------------------------------------------
// Ranking
// ---------------------------------------------------------------------------

/**
 * Sorts by similarity, keeps those at or above the threshold, then caps them.
 *
 * This is the one place the abstention rule lives, so the SQL path and the
 * in-memory evaluation cannot disagree.
 */
export function selectPassages<T extends { similarity: number }>(
  matches: readonly T[],
  threshold: number,
  limit: number,
): { abstained: boolean; passages: T[] } {
  const passages = [...matches]
    .sort((left, right) => right.similarity - left.similarity)
    .filter((match) => match.similarity >= threshold)
    .slice(0, limit);

  return { abstained: passages.length === 0, passages };
}

function toSimilarity(value: SqlValue | undefined): number {
  const parsed = Number(value ?? 0);
  if (!Number.isFinite(parsed)) return 0;
  return Math.min(1, Math.max(-1, parsed));
}

/**
 * Maps one SQL row to a citable passage, or null when its provenance is not
 * trustworthy.
 *
 * A passage is citable only when it carries a non-empty document ID and a
 * positive integer line number. Returning null here lets the caller drop the
 * row instead of rendering a fabricated citation such as `[ line 0]`. No
 * fallback value is invented: the row is simply not cited.
 */
function toPolicyMatch(row: SqlRow): PolicyPassageMatch | null {
  const documentId = String(row.documentId ?? "").trim();
  const rawLine = row.line;
  const line =
    typeof rawLine === "number"
      ? rawLine
      : typeof rawLine === "string"
        ? Number(rawLine)
        : NaN;

  if (documentId === "") return null;
  if (!Number.isInteger(line) || line <= 0) return null;

  return {
    documentId,
    line,
    content: String(row.content ?? ""),
    similarity: toSimilarity(row.similarity),
  };
}

function toProductMatch(row: SqlRow): ProductMatch {
  return {
    productId: String(row.productId ?? ""),
    name: String(row.name ?? ""),
    description: String(row.description ?? ""),
    similarity: toSimilarity(row.similarity),
  };
}

// ---------------------------------------------------------------------------
// The operations
// ---------------------------------------------------------------------------

export type SearchOptions = {
  threshold?: number;
  limit?: number;
};

/** Finds the company's nearest policy passages, or abstains. */
export async function searchPolicyPassages(
  queryable: Queryable,
  orgId: string,
  questionEmbedding: readonly number[],
  options: SearchOptions = {},
): Promise<PolicySearchResult> {
  const threshold =
    options.threshold ?? DEFAULT_POLICY_SIMILARITY_THRESHOLD;
  const limit = options.limit ?? POLICY_SEARCH_LIMIT;

  const { rows } = await queryable.query(SEARCH_POLICY_PASSAGES_SQL, [
    orgId,
    vectorLiteral(questionEmbedding),
    limit,
  ]);

  const matches = rows.map(toPolicyMatch).filter(
    (match): match is PolicyPassageMatch => match !== null,
  );
  const selected = selectPassages(matches, threshold, limit);
  return {
    abstained: selected.abstained,
    threshold,
    passages: selected.passages,
    message: selected.abstained
      ? POLICY_ABSTAIN_MESSAGE
      : POLICY_CITE_MESSAGE,
  };
}

/** Finds products by the meaning of their descriptions, or abstains. */
export async function searchProductsByMeaning(
  queryable: Queryable,
  orgId: string,
  queryEmbedding: readonly number[],
  options: SearchOptions = {},
): Promise<ProductSearchResult> {
  const threshold =
    options.threshold ?? DEFAULT_PRODUCT_SIMILARITY_THRESHOLD;
  const limit = options.limit ?? PRODUCT_SEARCH_LIMIT;

  const { rows } = await queryable.query(SEARCH_PRODUCTS_SQL, [
    orgId,
    vectorLiteral(queryEmbedding),
    limit,
  ]);

  const selected = selectPassages(rows.map(toProductMatch), threshold, limit);
  return {
    abstained: selected.abstained,
    threshold,
    products: selected.passages,
    message: selected.abstained
      ? PRODUCT_ABSTAIN_MESSAGE
      : "Describe these products by name and say how each matches the request.",
  };
}

/**
 * Replaces one company's document and all of its passages in one transaction.
 *
 * The advisory lock is transaction-scoped, so two admins replacing the same
 * document serialize instead of interleaving a delete and an insert. Every
 * statement carries `orgId` as `$1`; a document ID from another company
 * therefore matches nothing.
 */
export async function replacePolicyDocument(
  queryable: Queryable,
  orgId: string,
  input: AddPolicyDocumentInput,
  passages: readonly EmbeddedPolicyPassage[],
): Promise<AddPolicyDocumentResult> {
  if (passages.length === 0) {
    throw new ToolInputError("The document has no rules to save.");
  }
  if (passages.length > MAX_POLICY_RULES) {
    throw new ToolInputError(
      `The document has more than ${MAX_POLICY_RULES} rules.`,
    );
  }

  await queryable.query(REPLACE_POLICY_LOCK_SQL, [orgId, input.documentId]);

  const saved = await queryable.query(UPSERT_POLICY_DOCUMENT_SQL, [
    orgId,
    input.documentId,
    input.title,
  ]);
  if (saved.rows[0] === undefined) {
    throw new Error("The document write returned no row.");
  }

  await queryable.query(DELETE_POLICY_PASSAGES_SQL, [
    orgId,
    input.documentId,
  ]);

  for (const passage of passages) {
    await queryable.query(INSERT_POLICY_PASSAGE_SQL, [
      orgId,
      input.documentId,
      passage.line,
      passage.content,
      vectorLiteral(passage.embedding),
    ]);
  }

  return {
    documentId: input.documentId,
    title: input.title,
    passageCount: passages.length,
    lines: passages.map((passage) => passage.line),
  };
}

/** Reads one bounded page of products that still need a description vector. */
export async function readProductsWithoutEmbeddings(
  queryable: Queryable,
  orgId: string,
  limit = 100,
): Promise<Array<{ productId: string; description: string }>> {
  const { rows } = await queryable.query(PRODUCTS_WITHOUT_EMBEDDINGS_SQL, [
    orgId,
    limit,
  ]);

  return rows.map((row) => ({
    productId: String(row.productId ?? ""),
    description: String(row.description ?? ""),
  }));
}

/** Stores one product's validated description vector inside its company. */
export async function writeProductEmbedding(
  queryable: Queryable,
  orgId: string,
  productId: string,
  embedding: readonly number[],
): Promise<void> {
  await queryable.query(UPDATE_PRODUCT_EMBEDDING_SQL, [
    orgId,
    productId,
    vectorLiteral(embedding),
  ]);
}

// ---------------------------------------------------------------------------
// Text renderers
// ---------------------------------------------------------------------------

/** A passage list with the citation a person can check. */
export function renderPolicySearchText(result: PolicySearchResult): string {
  if (result.abstained) {
    return `No passages passed the similarity threshold (${result.threshold}).\n${result.message}`;
  }

  const lines = [
    `${result.passages.length} passage(s) above the threshold ${result.threshold}:`,
  ];
  for (const passage of result.passages) {
    lines.push(
      `- [${passage.documentId} line ${passage.line}] ` +
        `(similarity ${passage.similarity.toFixed(3)}) ${passage.content}`,
    );
  }
  lines.push(result.message);
  return lines.join("\n");
}

/** A product list with its similarity. */
export function renderProductSearchText(result: ProductSearchResult): string {
  if (result.abstained) {
    return `No products passed the similarity threshold (${result.threshold}).\n${result.message}`;
  }

  const lines = [
    `${result.products.length} product(s) above the threshold ${result.threshold}:`,
  ];
  for (const product of result.products) {
    lines.push(
      `- ${product.name} (${product.productId}) ` +
        `(similarity ${product.similarity.toFixed(3)}): ${product.description}`,
    );
  }
  lines.push(result.message);
  return lines.join("\n");
}

/** The dimension constant is re-exported for callers that build columns. */
export { EMBEDDING_DIMENSIONS };
