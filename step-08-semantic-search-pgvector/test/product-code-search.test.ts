import { describe, expect, it } from "vitest";
import productRaw from "../evals/product-code-search.json?raw";
import {
  hybridSearch,
  lexicalSearch,
  normalizeSearchText,
  productCodeExperimentSchema,
  ProductCodeExperimentError,
  runProductCodeExperiment,
  semanticSearch,
  validateProductCodeExperiment,
} from "../src/product-code-search";

/**
 * A closed three-question experiment with the deterministic embedder. No
 * Workers AI and no database.
 */

const experiment = productCodeExperimentSchema.parse(JSON.parse(productRaw));

describe("the experiment dataset", () => {
  it("has three unique questions with three distinct real product codes", () => {
    expect(experiment.questions).toHaveLength(3);
    expect(new Set(experiment.questions.map((item) => item.id)).size).toBe(3);
    expect(new Set(experiment.questions.map((item) => item.productCode)).size).toBe(
      3,
    );
    expect(() => validateProductCodeExperiment(experiment)).not.toThrow();
  });

  it("refuses duplicate IDs", () => {
    const copy = structuredClone(experiment);
    copy.questions[1]!.id = copy.questions[0]!.id;

    expect(() => validateProductCodeExperiment(copy)).toThrow(
      /Duplicate question ID/,
    );
  });

  it("refuses duplicate normalized questions", () => {
    const copy = structuredClone(experiment);
    copy.questions[1]!.question = copy.questions[0]!.question.toUpperCase();

    expect(() => validateProductCodeExperiment(copy)).toThrow(
      /Duplicate normalized question/,
    );
  });

  it("refuses an unknown product code", () => {
    const copy = structuredClone(experiment);
    copy.questions[0]!.productCode = "P-999";

    expect(() => validateProductCodeExperiment(copy)).toThrow(
      ProductCodeExperimentError,
    );
  });

  it("refuses a name that disagrees with the fixture", () => {
    const copy = structuredClone(experiment);
    copy.questions[0]!.expectedName = "Not the fixture name";

    expect(() => validateProductCodeExperiment(copy)).toThrow(/name/);
  });
});

describe("lexical and semantic methods", () => {
  it("matches exact product-code tokens", () => {
    expect(
      lexicalSearch(experiment.products, "Do you have P-005 in stock?").map(
        (product) => product.productId,
      ),
    ).toEqual(["P-005"]);
    expect(
      lexicalSearch(experiment.products, "Can you look up P 008?").map(
        (product) => product.productId,
      ),
    ).toEqual(["P-008"]);
  });

  it("normalizes case and punctuation", () => {
    expect(normalizeSearchText("show me p-007 please!")).toBe(
      "show me p 007 please",
    );
    expect(
      lexicalSearch(experiment.products, "show me p-007 please!").map(
        (product) => product.productId,
      ),
    ).toEqual(["P-007"]);
  });

  it("does not match a code as a substring", () => {
    expect(lexicalSearch(experiment.products, "P-0050")).toEqual([]);
    expect(lexicalSearch(experiment.products, "XP-005")).toEqual([]);
  });

  it("returns only fixture products from every method", () => {
    const known = new Set(experiment.products.map((product) => product.productId));

    for (const question of experiment.questions) {
      for (const ids of [
        lexicalSearch(experiment.products, question.question).map(
          (product) => product.productId,
        ),
        semanticSearch(experiment.products, question.question).map(
          (match) => match.product.productId,
        ),
        hybridSearch(experiment.products, question.question).map(
          (product) => product.productId,
        ),
      ]) {
        expect(ids.every((id) => known.has(id))).toBe(true);
      }
    }
  });

  it("puts an exact lexical match first in hybrid results", () => {
    const hybrid = hybridSearch(experiment.products, "Do you have P-005?");
    expect(hybrid[0]?.productId).toBe("P-005");
  });
});

describe("the experiment report", () => {
  const report = runProductCodeExperiment(experiment);

  it("is deterministic", () => {
    expect(runProductCodeExperiment(experiment)).toEqual(report);
  });

  it("computes top-1, top-3 and missing counts", () => {
    for (const method of ["semantic", "lexical", "hybrid"] as const) {
      const aggregate = report.aggregates[method];
      expect(aggregate.total).toBe(3);
      expect(aggregate.top1).toBeLessThanOrEqual(aggregate.top3);
      expect(aggregate.top3).toBeLessThanOrEqual(3);
      expect(aggregate.missing).toBe(3 - aggregate.top3);
    }
  });

  it("accounts for every false match", () => {
    for (const question of report.questions) {
      for (const method of ["semantic", "lexical", "hybrid"] as const) {
        const entry = question.methods[method];
        expect(entry.falseMatches).toEqual(
          entry.ranked.filter((id) => id !== question.expectedProductId),
        );
      }
    }

    for (const method of ["semantic", "lexical", "hybrid"] as const) {
      const summed = report.questions.reduce(
        (total, question) => total + question.methods[method].falseMatches.length,
        0,
      );
      expect(report.aggregates[method].falseMatches).toBe(summed);
    }
  });
});
