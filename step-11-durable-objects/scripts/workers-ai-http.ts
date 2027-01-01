/**
 * Workers AI embeddings over HTTP, for Node scripts.
 *
 * The Worker uses the `AI` binding instead; a script outside the Worker has no
 * binding, so it calls the same model through the REST API with an API token.
 * The token and account ID are supplied by the caller and never printed.
 *
 * Requests are batched, bounded by a timeout, and retried a small number of
 * times for transient failures. Errors never carry the token, headers or the
 * response body.
 */

import {
  assertEmbeddings,
  embedInBatches,
  EmbeddingError,
  WORKERS_AI_EMBEDDING_MODEL,
  type Embedder,
  type EmbeddingBatchOptions,
} from "../src/embeddings.ts";

/** A request that may be retried, with an optional server hint in milliseconds. */
class RetryableEmbeddingError extends EmbeddingError {
  readonly retryAfterMs: number | undefined;

  constructor(message: string, retryAfterMs?: number) {
    super(message);
    this.name = "RetryableEmbeddingError";
    this.retryAfterMs = retryAfterMs;
  }
}

export const DEFAULT_HTTP_TIMEOUT_MS = 30_000;
export const MAX_HTTP_TIMEOUT_MS = 120_000;
export const DEFAULT_MAX_ATTEMPTS = 3;
export const MAX_MAX_ATTEMPTS = 5;
export const DEFAULT_RETRY_BASE_MS = 250;
export const DEFAULT_RETRY_MAX_MS = 2_000;
export const DEFAULT_MAX_RETRY_AFTER_MS = 2_000;
export const MAX_RETRY_SETTING_MS = 30_000;

/** Statuses that are worth retrying; other 4xx values are permanent. */
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

export type HttpEmbeddingOptions = {
  accountId: string;
  apiToken: string;
  fetchImpl?: typeof fetch;
  /** Local batch bounds; the defaults keep one request small. */
  batch?: EmbeddingBatchOptions;
  /** Whole-request timeout, including reading the body. */
  timeoutMs?: number;
  /** Total attempts, including the first. Strictly bounded. */
  maxAttempts?: number;
  /** First backoff, doubled per attempt. */
  baseDelayMs?: number;
  /** Ceiling for one backoff. */
  maxDelayMs?: number;
  /** Ceiling applied to a server's Retry-After hint. */
  maxRetryAfterMs?: number;
  /** Injected for tests; defaults to a real timer. */
  sleep?: (milliseconds: number) => Promise<void>;
  /** Injected for tests; defaults to Math.random. */
  random?: () => number;
};

function boundedInteger(
  value: number | undefined,
  fallback: number,
  name: string,
  minimum: number,
  maximum: number,
): number {
  const resolved = value ?? fallback;
  if (!Number.isInteger(resolved) || resolved < minimum || resolved > maximum) {
    throw new EmbeddingError(
      `${name} must be a whole number from ${minimum} to ${maximum}.`,
    );
  }
  return resolved;
}

/**
 * Reads Retry-After as milliseconds: seconds or an HTTP date.
 *
 * An unparseable value is ignored; the caller's exponential backoff still
 * applies. The result is capped by the caller.
 */
export function parseRetryAfterMs(
  value: string | null,
  now: number = Date.now(),
): number | undefined {
  const trimmed = value?.trim();
  if (trimmed === undefined || trimmed === "") return undefined;

  if (/^\d+$/.test(trimmed)) return Number(trimmed) * 1_000;

  const date = Date.parse(trimmed);
  if (Number.isNaN(date)) return undefined;
  return Math.max(0, date - now);
}

/**
 * Builds an HTTP embedder for `@cf/baai/bge-m3`.
 *
 * A failed request, a refusal or a malformed response becomes one safe
 * `EmbeddingError`. The API token is only in the request header.
 */
