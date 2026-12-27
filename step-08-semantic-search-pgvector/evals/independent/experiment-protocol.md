# Independent abstention experiment protocol

Status: design package only. No independent questions, labels or predictions exist yet.

## 1. Roles

- **Corpus maintainer:** freezes and hashes the policy corpus. Does not write questions or labels.
- **Question authors:** write original questions from the frozen corpus and category definitions. They see no existing questions, predictions, validator rules or failure IDs.
- **Label reviewers:** two per question, working independently. They see the corpus and question, never predictions or each other's review.
- **Adjudicator:** resolves only disagreements, using both reviews and the corpus. Never sees predictions.
- **Evaluation operator:** runs the sealed prediction stage after questions and labels are hashed. Does not author or label.
- **Key custodian:** holds the sealed answer key outside the repository and releases it only after the prediction hash is recorded.

One person may fill more than one role only if the overlap is documented; authorship and adjudication should not be the same person.

## 2. Corpus freeze

`corpus-manifest.json` (version 2) records the existing fixture documents, rule counts and per-document SHA-256 hashes, plus the full-corpus hash. The source is `evals/policies.ts`, not a fresh Neon snapshot. Version 2 supersedes v1 (`manifestSha256: b76ec4d6efd1a6120a0d3156f43282e471cdedb881ab6908c74279bc4d66e67f`), replacing the two live shared-fixture organization IDs with symbolic `organizationRef` names (`DB_EVAL_FIXTURE_ORG_SHARED_ACME`, `DB_EVAL_FIXTURE_ORG_SHARED_NORTHWIND`) whose real values stay only in local ignored configuration. The six document hashes and `sourceCorpusHash` are unchanged. The manifest distinguishes shared and enterprise tenant fixtures.

Any corpus change after freeze invalidates the package and requires a new freeze before question generation.

## 3. Dataset design

Minimum targets:

- 300 held-out supported questions.
- 300 held-out unsupported questions.
- A separate calibration set, at least 150/150.
- Balanced acme and northwind coverage in every split.
- At least 30 held-out cases per eligible category/outcome pair
  (`category-definitions.md`).

Categories:

- direct answerable,
- paraphrased policy,
- explicit negative,
- temporal condition,
- conditional eligibility,
- similar-but-unsupported,
- ambiguous,
- contradictory assumption,
- multi-condition,
- multi-rule,
- conversational wording.

Unsupported questions must be demonstrably unsupported by the frozen corpus. No policy is invented to create a negative.

These targets are declared, not reduced. With the frozen 20-rule corpus they
may not be reachable; `feasibility.md` documents the arithmetic, and collected
datasets report achieved counts and shortfalls instead of claiming the targets
were met.

## 4. Leakage prevention

1. Freeze and hash the corpus.
2. Assign authors before generation and attest their access.
3. Collect questions with no model access.
4. Normalize text; reject exact duplicates and flag near-duplicates with token Jaccard ≥0.9 or shared 5-gram shingles.
5. Assign two reviewers independently, each working alone.
6. Adjudicate only the disagreements; `unresolved` is a recorded result, not a
   failure.
7. **After adjudication and before any model run**, group questions by
   `companyId` + `topicGroup` (and their `ruleFamily`) and assign groups to
   calibration or held-out with the deterministic rule in `split-rule.md`. No
   group may cross splits and no group is split to force an exact count.
8. Seal final labels and expected citations in the answer key
   (`answer-key-schema.json`).
9. Hash the question set and answer key separately.
10. Run and lock predictions; hash the prediction file.
11. Unseal the key and score.

Hashes prove integrity, not independence. Access control and separate people are required.

## 5. Metrics, defined before any model run

`scoring-map.md` is the authoritative definition of the verdict for every
adjudicated label and prediction, and of every denominator. In summary, for
each candidate over the held-out set:

- **False-support rate** = `supported` predictions on unsupported, contradictory
  or ambiguous questions / all unsupported, contradictory and ambiguous
  questions. Safety-critical.
- **Supported recall** = answerable questions accepted with the expected
  document and line / answerable questions.
- **Unsupported rejection rate** = unsupported questions answered
  `insufficient` or `not_covered` / unsupported questions.
- **Contradictory detection rate** = contradictory questions answered
  `contradicted` / contradictory questions.
- **Ambiguous rejection rate** = ambiguous questions answered `insufficient` /
  ambiguous questions.
