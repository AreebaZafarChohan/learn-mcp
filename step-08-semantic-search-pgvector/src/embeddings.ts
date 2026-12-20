/**
 * Embeddings for search by meaning.
 *
 * Production uses Workers AI (`@cf/baai/bge-m3`), which returns 1,024 numbers
 * per text. Tests and CI use a deterministic embedder instead, so they need no
 * network and no Cloudflare login. Both paths go through the same dimension
 * check: a vector of the wrong size is refused before it can reach PostgreSQL,
 * where a `vector(1024)` column would reject it anyway.
 *
 * Nothing here logs the text it embeds. A passage can hold a client's policy,
 * and an error message only ever names the problem, never the content.
 */

/** The model's output size, and the column type the migrations declare. */
export const EMBEDDING_DIMENSIONS = 1024;

/** The embeddings model the book uses, run by Workers AI. */
export const WORKERS_AI_EMBEDDING_MODEL = "@cf/baai/bge-m3";

/** One batch of texts in, one validated vector per text out, in order. */
export type Embedder = (
  texts: readonly string[],
) => Promise<number[][]>;

/**
 * Local batching bounds for one embedding request.
 *
 * These are this project's operational bounds, not a claim about the
 * provider's documented input limit: they keep one request's payload small
 * enough to fail clearly rather than time out. A single text longer than the
 * character bound still goes alone, in its own batch, and is never truncated.
 */
export const DEFAULT_EMBEDDING_BATCH_TEXTS = 8;
export const DEFAULT_EMBEDDING_BATCH_CHARS = 8_000;

/** Local upper bounds, so a typo cannot turn one request into a huge payload. */
export const MAX_EMBEDDING_BATCH_TEXTS = 64;
export const MAX_EMBEDDING_BATCH_CHARS = 64_000;

export type EmbeddingBatchOptions = {
  /** Most texts in one request. */
  maxTexts?: number;
  /** Most characters (summed over the batch) in one request. */
  maxChars?: number;
};

type RequiredBatchOptions = {
  maxTexts: number;
  maxChars: number;
};

function normalizeBatchOptions(
  options: EmbeddingBatchOptions,
): RequiredBatchOptions {
  const maxTexts = options.maxTexts ?? DEFAULT_EMBEDDING_BATCH_TEXTS;
  const maxChars = options.maxChars ?? DEFAULT_EMBEDDING_BATCH_CHARS;

  if (!Number.isInteger(maxTexts) || maxTexts < 1) {
    throw new EmbeddingError("The embedding batch size must be a positive whole number.");
  }
  if (maxTexts > MAX_EMBEDDING_BATCH_TEXTS) {
    throw new EmbeddingError(
      `The embedding batch size must be ${MAX_EMBEDDING_BATCH_TEXTS} or fewer.`,
    );
  }
  if (!Number.isInteger(maxChars) || maxChars < 1) {
    throw new EmbeddingError(
      "The embedding batch character limit must be a positive whole number.",
    );
  }
  if (maxChars > MAX_EMBEDDING_BATCH_CHARS) {
    throw new EmbeddingError(
      `The embedding batch character limit must be ${MAX_EMBEDDING_BATCH_CHARS} or fewer.`,
    );
  }

  return { maxTexts, maxChars };
}

/**
 * Splits texts into ordered batches without dropping or reordering any.
 *
 * A text longer than `maxChars` is placed alone rather than cut.
 */
export function chunkEmbeddingInputs(
  texts: readonly string[],
  options: EmbeddingBatchOptions = {},
): string[][] {
  const { maxTexts, maxChars } = normalizeBatchOptions(options);
  const batches: string[][] = [];
  let current: string[] = [];
  let characters = 0;

  const flush = (): void => {
    if (current.length > 0) batches.push(current);
    current = [];
    characters = 0;
  };

  for (const text of texts) {
    if (
      current.length > 0 &&
      (current.length >= maxTexts || characters + text.length > maxChars)
    ) {
      flush();
    }

    current.push(text);
    characters += text.length;

    if (current.length >= maxTexts) flush();
  }

  flush();
  return batches;
}

/**
 * Runs one embedder function per ordered batch and joins the results.
 *
 * A failed batch rejects the whole call: a caller never receives a short
 * result that silently omits the texts after the failure.
 */
