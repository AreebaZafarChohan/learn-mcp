# Prompt 7 — Abstention Strategy Comparison (Strategies A–E)

> **Status:** EXPERIMENTAL DESIGN INVESTIGATION — not production closure. **README Prompt 7 remains PARTIAL**: production threshold tuning and defensible abstention are unresolved. Evidence-aware abstention (Strategy D) was selected for an experimental implementation in `src/abstention-strategy.ts`. Production remains unchanged at `DEFAULT_POLICY_SIMILARITY_THRESHOLD = 0.5`; the module is NOT wired into production.

## 1. Executive summary

Semantic retrieval is good at finding the right policy line. It is not a support test. On the saved 104-case real BGE-M3 database report, the expected line was in the top three for 44/44 answerable questions, yet all 60 unsupported questions also returned passages. At threshold 0.3, correct abstentions were 0/60. Raising the threshold trades answerable recall for rejection and never cleanly separates the classes: answerable scores span 0.494–0.812 while unsupported scores span 0.436–0.793 — they overlap, so no single threshold separates them.

This document compares five abstention strategies (A–E) against that evidence and selects the evidence-aware strategy (Strategy D) as the one to implement, implemented in `src/abstention-strategy.ts`. It is an experimental, offline-only module: it is not wired into production `searchPolicyPassages`/`selectPassages`, and `DEFAULT_POLICY_SIMILARITY_THRESHOLD` stays at 0.5.

## 2. The strategies compared

| Strategy | Name | Core idea | How it decides to abstain |
|----------|------|-----------|---------------------------|
| **A** | Fixed threshold | A single cosine-similarity cutoff | Abstain when no passage reaches the threshold |
| **B** | Top-score / score-margin | Reject when the best-second margin is small | Abstain when `best - second < margin` |
| **C** | Adaptive / calibrated threshold | Tune the threshold on a held-out calibration set | Abstain when no passage reaches the chosen threshold |
| **D** | Evidence-aware | Similarity retrieves; evidence sufficiency decides | Abstain when `assessEvidence` does not return `supported` |
| **E** | Hybrid | Combine similarity, margin and evidence | Abstain when any gate fails (similarity, margin or evidence) |

### Strategy A — Fixed threshold (current production)

**Mechanism:** `selectPassages` filters candidates by `similarity >= threshold` and abstains when zero survive. Production default: 0.5.

**Evidence against:** The phase-2 dual-review reconciliation recalculated all ten P5 cases at the production threshold 0.5 using raw historical scores:

- **All 5 unsupported cases (`P5-004`, `P5-005`, `P5-006`, `P5-007`, `P5-010`) retain at least one passage ≥ 0.5** and therefore fail to abstain (`falsePositive`).
- **1 answerable case (`P5-002`) has its expected supporting passage (`returns:2` at 0.4952) filtered out** by the 0.5 threshold while an irrelevant passage survives.

Because answerable and unsupported scores overlap (0.494–0.812 vs 0.436–0.793), no fixed threshold cleanly separates them. Strategy A is **rejected** as the production abstention rule. Production keeps 0.5 only as the starting similarity gate.

### Strategy B — Top-score / score-margin

**Mechanism:** Compute `bestSimilarity - secondBestSimilarity`. Abstain when the margin is below a minimum, because a small margin means the top passage is not decisively better than the runner-up.

**Evidence against:** The phase-6R evaluation showed the experimental gate scored 28/44 with 3 false supports and 12 false abstentions; the combined gate scored 25/44 with 0 false supports but 17 false abstentions. A margin check alone does not establish whether the top passage actually establishes the claim — two semantically close passages can both be irrelevant to the specific question (for example `credit:2` vs `credit:1` for a crypto-payment question). Strategy B is **rejected** as a standalone rule; it is retained only as an optional diagnostic signal inside Strategy D.

### Strategy C — Adaptive / calibrated threshold

**Mechanism:** Sweep thresholds on a calibration split and choose the one optimizing a metric (recall, false-positive rate, etc.), then apply it to held-out data.

**Evidence against:** `offline-threshold.ts` already provides this sweep machinery. The sweep confirms that no threshold achieves both full recall and full abstention: answerable and unsupported score ranges overlap. Choosing a threshold on calibration does not generalize when the score distributions overlap. Strategy C is **rejected** as a standalone rule; it is retained as a diagnostic for tuning the similarity gate inside Strategy D.

### Strategy D — Evidence-aware (selected)

**Mechanism:** Similarity retrieves the candidate passages (first gate). `assessEvidence` from `src/evidence-validation.ts` then checks whether any retrieved passage actually establishes the claim in the question. Abstain when the evidence outcome is not `supported` (or `answersNegative` for yes/no questions). Similarity is necessary but not sufficient.

**Evidence for:** On the Phase 6R set, `assessEvidence` scored 28/44 — the best single-signal result among the experimental modules. Crucially, evidence-sufficiency addresses the failure mode that threshold-only cannot: a high-similarity but irrelevant passage (e.g. `credit:2` for a crypto question) is correctly not treated as support. Strategy D is **selected** for implementation.

### Strategy E — Hybrid

**Mechanism:** Require similarity to pass, margin to be adequate, and evidence to be sufficient. Abstain when any gate fails.

