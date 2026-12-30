import { describe, expect, it } from "vitest";
import { EVAL_POLICIES } from "../evals/policies.ts";
import manifestRaw from "../evals/independent/corpus-manifest.json?raw";
import questionSchemaRaw from "../evals/independent/question-schema.json?raw";
import answerKeySchemaRaw from "../evals/independent/answer-key-schema.json?raw";
import {
  adjudicationSchema,
  answerKeySchema,
  corpusFromPolicies,
  corpusManifestSchema,
  inventoryFromManifest,
  IndependentEvalError,
  MANIFEST_SYMBOLIC_ORGANIZATION_REFS,
  predictionSchema,
  questionSubmissionSchema,
  reviewEntrySchema,
  reviewSubmissionSchema,
  RFC3339_DATE_TIME_PATTERN,
  validatePredictions,
  validateQuestionSubmissions,
  validateReviewSubmissions,
  validateSplitAssignments,
  type QuestionSubmission,
} from "../src/independent-eval";

/**
 * Schema and integrity tests only. The records below are tiny fixtures, not an
 * independent evaluation dataset.
 */

const manifest = corpusManifestSchema.parse(JSON.parse(manifestRaw));
const inventory = inventoryFromManifest(manifest);
const corpus = corpusFromPolicies(EVAL_POLICIES);

function question(
  overrides: Record<string, unknown> = {},
): QuestionSubmission {
  return questionSubmissionSchema.parse({
    version: 1,
    questionId: "test-q-one",
    companyId: "acme",
    category: "direct-answerable",
    question: "What is the standard credit window for invoices?",
    topicGroup: "acme:credit:1",
    ruleFamily: "credit",
    authorId: "author-1",
    createdAt: "2026-12-20T00:00:00Z",
    ...overrides,
  });
}

function review(
  reviewerId: string,
  overrides: Record<string, unknown> = {},
) {
  return reviewEntrySchema.parse({
    reviewerId,
    companyId: "acme",
    expectedOutcome: "answerable",
    expectedDocumentId: "credit",
    expectedLine: 1,
    requiredConditions: [],
    evidenceText: "Standard credit terms are net 30 days.",
    rationale: "The rule states the window.",
    confidence: "high",
    escalate: false,
    ...overrides,
  });
}

function prediction(
  overrides: Record<string, unknown> = {},
) {
  return predictionSchema.parse({
    version: 1,
    questionId: "test-q-one",
    systemVersion: "candidate-a",
    predictedOutcome: "supported",
    returnedReferences: [
      {
        documentId: "credit",
        line: 1,
        similarity: 0.8,
        tenantCompanyId: "acme",
      },
    ],
    decisionReason: "rule matched",
    latencyMs: 10,
    additionalInferenceCount: 0,
    ...overrides,
  });
}

