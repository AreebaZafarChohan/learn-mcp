import { describe, expect, it } from "vitest";
import { EVAL_POLICIES } from "../evals/policies.ts";
import manifestRaw from "../evals/independent/corpus-manifest.json?raw";
import {
  answerKeySchema,
  CATEGORY_OUTCOME_ELIGIBILITY,
  classifyDecision,
  cohensKappa,
  corpusFromPolicies,
  corpusManifestSchema,
  findDuplicateFlags,
  INDEPENDENT_CATEGORIES,
  inventoryFromManifest,
  participantRosterSchema,
  percentAgreement,
  planSplits,
  questionSubmissionSchema,
  reportDatasetTargets,
  reviewSubmissionSchema,
  scorePredictions,
  validateAnswerKey,
  validateParticipantRoster,
  validateRosterCoverage,
  wilsonInterval,
  type AnswerKey,
  type ParticipantRoster,
  type QuestionSubmission,
  type ScoreEntry,
} from "../src/independent-eval";

/**
 * Tests for the operational tooling added after the 2026-12-20 owner decisions.
 * The records here are fixtures, not an independent evaluation dataset.
 */

const manifest = corpusManifestSchema.parse(JSON.parse(manifestRaw));
const inventory = inventoryFromManifest(manifest);
const corpus = corpusFromPolicies(EVAL_POLICIES);

function question(
  id: string,
  overrides: Record<string, unknown> = {},
): QuestionSubmission {
  return questionSubmissionSchema.parse({
    version: 1,
    questionId: id,
    companyId: "acme",
    category: "direct-answerable",
    question: `Fixture question ${id}?`,
    topicGroup: `${id}-group`,
    ruleFamily: "credit",
    authorId: "author-01",
    createdAt: "2026-12-20T00:00:00Z",
    ...overrides,
  });
}

describe("duplicate detection", () => {
  it("blocks a near duplicate inside one company", () => {
    const flags = findDuplicateFlags([
      question("dup-a", {
        question: "Can a new customer receive a discount on a first order?",
      }),
      question("dup-b", {
        question: "Can a new customer receive a discount on their first order?",
      }),
    ]);

    expect(flags).toHaveLength(1);
    expect(flags[0]!.kind).toBe("near");
    expect(flags[0]!.scope).toBe("same-company");
    expect(flags[0]!.blocking).toBe(true);
  });

  it("reports the same wording for two companies without blocking it", () => {
    const text = "What are the standard credit terms for invoices?";
    const flags = findDuplicateFlags([
      question("twin-a", { question: text }),
      question("twin-b", { companyId: "northwind", question: text }),
    ]);

    expect(flags).toHaveLength(1);
    expect(flags[0]!.scope).toBe("cross-company");
    expect(flags[0]!.blocking).toBe(false);
  });

  it("does not flag unrelated questions", () => {
    expect(
      findDuplicateFlags([
        question("far-a", { question: "How long do customers have to pay?" }),
        question("far-b", { question: "When must damaged goods be reported?" }),
      ]),
    ).toEqual([]);
  });
});

describe("deterministic split planning", () => {
  const items = [
    ...["acme", "northwind"].flatMap((companyId) =>
      ["discount", "returns", "credit"].flatMap((topicGroup) =>
        ["one", "two"].map((suffix) => ({
          questionId: `${companyId}-${topicGroup}-${suffix}`,
          companyId: companyId as "acme" | "northwind",
          topicGroup: `${companyId}:${topicGroup}`,
          ruleFamily: topicGroup,
          outcome: "answerable" as const,
        })),
      ),
    ),
  ];

  it("produces the same assignments on every run", () => {
    expect(planSplits(items).assignments).toEqual(planSplits(items).assignments);
  });

  it("never splits a group and covers both companies in both splits", () => {
    const plan = planSplits(items);
    for (const group of plan.groups) {
      const splits = new Set(group.questionIds.map((id) => plan.assignments[id]));
      expect(splits.size).toBe(1);
    }

    for (const split of ["calibration", "held-out"] as const) {
      const companies = new Set(
        items
          .filter((item) => plan.assignments[item.questionId] === split)
          .map((item) => item.companyId),
      );
      expect(companies).toEqual(new Set(["acme", "northwind"]));
    }
  });

  it("assigns every question exactly once", () => {
    const plan = planSplits(items);
    expect(Object.keys(plan.assignments)).toHaveLength(items.length);
  });

  it("notes a group that mixes target classes", () => {
    const plan = planSplits([
      {
        questionId: "mixed-one",
        companyId: "acme",
        topicGroup: "acme:mixed",
        ruleFamily: "credit",
        outcome: "answerable",
      },
      {
        questionId: "mixed-two",
        companyId: "acme",
        topicGroup: "acme:mixed",
        ruleFamily: "credit",
        outcome: "unsupported",
      },
    ]);

    expect(plan.notes.join(" ")).toMatch(/mixes target classes/);
  });
});

