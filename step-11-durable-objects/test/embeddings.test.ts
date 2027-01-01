import { describe, expect, it } from "vitest";
import {
  assertEmbedding,
  chunkEmbeddingInputs,
  cosineSimilarity,
  deterministicEmbedding,
  deterministicTestEmbedder,
  embedInBatches,
  EMBEDDING_DIMENSIONS,
  EmbeddingDimensionError,
  EmbeddingUnavailableError,
  EmbeddingError,
  selectEmbedder,
  workersAiEmbedder,
} from "../src/embeddings";

/**
 * Unit tests for the embedding layer. They prove the dimension contract,
 * determinism and selection. They prove nothing about the real model's quality.
 */

describe("the embedding contract", () => {
  it("always returns exactly 1,024 finite numbers from the test embedder", async () => {
    const [vector] = await deterministicTestEmbedder([
      "a policy about returns",
      "",
    ]);

    expect(vector).toHaveLength(EMBEDDING_DIMENSIONS);
    expect(vector?.every((value) => Number.isFinite(value))).toBe(true);
  });

  it("is deterministic for identical text", () => {
    expect(deterministicEmbedding("same words here")).toEqual(
      deterministicEmbedding("same words here"),
    );
  });

  it("gives different texts different vectors", () => {
    expect(deterministicEmbedding("discount policy")).not.toEqual(
      deterministicEmbedding("credit terms"),
    );
  });

  it("refuses a vector of the wrong size", () => {
    expect(() => assertEmbedding(new Array(768).fill(0))).toThrow(
      EmbeddingDimensionError,
    );
    expect(() => assertEmbedding([...new Array(1024).fill(0), 1])).toThrow(
      EmbeddingDimensionError,
    );
  });

  it("refuses a non-finite value", () => {
    const vector = new Array(1024).fill(0);
    vector[10] = Number.NaN;
    expect(() => assertEmbedding(vector)).toThrow(EmbeddingDimensionError);
  });

  it("computes cosine similarity from -1 to 1", () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBe(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0);
    expect(cosineSimilarity([1, 0], [-1, 0])).toBe(-1);
  });
});

describe("choosing the embedder", () => {
  it("uses the deterministic embedder when the test provider is set", () => {
    expect(selectEmbedder({ EMBEDDING_PROVIDER: "test" })).toBe(
      deterministicTestEmbedder,
    );
  });

  it("refuses to run without Workers AI in production", () => {
    expect(() => selectEmbedder({})).toThrow(EmbeddingUnavailableError);
  });

  it("refuses an unknown provider instead of falling back", () => {
    expect(() => selectEmbedder({ EMBEDDING_PROVIDER: "typo" })).toThrow(
      EmbeddingError,
    );
  });

  it("validates the Workers AI response's dimensions", async () => {
    const goodAi = {
      run: async () => ({ data: [new Array(1024).fill(0.5)] }),
    } as unknown as Ai;
    await expect(
      workersAiEmbedder(goodAi)(["hello"]),
    ).resolves.toHaveLength(1);

    const shortAi = {
      run: async () => ({ data: [new Array(768).fill(0.5)] }),
    } as unknown as Ai;
    await expect(workersAiEmbedder(shortAi)(["hello"])).rejects.toThrow(
      EmbeddingDimensionError,
    );
  });

  it("turns a model failure into a safe message", async () => {
    const failingAi = {
      run: async () => {
        throw new Error("upstream said: secret-looking detail");
      },
    } as unknown as Ai;

    await expect(workersAiEmbedder(failingAi)(["hello"])).rejects.toThrow(
      /could not be reached/,
    );
  });
});

describe("embedding batches", () => {
  it("splits by text count and preserves order", () => {
    const texts = Array.from({ length: 20 }, (_, index) => `text-${index}`);
    const batches = chunkEmbeddingInputs(texts, {
      maxTexts: 8,
      maxChars: 64_000,
    });

    expect(batches.map((batch) => batch.length)).toEqual([8, 8, 4]);
    expect(batches.flat()).toEqual(texts);
  });

  it("splits by characters and never truncates a long text", () => {
    const long = "d".repeat(20);
    const batches = chunkEmbeddingInputs(
      ["aaaaa", "bbbbb", "cccccc", long],
      { maxTexts: 10, maxChars: 12 },
    );

    expect(batches).toEqual([["aaaaa", "bbbbb"], ["cccccc"], [long]]);
  });

  it("runs every batch and joins the vectors in input order", async () => {
    const calls: string[][] = [];

    const vectors = await embedInBatches(
      async (batch) => {
        calls.push([...batch]);
        return batch.map((text) => {
          const vector = new Array(1024).fill(0);
          vector[0] = Number(text);
          return vector;
        });
      },
      ["0", "1", "2", "3", "4"],
      { maxTexts: 2 },
    );

    expect(calls.map((batch) => batch.length)).toEqual([2, 2, 1]);
    expect(vectors.map((vector) => vector[0])).toEqual([0, 1, 2, 3, 4]);
  });

  it("rejects the whole call when a later batch fails", async () => {
    let calls = 0;

    await expect(
      embedInBatches(
        async (batch) => {
          calls += 1;
          if (calls === 2) throw new Error("second batch failed");
          return batch.map(() => new Array(1024).fill(0));
        },
        ["a", "b", "c"],
        { maxTexts: 1 },
      ),
    ).rejects.toThrow("second batch failed");
  });

  it("refuses a batch that returns the wrong number of vectors", async () => {
    await expect(embedInBatches(async () => [], ["a"])).rejects.toThrow(
      EmbeddingDimensionError,
    );
  });

  it("validates every vector's dimensions inside the batch", async () => {
    await expect(
      embedInBatches(
        async (batch) => batch.map(() => new Array(1023).fill(0)),
        ["a"],
      ),
    ).rejects.toThrow(EmbeddingDimensionError);
  });

  it("sends Workers AI requests in batches and keeps the order", async () => {
    const calls: string[][] = [];
    const ai = {
      run: async (_model: string, input: { text: string[] }) => {
        calls.push([...input.text]);
        return {
          data: input.text.map((_, index) => {
            const vector = new Array(1024).fill(0);
            vector[0] = calls.length * 10 + index;
            return vector;
          }),
        };
      },
    } as unknown as Ai;

    const vectors = await workersAiEmbedder(ai, { maxTexts: 2 })([
      "a",
      "b",
      "c",
      "d",
      "e",
    ]);

    expect(calls.map((batch) => batch.length)).toEqual([2, 2, 1]);
    expect(vectors.map((vector) => vector[0])).toEqual([10, 11, 20, 21, 30]);
  });

  it("refuses an invalid configured batch size", () => {
    expect(() =>
      selectEmbedder({
        AI: {} as Ai,
        EMBEDDING_PROVIDER: "workers-ai",
        EMBEDDING_BATCH_TEXTS: "0",
      }),
    ).toThrow(EmbeddingError);
  });
});
