# Phase 8AR: Evidence-driven closure of Prompts 5, 7 and 8

Status: **LOCAL IMPLEMENTATION COMPLETE. PROMPTS 5, 7 AND 8 REMAIN PARTIAL.**

No prompt was marked COMPLETE without its acceptance evidence.

## 1. Phase outcome

- Strengthened experimental evidence tests without touching production.
- Corrected the CI concurrency baseline: 8 workers is flaky; 4 workers passed.
- Expanded the client-test evidence matrix.
- No new threshold, deployment or client result was invented.

## 2. Changed files

- `test/evidence-support-gate.test.ts`
- `test/combined-support-decision.test.ts`
- `test/retrieval-metrics.test.ts`
- `CLIENT-TESTING.md`
- `package.json`
- `RETRIEVAL.md`
- `evals/independent/phase-8ak-ci-and-evaluation-closure.md` (later-correction note)
- `evals/independent/PROGRESS-TRACKER.md`
- `evals/independent/phase-8ar-technical-gap-closure.md` (new)

## 3. Prompt 5 result

Root cause: unsupported questions retrieve real policy lines with moderate similarity. Similarity measures closeness, not whether the line establishes the claim.

Added tests:

- conflicting clearance evidence resolves to a grounded negative;
- a candidate from another company is ignored;
- (from the previous phase) receipt, approval and stacking checks.

Current experimental counts: **9 support-gate tests** and **6 support-gate decision tests**. All focused tests pass.

Production remains unchanged:

- threshold **0.5**;
- support gate **not imported** by the production path.

The evidence validator still has false supports and false abstentions on the blind set (28/44). Integration is **not justified**.

Prompt 5: **PARTIAL**.

## 4. Prompt 7 result

- Composite identity `companyId::questionId` is tested.
- Tenant duplicates deduplicate from **104 records to 52 questions**.
- Conflicts and missing identities are quarantined.
- Threshold boundary `similarity >= threshold` is now tested.
- Empty datasets return `null` rates.
- `test:ci` was corrected to **4 workers** after the 8-worker configuration failed with pool-start timeouts in four suites.
- GitHub Actions still has no runs.

Threshold classification: **UNAVAILABLE**. The score ranges overlap and the saved 104 cases are not independent validation.

Prompt 7: **PARTIAL**.

## 5. Prompt 8 result

- Deployment remains `learn-mcp-step-08`, version `6901bfe4-0225-4bbd-ad09-bcc2b4e50eae`.
- D1: 6/6 migrations.
- Live checks: OAuth metadata 200, `/get-session` 200, unauthenticated `/mcp` 401 with `WWW-Authenticate`.
- `npm run deploy:preflight`: **READY=true**.
- `CLIENT-TESTING.md` now has per-scenario expected behaviour, required evidence, actual result and PASS/FAIL/BLOCKED/PENDING status.
- HNSW remains unjustified by the measurements.
- Workers AI cost remains unmeasured.
- No Claude or ChatGPT interaction has run.

Prompt 8: **PARTIAL**.

## 6. Exact commands and results

```powershell
npx vitest run test/evidence-support-gate.test.ts test/combined-support-decision.test.ts test/retrieval-metrics.test.ts --maxWorkers=1
# 3 files passed; 29 passed

npx vitest run --exclude test/tenancy/cross-tier-isolation.test.ts --maxWorkers=4
# 51 files passed; 868 passed; 10 todo

npm run typecheck
# passed

npm run build
# passed
```

An earlier 8-worker CI attempt failed with worker-pool startup timeouts in invitation-page, SSO, OAuth-flow and identity suites. It is reported as a failure, not hidden. The same suite completed at 4 workers.

## 7. Before/after metrics

| Measure | Before | After |
| --- | ---: | ---: |
| Support-gate tests | 7 | **9** |
| Support-gate decision tests | 4 | **6** |
| Retrieval-metric tests | 13 | **14** |
| Stable CI baseline | 8 workers, flaky | **4 workers, 868 passed, 10 todo** |
| Real abstention at 0.3 | 0/60 | 0/60 (no rerun) |

No real-model evaluation was rerun. Historical BGE-M3 results are unchanged.

## 8. Actual versus expected behaviour

| Scenario | Expected | Actual |
| --- | --- | --- |
| Supported policy question | Cited answer | 44/44 historical citations |
| Unsupported question | Abstain | **Returns passages; 0/60** |
| Conflicting clearance rules | Grounded negative | Passes in the experimental arm only |
| Cross-company candidate | Ignored | Passes in unit tests; live cross-tier 6/6 |
| Test-embedder in production | Impossible by configuration | Preflight blocks an `EMBEDDING_PROVIDER` binding |

## 9. Limitations and unresolved blockers

- No independent human evaluation data.
- No defensible threshold.
- Client testing and screenshots missing.
- Workers AI cost unmeasured.
- Worker-pool concurrency remains resource-sensitive; 4 workers passed one complete run.
- Local commits are unpushed.

## 10. Final acceptance recommendation

| Prompt | Recommendation |
| --- | --- |
| 5 | **PARTIAL** — keep production conservative |
| 7 | **PARTIAL** — threshold unavailable |
| 8 | **PARTIAL** — client verification pending |

Human approval is owner-attested and separate from these technical decisions. Independent human evaluation remains HUMAN INPUT REQUIRED.

## 11. Evidence paths

- `evals/historical/phase-6n-j-real-bge-m3-104-case.redacted.json`
- `evals/historical/phase-6n-j-provenance.md`
- `src/retrieval-metrics.ts`
- `src/evidence-support-gate.ts`
- `src/combined-support-decision.ts`
- `CLIENT-TESTING.md`
- `RETRIEVAL.md`