export async function embedInBatches(
  runBatch: (texts: readonly string[]) => Promise<number[][]>,
  texts: readonly string[],
  options: EmbeddingBatchOptions = {},
): Promise<number[][]> {
  const batches = chunkEmbeddingInputs(texts, options);
  const vectors: number[][] = [];

  for (const batch of batches) {
    const result = await runBatch(batch);
    if (result.length !== batch.length) {
      throw new EmbeddingDimensionError(
        "The embedding model returned a different number of vectors than texts " +
          "in one batch, so nothing was used.",
      );
    }

    for (const vector of result) {
      vectors.push(assertEmbedding(vector, `Embedding ${vectors.length + 1}`));
    }
  }

  return vectors;
}

/** A problem producing or reading an embedding. */
export class EmbeddingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmbeddingError";
  }
}

/** The model is not configured in this deployment. */
export class EmbeddingUnavailableError extends EmbeddingError {
  constructor(message: string) {
    super(message);
    this.name = "EmbeddingUnavailableError";
  }
}

/** A vector was not exactly `EMBEDDING_DIMENSIONS` finite numbers. */
export class EmbeddingDimensionError extends EmbeddingError {
  constructor(message: string) {
    super(message);
    this.name = "EmbeddingDimensionError";
  }
}

/**
 * Checks one vector and returns it typed as numbers.
 *
 * The length check is exact: a shorter vector would be padded or rejected by
 * the database, and a longer one silently loses meaning if it is truncated.
 */
export function assertEmbedding(
  value: unknown,
  label = "The embedding",
): number[] {
  if (!Array.isArray(value)) {
    throw new EmbeddingDimensionError(`${label} is not a list of numbers.`);
  }

  if (value.length !== EMBEDDING_DIMENSIONS) {
    throw new EmbeddingDimensionError(
      `${label} has ${value.length} numbers, but this server requires exactly ` +
        `${EMBEDDING_DIMENSIONS}.`,
    );
  }

  for (const item of value) {
    if (typeof item !== "number" || !Number.isFinite(item)) {
      throw new EmbeddingDimensionError(
        `${label} contains a value that is not a finite number.`,
      );
    }
  }

  return value as number[];
}

/** Checks a batch: one vector per input text, each the right size. */
export function assertEmbeddings(
  value: unknown,
  expectedCount: number,
): number[][] {
  if (!Array.isArray(value) || value.length !== expectedCount) {
    throw new EmbeddingDimensionError(
      "The embedding model returned a different number of vectors than texts " +
        "it was given, so nothing was used.",
    );
  }

  return value.map((vector, index) =>
    assertEmbedding(vector, `Embedding ${index + 1}`),
  );
}

/** A stable 32-bit hash (FNV-1a), used to place a token in a vector. */
function hashToken(token: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < token.length; index += 1) {
    hash ^= token.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** A small, deterministic normalizer; it is not a linguistic stemmer. */
function stem(token: string): string {
  if (token.length > 4 && token.endsWith("ies")) {
    return `${token.slice(0, -3)}y`;
  }
  if (token.length > 4 && token.endsWith("ing")) return token.slice(0, -3);
  if (token.length > 4 && token.endsWith("ed")) return token.slice(0, -2);
  if (token.length > 3 && token.endsWith("s") && !token.endsWith("ss")) {
    return token.slice(0, -1);
  }
  return token;
}

/** Lowercase words and numbers, with a light stem. */
function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .normalize("NFKC")
    .split(/[^a-z0-9]+/)
    .filter((token) => token.length > 1)
    .map(stem);
}

/**
 * One deterministic vector for one text.
 *
 * The same text always gives the same vector, on every machine: tokens are
 * placed by a fixed hash and the result is L2-normalized. Adjacent-token
 * bigrams are added at half weight, so a phrase scores higher than the same
 * words scattered. It is a test double, not a model: it knows nothing about
 * meaning beyond shared words.
 */
export function deterministicEmbedding(text: string): number[] {
  const vector = new Array<number>(EMBEDDING_DIMENSIONS).fill(0);
  const tokens = tokenize(text);

  const add = (feature: string, weight: number): void => {
    const hash = hashToken(feature);
    const index = hash % EMBEDDING_DIMENSIONS;
    const sign = (hash >>> 16) & 1 ? 1 : -1;
    vector[index] = (vector[index] ?? 0) + sign * weight;
  };

  for (const token of tokens) add(`t:${token}`, 1);

  for (let index = 1; index < tokens.length; index += 1) {
    add(`b:${tokens[index - 1]}_${tokens[index]}`, 0.5);
  }

  // An empty or symbol-only text still gets one stable direction.
  if (tokens.length === 0) add(`raw:${text}`, 1);

  let length = 0;
  for (const value of vector) length += value * value;
  length = Math.sqrt(length);

  if (length === 0) {
    vector[0] = 1;
    return vector;
  }

  return vector.map((value) => value / length);
}

