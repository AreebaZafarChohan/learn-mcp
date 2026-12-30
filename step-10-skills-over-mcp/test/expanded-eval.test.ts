import { describe, expect, it } from "vitest";
import expandedRaw from "../evals/expanded-retrieval.json?raw";
import questionsRaw from "../evals/retrieval.json?raw";
import { EVAL_POLICIES } from "../evals/policies";
import { deterministicTestEmbedder } from "../src/embeddings";
import {
  expandedQuestionFileSchema,
  expandedQuestionSchema,
  ExpandedEvalError,
  runExpandedRetrievalEval,
  splitExpandedQuestions,
  validateExpandedQuestionFile,
  validateExpandedSplit,
  type ExpandedQuestion,
} from "../src/expanded-eval";

/**
 * Deterministic tests for the expanded dataset. No Workers AI and no Neon:
 * the embedder is the fixed test double and the corpus is the fixture set.
 */

const dataset = expandedQuestionFileSchema.parse(JSON.parse(expandedRaw));

/** The canonical baseline hash: formatting changes do not matter, content does. */
const BASELINE_SHA256 =
  "ec8361d5884b8e734b02f739e0c7a6938a31ffa9b4592d73a4fdcb71afa415f9";

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function cloneQuestions(): ExpandedQuestion[] {
  return structuredClone(dataset.questions);
}

describe("the expanded dataset schema", () => {
  it("has at least 50 valid questions", () => {
    expect(dataset.version).toBe(1);
    expect(dataset.questions.length).toBeGreaterThanOrEqual(50);
    expect(() =>
      validateExpandedQuestionFile(dataset, EVAL_POLICIES),
    ).not.toThrow();
  });

  it("has unique IDs and question texts", () => {
    const ids = new Set(dataset.questions.map((item) => item.id));
    const texts = new Set(
      dataset.questions.map((item) =>
        item.question.toLowerCase().replace(/\s+/g, " ").trim(),
      ),
    );

    expect(ids.size).toBe(dataset.questions.length);
    expect(texts.size).toBe(dataset.questions.length);

    const duplicated = cloneQuestions();
    duplicated[1]!.id = duplicated[0]!.id;
    expect(() =>
      validateExpandedQuestionFile(
        { ...dataset, questions: duplicated },
        EVAL_POLICIES,
      ),
    ).toThrow(/Duplicate question ID/);
  });

  it("accepts only the two known companies", () => {
    expect(
      expandedQuestionSchema.safeParse({
        ...dataset.questions[0],
        companyId: "other",
      }).success,
    ).toBe(false);
  });

  it("refuses an unknown document or an out-of-range line", () => {
    const unknown = cloneQuestions();
    const first = unknown.find(
      (item) => item.expected.outcome === "answerable",
    )!;
    first.expected = {
      outcome: "answerable",
      documentId: "not-a-document",
      line: 1,
    };

    expect(() =>
      validateExpandedQuestionFile(
        { ...dataset, questions: unknown },
        EVAL_POLICIES,
      ),
    ).toThrow(/unknown document/);

    const outOfRange = cloneQuestions();
    const second = outOfRange.find(
      (item) => item.expected.outcome === "answerable",
    )!;
    second.expected = {
      outcome: "answerable",
      documentId: "discounts",
      line: 999,
    };

    expect(() =>
      validateExpandedQuestionFile(
        { ...dataset, questions: outOfRange },
        EVAL_POLICIES,
      ),
    ).toThrow(/outside/);
  });

  it("refuses a paraphrase labelled as abstention", () => {
    const altered = cloneQuestions();
    const paraphrase = altered.find((item) => item.category === "paraphrase")!;
    paraphrase.expected = { outcome: "abstain" };

    expect(() =>
      validateExpandedQuestionFile(
        { ...dataset, questions: altered },
        EVAL_POLICIES,
      ),
    ).toThrow(ExpandedEvalError);
  });

  it("refuses a malformed answerable citation at the schema level", () => {
    const question = dataset.questions.find(
      (item) => item.expected.outcome === "answerable",
    )!;

    expect(
      expandedQuestionSchema.safeParse({
        ...question,
        expected: { outcome: "answerable", documentId: "discounts" },
      }).success,
    ).toBe(false);
    expect(
      expandedQuestionSchema.safeParse({
        ...question,
        expected: { outcome: "answerable", documentId: "discounts", line: 0 },
      }).success,
    ).toBe(false);
  });
});

