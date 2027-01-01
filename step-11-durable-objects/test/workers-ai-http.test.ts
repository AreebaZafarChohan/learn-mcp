import { describe, expect, it } from "vitest";
import {
  EmbeddingDimensionError,
  EmbeddingError,
  chunkEmbeddingInputs,
} from "../src/embeddings";
import {
  createHttpEmbedder,
  DEFAULT_HTTP_TIMEOUT_MS,
  DEFAULT_MAX_ATTEMPTS,
} from "../scripts/workers-ai-http";

/**
 * Unit tests for the Node HTTP embedding client. A fake fetch records the
 * requests; no socket is opened and no Workers AI endpoint is contacted.
 */

type FetchCall = { input: string; init: RequestInit };
type FakeFetch = typeof fetch & { calls: FetchCall[] };

function fakeFetch(
  handler: (call: FetchCall, index: number) => Response | Promise<Response>,
): FakeFetch {
  const calls: FetchCall[] = [];

  const implementation = async (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const call = { input: String(input), init: init ?? {} };
    calls.push(call);
    return handler(call, calls.length - 1);
  };

  return Object.assign(implementation, { calls }) as unknown as FakeFetch;
}

function textsOf(call: FetchCall): string[] {
  if (typeof call.init.body !== "string") {
    throw new Error("The test expected a string request body.");
  }
  return (JSON.parse(call.init.body) as { text: string[] }).text;
}