describe("dataset targets", () => {
  function key(entries: AnswerKey["entries"]): AnswerKey {
    return answerKeySchema.parse({
      version: 1,
      sealedOn: "2026-12-20T00:00:00Z",
      keyCustodianId: "custodian-01",
      corpusSourceHash: manifest.sourceCorpusHash,
      entries,
    });
  }

  function entry(
    questionId: string,
    overrides: Record<string, unknown> = {},
  ): AnswerKey["entries"][number] {
    return {
      questionId,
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
      ...overrides,
    } as AnswerKey["entries"][number];
  }

  it("reports shortfalls instead of claiming the target was met", () => {
    const questions = [
      question("target-a"),
      question("target-b", {
        companyId: "northwind",
        category: "similar-but-unsupported",
      }),
    ];
    const report = reportDatasetTargets(
      questions,
      { "target-a": "held-out", "target-b": "calibration" },
      key([
        entry("target-a"),
        entry("target-b", {
          companyId: "northwind",
          category: "similar-but-unsupported",
          split: "calibration",
          finalOutcome: "unsupported",
          documentId: null,
          line: null,
          evidenceText: "No rule states this.",
        }),
      ]),
    );

    expect(report.counts["held-out"].supported.total).toBe(1);
    expect(report.counts.calibration.unsupported.total).toBe(1);
    expect(report.shortfalls.join(" ")).toMatch(/held-out has 1 supported question/);
    expect(report.shortfalls.join(" ")).toMatch(/the target is 300/);
  });

  it("counts an unresolved entry as excluded, not as supported or unsupported", () => {
    const report = reportDatasetTargets(
      [question("unresolved-q")],
      { "unresolved-q": "held-out" },
      key([
        entry("unresolved-q", {
          finalOutcome: "unresolved",
          documentId: null,
          line: null,
          evidenceText: "The corpus does not settle it.",
          unresolvedReason: "Two readings of the question.",
        }),
      ]),
    );

    expect(report.unresolved).toBe(1);
    expect(report.counts["held-out"].excluded.total).toBe(1);
    expect(report.counts["held-out"].supported.total).toBe(0);
  });

  it("gives every category at least one eligible outcome", () => {
    for (const category of INDEPENDENT_CATEGORIES) {
      expect(CATEGORY_OUTCOME_ELIGIBILITY[category].length).toBeGreaterThan(0);
    }
    expect(CATEGORY_OUTCOME_ELIGIBILITY.ambiguous).toEqual(["ambiguous"]);
    expect(CATEGORY_OUTCOME_ELIGIBILITY["similar-but-unsupported"]).toEqual([
      "unsupported",
    ]);
  });
});

