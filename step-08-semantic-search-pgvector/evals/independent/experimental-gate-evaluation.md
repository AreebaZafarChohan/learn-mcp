# Experimental Evidence Gate — Production Suitability Evaluation

> **Status:** EVALUATION COMPLETE — Gate NOT suitable for production integration.
> **Date:** 2026-03-02
> **Classification:** AI technical evaluation of experimental modules against production requirements.
> **Modules evaluated:** `src/evidence-validation.ts` (`assessEvidence`), `src/evidence-support-gate.ts` (`assessEvidenceWithSupportGuard`), `src/combined-support-decision.ts` (`decideWithSupportGate`, `evaluateSupportGate`).
> **Production integration target:** `src/retrieval.ts` → `searchPolicyPassages` / `search_sales_policy`.
> **Decision:** Option 2 — Document as blocker; do NOT wire into production.

---

## 1. Evaluation Method

Each of the 12 regression questions in `test/prompt-5-regression.test.ts` was evaluated against the experimental gate to determine whether the gate's behavior is correct, generalizable, and production-safe. The evaluation also assessed 12 production-readiness criteria (listed in §3 below). These 12 criteria are distinct from the 12 validation questions in §2; the two sets are not the same matrix and should not be conflated.

---

## 2. Twelve-Question Evaluation

| # | Question / Test | Gate Result | Correct? | Production-Safe? | Notes |
|---|---|---|---|---|---|
| 1 | "What discount applies to a new customer's first order?" (acme discounts:1) | supported | ✅ | ⚠️ | Only works because `new-customer-discount` claim rule exists. A paraphrase outside the synonym vocabulary would fail. |
| 2 | "How long do I have to return a sealed item?" (acme returns:2) | supported | ✅ | ⚠️ | Only works because `sealed-item-return` rule matches. |
| 3 | "Can I pay with cryptocurrency?" (northwind credit:2,3) | insufficient | ✅ | ✅ | Correctly rejects. But rejection is by fixed regex match, not semantic understanding. |
| 4 | "Can an opened item be returned without a receipt?" (acme returns:1) | insufficient | ✅ | ✅ | Correctly rejects via `return-without-receipt` unsupported claim. |
| 5 | "Can a returning buyer stack the repeat markdown on the opening-order offer?" (acme discounts:2) | insufficient | ✅ | ✅ | Correctly rejects via `stacked-discounts` unsupported claim. But only because question contains "stack"/"combine"/"both" + "discount". |
| 6 | "Are damaged goods replaced after the seven-day report window?" (acme returns:3) | insufficient | ✅ | ✅ | Correctly rejects via temporal window check. But only handles "within X days"/"after X days" with word numbers 1–10. |
| 7 | "Can clearance stock be discounted?" (acme discounts:4) | contradicted | ✅ | ✅ | Correctly identifies grounded negative. |
| 8 | "Does a credit check guarantee approval?" (acme credit:2) | insufficient | ✅ | ✅ | Correctly rejects via `credit-check-guarantees-approval` unsupported claim. |
| 9 | "What are the standard credit terms?" with content "We sell office supplies." (similarity 0.999) | not_covered | ✅ | ⚠️ | Gate returns not_covered because no claim rule matches the question+content combination. But this is coincidental — if the content accidentally contained "credit" it could be misclassified. |
| 10 | "Can a new customer also use the repeat discount on their first order?" (acme discounts:1,2) | insufficient | ✅ | ✅ | Correctly identifies ambiguity (matches 2 claim rules). |
| 11 | "Can clearance stock be discounted?" with contradictory passages (discounts:2 + discounts:4) | contradicted | ✅ | ✅ | Correctly identifies contradiction. |
| 12 | "What are the standard credit terms?" with no candidates | not_covered | ✅ | ✅ | Correctly reports not covered. |

**Gate score: 12/12 correct at unit level.**

---

## 3. Production-Readiness Criteria Assessment