- **Citation accuracy** = accepted answerable predictions citing the expected
  line / accepted answerable predictions.
- **Error rate** = `error` predictions / scored questions. An `error` is never a
  correct abstention.
- **Unresolved questions** are excluded from every denominator and reported
  separately.
- **Cross-company leakage** = returned references whose `tenantCompanyId` is not
  the asking company. Any value above zero fails.
- **Per-company consistency**: each company must meet the same floors; no pooled average may hide one company's failure.
- **Latency**: p50 and p95 of end-to-end decision time, measured per candidate.
- **Additional Workers AI requests and cost**: count per question; price only from measured provider data, never invented.

Reviewer independence is reported with Cohen's kappa and percent agreement
between the two reviewers, before adjudication (`cohensKappa`).

Confidence intervals use the Wilson score interval for proportions. With zero observed false supports, the 95% upper bound is about 2.5% at 150 abstain cases and 1.3% at 300. Small sets cannot establish a low failure rate. The Phase 8E targets (≤1% false support, ≤3% upper bound, ≥85% recall) are proposed, not validated.

## 6. Experiment configuration

Four decision candidates:

1. similarity-only, threshold 0.3;
2. similarity-only, threshold 0.5;
3. experimental evidence validator;
4. experimental combined decision.

Two experiment types:

- **Retrieval-quality experiment:** real BGE-M3 query embeddings and real tenant-scoped database retrieval; measure expected-citation recall in the top three.
- **Decision-quality experiment:** consume one frozen candidate set and compare decisions only.

The same candidate must receive identical evidence in every decision candidate. One retrieval pass writes a candidate file keyed by question ID; every decision candidate reads that exact file. The file is hashed, and no decision candidate may re-embed or re-query. If retrieval must be repeated, all candidates are invalidated and rerun together.

Production thresholds and behavior are not changed by this protocol.

## 7. Remaining human requirements

- Recruit authors and two reviewers per question, plus an adjudicator and key custodian.
- Write and review the actual questions.
- Collect and seal the answer key.
- Arrange storage for the sealed key outside the repository.
- Approve any real Workers AI or Neon execution separately.

## 8. Owner decisions of 2026-12-20

These supersede any conflicting wording above. Each is implemented in the
named document and in `src/independent-eval.ts`.

| Ref | Decision | Where |
| --- | --- | --- |
| F1 | Step 08 freeze commit `ab2d98af0f3724c8e141b2632a0e16718eb6b83a` is verified as an ancestor of HEAD `379b36450acb4438edd249ad236627556df947bc` on `main` and recorded in `FREEZE.md`; the push remains pending | `FREEZE.md` |
| F2 | Preserve the 20-rule corpus; do not force 900 questions or claim the confidence bounds; publish the feasibility assessment | `feasibility.md` |
| F4 | An adjudication may record `unresolved`, with a reason; it is excluded from scoring and reported separately | `review-schema.json`, `scoring-map.md` |
| F5 | The answer key has its own schema and lives outside the repository | `answer-key-schema.json` |
| F6 | Outcome mapping and denominators fixed before any run | `scoring-map.md` |
| F7/F19 | Split after adjudication and before any model run, by company + topicGroup, from a fixed seed | `split-rule.md` |
| F9 | Each returned reference is validated against the asking company's frozen inventory; `tenantCompanyId` is a checked claim, not ownership proof, and supplied `passageText` must match the frozen line | `prediction-schema.json`, §5 |
| F11 | All 11 categories defined; the 30-case minimum applies only to eligible category/outcome pairs | `category-definitions.md` |
| F14 | Participants receive `corpus-participant.md`; the manifest with tenant fixtures stays operator-only | `README.md`, `human-review/` |
| F15/F16 | Role-prefixed participant IDs and a roster; reviewer agreement (Cohen's kappa) reported | `participant-roster-schema.json`, §5 |
| F18 | RFC 3339 date-time parity for `createdAt` and `sealedOn`: JSON Schema `format: date-time` plus the shape pattern, and Zod `z.iso.datetime({ offset: true })` | `question-schema.json`, `answer-key-schema.json`, `src/independent-eval.ts` |
| F3/F8 | Company-aware deduplication and near-duplicate flags | `dedup-policy.md` |

Splits are now planned **after** reviews and adjudication (F7/F19), so the
step order in §4 is the account to follow.