describe("decision scoring", () => {
  const citation = [{ documentId: "credit", line: 1 }];

  it("maps each label to the owner's decision rules", () => {
    expect(
      classifyDecision({
        label: "answerable",
        predicted: "supported",
        expectedDocumentId: "credit",
        expectedLine: 1,
        returnedReferences: citation,
      }),
    ).toBe("correct");

    expect(
      classifyDecision({
        label: "answerable",
        predicted: "supported",
        expectedDocumentId: "credit",
        expectedLine: 2,
        returnedReferences: citation,
      }),
    ).toBe("citation-mismatch");

    expect(
      classifyDecision({
        label: "unsupported",
        predicted: "supported",
        expectedDocumentId: null,
        expectedLine: null,
        returnedReferences: citation,
      }),
    ).toBe("false-support");

    expect(
      classifyDecision({
        label: "ambiguous",
        predicted: "insufficient",
        expectedDocumentId: null,
        expectedLine: null,
        returnedReferences: [],
      }),
    ).toBe("correct");

    expect(
      classifyDecision({
        label: "contradictory",
        predicted: "contradicted",
        expectedDocumentId: "discounts",
        expectedLine: 4,
        returnedReferences: [{ documentId: "discounts", line: 4 }],
      }),
    ).toBe("correct");

    expect(
      classifyDecision({
        label: "contradictory",
        predicted: "supported",
        expectedDocumentId: "discounts",
        expectedLine: 4,
        returnedReferences: [{ documentId: "discounts", line: 4 }],
      }),
    ).toBe("false-support");

    expect(
      classifyDecision({
        label: "unresolved",
        predicted: "supported",
        expectedDocumentId: null,
        expectedLine: null,
        returnedReferences: citation,
      }),
    ).toBe("excluded");
  });

  it("never counts an error as a correct abstention", () => {
    for (const label of ["unsupported", "ambiguous", "contradictory"] as const) {
      expect(
        classifyDecision({
          label,
          predicted: "error",
          expectedDocumentId: null,
          expectedLine: null,
          returnedReferences: [],
        }),
      ).toBe("error");
    }
  });

  it("computes the false-support rate and its upper bound over the must-not-answer pool", () => {
    const entries: ScoreEntry[] = [
      ...Array.from({ length: 3 }, (_, index) => ({
        questionId: `u-${index}`,
        companyId: "acme" as const,
        split: "held-out" as const,
        category: "similar-but-unsupported" as const,
        label: "unsupported" as const,
        predicted: index === 0 ? ("supported" as const) : ("insufficient" as const),
        expectedDocumentId: null,
        expectedLine: null,
        returnedReferences: citation,
      })),
      {
        questionId: "a-1",
        companyId: "northwind",
        split: "held-out",
        category: "direct-answerable",
        label: "answerable",
        predicted: "supported",
        expectedDocumentId: "credit",
        expectedLine: 1,
        returnedReferences: citation,
      },
    ];

    const report = scorePredictions(entries);
    expect(report.heldOut.falseSupport).toBe(1);
    expect(report.heldOut.falseSupportRate).toBeCloseTo(1 / 3, 6);
    expect(report.heldOut.supportedRecall).toBe(1);
    expect(report.heldOut.falseSupportUpper95).not.toBeNull();
  });

  it("reports the Wilson upper bound the protocol quotes", () => {
    expect(wilsonInterval(0, 150)?.upper).toBeCloseTo(0.025, 3);
    expect(wilsonInterval(0, 300)?.upper).toBeCloseTo(0.0126, 3);
    expect(wilsonInterval(0, 0)).toBeNull();
  });
});

describe("reviewer agreement", () => {
  it("is 1 for perfect agreement and 0 for chance-level agreement", () => {
    expect(
      cohensKappa([
        ["answerable", "answerable"],
        ["unsupported", "unsupported"],
      ]),
    ).toBe(1);

    expect(
      cohensKappa([
        ["answerable", "answerable"],
        ["answerable", "unsupported"],
        ["unsupported", "answerable"],
        ["unsupported", "unsupported"],
      ]),
    ).toBeCloseTo(0, 6);
  });

  it("returns null when there is only one label or no pair", () => {
    expect(cohensKappa([])).toBeNull();
    expect(cohensKappa([["answerable", "answerable"]])).toBeNull();
    expect(percentAgreement([])).toBeNull();
  });
});

function roster(
  participants: Partial<ParticipantRoster["participants"][number]>[],
): ParticipantRoster {
  return participantRosterSchema.parse({
    version: 1,
    participants: participants.map((participant) => ({
      independent: true,
      declaredPriorExposure: false,
      declaredConflicts: false,
      consentMaterial: true,
      consentConfidentiality: true,
      ...participant,
    })),
  });
}

const FULL_ROSTER = roster([
  { participantId: "author-01", role: "author" },
  { participantId: "reviewer-01", role: "reviewer" },
  { participantId: "reviewer-02", role: "reviewer" },
  { participantId: "adjudicator-01", role: "adjudicator" },
  { participantId: "custodian-01", role: "custodian" },
  { participantId: "operator-01", role: "operator" },
]);