function jsonResponse(
  body: unknown,
  status = 200,
  headers: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

function successResponse(call: FetchCall): Response {
  const texts = textsOf(call);
  return jsonResponse({
    result: {
      data: texts.map((text) => {
        const vector = new Array(1024).fill(0);
        vector[0] = text.length;
        return vector;
      }),
    },
  });
}

const fastSleep = async (): Promise<void> => undefined;

describe("batch configuration", () => {
  it("uses the defaults: 8 texts per request", async () => {
    const fetchImpl = fakeFetch((call) => successResponse(call));
    const embed = createHttpEmbedder({
      accountId: "account",
      apiToken: "token",
      fetchImpl,
      sleep: fastSleep,
    });

    await embed(Array.from({ length: 9 }, (_, index) => `text-${index}`));

    expect(fetchImpl.calls.map((call) => textsOf(call).length)).toEqual([8, 1]);
    expect(chunkEmbeddingInputs(Array.from({ length: 9 }, String))).toHaveLength(2);
  });

  it("passes a batch override through to each request", async () => {
    const fetchImpl = fakeFetch((call) => successResponse(call));
    const embed = createHttpEmbedder({
      accountId: "account",
      apiToken: "token",
      fetchImpl,
      batch: { maxTexts: 2 },
      sleep: fastSleep,
    });

    const vectors = await embed(["a", "b", "c", "d", "e"]);

    expect(fetchImpl.calls.map((call) => textsOf(call).length)).toEqual([2, 2, 1]);
    expect(vectors).toHaveLength(5);
  });

  it("refuses invalid batch settings", async () => {
    for (const batch of [
      { maxTexts: 0 },
      { maxTexts: 65 },
      { maxChars: 0 },
      { maxChars: 64_001 },
    ]) {
      const embed = createHttpEmbedder({
        accountId: "account",
        apiToken: "token",
        fetchImpl: fakeFetch((call) => successResponse(call)),
        batch,
        sleep: fastSleep,
      });

      await expect(embed(["a"])).rejects.toThrow(EmbeddingError);
    }
  });
});

describe("timeout and retry", () => {
  it("aborts a hanging request and reports a timeout", async () => {
    const fetchImpl = fakeFetch(
      (call) =>
        new Promise<Response>((_, reject) => {
          const signal = call.init.signal;
          if (!(signal instanceof AbortSignal)) {
            reject(new Error("no signal"));
            return;
          }
          signal.addEventListener("abort", () => reject(new Error("aborted")));
        }),
    );

    const embed = createHttpEmbedder({
      accountId: "account",
      apiToken: "token",
      fetchImpl,
      timeoutMs: 5,
      maxAttempts: 1,
      sleep: fastSleep,
    });

    await expect(embed(["a"])).rejects.toThrow(/timed out/);
    expect(fetchImpl.calls).toHaveLength(1);
  });

  it("retries HTTP 429 and respects a bounded Retry-After", async () => {
    let calls = 0;
    const fetchImpl = fakeFetch((call) => {
      calls += 1;
      return calls === 1
        ? new Response("", { status: 429, headers: { "retry-after": "120" } })
        : successResponse(call);
    });
    const delays: number[] = [];

    const embed = createHttpEmbedder({
      accountId: "account",
      apiToken: "token",
      fetchImpl,
      maxAttempts: 2,
      baseDelayMs: 10,
      maxDelayMs: 1_000,
      maxRetryAfterMs: 500,
      random: () => 1,
      sleep: async (milliseconds) => {
        delays.push(milliseconds);
      },
    });

    await expect(embed(["a"])).resolves.toHaveLength(1);
    expect(fetchImpl.calls).toHaveLength(2);
    expect(delays).toEqual([500]);
  });

  it("retries a transient 5xx", async () => {
    let calls = 0;
    const fetchImpl = fakeFetch((call) => {
      calls += 1;
      return calls === 1
        ? new Response("", { status: 503 })
        : successResponse(call);
    });

    const embed = createHttpEmbedder({
      accountId: "account",
      apiToken: "token",
      fetchImpl,
      maxAttempts: 2,
      sleep: fastSleep,
    });

    await expect(embed(["a"])).resolves.toHaveLength(1);
    expect(fetchImpl.calls).toHaveLength(2);
  });

  it("does not retry an authentication failure", async () => {
    const fetchImpl = fakeFetch(
      () => new Response("secret-echo-body", { status: 401 }),
    );

    const embed = createHttpEmbedder({
      accountId: "account",
      apiToken: "super-secret-token",
      fetchImpl,
      maxAttempts: 3,
      sleep: fastSleep,
    });

    await expect(embed(["a"])).rejects.toThrow(/401/);
    expect(fetchImpl.calls).toHaveLength(1);
  });

  it("stops at the strict retry limit", async () => {
    const fetchImpl = fakeFetch(() => new Response("", { status: 503 }));
    const delays: number[] = [];

    const embed = createHttpEmbedder({
      accountId: "account",
      apiToken: "token",
      fetchImpl,
      maxAttempts: 3,
      baseDelayMs: 10,
      random: () => 0.5,
      sleep: async (milliseconds) => {
        delays.push(milliseconds);
      },
    });

    await expect(embed(["a"])).rejects.toThrow(/unavailable/);
    expect(fetchImpl.calls).toHaveLength(3);
    expect(delays).toHaveLength(2);
  });

  it("does not retry a malformed successful response", async () => {
    const fetchImpl = fakeFetch(
      () => new Response("not json", { status: 200 }),
    );

    const embed = createHttpEmbedder({
      accountId: "account",
      apiToken: "token",
      fetchImpl,
      maxAttempts: 3,
      sleep: fastSleep,
    });

    await expect(embed(["a"])).rejects.toThrow(/invalid JSON/);
    expect(fetchImpl.calls).toHaveLength(1);
  });

  it("does not retry a dimension mismatch", async () => {
    const fetchImpl = fakeFetch(() =>
      jsonResponse({ result: { data: [new Array(768).fill(0)] } }),
    );

    const embed = createHttpEmbedder({
      accountId: "account",
      apiToken: "token",
      fetchImpl,
      maxAttempts: 3,
      sleep: fastSleep,
    });

    await expect(embed(["a"])).rejects.toThrow(EmbeddingDimensionError);
    expect(fetchImpl.calls).toHaveLength(1);
  });
});

describe("error safety", () => {
  it("never includes the token or the response body", async () => {
    const token = "super-secret-token";
    const fetchImpl = fakeFetch(
      () => new Response("secret-echo-body", { status: 401 }),
    );
    const embed = createHttpEmbedder({
      accountId: "account",
      apiToken: token,
      fetchImpl,
      sleep: fastSleep,
    });

    let message = "";
    try {
      await embed(["a"]);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).not.toContain(token);
    expect(message).not.toContain("secret-echo-body");
    expect(message).toContain("401");
  });

  it("drops a network error's message", async () => {
    const token = "super-secret-token";
    const fetchImpl = fakeFetch(() => {
      throw new Error(`connection failed using ${token}`);
    });
    const embed = createHttpEmbedder({
      accountId: "account",
      apiToken: token,
      fetchImpl,
      sleep: fastSleep,
    });

    let message = "";
    try {
      await embed(["a"]);
    } catch (error) {
      message = error instanceof Error ? error.message : String(error);
    }

    expect(message).not.toContain(token);
    expect(message).toContain("could not be reached");
  });
});

describe("persistence boundary", () => {
  it("leaves nothing to write after the retries are exhausted", async () => {
    const fetchImpl = fakeFetch(() => new Response("", { status: 503 }));
    const embed = createHttpEmbedder({
      accountId: "account",
      apiToken: "token",
      fetchImpl,
      batch: { maxTexts: 2 },
      maxAttempts: 2,
      sleep: fastSleep,
    });

    const writes: string[] = [];

    await expect(
      (async () => {
        const vectors = await embed(["a", "b", "c"]);
        for (const vector of vectors) writes.push(String(vector[0]));
      })(),
    ).rejects.toThrow();

    expect(writes).toEqual([]);
  });
});

describe("defaults", () => {
  it("documents a bounded default timeout and attempt count", () => {
    expect(DEFAULT_HTTP_TIMEOUT_MS).toBe(30_000);
    expect(DEFAULT_MAX_ATTEMPTS).toBe(3);
  });
});