describe("the frozen corpus manifest", () => {
  it("validates and exposes both shared and enterprise fixtures", () => {
    expect(manifest.version).toBe(2);
    expect(manifest.supersedes.version).toBe(1);
    expect(manifest.supersedes.manifestSha256).toBe(
      "b76ec4d6efd1a6120a0d3156f43282e471cdedb881ab6908c74279bc4d66e67f",
    );
    expect(manifest.supersedes.reason).toMatch(/Metadata sanitization/);
    expect(manifest.sourceCorpusHash).toMatch(/^[a-f0-9]{64}$/);
    expect(inventory.acme.credit).toBe(3);
    expect(inventory.northwind.returns).toBe(3);

    const tiers = new Set(manifest.tenantFixtures.map((fixture) => fixture.tier));
    expect(tiers).toEqual(new Set(["shared", "enterprise"]));
  });

  it("uses symbolic organization references for the operational shared fixtures", () => {
    const refs = manifest.tenantFixtures.flatMap((fixture) =>
      "organizationRef" in fixture ? [fixture.organizationRef] : [],
    );
    expect(refs.sort()).toEqual(
      [...MANIFEST_SYMBOLIC_ORGANIZATION_REFS].sort(),
    );

    for (const fixture of manifest.tenantFixtures) {
      if ("organizationRef" in fixture) {
        expect(fixture.tier).toBe("shared");
        expect("organization" in fixture).toBe(false);
      } else {
        expect(fixture.organization).toBe("demo-company");
      }
    }
  });

  it("refuses v1 manifests and fixtures that mix organization forms", () => {
    const raw = JSON.parse(manifestRaw) as Record<string, unknown>;
    expect(corpusManifestSchema.safeParse({ ...raw, version: 1 }).success).toBe(
      false,
    );

    const mixedFixture = {
      tier: "shared",
      database: "neondb",
      organization: "demo-company",
      organizationRef: "DB_EVAL_FIXTURE_ORG_SHARED_ACME",
      company: "acme",
    };
    expect(
      corpusManifestSchema.safeParse({
        ...raw,
        tenantFixtures: [mixedFixture],
      }).success,
    ).toBe(false);
  });

  it("builds the same inventory from the policy source", () => {
    expect(corpus.acme.credit).toEqual([
      "Standard credit terms are net 30 days.",
      "Orders above 500,000 require a credit check.",
      "Late payments incur a 2 percent monthly fee.",
    ]);
  });
});

describe("question submissions", () => {
  it("refuses an expected label in an author submission", () => {
    expect(
      questionSubmissionSchema.safeParse({
        ...question(),
        expectedOutcome: "answerable",
      }).success,
    ).toBe(false);
  });

  it("refuses duplicate IDs and normalized duplicates", () => {
    expect(() =>
      validateQuestionSubmissions(
        [question(), question({ question: "A different question?" })],
        inventory,
      ),
    ).toThrow(/Duplicate question ID/);

    expect(() =>
      validateQuestionSubmissions(
        [
          question(),
          question({
            questionId: "test-q-two",
            question: "WHAT is the standard credit window for invoices!!!",
          }),
        ],
        inventory,
      ),
    ).toThrow(/Duplicate normalized question/);
  });

  it("accepts the same wording for two companies, because that is the tenant test", () => {
    expect(() =>
      validateQuestionSubmissions(
        [
          question(),
          question({ questionId: "test-q-two", companyId: "northwind" }),
        ],
        inventory,
      ),
    ).not.toThrow();
  });

  it("refuses a createdAt that is not an RFC 3339 date-time", () => {
    expect(
      questionSubmissionSchema.safeParse({
        ...question(),
        createdAt: "20-12-2026",
      }).success,
    ).toBe(false);
  });
});