describe("the grouped split", () => {
  const split = splitExpandedQuestions(dataset.questions);

  it("is stable across runs", () => {
    expect([...split.entries()]).toEqual([
      ...splitExpandedQuestions(dataset.questions).entries(),
    ]);
  });

  it("keeps every topic group in one subset", () => {
    expect(() =>
      validateExpandedSplit(dataset.questions, split),
    ).not.toThrow();

    const byGroup = new Map<string, Set<string>>();
    for (const question of dataset.questions) {
      const set = byGroup.get(question.topicGroup) ?? new Set();
      set.add(split.get(question.id)!);
      byGroup.set(question.topicGroup, set);
    }

    for (const assignment of byGroup.values()) {
      expect(assignment.size).toBe(1);
    }
  });

  it("represents both companies and both outcomes in each subset", () => {
    for (const subset of ["calibration", "held-out"] as const) {
      const own = dataset.questions.filter(
        (item) => split.get(item.id) === subset,
      );

      expect(own.some((item) => item.companyId === "acme")).toBe(true);
      expect(own.some((item) => item.companyId === "northwind")).toBe(true);
      expect(own.some((item) => item.expected.outcome === "answerable")).toBe(
        true,
      );
      expect(own.some((item) => item.expected.outcome === "abstain")).toBe(
        true,
      );
    }
  });

  it("refuses a split that puts one topic group in both subsets", () => {
    const group = [...new Set(dataset.questions.map((item) => item.topicGroup))]
      .find(
        (key) =>
          dataset.questions.filter((item) => item.topicGroup === key).length > 1,
      )!;
    const broken = new Map(split);
    const member = dataset.questions.find(
      (item) => item.topicGroup === group,
    )!;
    broken.set(
      member.id,
      split.get(member.id) === "calibration" ? "held-out" : "calibration",
    );

    expect(() => validateExpandedSplit(dataset.questions, broken)).toThrow(
      /appears in both subsets/,
    );
  });
});

describe("the original baseline", () => {
  it("is unchanged", async () => {
    const canonical = JSON.stringify(JSON.parse(questionsRaw));
    await expect(sha256(canonical)).resolves.toBe(BASELINE_SHA256);
  });
});

describe("expanded diagnostics", () => {
  it("runs in memory and keeps scores and margins consistent", async () => {
    const report = await runExpandedRetrievalEval({
      file: dataset,
      policies: EVAL_POLICIES,
      embedder: deterministicTestEmbedder,
      threshold: 0.3,
    });

    expect(report.details).toHaveLength(dataset.questions.length);

    for (const detail of report.details) {
      expect(detail.candidates.length).toBeLessThanOrEqual(3);
      expect(detail.candidates.map((item) => item.rank)).toEqual(
        detail.candidates.map((_, index) => index + 1),
      );
      expect(detail.bestSimilarity).toBe(
        detail.candidates[0]?.similarity ?? null,
      );
      expect(detail.bestSecondMargin).toBe(
        detail.bestSimilarity === null ||
          detail.secondBestSimilarity === null
          ? null
          : detail.bestSimilarity - detail.secondBestSimilarity,
      );
    }

    for (const subset of ["calibration", "held-out"] as const) {
      const metrics = report.bySplit[subset];
      expect(metrics.overall.answerable.total).toBeGreaterThan(0);
      expect(metrics.overall.abstention.total).toBeGreaterThan(0);
      expect(metrics.byCompany.acme.answerable.total).toBeGreaterThan(0);
      expect(metrics.byCompany.northwind.answerable.total).toBeGreaterThan(0);
      expect(metrics.byCategory.paraphrase.total).toBeGreaterThan(0);
      expect(metrics.byCategory["off-topic"].total).toBeGreaterThan(0);
      expect(metrics.byCategory["similar-but-unsupported"].total).toBeGreaterThan(
        0,
      );
    }
  });
});
