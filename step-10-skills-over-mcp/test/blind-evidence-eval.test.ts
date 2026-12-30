import { describe, expect, it } from "vitest";
import blindRaw from "../evals/blind-evidence-retrieval.json?raw";
import manifestRaw from "../evals/blind-evidence-manifest.json?raw";
import { EVAL_POLICIES } from "../evals/policies";
import combinedRaw from "../src/combined-decision.ts?raw";
import validatorRaw from "../src/evidence-validation.ts?raw";
import {
  blindQuestionFileSchema,
  blindQuestionSchema,
  deduplicateBlindQuestions,
  runBlindEvidenceEval,
  selectBlindCandidates,
  toEvidenceInput,
  validateBlindQuestionFile,
  type BlindQuestionFile,
} from "../src/blind-evidence-eval";

/**
 * Deterministic tests for the blind harness. No Workers AI and no Neon: the
 * candidates come from the fixture corpus with the test embedder.
 */

const dataset = blindQuestionFileSchema.parse(JSON.parse(blindRaw));

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(text),
  );
  return [...new Uint8Array(digest)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function run(file: BlindQuestionFile = dataset) {
  return runBlindEvidenceEval(file, EVAL_POLICIES, { manifestVerified: true });
}

describe("the blind dataset", () => {
  it("is valid, has at least 40 patterns and covers every category", () => {
    expect(dataset.questions.length).toBeGreaterThanOrEqual(40);
    expect(() => validateBlindQuestionFile(dataset, EVAL_POLICIES)).not.toThrow();

    for (const companyId of ["acme", "northwind"] as const) {
      const own = dataset.questions.filter((item) => item.companyId === companyId);
      expect(own.length).toBeGreaterThanOrEqual(20);
    }

    const categories = new Set(dataset.questions.map((item) => item.category));
    expect(categories.size).toBe(10);
  });

  it("refuses duplicate IDs", () => {
    const copy = structuredClone(dataset);
    copy.questions[1]!.id = copy.questions[0]!.id;

    expect(() => validateBlindQuestionFile(copy, EVAL_POLICIES)).toThrow(
      /Duplicate question ID/,
    );
  });

  it("refuses duplicate normalized question text", () => {
    const copy = structuredClone(dataset);
    copy.questions[1]!.id = "a-different-id";
    copy.questions[1]!.question = copy.questions[0]!.question
      .toUpperCase()
      .replace(/\s+/g, "  ");

    expect(() => validateBlindQuestionFile(copy, EVAL_POLICIES)).toThrow(
      /Duplicate question text/,
    );
  });

  it("refuses an invalid company at the schema level", () => {
    expect(
      blindQuestionSchema.safeParse({
        ...dataset.questions[0],
        companyId: "other",
      }).success,
    ).toBe(false);
  });

  it("refuses an unknown document reference", () => {
    const copy = structuredClone(dataset);
    const answerable = copy.questions.find(
      (item) => item.expected.classification !== "abstain",
    )!;
    if (answerable.expected.classification === "abstain") {
      throw new Error("fixture error");
    }
    answerable.expected.documentId = "not-a-document";

    expect(() => validateBlindQuestionFile(copy, EVAL_POLICIES)).toThrow(
      /unknown document/,
    );
  });
});

describe("label separation", () => {
  it("hands the validator no expected label, category or rationale", () => {
    const candidates = selectBlindCandidates(dataset.questions[0]!, EVAL_POLICIES);
    const input = toEvidenceInput(dataset.questions[0]!, candidates);

    expect(Object.keys(input).sort()).toEqual([
      "candidates",
      "companyId",
      "question",
    ]);
    for (const candidate of input.candidates) {
      expect(Object.keys(candidate).sort()).toEqual([
        "companyId",
        "content",
        "documentId",
        "line",
        "similarity",
      ]);
    }

    const serialized = JSON.stringify(input);
    expect(serialized).not.toContain('"expected"');
    expect(serialized).not.toContain('"category"');
    expect(serialized).not.toContain('"rationale"');
  });
});

describe("candidate handling", () => {
  it("returns no candidates for an empty fixture instead of inventing one", () => {
    expect(
      selectBlindCandidates(dataset.questions[0]!, {
        acme: { documents: [] },
        northwind: EVAL_POLICIES.northwind,
      }),
    ).toEqual([]);
  });

  it("deduplicates repeated tenant copies", () => {
    const first = dataset.questions[0]!;
    const copy = { ...first, id: "a-second-tenant-copy" };

    const deduped = deduplicateBlindQuestions([first, copy]);
    expect(deduped.unique).toHaveLength(1);
    expect(deduped.duplicates).toEqual([
      { kept: first.id, dropped: copy.id },
    ]);
  });
});

describe("blind results", () => {
  const report = run();

  it("is deterministic", () => {
    expect(run()).toEqual(report);
  });

  it("classifies the explicit negative as a negative answer", () => {
    const negative = report.results.find(
      (item) => item.id === "acme-clearance-negative",
    )!;

    expect(negative.answersNegative).toBe(true);
    expect(negative.correctNegative).toBe(true);
    expect(negative.incorrectNegative).toBe(false);
  });

  it("does not accept a report after the allowed window", () => {
    for (const id of ["acme-damaged-after-window", "nw-damaged-after-window"]) {
      const result = report.results.find((item) => item.id === id)!;
      expect(result.accepted.validator).toBe(false);
    }
  });

  it("keeps metrics consistent with the case list in every mode", () => {
    for (const mode of ["validator", "similarity", "combined"] as const) {
      expect(report.metrics[mode].correct).toBe(
        report.results.filter((item) => item.correct[mode]).length,
      );
      expect(report.metrics[mode].falseSupport).toBe(
        report.results.filter(
          (item) => item.expected === "abstain" && item.accepted[mode],
        ).length,
      );
      expect(report.metrics[mode].falseAbstention).toBe(
        report.results.filter(
          (item) => item.expected === "supported" && !item.accepted[mode],
        ).length,
      );
      expect(report.metrics[mode].correctNegative).toBe(
        report.results.filter(
          (item) => item.expected === "negative" && item.correct[mode],
        ).length,
      );
    }
  });

  it("reports raw and unique counts separately", () => {
    expect(report.dataset.raw).toBe(dataset.questions.length);
    expect(report.dataset.unique).toBe(dataset.questions.length);
    expect(report.dataset.duplicates).toEqual([]);

    for (const mode of ["validator", "similarity", "combined"] as const) {
      expect(report.uniqueMetrics[mode]).toEqual(report.metrics[mode]);
    }
  });
});

describe("the frozen manifest", () => {
  it("matches the validator, combined decision and blind dataset", async () => {
    const manifest = JSON.parse(manifestRaw) as {
      algorithm: string;
      files: Record<string, string>;
    };

    expect(manifest.algorithm).toBe("sha256");
    await expect(sha256(validatorRaw)).resolves.toBe(
      manifest.files["src/evidence-validation.ts"],
    );
    await expect(sha256(combinedRaw)).resolves.toBe(
      manifest.files["src/combined-decision.ts"],
    );
    await expect(sha256(blindRaw)).resolves.toBe(
      manifest.files["evals/blind-evidence-retrieval.json"],
    );
  });
});
