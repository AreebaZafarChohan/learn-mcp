# Collection checklist for the project owner

Legend:

- **[D] Documentation prepared** in this package.
- **[H] Human action required.** Nothing in this row has happened yet.

## 1. Package and corpus

- [D] Role guides, author and reviewer instructions, adjudication rules, intake template, blank templates.
- [D] Frozen manifest: `evals/independent/corpus-manifest.json`, version 2, 2026-12-20 (symbolic organization references; supersedes v1 SHA-256 `b76ec4d6efd1a6120a0d3156f43282e471cdedb881ab6908c74279bc4d66e67f`).
- [D] Participant corpus: `evals/independent/corpus-participant.md` (no tenant identifiers).
- [D] Schemas: question, review (with `unresolved`), prediction (with `tenantCompanyId`), answer key, participant roster.
- [D] Decisions: `category-definitions.md`, `scoring-map.md`, `split-rule.md`, `dedup-policy.md`, `feasibility.md`, `FREEZE.md`.
- [H] Recompute the corpus hashes and confirm they match the manifest. (Done 2026-12-20; repeat from a clean checkout after the freeze commit.)
- [H] Record who froze the corpus and when.
- [H] **Commit Step 08** in GitHub Desktop and record the commit hash in `FREEZE.md`.

## 2. Feasibility acknowledgement

- [D] `feasibility.md` states what the 20-rule corpus can and cannot supply.
- [H] Decide whether to expand the corpus. Until then, report shortfalls and do not claim the 95% confidence bounds.

## 3. Recruitment

- [H] Recruit at least one author, two reviewers per question, an adjudicator, a key custodian and an operator.
- [H] Assign role-prefixed participant IDs (`author-01`, `reviewer-01`, …) and record the roster.
- [H] Collect a signed intake declaration from each participant.
- [H] Check prior exposure and conflicts; decide who counts as independent.
- [H] Confirm the adjudicator is not a reviewer or author for the same questions, or record an approved overlap.
- [H] Confirm the custodian is not the operator.

## 4. Question collection

- [H] Give authors only `corpus-participant.md`, `category-definitions.md`, `dedup-policy.md` and the company context.
- [H] Collect submissions in `question-schema.json`.
- [H] Confirm both companies are covered.
- [H] Confirm no submission contains an expected answer, label or score.
- [H] Run `validateQuestionSubmissions`: reject duplicate IDs, same-company duplicates and same-company near-duplicates; keep cross-company twins (`dedup-policy.md`).

## 5. Independent review

- [H] Assign two reviewers per question with no shared review.
- [H] Collect two independent reviews in `review-schema.json`.
- [H] Confirm reviewers did not see predictions, validator output or each other's work.
- [H] Report reviewer agreement (Cohen's kappa) before adjudication.

## 6. Adjudication

- [H] Route every disagreement, including different required conditions, to adjudication.
- [H] Resolve only from the frozen corpus.
- [H] Record rationale and final outcome; `unresolved` requires `unresolvedReason`.
- [H] Keep unresolved cases unresolved; do not force agreement; report them separately.

## 7. Split

- [H] After adjudication and before any model run, run `planSplits` (`split-rule.md`).
- [H] Store `splits.json` with its seed; confirm no group crosses splits.
- [H] Confirm both companies appear in both splits; record balance shortfalls from `reportDatasetTargets`.

## 8. Sealing and hashing

- [H] Build the answer key in `answer-key-schema.json`; `corpusSourceHash` must equal the manifest.
- [H] Store the answer key outside the repository, accessible only to the custodian.
- [H] Hash the question set and the answer key separately and record both in the run log (not in this package).
- [H] Never co-locate `key.json` with `predictions.json`.

## 9. Predictions

- [H] Confirm the operator cannot open the key.
- [H] Run the four frozen candidates on identical candidate inputs.
- [H] Record predictions in `prediction-schema.json`, each reference naming `tenantCompanyId`.
- [H] Hash and lock the prediction file before key release.

## 10. Release and scoring

- [H] Custodian releases the key after the prediction hash is recorded.
- [H] Score with `scoring-map.md`: unresolved excluded and reported separately; an `error` is never a correct abstention.
- [H] Report calibration and held-out separately; report each company separately; do not tune on held-out.

## 11. Validation commands

Local checks, run inside the Step 08 folder:

```powershell
npx vitest run test/independent-eval.test.ts test/independent-eval-package.test.ts --maxWorkers=1
```

For a folder of real submissions (read-only; writes only its report beside them):

```powershell
npm run eval:independent:validate -- --dir <folder>
```

## Current state

No participant has been recruited, no independent question has been written, no
label has been collected and no prediction exists. The freeze commit has not
been reported. Nothing in this list marked [H] has happened.