export function createHttpEmbedder(options: HttpEmbeddingOptions): Embedder {
  const fetchImpl = options.fetchImpl ?? fetch;
  const accountId = options.accountId.trim();
  const apiToken = options.apiToken.trim();

  if (accountId === "" || apiToken === "") {
    throw new EmbeddingError(
      "The Workers AI account ID or API token is not configured.",
    );
  }

  const timeoutMs = boundedInteger(
    options.timeoutMs,
    DEFAULT_HTTP_TIMEOUT_MS,
    "The embedding timeout",
    1,
    MAX_HTTP_TIMEOUT_MS,
  );
  const maxAttempts = boundedInteger(
    options.maxAttempts,
    DEFAULT_MAX_ATTEMPTS,
    "The embedding attempt count",
    1,
    MAX_MAX_ATTEMPTS,
  );
  const baseDelayMs = boundedInteger(
    options.baseDelayMs,
    DEFAULT_RETRY_BASE_MS,
    "The embedding retry base delay",
    1,
    MAX_RETRY_SETTING_MS,
  );
  const maxDelayMs = boundedInteger(
    options.maxDelayMs,
    DEFAULT_RETRY_MAX_MS,
    "The embedding retry maximum delay",
    1,
    MAX_RETRY_SETTING_MS,
  );
  const maxRetryAfterMs = boundedInteger(
    options.maxRetryAfterMs,
    DEFAULT_MAX_RETRY_AFTER_MS,
    "The embedding Retry-After maximum",
    0,
    MAX_RETRY_SETTING_MS,
  );
  const sleep =
    options.sleep ??
    ((milliseconds: number) =>
      new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
  const random = options.random ?? Math.random;

  const url =
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}` +
    `/ai/run/${WORKERS_AI_EMBEDDING_MODEL}`;

  /** One attempt. Retryable problems throw the retryable error. */
  async function attempt(texts: readonly string[]): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      let response: Response;
      try {
        response = await fetchImpl(url, {
          method: "POST",
          headers: {
            authorization: `Bearer ${apiToken}`,
            "content-type": "application/json",
          },
          body: JSON.stringify({ text: [...texts] }),
          signal: controller.signal,
        });
      } catch {
        if (controller.signal.aborted) {
          throw new RetryableEmbeddingError(
            "The embedding request timed out.",
          );
        }
        throw new RetryableEmbeddingError(
          "The embedding model could not be reached from this machine.",
        );
      }

      if (!response.ok) {
        if (RETRYABLE_STATUS.has(response.status)) {
          throw new RetryableEmbeddingError(
            `The embedding service was unavailable (HTTP ${response.status}).`,
            parseRetryAfterMs(response.headers.get("retry-after")),
          );
        }

        // The status is useful; the body can echo the request, so it is dropped.
        throw new EmbeddingError(
          `The embedding request was refused (HTTP ${response.status}).`,
        );
      }

      let body: unknown;
      try {
        body = await response.json();
      } catch {
        if (controller.signal.aborted) {
          throw new RetryableEmbeddingError(
            "The embedding request timed out.",
          );
        }
        throw new EmbeddingError("The embedding model returned invalid JSON.");
      }

      const data =
        typeof body === "object" && body !== null && "result" in body
          ? (body as { result?: { data?: unknown } }).result?.data
          : undefined;

      if (data === undefined) {
        throw new EmbeddingError(
          "The embedding model returned an unexpected response.",
        );
      }

      return data;
    } finally {
      clearTimeout(timer);
    }
  }

  /** The bounded backoff for one failed attempt. */
  function retryDelay(attemptNumber: number, retryAfterMs?: number): number {
    const exponential = Math.min(
      maxDelayMs,
      baseDelayMs * 2 ** (attemptNumber - 1),
    );
    const jitter = 0.5 + Math.min(1, Math.max(0, random())) * 0.5;
    const jittered = Math.round(exponential * jitter);
    const retryAfter =
      retryAfterMs === undefined
        ? 0
        : Math.min(retryAfterMs, maxRetryAfterMs);

    return Math.min(maxDelayMs, Math.max(jittered, retryAfter));
  }

  /** One batch with bounded retries, then dimension validation. */
  async function requestBatch(texts: readonly string[]): Promise<number[][]> {
    for (let attemptNumber = 1; attemptNumber <= maxAttempts; attemptNumber += 1) {
      try {
        const data = await attempt(texts);
        // A malformed shape or a wrong dimension is never retried.
        return assertEmbeddings(data, texts.length);
      } catch (error) {
        if (
          !(error instanceof RetryableEmbeddingError) ||
          attemptNumber >= maxAttempts
        ) {
          throw error;
        }

        await sleep(retryDelay(attemptNumber, error.retryAfterMs));
      }
    }

    // The loop either returns or throws; this keeps the type complete.
    throw new EmbeddingError("The embedding request failed.");
  }

  return async (texts) => embedInBatches(requestBatch, texts, options.batch ?? {});
}
