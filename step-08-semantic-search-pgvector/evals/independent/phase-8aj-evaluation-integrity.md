# Phase 8AJ: Evaluation integrity and remaining local requirements

Status: **LOCAL IMPLEMENTATION COMPLETE. FULL CI RUN HAD ONE ENVIRONMENTAL SUITE FAILURE.**

## 1. Deduplication design and tests

`src/retrieval-metrics.ts` now exposes:

- `IdentifiedMetricCase` with optional `questionId`, `recordId` and `tenantId`;
- `deduplicateMetricCases(records)`;
- `questionLevelMetrics(records, threshold)`.

Canonical identity is the trimmed underlying `questionId`. The tenant is **never** part of the key. A group whose records disagree on expected outcome, document or line is a conflict. Conflicting groups and records with no question ID are excluded from downstream metrics and reported separately.

`thresholdMetrics` remains fixture-level. `questionLevelMetrics` reports independent-question results separately, including both optimistic and conservative readings:

- supported question answered in **any** fixture;
- supported question answered in **all** fixtures;
- unsupported question rejected in **all** fixtures;
- unsupported question accepted in **any** fixture.

Five new tests cover tenant copies, exact copies, conflicting labels, conflicting citations, missing IDs, empty datasets, and the fixture-versus-question distinction. `test/retrieval-metrics.test.ts` now has **10 passing tests**.

## 2. Raw versus unique sample counts

Applied to the saved 104-case real report:

| Measure | Value |
| --- | ---: |
| Raw records | 104 |
| Distinct underlying questions | **52** |
| Duplicate records | **52** |
| Conflicting question groups | **0** |
| Records with missing identity | **0** |

At threshold 0.3, question-level results:

| Measure | Value |
| --- | ---: |
| Supported questions | 22 |
| Answered in any fixture | 22 |
| Answered in all fixtures | 22 |
| Unsupported questions | 30 |
| Rejected in all fixtures | **0** |
| Accepted in any fixture | **30** |
| Recall (any / all) | 1.0 / 1.0 |
| Correct abstention (all) | 0.0 |
| False support (any) | 1.0 |

The historical fact is preserved: **52 underlying questions repeated across four tenant fixtures, not 104 independent questions.**

## 3. Conflicting-record handling

- A group with different expected labels is a conflict.
- A group with different expected document or line is a conflict.
- All records in a conflict are retained in the returned group.
- Conflicts are excluded from question-level metrics and counted.
- Nothing is silently discarded or resolved by choosing the first record.

## 4. Evaluation reproducibility

- Fixture-level and question-level metrics are named separately.
- Wilson intervals remain available for proportions.
- Empty datasets return `null` rates instead of zero.
- Deterministic tests use no database or model.
- Dataset provenance must be supplied by the caller; the metrics module does not infer it.

## 5. Prompt 2, 5, 7 and 8 status

| Prompt | Status | Reason |
| --- | --- | --- |
| 2 | **PARTIAL** | Architecture and decision plan documented; historical plan-mode use unverified |
| 5 | **PARTIAL** | Support gate experimental, not in production; abstention not solved |
| 7 | **PARTIAL** | Metrics improved; no independent threshold evidence |
| 8 | **PARTIAL** | Preflight and submission checklist improved; no deployment or client tests |

## 6. Changed files

- `src/retrieval-metrics.ts`
- `test/retrieval-metrics.test.ts`
- `RETRIEVAL.md`
- `NOTES.md`
- `evals/independent/PROGRESS-TRACKER.md`
- `evals/independent/phase-8aj-evaluation-integrity.md` (new)

## 7. Verification results

| Check | Result |
| --- | --- |
| Focused metrics tests | **10 passed** |
| `npm run test:ci` | **DID NOT PASS**: 832 passed, 8 skipped, 10 todo; `test/worker.test.ts` suite failed on a 120s hook timeout starting the Cloudflare pool |
| `test/worker.test.ts` alone | **8 passed** in 21.93s |
| `npm run typecheck` | **Passed** |
| `npm run build` | **Passed** |

The failed suite is a worker-pool startup timeout under a 50-worker run, not a metrics assertion. Re-running that file alone passes. It remains an unresolved environment/resource flake and is not reported as green.

## 8. Submission deliverables

Created or updated locally: `NOTES.md` submission-evidence checklist, deployment approval package, preflight checker.

Still pending: live `/mcp` URL, deployment, Claude and ChatGPT tests, genuine `claude.png`/`chatgpt.png`, defence video, learner reflection, `step-08-done` tag and the submission form.

## 9. External approval requirements

- D1 migration verification and application.
- Deployed `BETTER_AUTH_SECRET`.
- Owner approval to deploy.
- Client testing.
- Human evaluation participation, reviews and sealed key.

## 10. Production readiness

**NOT READY.** Abstention is unresolved and the support gate is not production-integrated.

## 11. Human evaluation readiness

**NOT READY / HUMAN INPUT REQUIRED.** No participants, questions, reviews, adjudications or sealed key exist.

## 12. Submission readiness

**NOT READY.**

## 13. Git status

Working on local `main`, HEAD `379b36450acb4438edd249ad236627556df947bc`, **2 commits ahead** of `origin/main`, not pushed. The working tree has uncommitted documentation and experimental files; nothing was staged, committed or pushed in this phase.

## 14. Frozen data and Step 07

- Corpus manifest SHA-256 unchanged: `943f641d2591dbf37a13851f0fb1cedfa083e9638c8c096aa6ebd256f21cdcaa`.
- Step 07 status empty.
- No sealed or owner-only material was accessed.
- No Workers AI, Neon, SQL, Cloudflare, deployment, credential or Git mutation occurred.
