# Phase 8AK: CI stability and evaluation integrity closure

Status: **CONTROLLED-CONCURRENCY CI BASELINE ESTABLISHED. PROMPTS UNCHANGED.**

> Later correction (Phase 8AR): eight workers proved flaky after two passes; CI
> is now configured for four workers. See `phase-8ar-technical-gap-closure.md`.

## 1. CI root-cause findings

The default deterministic run spawned 50 Workers. One suite, `test/worker.test.ts`, hit a 120-second hook timeout while starting the Cloudflare pool. The same file passed alone in 21.93 s. The evidence is consistent with concurrent worker-start resource exhaustion, not a failing assertion.

The suite was re-run with controlled concurrency:

| Configuration | Result |
| --- | --- |
| Default concurrency | **DID NOT PASS**: 832 passed, 8 skipped, 10 todo; `test/worker.test.ts` pool-start timeout |
| 8 workers, first run | **PASS**: 50 files, 854 passed, 10 todo, 106.17 s |
| 8 workers, configured run | **PASS**: 50 files, 855 passed, 10 todo, 103.47 s |
| `test/worker.test.ts` alone | **PASS**: 8 tests, 12.76 s |

`package.json` now runs `test:ci` with `--maxWorkers=8`. No test was skipped or weakened, and the cross-tier suite remains explicitly environment-gated.

The worker startup failure did not recur at 8 workers, but the cause is inferred from concurrency correlation rather than a profiler.

## 2. Exact commands and results

```powershell
npx vitest run --exclude test/tenancy/cross-tier-isolation.test.ts --maxWorkers=8
# 50 files passed; 854 passed; 10 todo

npm run test:ci
# 50 files passed; 855 passed; 10 todo

npx vitest run test/worker.test.ts --maxWorkers=1
# 8 passed

npx vitest run test/retrieval-metrics.test.ts --maxWorkers=1
# 11 passed
```

`npm run typecheck` passed. `npm run build` passed.

## 3. Deduplication verification

Canonical identity is:

- `companyId::questionId` when a company is present;
- `questionId` otherwise.

The tenant is never part of the key. IDs are not merged across companies. Conflicting expected outcomes, documents or lines are grouped, reported and excluded from question-level metrics. Original records are retained. Records without a question ID are rejected.

`test/retrieval-metrics.test.ts` has 11 passing tests, including same ID across companies, tenant copies, conflicting labels and citations, missing IDs, empty input and fixture-versus-question metrics.

## 4. Question identity design

`questionId` is the underlying-question key. `companyId` joins it because a question ID may be reused by another company. `tenantId` and `recordId` are metadata only. `canonicalQuestionIdentity` documents and tests this rule.

## 5. Four-fixture explanation

From the saved real report:

- 4 tenant targets × 26 questions = **104 raw records**.
- 2 companies × 26 questions = **52 unique questions**.
- Each company has **two** tenant targets, so each question appears **exactly twice**, not four times.
- 4 targets × 11 answerable = **44 answerable records**; 2 × 11 = **22 unique supported questions**.
- 4 targets × 15 unsupported = **60 unsupported records**; 2 × 15 = **30 unique unsupported questions**.

The same `demo-company` organization ID appears in shared and enterprise databases, but it acts for Acme in one and Northwind in the other, so their question sets are different.

## 6. Correct metric denominators

Fixture-level:

- supported recall: true positives / **44**
- false support: accepted unsupported / **60**
- correct abstention: rejected unsupported / **60**
- false abstention: missed answerable / **44**

Independent-question level:

- supported recall any/all: / **22**
- false support any: / **30**
- correct abstention all: / **30**
- false abstention any: / **22**

At 0.3, the historical artifact gives supported any/all 22/22, unsupported rejected in all 0/30, accepted in any 30/30, recall 1, abstention 0 and false support 1. Citation correctness remains 44/44 fixture records. These historical BGE-M3 results are unchanged.

## 7. Exact changed-file list

- `src/retrieval-metrics.js` equivalent: `src/retrieval-metrics.ts`
- `test/retrieval-metrics.test.ts`
- `package.json`
- `RETRIEVAL.md`
- `evals/independent/PROGRESS-TRACKER.md`
- `evals/independent/phase-8ak-ci-and-evaluation-closure.md` (new)

## 8. Git status

Branch `main`, HEAD `379b36450acb4438edd249ad236627556df947bc`, **2 ahead / 0 behind** `origin/main`, not pushed. Changes are uncommitted and unstaged. No Git mutation occurred in this phase.

## 9. Frozen manifest

`evals/independent/corpus-manifest.json` SHA-256:

`943f641d2591dbf37a13851f0fb1cedfa083e9638c8c096aa6ebd256f21cdcaa`

Unchanged. Step 07 status is empty.

## 10. Prompt 2, 5, 7 and 8 status

| Prompt | Status | Reason |
| --- | --- | --- |
| 2 | **PARTIAL** | Design documented; historical plan-mode use unverified |
| 5 | **PARTIAL** | Support gate experimental; abstention unresolved |
| 7 | **PARTIAL** | Metrics and CI improved; no independent threshold evidence |
| 8 | **PARTIAL** | Preflight and docs improved; no deployment or client tests |

No prompt was marked COMPLETE.

## 11. Remaining blockers

- No defensible abstention threshold.
- No independent human evaluation data.
- D1 migration status and deployed `BETTER_AUTH_SECRET` unverified.
- No deployment or Claude/ChatGPT testing.
- No screenshots, final `NOTES.md`, tag or submission.
- Worker-pool behavior is stable at 8 workers but the exact resource limit is not measured.

## 12. Production and human-evaluation readiness

- **Production:** NOT READY.
- **Human evaluation:** NOT READY / HUMAN INPUT REQUIRED.
- **Submission:** NOT READY.

No Workers AI, Neon, SQL, Cloudflare, deployment, credential or Git mutation occurred.