describe("RFC 3339 timestamps (F18)", () => {
  const validTimestamps = [
    "2026-12-20T00:00:00Z",
    "2026-12-20T05:30:00.123+05:30",
    "2026-12-20T00:00:00.1234567890Z",
    "2026-12-20T23:59:59-04:00",
  ];
  const invalidShapeTimestamps = [
    "20-12-2026",
    "2026-12-20",
    "2026-12-20T00:00:00",
    "2026-12-20 00:00:00Z",
    "2026-12-20T00:00:00+0530",
    "2026-12-20T00:00:00+05",
  ];
  const invalidCalendarTimestamps = [
    "2026-13-40T99:99:99Z",
    "2026-02-30T00:00:00Z",
    "2026-12-20T24:00:00Z",
  ];

  it("accepts valid createdAt values in the Zod schema", () => {
    for (const createdAt of validTimestamps) {
      expect(
        questionSubmissionSchema.safeParse({ ...question(), createdAt })
          .success,
        createdAt,
      ).toBe(true);
    }
  });

  it("refuses invalid createdAt values in the Zod schema", () => {
    for (const createdAt of [
      ...invalidShapeTimestamps,
      ...invalidCalendarTimestamps,
    ]) {
      expect(
        questionSubmissionSchema.safeParse({ ...question(), createdAt })
          .success,
        createdAt,
      ).toBe(false);
    }
  });

  it("validates sealedOn the same way in the sealed answer key", () => {
    const base = {
      version: 1,
      sealedOn: "2026-12-20T00:00:00Z",
      keyCustodianId: "custodian-01",
      corpusSourceHash: manifest.sourceCorpusHash,
      entries: [
        {
          questionId: "timestamp-q",
          companyId: "acme",
          category: "direct-answerable",
          split: "held-out",
          finalOutcome: "answerable",
          documentId: "credit",
          line: 1,
          requiredConditions: [],
          evidenceText: "Standard credit terms are net 30 days.",
          provenance: {
            reviewerIds: ["reviewer-01", "reviewer-02"],
            adjudicated: false,
            adjudicatorId: null,
          },
        },
      ],
    };

    for (const sealedOn of validTimestamps) {
      expect(answerKeySchema.safeParse({ ...base, sealedOn }).success).toBe(
        true,
      );
    }
    for (const sealedOn of [
      ...invalidShapeTimestamps,
      ...invalidCalendarTimestamps,
    ]) {
      expect(answerKeySchema.safeParse({ ...base, sealedOn }).success).toBe(
        false,
      );
    }
  });

  it("keeps both JSON Schemas aligned with the Zod date-time shape", () => {
    const questionSchema = JSON.parse(questionSchemaRaw) as {
      properties: { createdAt: { format: string; pattern: string } };
    };
    const answerKeyJsonSchema = JSON.parse(answerKeySchemaRaw) as {
      properties: { sealedOn: { format: string; pattern: string } };
    };

    for (const property of [
      questionSchema.properties.createdAt,
      answerKeyJsonSchema.properties.sealedOn,
    ]) {
      expect(property.format).toBe("date-time");
      expect(property.pattern).toBe(RFC3339_DATE_TIME_PATTERN);
      const shape = new RegExp(property.pattern);
      for (const valid of validTimestamps) expect(shape.test(valid)).toBe(true);
      for (const invalid of invalidShapeTimestamps) {
        expect(shape.test(invalid)).toBe(false);
      }
    }
  });
});