| Criterion | Status | Evidence |
|---|---|---|
| **Generalization to arbitrary questions** | ❌ FAIL | Only 10 supported claims and 6 unsupported claims are recognized. Any policy question outside this fixed list returns `not_covered` or `insufficient` regardless of whether retrieved passages actually answer it. Adding a new policy topic requires source-code modification with new regex patterns. |
| **Semantic understanding** | ❌ FAIL | The gate uses regex pattern matching, not semantic understanding. It cannot distinguish "What is the return window?" from "What is the return window for a product that was never purchased?" — both match the same claim rule. |
| **Similarity awareness** | ❌ FAIL | The gate completely ignores similarity scores. A passage with similarity 0.99 and one with similarity 0.51 are treated identically. This means the gate cannot reject low-confidence retrievals or prefer high-confidence ones. |
| **Paraphrase robustness** | ❌ FAIL | Only 8 synonym pairs are defined. Questions using synonyms outside this bounded vocabulary (e.g., "reimburse" instead of "return", "rebate" instead of "discount") will not match any claim rule. |
| **Temporal condition handling** | ⚠️ PARTIAL | Handles "within X days" and "after X days" with word numbers 1–10. Does not handle: "within a week/month", "before/after a date", "during business hours", "within 24 hours", or compound temporal conditions. |
| **Multi-condition questions** | ⚠️ PARTIAL | Correctly identifies ambiguity when a question matches 2+ claim rules. But cannot assess whether a single claim requires multiple conditions (e.g., "opened item return within 30 days WITH a receipt" — the receipt condition is checked by the support gate, but only for receipt and approval). |
| **Tenant isolation** | ✅ PASS | Company ID filtering is implemented. Cross-tenant candidates are dropped. |
| **Determinism** | ✅ PASS | Pure function, no side effects, deterministic output for identical inputs. |
| **Performance** | ✅ PASS | Regex matching is fast. No database calls, no model inference. |
| **Maintainability** | ❌ FAIL | Adding a new policy topic requires: (1) new claim rule with regex patterns, (2) new synonym entries if needed, (3) new temporal parsing if applicable, (4) new tests. This is a code-change-per-policy-topic model that does not scale. |
| **False-positive prevention on unrelated passages** | ⚠️ PARTIAL | Test 9 shows the gate rejects an unrelated passage, but only because no claim rule matches. If the unrelated passage happened to contain policy keywords, the gate could misclassify it as supported. |
| **Integration complexity** | ⚠️ MODERATE | Wiring into `searchPolicyPassages` would require: (1) passing question text through, (2) converting `PolicyMatch` to `EvidenceCandidate`, (3) mapping gate outcome to abstention decision, (4) handling the case where gate returns `insufficient` but similarity is high. |

**Production-readiness score: 3/12 criteria fully pass, 3 partially pass, 5 fail, 1 moderate.** (3 + 3 + 5 + 1 = 12. The MODERATE "Integration complexity" row is a distinct classification, not included in the 3 PARTIAL rows. The earlier "4/12" count incorrectly treated MODERATE as a PASS.)

---

## 4. Key Findings

### Finding 1: The gate is a narrow prototype, not a general solution

The `assessEvidence` function is a deterministic rule engine over a fixed vocabulary of 10 supported claims and 6 unsupported claims. It is explicitly documented as "a deterministic prototype over this bootcamp's policy corpus, not a natural-language reasoner." This is honest and accurate. It should not be presented as a production-grade evidence sufficiency system.

### Finding 2: The support gate is even narrower

`assessEvidenceWithSupportGuard` only downgrades `supported` results when:
- The question mentions "receipt" but no passage mentions "receipt"
- The question mentions "approv" but no passage mentions "approv"
- The question mentions "stack/combine/both" + "discount/markdown"

This covers 3 specific material conditions out of potentially dozens. It cannot detect missing conditions like "within 7 days", "manager approval", "minimum order value", etc.

### Finding 3: The gate does not solve the P5 threshold problem

The reconciliation report (Part F) shows that at threshold 0.5, all 5 unsupported cases retain passages. The gate would correctly reject these at the evidence level, BUT:
- It only works for the 5 specific unsupported claim types it recognizes
- A new unsupported question (e.g., "Can I pay with Bitcoin?" instead of "cryptocurrency") would bypass the gate if the synonym/regex doesn't match
- The gate doesn't address the threshold problem for questions it doesn't recognize

