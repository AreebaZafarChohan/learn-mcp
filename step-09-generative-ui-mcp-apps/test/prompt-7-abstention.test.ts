import { describe, expect, it } from "vitest";
import {
  ABSTENTION_STRATEGY,
  decideAbstention,
  DEFAULT_ABSTENTION_CONFIG,
  sanitizeEvidenceCandidates,
  type AbstentionConfig,
} from "../src/abstention-strategy";
import { deterministicEmbedding } from "../src/embeddings";
import {
  DEFAULT_POLICY_SIMILARITY_THRESHOLD,
  searchPolicyPassages,
  searchProductsByMeaning,
} from "../src/retrieval";
import type { Queryable } from "../src/sales-db";
import type {
  EvidenceAssessment,
  EvidenceCandidate,
} from "../src/evidence-validation.ts";

const acme = "org-acme";
const northwind = "org-northwind";

function candidate(
  documentId: string,
  line: number,
  content: string,
  similarity: number,
  companyId?: string,
): EvidenceCandidate {
  return { documentId, line, content, similarity, companyId };
}

function config(overrides: Partial<AbstentionConfig> = {}): AbstentionConfig {
  return { threshold: 0.5, ...overrides };
}

// ---------------------------------------------------------------------------
// Policy-passage fixtures (wording mirrors the sample corpus so assessEvidence
// recognizes them). Similarity values are chosen independently of content so
// the tests exercise the evidence gate, not a score threshold alone.
// ---------------------------------------------------------------------------

const NEW_CUSTOMER_DISCOUNT =
  "New customers may receive a discount of up to 15 percent on their first order.";
const REPEAT_CUSTOMER_DISCOUNT =
  "Repeat customers may receive a discount of up to 10 percent on any order.";
const DISCOUNT_APPROVAL =
  "A discount above 15 percent requires approval from the sales manager.";
const CLEARANCE_DISCOUNT =
  "Discounts do not apply to clearance items.";
const OPENED_ITEM_RETURN =
  "Opened items may be returned within 30 days with a receipt.";
const SEALED_ITEM_RETURN = "Sealed items may be returned within 14 days.";
const DAMAGED_GOODS = "Damaged goods are replaced at no cost.";
const CREDIT_TERMS = "Standard credit terms are net 30 days.";
const CREDIT_CHECK = "Orders above 5,000 require a credit check.";
const LATE_PAYMENT_FEE = "Late payments incur a 1.5 percent monthly fee.";