describe("review submissions", () => {
  it("refuses a prediction field in a review", () => {
    expect(
      reviewEntrySchema.safeParse({
        ...review("reviewer-1"),
        predictedOutcome: "supported",
      }).success,
    ).toBe(false);
  });

  it("refuses an answerable review with no citation at parse time", () => {
    expect(
      reviewEntrySchema.safeParse({
        ...review("reviewer-1"),
        expectedDocumentId: null,
        expectedLine: null,
      }).success,
    ).toBe(false);
  });

  it("requires two distinct reviewers", () => {
    const submission = reviewSubmissionSchema.parse({
      questionId: "test-q-one",
      reviews: [review("reviewer-1"), review("reviewer-1")],
    });

    expect(() =>
      validateReviewSubmissions([question()], [submission], corpus),
    ).toThrow(/two distinct reviewers/);
  });

  it("requires adjudication when the two reviews disagree", () => {
    const submission = reviewSubmissionSchema.parse({
      questionId: "test-q-one",
      reviews: [
        review("reviewer-1"),
        review("reviewer-2", {
          expectedOutcome: "unsupported",
          expectedDocumentId: null,
          expectedLine: null,
        }),
      ],
    });

    expect(() =>
      validateReviewSubmissions([question()], [submission], corpus),
    ).toThrow(/no adjudication/);
  });

  it("requires adjudication when the conditions differ but the citation matches", () => {
    const submission = reviewSubmissionSchema.parse({
      questionId: "test-q-one",
      reviews: [
        review("reviewer-1", { requiredConditions: ["order value above 500,000"] }),
        review("reviewer-2", { requiredConditions: ["order value above 250,000"] }),
      ],
    });

    expect(() =>
      validateReviewSubmissions([question()], [submission], corpus),
    ).toThrow(/no adjudication/);
  });

  it("refuses evidence that does not quote the cited rule", () => {
    const submission = reviewSubmissionSchema.parse({
      questionId: "test-q-one",
      reviews: [
        review("reviewer-1"),
        review("reviewer-2", {
          evidenceText: "Clearance items are never discounted.",
        }),
      ],
    });

    expect(() =>
      validateReviewSubmissions([question()], [submission], corpus),
    ).toThrow(/evidence does not match the rule/);
  });

  it("refuses an adjudicator who was also a reviewer", () => {
    const submission = reviewSubmissionSchema.parse({
      questionId: "test-q-one",
      reviews: [
        review("reviewer-1"),
        review("reviewer-2", {
          expectedOutcome: "unsupported",
          expectedDocumentId: null,
          expectedLine: null,
        }),
      ],
      adjudication: {
        adjudicatorId: "reviewer-1",
        resolvedReviewerIds: ["reviewer-1", "reviewer-2"],
        finalOutcome: "answerable",
        finalDocumentId: "credit",
        finalLine: 1,
        rationale: "The first review matches the rule.",
      },
    });

    expect(() =>
      validateReviewSubmissions([question()], [submission], corpus),
    ).toThrow(/adjudicated by one of its reviewers/);
  });

  it("accepts a valid adjudication and refuses an invalid reference", () => {
    const valid = reviewSubmissionSchema.parse({
      questionId: "test-q-one",
      reviews: [
        review("reviewer-1"),
        review("reviewer-2", {
          expectedOutcome: "ambiguous",
          expectedDocumentId: null,
          expectedLine: null,
        }),
      ],
      adjudication: adjudicationSchema.parse({
        adjudicatorId: "adjudicator-1",
        resolvedReviewerIds: ["reviewer-1", "reviewer-2"],
        finalOutcome: "answerable",
        finalDocumentId: "credit",
        finalLine: 1,
        rationale: "The rule is explicit.",
      }),
    });

    expect(() =>
      validateReviewSubmissions([question()], [valid], corpus),
    ).not.toThrow();

    const invalidReference = reviewSubmissionSchema.parse({
      questionId: "test-q-one",
      reviews: [
        review("reviewer-1", {
          expectedDocumentId: "not-a-document",
        }),
        review("reviewer-2"),
      ],
    });

    expect(() =>
      validateReviewSubmissions(
        [question()],
        [invalidReference],
        corpus,
      ),
    ).toThrow(/without a valid document and line/);
  });

  it("records an unresolved adjudication with a reason", () => {
    const unresolved = reviewSubmissionSchema.parse({
      questionId: "test-q-one",
      reviews: [
        review("reviewer-1"),
        review("reviewer-2", {
          expectedOutcome: "unsupported",
          expectedDocumentId: null,
          expectedLine: null,
        }),
      ],
      adjudication: {
        adjudicatorId: "adjudicator-1",
        resolvedReviewerIds: ["reviewer-1", "reviewer-2"],
        finalOutcome: "unresolved",
        rationale: "The question could mean either order or invoice.",
        unresolvedReason: "Two readings lead to different rules.",
      },
    });

    expect(() =>
      validateReviewSubmissions([question()], [unresolved], corpus),
    ).not.toThrow();

    expect(
      adjudicationSchema.safeParse({
        adjudicatorId: "adjudicator-1",
        resolvedReviewerIds: ["reviewer-1", "reviewer-2"],
        finalOutcome: "unresolved",
        rationale: "Genuinely ambiguous.",
      }).success,
    ).toBe(false);
  });
});