describe("participant roster", () => {
  it("accepts one author, two reviewers, an adjudicator, a custodian and an operator", () => {
    expect(() => validateParticipantRoster(FULL_ROSTER)).not.toThrow();
  });

  it("refuses a roster without two reviewers", () => {
    expect(() =>
      validateParticipantRoster(
        roster([
          { participantId: "author-01", role: "author" },
          { participantId: "reviewer-01", role: "reviewer" },
          { participantId: "adjudicator-01", role: "adjudicator" },
          { participantId: "custodian-01", role: "custodian" },
          { participantId: "operator-01", role: "operator" },
        ]),
      ),
    ).toThrow(/1 reviewer/);
  });

  it("refuses an ID whose prefix disagrees with its role", () => {
    expect(() =>
      validateParticipantRoster(
        roster([
          { participantId: "author-01", role: "author" },
          { participantId: "author-02", role: "reviewer" },
          { participantId: "reviewer-02", role: "reviewer" },
          { participantId: "adjudicator-01", role: "adjudicator" },
          { participantId: "custodian-01", role: "custodian" },
          { participantId: "operator-01", role: "operator" },
        ]),
      ),
    ).toThrow(/prefix/);
  });

  it("refuses an adjudicator who is also a reviewer unless the overlap is approved", () => {
    const shared = [
      { participantId: "author-01", role: "author" as const },
      { participantId: "reviewer-01", role: "reviewer" as const, personRef: "p-1" },
      { participantId: "reviewer-02", role: "reviewer" as const },
      {
        participantId: "adjudicator-01",
        role: "adjudicator" as const,
        personRef: "p-1",
      },
      { participantId: "custodian-01", role: "custodian" as const },
      { participantId: "operator-01", role: "operator" as const },
    ];

    expect(() => validateParticipantRoster(roster(shared))).toThrow(
      /same person/,
    );

    expect(() =>
      validateParticipantRoster(
        roster(
          shared.map((participant) =>
            participant.personRef === "p-1"
              ? { ...participant, overlapApproved: true }
              : participant,
          ),
        ),
      ),
    ).not.toThrow();
  });

  it("refuses an ID that is used but not in the roster", () => {
    expect(() =>
      validateRosterCoverage(
        [question("coverage-a", { authorId: "author-99" })],
        [],
        FULL_ROSTER,
      ),
    ).toThrow(/not in the roster/);
  });

  it("refuses a reviewer used as an adjudicator", () => {
    const submission = reviewSubmissionSchema.parse({
      questionId: "coverage-a",
      reviews: [
        {
          reviewerId: "reviewer-01",
          companyId: "acme",
          expectedOutcome: "unsupported",
          requiredConditions: [],
          evidenceText: "No rule states this.",
          rationale: "Nothing matches.",
          confidence: "low",
          escalate: true,
        },
        {
          reviewerId: "reviewer-02",
          companyId: "acme",
          expectedOutcome: "answerable",
          expectedDocumentId: "credit",
          expectedLine: 1,
          requiredConditions: [],
          evidenceText: "Standard credit terms are net 30 days.",
          rationale: "The rule states it.",
          confidence: "high",
          escalate: false,
        },
      ],
      adjudication: {
        adjudicatorId: "reviewer-01",
        resolvedReviewerIds: ["reviewer-01", "reviewer-02"],
        finalOutcome: "answerable",
        finalDocumentId: "credit",
        finalLine: 1,
        rationale: "The rule is explicit.",
      },
    });

    expect(() =>
      validateRosterCoverage(
        [question("coverage-a")],
        [submission],
        FULL_ROSTER,
      ),
    ).toThrow(/uses "reviewer-01" as adjudicator/);
  });
});

describe("the sealed answer key", () => {
  function validKey(): AnswerKey {
    return answerKeySchema.parse({
      version: 1,
      sealedOn: "2026-12-20T00:00:00Z",
      keyCustodianId: "custodian-01",
      corpusSourceHash: manifest.sourceCorpusHash,
      entries: [
        {
          questionId: "key-a",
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
    });
  }

  it("accepts a key built from the frozen corpus", () => {
    expect(() => validateAnswerKey(validKey(), manifest)).not.toThrow();
    expect(inventory.acme.credit).toBe(3);
  });

  it("refuses a key from a different corpus hash", () => {
    expect(() =>
      validateAnswerKey(
        answerKeySchema.parse({
          ...validKey(),
          corpusSourceHash: "0".repeat(64),
        }),
        manifest,
      ),
    ).toThrow(/different corpus hash/);
  });

  it("refuses an unresolved entry with no reason", () => {
    const key = validKey();
    expect(() =>
      validateAnswerKey(
        {
          ...key,
          entries: [
            {
              ...key.entries[0]!,
              finalOutcome: "unresolved",
              documentId: null,
              line: null,
            },
          ],
        },
        manifest,
      ),
    ).toThrow(/unresolved without a reason/);
  });

  it("refuses a key entry with a line outside the frozen corpus", () => {
    const key = validKey();
    expect(() =>
      validateAnswerKey(
        {
          ...key,
          entries: [{ ...key.entries[0]!, line: 9 }],
        },
        manifest,
      ),
    ).toThrow(/without a valid document and line/);
  });

  it("keeps the corpus text available to reviewers without tenant identifiers", () => {
    // The manifest holds symbolic and public tenant fixture references; the
    // corpus passed to reviewers is the rule text only. This asserts the two
    // are separate objects, without naming any live organization ID.
    expect(Object.keys(corpus.acme)).toEqual(["discounts", "returns", "credit"]);
    const corpusText = JSON.stringify(corpus);
    for (const fixture of manifest.tenantFixtures) {
      const reference =
        "organization" in fixture ? fixture.organization : fixture.organizationRef;
      expect(corpusText).not.toContain(reference);
    }
    expect(corpusText).not.toMatch(/tenantFixtures|organization/);
  });
});