### Finding 4: The gate ignores similarity entirely

Production retrieval uses similarity as the primary signal. The gate uses only content regex. This creates a disconnect: a highly similar but irrelevant passage could pass the gate if its content accidentally matches a claim pattern, while a moderately similar but genuinely relevant passage could be rejected if its wording differs from the fixed patterns.

### Finding 5: No confidence or gradation

The gate produces binary outcomes (supported/insufficient/contradicted/not_covered). There is no confidence score, no partial support, no "probably supported but needs verification" state. This makes it unsuitable for production systems that need to communicate uncertainty to users or models.

---

## 5. Decision: Option 2 — Document as Blocker

**Rationale:**

1. The experimental gate passes all 12 validation questions at the unit level, demonstrating that the *concept* of evidence sufficiency checking is valuable.
2. However, the gate fails 5 of 12 production-readiness criteria (generalization, semantic understanding, similarity awareness, paraphrase robustness, maintainability), partially passes 3 more (temporal condition handling, multi-condition questions, false-positive prevention), and is rated MODERATE for integration complexity. Only 3 of 12 criteria fully pass (tenant isolation, determinism, performance).
3. Wiring it into production would create a false sense of security: the gate would correctly reject the 5 known unsupported claim types but would silently pass unknown unsupported questions, giving the illusion of evidence sufficiency while providing no actual protection for novel questions.
4. The gate's narrow scope is explicitly documented in its source code comments, and this evaluation confirms that documentation is accurate.
5. The production system's actual limitation (threshold-only retrieval that fails to abstain on 5/5 unsupported cases) remains unaddressed by the gate.

**Recommendation:**

- **Do NOT wire `assessEvidenceWithSupportGuard` or `decideWithSupportGate` into `searchPolicyPassages` or `search_sales_policy`.**
- **Document the gate as an experimental research artifact** with its known limitations (this file).
- **Document the production abstention gap** as a known limitation requiring future work (adaptive thresholding, margin checks, or a general-purpose evidence sufficiency system).
- **Keep the gate and its tests** as a reference implementation and evaluation tool.
- **Update the reconciliation report** to reflect this decision.

---

## 6. Future Work (Not In Scope)

The following approaches could address the production abstention gap, but are beyond the scope of Prompt 5:

1. **Adaptive thresholding**: Use per-question or per-domain thresholds based on historical retrieval distributions.
2. **Margin checking**: Require a minimum gap between the top result and the second result to accept (rejects ambiguous retrieval sets).
3. **General-purpose evidence sufficiency**: Replace the fixed regex claim rules with a model-based or embedding-based sufficiency check that can handle arbitrary questions.
4. **Hybrid approach**: Combine similarity thresholding with a lightweight sufficiency check for known high-risk question types, falling back to threshold-only for unknown types.
5. **Threshold tuning**: Re-evaluate the 0.5 threshold against a larger evaluation set to find a threshold that better separates answerable from unsupported cases.

---

## 7. Files Referenced

- `src/evidence-validation.ts` — `assessEvidence`, `normalizePolicyQuestion`, `isYesNoPolicyQuestion`, `parseTemporalCondition`
- `src/evidence-support-gate.ts` — `assessEvidenceWithSupportGuard`, `GUARDED_CONDITIONS`
- `src/combined-support-decision.ts` — `decideWithSupportGate`, `evaluateSupportGate`
- `src/retrieval.ts` — `searchPolicyPassages`, `selectPassages`, `toPolicyMatch`, `DEFAULT_POLICY_SIMILARITY_THRESHOLD`
- `test/prompt-5-regression.test.ts` — 15 regression tests (all passing)
- `test/evidence-validation.test.ts` — 35+ unit tests (all passing)
- `evals/independent/human-review/external-reviewers/phase-2-dual-review-reconciliation.md` — reconciliation report
- `evals/historical/phase-6n-j-real-bge-m3-104-case.redacted.json` — historical evaluation artifact

---

*End of evaluation.*