describe("sealed predictions", () => {
  it("refuses an expected label in the operator schema", () => {
    expect(
      predictionSchema.safeParse({
        ...prediction(),
        expectedOutcome: "answerable",
      }).success,
    ).toBe(false);
  });

  it("requires one prediction per question and descending references", () => {
    const valid = prediction();

    expect(() =>
      validatePredictions([question()], [valid], corpus),
    ).not.toThrow();

    expect(() =>
      validatePredictions([question()], [], corpus),
    ).toThrow(/no sealed prediction/);

    expect(() =>
      validatePredictions(
        [question()],
        [
          prediction({
            returnedReferences: [
              {
                documentId: "credit",
                line: 2,
                similarity: 0.5,
                tenantCompanyId: "acme",
              },
              {
                documentId: "credit",
                line: 1,
                similarity: 0.8,
                tenantCompanyId: "acme",
              },
            ],
          }),
        ],
        corpus,
      ),
    ).toThrow(/descending/);
  });

  it("refuses a reference returned for another company", () => {
    expect(() =>
      validatePredictions(
        [question()],
        [
          prediction({
            returnedReferences: [
              {
                documentId: "credit",
                line: 1,
                similarity: 0.9,
                tenantCompanyId: "northwind",
              },
            ],
          }),
        ],
        corpus,
      ),
    ).toThrow(/returned a northwind reference for a acme question/);
  });

  it("refuses an assertion with no citation", () => {
    expect(() =>
      validatePredictions(
        [question()],
        [prediction({ returnedReferences: [] })],
        corpus,
      ),
    ).toThrow(/with no citation/);
  });

  it("refuses passage text that is not the cited rule", () => {
    expect(() =>
      validatePredictions(
        [question()],
        [
          prediction({
            returnedReferences: [
              {
                documentId: "credit",
                line: 1,
                similarity: 0.9,
                tenantCompanyId: "acme",
                passageText: "Clearance items are never discounted.",
              },
            ],
          }),
        ],
        corpus,
      ),
    ).toThrow(/passage text that is not/);
  });

  it("refuses a forged company ID at schema level and as an ownership claim", () => {
    expect(
      predictionSchema.safeParse({
        ...prediction(),
        returnedReferences: [
          {
            documentId: "credit",
            line: 1,
            similarity: 0.9,
            tenantCompanyId: "evil",
          },
        ],
      }).success,
    ).toBe(false);

    // Claiming Acme's company on a prediction for a Northwind question does
    // not redirect validation to Acme's inventory.
    expect(() =>
      validatePredictions(
        [question({ questionId: "test-q-north", companyId: "northwind" })],
        [
          prediction({
            questionId: "test-q-north",
            returnedReferences: [
              {
                documentId: "credit",
                line: 1,
                similarity: 0.9,
                tenantCompanyId: "acme",
                passageText: "Standard credit terms are net 30 days.",
              },
            ],
          }),
        ],
        corpus,
      ),
    ).toThrow(/returned a acme reference for a northwind question/);
  });

  it("refuses a document owned only by the other company even when claimed as the asking company's", () => {
    const splitInventoryCorpus = {
      acme: {
        credit: ["Standard credit terms are net 30 days."],
      },
      northwind: {
        credit: [
          "Standard credit terms are net 45 days.",
          "Orders above 250,000 require a credit check.",
        ],
        returns: ["Opened items may be returned within 14 days with a receipt."],
      },
    };

    expect(() =>
      validatePredictions(
        [question()],
        [
          prediction({
            returnedReferences: [
              {
                documentId: "returns",
                line: 1,
                similarity: 0.9,
                tenantCompanyId: "acme",
              },
            ],
          }),
        ],
        splitInventoryCorpus,
      ),
    ).toThrow(/document "returns" owned by northwind, not acme/);
  });

  it("refuses nonexistent documents and lines in the asking company's inventory", () => {
    expect(() =>
      validatePredictions(
        [question()],
        [
          prediction({
            returnedReferences: [
              {
                documentId: "warranty",
                line: 1,
                similarity: 0.9,
                tenantCompanyId: "acme",
              },
            ],
          }),
        ],
        corpus,
      ),
    ).toThrow(/document "warranty", which is not in the frozen corpus/);

    expect(() =>
      validatePredictions(
        [question()],
        [
          prediction({
            returnedReferences: [
              {
                documentId: "credit",
                line: 4,
                similarity: 0.9,
                tenantCompanyId: "acme",
              },
            ],
          }),
        ],
        corpus,
      ),
    ).toThrow(/credit line 4, which does not exist for acme \(3 line/);

    // Northwind's document has more lines in this fixture, but Acme's
    // inventory still decides which lines an Acme prediction may cite.
    const unevenCorpus = {
      acme: {
        credit: ["Standard credit terms are net 30 days."],
      },
      northwind: {
        credit: [
          "Standard credit terms are net 45 days.",
          "Orders above 250,000 require a credit check.",
        ],
      },
    };
    expect(() =>
      validatePredictions(
        [question()],
        [
          prediction({
            returnedReferences: [
              {
                documentId: "credit",
                line: 2,
                similarity: 0.9,
                tenantCompanyId: "acme",
              },
            ],
          }),
        ],
        unevenCorpus,
      ),
    ).toThrow(/credit line 2, which does not exist for acme/);
  });

  it("refuses the other company's near-identical rule as passage text and accepts the frozen line", () => {
    expect(() =>
      validatePredictions(
        [question()],
        [
          prediction({
            returnedReferences: [
              {
                documentId: "credit",
                line: 1,
                similarity: 0.9,
                tenantCompanyId: "acme",
                passageText: "Standard credit terms are net 45 days.",
              },
            ],
          }),
        ],
        corpus,
      ),
    ).toThrow(/passage text that is not credit line 1 for acme/);

    expect(() =>
      validatePredictions(
        [question()],
        [
          prediction({
            returnedReferences: [
              {
                documentId: "credit",
                line: 1,
                similarity: 0.9,
                tenantCompanyId: "acme",
                passageText: "  Standard credit terms are net 30 days.  ",
              },
            ],
          }),
        ],
        corpus,
      ),
    ).not.toThrow();
  });
});

describe("split assignments", () => {
  const questions = [
    question({ questionId: "split-a", companyId: "acme", topicGroup: "group-a" }),
    question({ questionId: "split-b", companyId: "northwind", topicGroup: "group-b" }),
    question({ questionId: "split-c", companyId: "acme", topicGroup: "group-c" }),
    question({ questionId: "split-d", companyId: "northwind", topicGroup: "group-d" }),
  ];

  it("accepts a balanced split", () => {
    expect(() =>
      validateSplitAssignments(questions, {
        "split-a": "calibration",
        "split-b": "calibration",
        "split-c": "held-out",
        "split-d": "held-out",
      }),
    ).not.toThrow();
  });

  it("refuses a topic group that crosses splits", () => {
    expect(() =>
      validateSplitAssignments(
        [
          question({ questionId: "split-a", topicGroup: "same" }),
          question({ questionId: "split-c", topicGroup: "same" }),
        ],
        { "split-a": "calibration", "split-c": "held-out" },
      ),
    ).toThrow(/crosses splits/);
  });

  it("treats the same topic group in two companies as separate groups", () => {
    expect(() =>
      validateSplitAssignments(
        [
          question({ questionId: "split-a", companyId: "acme", topicGroup: "same" }),
          question({
            questionId: "split-c",
            companyId: "acme",
            topicGroup: "acme-other",
          }),
          question({
            questionId: "split-b",
            companyId: "northwind",
            topicGroup: "same",
          }),
          question({
            questionId: "split-d",
            companyId: "northwind",
            topicGroup: "northwind-other",
          }),
        ],
        {
          "split-a": "calibration",
          "split-b": "calibration",
          "split-c": "held-out",
          "split-d": "held-out",
        },
      ),
    ).not.toThrow();
  });

  it("refuses a split with no question for one company", () => {
    expect(() =>
      validateSplitAssignments(
        [
          question({ questionId: "split-a", companyId: "acme" }),
          question({ questionId: "split-b", companyId: "acme" }),
        ],
        { "split-a": "calibration", "split-b": "held-out" },
      ),
    ).toThrow(IndependentEvalError);
  });
});