describe("Prompt 7 — evidence-aware abstention (29 scenarios and hardening)", () => {
  // ------------------------------------------------------------------
  // False-support prevention: an unsupported claim must not be accepted
  // ------------------------------------------------------------------

  it("1. unsupported with high-similarity irrelevant passage abstains", () => {
    // Crypto question matches no supported claim; credit passage is high
    // similarity but irrelevant. Evidence returns not_covered.
    const decision = decideAbstention({
      companyId: acme,
      question: "Do you accept bitcoin payments?",
      candidates: [
        candidate("credit", 2, CREDIT_CHECK, 0.9, acme),
        candidate("discounts", 1, NEW_CUSTOMER_DISCOUNT, 0.8, acme),
      ],
    });

    expect(decision.abstained).toBe(true);
    expect(decision.reason).toBe("insufficient_evidence");
    expect(decision.confidence).toBeGreaterThan(0);
    expect(decision.confidence).toBeLessThanOrEqual(0.45);
    expect(decision.metadata.evidenceOutcome).toBe("insufficient");
    expect(decision.metadata.evidenceSupported).toBe(false);
  });

  it("2. unsupported stacking question abstains (false-support prevention)", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "Can a customer combine the repeat and first-order discounts?",
      candidates: [
        candidate("discounts", 1, NEW_CUSTOMER_DISCOUNT, 0.85, acme),
        candidate("discounts", 2, REPEAT_CUSTOMER_DISCOUNT, 0.8, acme),
      ],
    });

    expect(decision.abstained).toBe(true);
    expect(decision.reason).toBe("insufficient_evidence");
    expect(decision.metadata.evidenceOutcome).toBe("insufficient");
    expect(decision.metadata.evidenceSupported).toBe(false);
  });

  it("3. unsupported no-receipt return question abstains", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "Can an opened item be returned without a receipt?",
      candidates: [
        candidate("returns", 1, OPENED_ITEM_RETURN, 0.9, acme),
      ],
    });

    expect(decision.abstained).toBe(true);
    expect(decision.reason).toBe("insufficient_evidence");
    expect(decision.metadata.evidenceOutcome).toBe("insufficient");
    expect(decision.metadata.evidenceSupported).toBe(false);
  });

  it("4. unsupported credit-check-guarantees-approval abstains", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "Does passing a credit check guarantee approval?",
      candidates: [
        candidate("credit", 2, CREDIT_CHECK, 0.88, acme),
      ],
    });

    expect(decision.abstained).toBe(true);
    expect(decision.metadata.evidenceOutcome).toBe("insufficient");
    expect(decision.metadata.evidenceSupported).toBe(false);
  });

  it("5. unsupported late-fee-removal question abstains", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "Can the late-payment charge be removed on request?",
      candidates: [
        candidate("credit", 3, LATE_PAYMENT_FEE, 0.87, acme),
      ],
    });

    expect(decision.abstained).toBe(true);
    expect(decision.metadata.evidenceOutcome).toBe("insufficient");
    expect(decision.metadata.evidenceSupported).toBe(false);
  });

  it("6. unsupported equipment-installation question abstains (off-topic)", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "Can you install cold storage rooms?",
      candidates: [
        candidate("returns", 1, OPENED_ITEM_RETURN, 0.8, acme),
      ],
    });

    expect(decision.abstained).toBe(true);
    expect(decision.reason).toBe("insufficient_evidence");
    expect(decision.metadata.evidenceOutcome).toBe("insufficient");
    expect(decision.metadata.evidenceSupported).toBe(false);
  });

  // ------------------------------------------------------------------
  // Supported claims must not abstain (false-abstention prevention)
  // ------------------------------------------------------------------

  it("7. supported high-similarity claim does not abstain", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "What discount can a new customer get on their first order?",
      candidates: [
        candidate("discounts", 1, NEW_CUSTOMER_DISCOUNT, 0.9, acme),
      ],
    });

    expect(decision.abstained).toBe(false);
    expect(decision.reason).toBe("supported");
    expect(decision.metadata.evidenceOutcome).toBe("supported");
    expect(decision.metadata.evidenceSupported).toBe(true);
    expect(decision.confidence).toBe(0.9);
  });

  it("8. supported lower-but-passing similarity does not abstain", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "What are the standard credit terms?",
      candidates: [
        candidate("credit", 1, CREDIT_TERMS, 0.51, acme),
      ],
    });

    expect(decision.abstained).toBe(false);
    expect(decision.reason).toBe("supported");
    expect(decision.metadata.evidenceOutcome).toBe("supported");
  });

  it("9. supported repeat-customer claim does not abstain", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "What discount can a repeat customer get?",
      candidates: [
        candidate("discounts", 2, REPEAT_CUSTOMER_DISCOUNT, 0.7, acme),
      ],
    });

    expect(decision.abstained).toBe(false);
    expect(decision.metadata.evidenceOutcome).toBe("supported");
  });

  it("10. yes/no question answered negatively does not abstain", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "Are clearance items eligible for a discount?",
      candidates: [
        candidate("discounts", 4, CLEARANCE_DISCOUNT, 0.9, acme),
      ],
    });

    expect(decision.abstained).toBe(false);
    expect(decision.reason).toBe("supported");
    expect(decision.metadata.evidenceSupported).toBe(true);
  });

  // ------------------------------------------------------------------
  // Contradiction and insufficient evidence
  // ------------------------------------------------------------------

  it("11. contradicted evidence abstains with explicit reason", () => {
    // A non-yes/no framing of the clearance question: "What happens..." is a
    // wh-question, so isYesNoPolicyQuestion returns false and the contradiction
    // is not treated as a negative answer. The decision abstains.
    const decision = decideAbstention({
      companyId: acme,
      question: "What happens with clearance items and discounts?",
      candidates: [
        candidate("discounts", 4, CLEARANCE_DISCOUNT, 0.9, acme),
      ],
    });

    expect(decision.abstained).toBe(true);
    expect(decision.reason).toBe("contradicted_by_policy");
    expect(decision.metadata.evidenceOutcome).toBe("contradicted");
    expect(decision.metadata.evidenceSupported).toBe(false);
    expect(decision.confidence).toBeGreaterThan(0);
  });

  it("12. insufficient evidence with related passages abstains", () => {
    // Question matches a supported claim but no passage states the evidence.
    const decision = decideAbstention({
      companyId: acme,
      question: "What is the new-customer discount cap?",
      candidates: [
        candidate("discounts", 2, REPEAT_CUSTOMER_DISCOUNT, 0.8, acme),
      ],
    });

    expect(decision.abstained).toBe(true);
    expect(decision.reason).toBe("insufficient_evidence");
    expect(decision.metadata.evidenceOutcome).toBe("insufficient");
    expect(decision.metadata.evidenceSupported).toBe(false);
    expect(decision.confidence).toBeGreaterThan(0);
    expect(decision.confidence).toBeLessThan(0.5);
  });

  it("13. not-covered question with no related passages abstains", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "Do you prepare annual tax returns?",
      candidates: [
        // A neutral passage with no policy keyword so assessEvidence finds
        // nothing related and returns not_covered.
        candidate("discounts", 1, "The office is closed on public holidays.", 0.7, acme),
      ],
    });

    expect(decision.abstained).toBe(true);
    expect(decision.reason).toBe("not_covered_by_policy");
    expect(decision.metadata.evidenceOutcome).toBe("not_covered");
    expect(decision.confidence).toBeLessThanOrEqual(0.2);
  });

  // ------------------------------------------------------------------
  // Similarity threshold gate
  // ------------------------------------------------------------------

  it("14. no candidates passes threshold abstains (below_similarity_threshold)", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "What discount can a new customer get?",
      candidates: [
        candidate("discounts", 1, NEW_CUSTOMER_DISCOUNT, 0.4, acme),
      ],
    });

    expect(decision.abstained).toBe(true);
    expect(decision.reason).toBe("below_similarity_threshold");
    expect(decision.confidence).toBe(0);
    expect(decision.metadata.passingCandidateCount).toBe(0);
  });

  it("15. empty candidate list abstains with no_passages_retrieved", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "What discount can a new customer get?",
      candidates: [],
    });

    expect(decision.abstained).toBe(true);
    expect(decision.reason).toBe("no_passages_retrieved");
    expect(decision.confidence).toBe(0);
    expect(decision.metadata.candidateCount).toBe(0);
  });

  it("16. candidate exactly at threshold is offered to evidence gate", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "What are the standard credit terms?",
      candidates: [
        candidate("credit", 1, CREDIT_TERMS, 0.5, acme),
      ],
    });

    expect(decision.abstained).toBe(false);
    expect(decision.metadata.bestSimilarity).toBe(0.5);
    expect(decision.metadata.passingCandidateCount).toBe(1);
  });

  // ------------------------------------------------------------------
  // Score-margin assessment (optional)
  // ------------------------------------------------------------------

  it("17. ambiguous margin plus non-supported evidence abstains (safe fallback)", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "What is the new-customer discount cap?",
      candidates: [
        candidate("discounts", 2, REPEAT_CUSTOMER_DISCOUNT, 0.61, acme),
        candidate("discounts", 3, DISCOUNT_APPROVAL, 0.6, acme),
      ],
      config: { marginAssessed: true, minMargin: 0.1 },
    });

    expect(decision.abstained).toBe(true);
    expect(decision.reason).toBe("ambiguous_margin");
    expect(decision.metadata.marginAssessed).toBe(true);
    expect(decision.metadata.scoreMargin).toBeCloseTo(0.01);
  });

  it("18. sufficient margin with supported evidence does not abstain", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "What discount can a new customer get on their first order?",
      candidates: [
        candidate("discounts", 1, NEW_CUSTOMER_DISCOUNT, 0.9, acme),
        candidate("discounts", 2, REPEAT_CUSTOMER_DISCOUNT, 0.7, acme),
      ],
      config: { marginAssessed: true, minMargin: 0.1 },
    });

    expect(decision.abstained).toBe(false);
    expect(decision.reason).toBe("supported");
    expect(decision.metadata.marginAssessed).toBe(true);
    expect(decision.metadata.scoreMargin).toBeCloseTo(0.2);
  });

  // ------------------------------------------------------------------
  // Tenant scoping and configuration
  // ------------------------------------------------------------------

  it("19. candidates from another company are excluded (tenant scoping)", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "What discount can a new customer get on their first order?",
      candidates: [
        candidate("discounts", 1, NEW_CUSTOMER_DISCOUNT, 0.9, northwind),
        candidate("discounts", 1, NEW_CUSTOMER_DISCOUNT, 0.9, acme),
      ],
    });

    expect(decision.abstained).toBe(false);
    expect(decision.metadata.evidenceOutcome).toBe("supported");
    // Both candidates pass the similarity threshold; company scoping happens
    // inside assessEvidence, so only the acme candidate establishes the claim.
    expect(decision.metadata.passingCandidateCount).toBe(2);
    expect(decision.metadata.supporting).toEqual([
      { documentId: "discounts", line: 1 },
    ]);
  });

  it("20. custom threshold is respected", () => {
    const below = decideAbstention({
      companyId: acme,
      question: "What are the standard credit terms?",
      candidates: [candidate("credit", 1, CREDIT_TERMS, 0.6, acme)],
      config: { threshold: 0.7 },
    });
    expect(below.abstained).toBe(true);
    expect(below.reason).toBe("below_similarity_threshold");

    const at = decideAbstention({
      companyId: acme,
      question: "What are the standard credit terms?",
      candidates: [candidate("credit", 1, CREDIT_TERMS, 0.6, acme)],
      config: { threshold: 0.5 },
    });
    expect(at.abstained).toBe(false);
    expect(at.metadata.threshold).toBe(0.5);
  });

  // ------------------------------------------------------------------
  // Structural invariants on every decision
  // ------------------------------------------------------------------

  it("every decision carries structured evaluation metadata", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "What are the standard credit terms?",
      candidates: [candidate("credit", 1, CREDIT_TERMS, 0.8, acme)],
    });

    expect(decision.strategy).toBe("evidence-aware");
    expect(typeof decision.reason).toBe("string");
    expect(typeof decision.reasonText).toBe("string");
    expect(typeof decision.confidence).toBe("number");
    expect(decision.confidence).toBeGreaterThanOrEqual(0);
    expect(decision.confidence).toBeLessThanOrEqual(1);
    expect(typeof decision.metadata.threshold).toBe("number");
    expect(typeof decision.metadata.marginAssessed).toBe("boolean");
    expect(typeof decision.metadata.evidenceOutcome).toBe("string");
    expect(typeof decision.metadata.evidenceSupported).toBe("boolean");
    expect(typeof decision.metadata.candidateCount).toBe("number");
    expect(typeof decision.metadata.passingCandidateCount).toBe("number");
  });

  // ------------------------------------------------------------------
  // Hardening scenarios from the Prompt 7 review
  // ------------------------------------------------------------------

  it("21. a large score margin does not turn unsupported evidence into support", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "Do you accept bitcoin payments?",
      candidates: [
        candidate("credit", 2, CREDIT_CHECK, 0.95, acme),
        candidate("discounts", 1, NEW_CUSTOMER_DISCOUNT, 0.4, acme),
      ],
      config: { threshold: 0.5, marginAssessed: true, minMargin: 0.1 },
    });

    expect(decision.abstained).toBe(true);
    expect(decision.reason).toBe("insufficient_evidence");
    expect(decision.metadata.scoreMargin).toBeCloseTo(0.55);
    expect(decision.metadata.evidenceOutcome).toBe("insufficient");
    expect(decision.metadata.evidenceSupported).toBe(false);
  });

  it("22. multiple relevant passages are considered without becoming false support", () => {
    const unsupported = decideAbstention({
      companyId: acme,
      question: "Can an opened item be returned without a receipt?",
      candidates: [
        candidate("returns", 1, OPENED_ITEM_RETURN, 0.9, acme),
        candidate("returns", 2, SEALED_ITEM_RETURN, 0.7, acme),
      ],
    });

    expect(unsupported.abstained).toBe(true);
    expect(unsupported.metadata.evidenceOutcome).toBe("insufficient");
    expect(unsupported.metadata.evidenceSupported).toBe(false);
    expect(unsupported.metadata.related).toEqual([
      { documentId: "returns", line: 1 },
      { documentId: "returns", line: 2 },
    ]);

    const supported = decideAbstention({
      companyId: acme,
      question: "What are the standard credit terms?",
      candidates: [
        candidate("credit", 1, CREDIT_TERMS, 0.7, acme),
        candidate("credit", 2, CREDIT_CHECK, 0.65, acme),
      ],
    });

    expect(supported.abstained).toBe(false);
    expect(supported.metadata.evidenceOutcome).toBe("supported");
    expect(supported.metadata.supporting).toEqual([
      { documentId: "credit", line: 1 },
    ]);
  });

  it("23. malformed provenance is dropped and all-malformed candidates abstain", () => {
    const malformed: unknown[] = [
      { documentId: "", line: 1, content: CREDIT_TERMS, similarity: 0.9, companyId: acme },
      { documentId: "credit", line: 0, content: CREDIT_TERMS, similarity: 0.9, companyId: acme },
      { documentId: "credit", line: 1.5, content: CREDIT_TERMS, similarity: 0.9, companyId: acme },
      { documentId: "credit", line: 1, content: "   ", similarity: 0.9, companyId: acme },
      { documentId: "credit", line: 1, content: CREDIT_TERMS, similarity: Number.NaN, companyId: acme },
      null,
    ];

    const allMalformed = decideAbstention({
      companyId: acme,
      question: "What are the standard credit terms?",
      candidates: malformed as EvidenceCandidate[],
    });

    expect(allMalformed.abstained).toBe(true);
    expect(allMalformed.reason).toBe("malformed_evidence");
    expect(allMalformed.confidence).toBe(0);
    expect(allMalformed.metadata.candidateCount).toBe(0);
    expect(allMalformed.metadata.malformedCandidateCount).toBe(
      malformed.length,
    );
    expect(allMalformed.metadata.supporting).toEqual([]);

    let assessorSeen: readonly EvidenceCandidate[] = [];
    const mixed = decideAbstention({
      companyId: acme,
      question: "What are the standard credit terms?",
      candidates: [
        { documentId: "credit", line: 0, content: CREDIT_TERMS, similarity: 0.9, companyId: acme },
        candidate("credit", 1, CREDIT_TERMS, 0.8, acme),
      ] as EvidenceCandidate[],
      assess: (input) => {
        assessorSeen = input.candidates;
        return {
          outcome: "supported",
          reason: "test assessor",
          supporting: [{ documentId: "credit", line: 1 }],
          related: [],
          conflicting: [],
          answersNegative: false,
        };
      },
    });

    expect(mixed.abstained).toBe(false);
    expect(mixed.metadata.malformedCandidateCount).toBe(1);
    expect(mixed.metadata.candidateCount).toBe(1);
    expect(assessorSeen).toHaveLength(1);
    expect(assessorSeen[0]?.line).toBe(1);
    expect(mixed.metadata.supporting).toEqual([
      { documentId: "credit", line: 1 },
    ]);
  });

  it("24. duplicate references collapse to the highest-similarity copy", () => {
    let assessorSeen: readonly EvidenceCandidate[] = [];
    const decision = decideAbstention({
      companyId: acme,
      question: "What are the standard credit terms?",
      candidates: [
        candidate("credit", 1, CREDIT_TERMS, 0.6, acme),
        candidate("credit", 1, CREDIT_TERMS, 0.9, acme),
        candidate("credit", 1, CREDIT_TERMS, 0.75, acme),
      ],
      assess: (input) => {
        assessorSeen = input.candidates;
        return {
          outcome: "supported",
          reason: "test assessor",
          supporting: input.candidates.map((item) => ({
            documentId: item.documentId,
            line: item.line,
          })),
          related: [],
          conflicting: [],
          answersNegative: false,
        };
      },
    });

    expect(decision.metadata.candidateCount).toBe(1);
    expect(decision.metadata.duplicateCandidateCount).toBe(2);
    expect(decision.metadata.bestSimilarity).toBe(0.9);
    expect(assessorSeen).toHaveLength(1);
    expect(assessorSeen[0]?.similarity).toBe(0.9);
    expect(decision.metadata.supporting).toEqual([
      { documentId: "credit", line: 1 },
    ]);
  });

  it("25. policy and product search stay on separate SQL paths and shapes", async () => {
    const calls: string[] = [];
    const db: Queryable = {
      async query(sql, params = []) {
        expect(params[0]).toBe(acme);
        calls.push(sql);
        if (sql.includes("policy_passages")) {
          return {
            rows: [
              {
                documentId: "credit",
                line: 1,
                content: CREDIT_TERMS,
                similarity: 0.9,
              },
            ],
          };
        }
        if (sql.includes("products")) {
          return {
            rows: [
              {
                productId: "P-001",
                name: "Cold box",
                description: "Keeps vaccines cold",
                similarity: 0.8,
              },
            ],
          };
        }
        return { rows: [] };
      },
    };

    const policy = await searchPolicyPassages(
      db,
      acme,
      deterministicEmbedding("credit terms"),
      { threshold: 0.5 },
    );
    const product = await searchProductsByMeaning(
      db,
      acme,
      deterministicEmbedding("cold storage"),
      { threshold: 0.5 },
    );

    expect(policy.abstained).toBe(false);
    expect(policy.passages).toHaveLength(1);
    expect(policy.passages[0]).toMatchObject({
      documentId: "credit",
      line: 1,
    });
    expect(product.abstained).toBe(false);
    expect(product.products).toHaveLength(1);
    expect(product.products[0]).toMatchObject({ productId: "P-001" });
    expect(calls).toHaveLength(2);
    expect(calls[0]).toContain("policy_passages");
    expect(calls[0]).not.toContain("products");
    expect(calls[1]).toContain("products");
    expect(calls[1]).not.toContain("policy_passages");
  });

  it("26. an evaluator failure abstains safely with evaluation_failed", () => {
    const decision = decideAbstention({
      companyId: acme,
      question: "What are the standard credit terms?",
      candidates: [candidate("credit", 1, CREDIT_TERMS, 0.9, acme)],
      assess: () => {
        throw new Error("evidence service unavailable");
      },
    });

    expect(decision.abstained).toBe(true);
    expect(decision.reason).toBe("evaluation_failed");
    expect(decision.confidence).toBe(0);
    expect(decision.metadata.evaluatorFailed).toBe(true);
    expect(decision.metadata.passingCandidateCount).toBe(1);
    expect(decision.metadata.supporting).toEqual([]);
  });

  it("27. invalid threshold or margin configuration is refused", () => {
    const base = {
      companyId: acme,
      question: "What are the standard credit terms?",
      candidates: [candidate("credit", 1, CREDIT_TERMS, 0.9, acme)],
    };

    for (const threshold of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      -1.01,
      1.01,
    ]) {
      expect(() =>
        decideAbstention({ ...base, config: { threshold } }),
      ).toThrow(/threshold/);
    }
    expect(() =>
      decideAbstention({
        ...base,
        config: { threshold: "0.5" as unknown as number },
      }),
    ).toThrow(/threshold/);
    expect(() =>
      decideAbstention({
        ...base,
        config: {
          threshold: 0.5,
          marginAssessed: "yes" as unknown as boolean,
        },
      }),
    ).toThrow(/marginAssessed/);
    expect(() =>
      decideAbstention({
        ...base,
        config: { threshold: 0.5, marginAssessed: true, minMargin: -0.1 },
      }),
    ).toThrow(/minMargin/);
    expect(() =>
      decideAbstention({
        ...base,
        config: {
          threshold: 0.5,
          marginAssessed: true,
          minMargin: Number.NaN,
        },
      }),
    ).toThrow(/minMargin/);
    expect(() =>
      decideAbstention({
        ...base,
        config: {
          threshold: 0.5,
          marginAssessed: true,
          minMargin: undefined,
        },
      }),
    ).toThrow(/minMargin/);
  });

  it("28. identical inputs produce identical decisions without mutating candidates", () => {
    const candidates = [
      candidate("returns", 2, SEALED_ITEM_RETURN, 0.7, acme),
      candidate("returns", 1, OPENED_ITEM_RETURN, 0.9, acme),
      candidate("discounts", 1, NEW_CUSTOMER_DISCOUNT, 0.9, acme),
    ];
    const before = structuredClone(candidates);
    const input = {
      companyId: acme,
      question:
        "How long do I have to return an opened item with a receipt?",
      candidates,
      config: {
        threshold: 0.5,
        marginAssessed: true,
        minMargin: 0.05,
      },
    } as const;

    const first = decideAbstention(input);
    const second = decideAbstention(input);

    expect(second).toEqual(first);
    expect(candidates).toEqual(before);
    expect(first.abstained).toBe(false);
    expect(first.metadata.evidenceOutcome).toBe("supported");
    expect(first.metadata.supporting).toEqual([
      { documentId: "returns", line: 1 },
    ]);
  });

  it("29. defaults keep the production threshold at 0.5 and no production wiring", () => {
    expect(ABSTENTION_STRATEGY).toBe("evidence-aware");
    expect(DEFAULT_ABSTENTION_CONFIG).toMatchObject({
      threshold: 0.5,
      marginAssessed: false,
    });
    expect(DEFAULT_POLICY_SIMILARITY_THRESHOLD).toBe(0.5);
  });
});