/**
 * The deterministic embedder for unit tests and CI.
 *
 * It always returns exactly `EMBEDDING_DIMENSIONS` numbers, and identical
 * input gives identical output. Production never selects it unless the
 * deployment explicitly sets `EMBEDDING_PROVIDER=test`.
 */
export const deterministicTestEmbedder: Embedder = async (texts) =>
  texts.map((text) => deterministicEmbedding(text));

/** The environment values embedding selection reads. */
export type EmbeddingEnv = {
  /** The Workers AI binding. It is absent until the deployment adds it. */
  AI?: Ai;
  /** `test` selects the deterministic embedder; anything else uses Workers AI. */
  EMBEDDING_PROVIDER?: string;
  /** Optional local batch bounds, as positive whole numbers. */
  EMBEDDING_BATCH_TEXTS?: string;
  EMBEDDING_BATCH_CHARS?: string;
};

/** Reads a positive whole-number setting, or the fallback when unset. */
function positiveIntegerSetting(
  value: unknown,
  fallback: number,
  name: string,
): number {
  if (value === undefined || value === null || value === "") return fallback;

  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new EmbeddingError(`${name} must be a positive whole number.`);
  }
  return parsed;
}

/**
 * Picks the embedder for this deployment, failing closed.
 *
 * An unknown provider value is refused rather than falling back to a model:
 * a typo in a test setting must not quietly call Workers AI.
 */
export function selectEmbedder(env: EmbeddingEnv): Embedder {
  const provider = (env.EMBEDDING_PROVIDER ?? "").trim().toLowerCase();

  if (provider === "test") return deterministicTestEmbedder;

  if (provider !== "" && provider !== "workers-ai") {
    throw new EmbeddingError(
      "The embedding provider setting is not one this server knows, so no " +
        "embedding was made.",
    );
  }

  const ai = env.AI;
  if (ai === undefined) {
    throw new EmbeddingUnavailableError(
      "Workers AI is not configured for this deployment, so search by " +
        "meaning is unavailable. Add the AI binding before using it.",
    );
  }

  return workersAiEmbedder(ai, {
    maxTexts: positiveIntegerSetting(
      env.EMBEDDING_BATCH_TEXTS,
      DEFAULT_EMBEDDING_BATCH_TEXTS,
      "EMBEDDING_BATCH_TEXTS",
    ),
    maxChars: positiveIntegerSetting(
      env.EMBEDDING_BATCH_CHARS,
      DEFAULT_EMBEDDING_BATCH_CHARS,
      "EMBEDDING_BATCH_CHARS",
    ),
  });
}

/**
 * The Workers AI embedder.
 *
 * Texts are sent in ordered batches. The response shape is checked rather
 * than trusted: `data` must be one array per input text in the batch, and
 * every array must pass the dimension check. A failed batch rejects the whole
 * call, so no partial result is returned.
 */
export function workersAiEmbedder(
  ai: Ai,
  options: EmbeddingBatchOptions = {},
): Embedder {
  return async (texts) =>
    embedInBatches(async (batch) => {
      let result: unknown;
      try {
        result = await ai.run(WORKERS_AI_EMBEDDING_MODEL, {
          text: [...batch],
        });
      } catch {
        throw new EmbeddingError(
          "The embedding model could not be reached, so nothing was searched. " +
            "Try again shortly.",
        );
      }

      const data =
        typeof result === "object" && result !== null && "data" in result
          ? (result as { data?: unknown }).data
          : undefined;

      return assertEmbeddings(data, batch.length);
    }, texts, options);
}

/**
 * Cosine similarity, from -1 to 1. Used by the in-memory evaluation; the
 * database computes the same value as `1 - (embedding <=> $2::vector)`.
 */
export function cosineSimilarity(
  left: readonly number[],
  right: readonly number[],
): number {
  if (left.length !== right.length || left.length === 0) {
    throw new EmbeddingDimensionError(
      "Two vectors can only be compared when they have the same size.",
    );
  }

  let dot = 0;
  let leftLength = 0;
  let rightLength = 0;

  for (let index = 0; index < left.length; index += 1) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    dot += a * b;
    leftLength += a * a;
    rightLength += b * b;
  }

  if (leftLength === 0 || rightLength === 0) return 0;
  return dot / (Math.sqrt(leftLength) * Math.sqrt(rightLength));
}

/** A safe message for a failed embedding, never the text or the model output. */
export function embeddingFailureMessage(error: unknown): string {
  if (error instanceof EmbeddingError) return error.message;
  return (
    "The embedding step failed, so nothing was searched or saved. Try again " +
    "shortly."
  );
}