**Evidence:** The combined gate (similarity + evidence) scored 25/44 with 0 false supports but 17 false abstentions — too conservative for production. Adding a margin gate would only increase false abstentions. Strategy E is **rejected** as the implementation because its false-abstention rate is too high; Strategy D is implemented instead, with score-margin retained only as optional metadata.

## 3. Selected strategy: evidence-aware abstention (Strategy D)

### Decision rule

Given retrieved candidates and a question:

1. **No candidates supplied** → abstain, reason `no_passages_retrieved`, confidence 0.
2. **Every candidate malformed** (missing/blank document ID or content, non-positive/non-integer line, non-finite similarity) → abstain, reason `malformed_evidence`, confidence 0. Malformed candidates are dropped before ranking; duplicate document/line references within a company collapse to the highest-similarity copy.
3. **No candidate reaches the similarity threshold** → abstain, reason `below_similarity_threshold`, confidence 0.
4. **Evidence assessor throws** → abstain, reason `evaluation_failed`, confidence 0.
5. **Evidence outcome `supported` (or `answersNegative`)** → do not abstain; cite the supporting passages.
6. **Evidence outcome `contradicted`** → abstain, reason `contradicted_by_policy` (or `ambiguous_margin` if the optional margin gate also flags it), confidence based on evidence.
7. **Evidence outcome `insufficient`** → abstain, reason `insufficient_evidence`, confidence based on evidence.
8. **Evidence outcome `not_covered`** → abstain, reason `not_covered_by_policy`, confidence based on evidence.

Similarity is a retrieval gate only: candidates below the threshold are never
offered to `assessEvidence`. Evidence-sufficiency is the abstention decision.
`confidence` is a deterministic heuristic (rule outcome plus related-passage
presence), **not a calibrated probability**; no calibration evidence exists.

### Safe fallback

When the evidence validator cannot recognize the question (outcome `not_covered` with no related passages) or returns `insufficient`, the strategy **abstains**. It never answers from general knowledge and never infers support from a high similarity score alone.

### Query-level confidence

A number from 0 to 1 combining:
- whether evidence was `supported` (highest confidence),
- whether related but non-supporting passages exist (medium confidence, still abstain),
- whether no relevant passages exist (lowest confidence).

### Structured evaluation metadata

Every decision returns:
- `abstained` (boolean)
- `reason` (explicit, human-readable)
- `confidence` (0–1)
- `metadata`: similarity threshold used, best/second-best similarity, score margin (optional, assessed flag), evidence outcome, whether evidence supported, strategy name.

## 4. What is NOT changed

- `DEFAULT_POLICY_SIMILARITY_THRESHOLD` stays **0.5** in `src/retrieval.ts`. No production-default change is made; any change requires explicit user approval after offline evaluation.
- `searchPolicyPassages` and `selectPassages` are **unchanged**. The experimental evidence gate (`src/evidence-validation.ts`, `src/evidence-support-gate.ts`, `src/combined-support-decision.ts`) is **not wired into production**.
- Prompt 5 closure is preserved unchanged.
- `evals/historical/phase-6n-j-real-bge-m3-104-case.redacted.json` is **not modified**.

## 5. Implementation

The selected strategy is implemented in `src/abstention-strategy.ts` (EXPERIMENTAL, not wired into production). It exposes `decideAbstention(input)` returning the structured decision above, plus `AbstentionConfig` for the centralized threshold/margin/confidence configuration.

## 6. Tests

`test/prompt-7-abstention.test.ts` has 30 tests (29 scenario tests plus a structural metadata check). The scenarios cover:
- supported with high similarity (must not abstain)
- supported with lower-but-passing similarity (must not abstain)
- unsupported with high-similarity irrelevant passages (must abstain - false-support prevention)
- unsupported with low similarity (must abstain)
- unsupported with a large score margin (must still abstain)
- multiple relevant passages (non-supporting passages abstain; a supporting passage is cited)
- malformed provenance (dropped; all-malformed abstains)
- duplicate references (collapse to highest similarity)
- contradictory evidence (must abstain)
- score-margin ambiguity (must abstain via safe fallback)
- empty candidate list (must abstain)
- no-evidence-recognized question (must abstain)
- cross-company candidate filtering (including same document/line in two companies)
- yes/no question answered negatively (must not abstain)
- policy and product search staying on separate SQL paths
- evaluator/service failure (must abstain with `evaluation_failed`)
- invalid threshold/margin configuration (must throw)
- deterministic identical-input behavior without mutating candidates
- default production threshold remains 0.5 and the module is not wired into production

All tests use deterministic local fixtures and `deterministicEmbedding`; no Workers AI call, no network, no paid API.

These tests verify the experimental module's contract only. Passing them does not
satisfy README Prompt 7's threshold-tuning or production-abstention requirement,
and no production code calls `decideAbstention`.

## 7. Verification

Run `npm test` (which includes `test/prompt-7-abstention.test.ts`, `test/retrieval.test.ts`, `test/prompt-5-regression.test.ts` and the tenant-isolation suite), `npm run typecheck`, `npm run build`, and the offline threshold sweep. Do not commit, tag, or push.
