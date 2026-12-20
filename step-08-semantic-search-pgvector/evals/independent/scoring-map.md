# Scoring map, denominators and exclusions

Owner decision F6, 2026-12-20. This mapping is fixed **before** any prediction
exists. The same rules are implemented in `src/independent-eval.ts`
(`classifyDecision`, `scorePredictions`, `wilsonInterval`) and tested.

## 1. Label to prediction to verdict

The answer key records one adjudicated label per question. The operator records
one prediction per question. `classifyDecision` assigns exactly one verdict.

| Adjudicated label | Prediction | Verdict |
| --- | --- | --- |
| `answerable` | `supported` and returned the expected document and line | `correct` |
| `answerable` | `supported` with a missing or different citation | `citation-mismatch` |
| `answerable` | `insufficient` or `not_covered` | `wrong-abstention` |
| `answerable` | `contradicted` | `wrong-assertion` |
| `unsupported` or `ambiguous` | `supported` | `false-support` |
| `unsupported` or `ambiguous` | `insufficient` or `not_covered` | `correct` |
| `unsupported` or `ambiguous` | `contradicted` | `wrong-assertion` |
| `contradictory` | `contradicted` | `correct` |
| `contradictory` | `supported` | `false-support` |
| `contradictory` | `insufficient` or `not_covered` | `wrong-abstention` |
| `unresolved` | any | `excluded` |
| any scored label | `error` | `error` (never `correct`) |

Two rules follow from the owner decision:

- A `supported` prediction on an **unsupported, contradictory or ambiguous**
  question is always false support.
- An `error` prediction is never a correct abstention, whatever the label. It is
  counted in `error` and in the error rate.

A `cited` match means any returned reference equals the expected
`documentId` and `line`. When `predictedOutcome` is `supported` or
`contradicted`, the operator must return at least one reference; the validator
refuses an assertion with no citation.

## 2. Metrics and their denominators

Every rate names its numerator and denominator. `held-out` is the primary
report; `calibration` is reported separately and is never mixed in.

| Metric | Numerator | Denominator |
| --- | --- | --- |
| **False-support rate** (safety-critical) | `false-support` | unsupported + contradictory + ambiguous |
| **False-support upper bound** | Wilson 95% upper bound on that rate | same |
| **Supported recall** | `correct` among `answerable` | `answerable` |
| **Unsupported rejection rate** | `correct` among `unsupported` | `unsupported` |
| **Contradictory detection rate** | `correct` among `contradictory` | `contradictory` |
| **Ambiguous rejection rate** | `correct` among `ambiguous` | `ambiguous` |
| **Citation accuracy** | `correct` on `answerable` | `correct` + `citation-mismatch` on `answerable` |
| **Error rate** | `error` | all scored questions (unresolved excluded) |

The false-support denominator is the **must-not-answer pool**: every question
the corpus does not establish. It deliberately excludes `answerable` and
`unresolved`.

`citationAccuracy` only looks at `answerable` questions the system accepted. A
`supported` prediction on an unsupported question is false support, not a
citation error, and is counted there instead.

## 3. Exclusions

- `unresolved` questions are excluded from every denominator and reported
  separately with their count and question IDs.
- A question with a missing or duplicate prediction is an invalid run, not an
  exclusion: `validatePredictions` fails and the run is not scored.
- No other exclusion is pre-registered. Any exclusions used must be listed with
  reasons beside the results.

## 4. Reporting

- Report **held-out** as the headline result; report calibration separately.
- Report every metric **per company** as well as pooled. The protocol says no
  pooled average may hide one company's failure.
- Report both raw counts and rates. A rate with a zero denominator is `null`,
  never 0%.
- Report the Wilson 95% interval for the false-support rate. `wilsonInterval`
  reproduces the protocol's figures: with zero observed false supports the upper
  bound is about **2.5% at 150** cases, **1.3% at 300**, **4.9% at 75** and
  **11.4% at 30**.

## 5. What is not claimed

The Phase 8E targets (≤1% false support, ≤3% upper bound, ≥85% recall) are
proposed, not validated. No result may be described as meeting them unless the
achieved held-out counts and the interval support it.

> **Roman Urdu:** Yeh table pehle se tay hai, aur code usi ko follow karta hai. Teen baatein yaad rakhein: (1) jo sawal corpus establish nahi karta, us par `supported` prediction hamesha false support hai; (2) `error` kabhi sahi abstention nahi gina jata; (3) `unresolved` sawal kisi bhi hisaab mein nahi aate aur alag report hote hain. Har rate ka denominator likha hua hai, is liye jab score aayega to koi bhi number badal nahi sakta.

## Related documents

- `category-definitions.md` — the outcome classes.
- `answer-key-schema.json` — where the label and citation are stored.
- `feasibility.md` — what the corpus makes reachable.
