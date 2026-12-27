# Phase 8AQ evidence index

Every row points to an existing source. No secret or live organization identifier is reproduced.

| Evidence ID | Prompt | Claim | Source | Verification | Result | Limitation | Provenance |
| --- | --- | --- | --- | --- | --- | --- | --- |
| HA-01 | All | Human reviewer approved the Step 08 work | `phase-8al-human-review-approval.md`; `STEP08-STATUS.md` | Owner confirmation recorded | APPROVED | Reviewer ID, date, consent and itemized scope NOT RECORDED | Owner attestation |
| HA-02 | All | Independent human evaluation is complete | `PROGRESS-TRACKER.md` | Stage count | NOT complete: 0/12 | No participants or data | AI analysis |
| CR-01 | All | Frozen corpus is unchanged | `corpus-manifest.json`; `FREEZE.md` | Recomputed SHA-256 | `943f641d…cdcaa` matches | None | Local verification |
| CR-02 | All | Step 07 is untouched | Git working tree | `git status -- step-07-multi-tenancy` | Empty | None | Local verification |
| P5-01 | 5 | Policy and product search tools exist | `src/retrieval.ts`; `src/server.ts` | Source inspection | Implemented | Production abstention unresolved | Implementation |
| P5-02 | 5 | 44/44 supported expected lines retrieved | `evals/historical/phase-6n-j-real-bge-m3-104-case.redacted.json`; `RETRIEVAL.md` | Counted from saved results | 44/44 | Historical BGE-M3 run | Historical real-model |
| P5-03 | 5 | 0/60 correct abstentions at threshold 0.3 | Same artifact | Counted unsupported results with no accepted passage | 0/60 | Historical run | Historical real-model |
| P5-04 | 5 | At 0.5, recall ≈0.909 and false support ≈0.533 | `RETRIEVAL.md` Prompt 7 sweep | Offline sweep of the artifact | Reported | Derived, not an original run output | Historical analysis |
| P5-05 | 5 | Answerable and unsupported scores overlap | `RETRIEVAL.md` | Minimum/maximum comparison | Answerable 0.494–0.812; unsupported 0.436–0.793 | One corpus | Historical analysis |
| P5-06 | 5 | Support guard exists and is tested | `src/evidence-support-gate.ts`; `test/evidence-support-gate.test.ts` | Focused suite | 7 tests pass | Narrow rule grammar | Implementation + local verification |
| P5-07 | 5 | Separate support-gate decision arm exists | `src/combined-support-decision.ts`; `test/combined-support-decision.test.ts` | Focused suite | 4 tests pass | Not production | Implementation + local verification |
| P5-08 | 5 | Blind-set validator result | `phase-8ab-reviewer-comparison.md`; `PROGRESS-TRACKER.md` | Reviewer comparison | 28/44, 3 false supports, 12 false abstentions | Single-author AI set | AI diagnostic |
| P5-09 | 5 | Blind-set combined result | Same | Reviewer comparison | 25/44, 0 false supports, 17 false abstentions | Same | AI diagnostic |
| P5-10 | 5 | Production threshold remains 0.5 and the guard is not integrated | `src/retrieval.ts:40`; no production import | Source inspection | 0.5; not integrated | None | Implementation |
| P7-01 | 7 | Metrics module exists and is tested | `src/retrieval-metrics.ts`; `test/retrieval-metrics.test.ts` | Focused suite | 13 tests pass | Synthetic fixtures | Implementation + local verification |
| P7-02 | 7 | 104 records are 52 questions | Redacted historical artifact | `deduplicateMetricCases` | 104 raw, 52 distinct, 52 duplicates, 0 conflicts, 0 missing | Repeated tenants | Local verification |
| P7-03 | 7 | Conflicts and missing IDs are quarantined | `src/retrieval-metrics.ts` | Unit tests | Conflicting groups excluded and reported | None | Local verification |
| P7-04 | 7 | Offline four-arm comparison command | `scripts/analyze-evidence-decisions.ts`; `package.json` | Executed on saved report | 104 cases, no issues | Saved report is contaminated | Local verification |
| P7-05 | 7 | Four-arm comparison output | Command output; `RETRIEVAL.md` | Executed | Similarity 44/104; evidence and combined arms 104/104 each | Diagnostic only | AI analysis |
| P7-06 | 7 | Deterministic CI baseline | `package.json`; `test:ci` run | Executed | 51 files, 863 passed, 10 todo | Cross-tier excluded | Local verification |
| P7-07 | 7 | Typecheck and build | Commands | Executed | Both passed | None | Local verification |
| P7-08 | 7 | GitHub Actions status | `gh run list` | Read-only API call | No runs | Workflow not pushed | Not verified |
| P7-09 | 7 | Threshold cannot be certified | `RETRIEVAL.md`; `abstention-strategy-review.md` | Analysis | No defensible threshold | Needs independent data | AI analysis |
| P8-01 | 8 | Worker deployed | Cloudflare deployments API; `NOTES.md` | Read-only API call | `learn-mcp-step-08`, version `6901bfe4-0225-4bbd-ad09-bcc2b4e50eae` | One deployment | Live verification |
| P8-02 | 8 | D1 migrations applied | `cf d1 migrations apply/list` | Executed | 6/6; list empty | None | Live verification |
| P8-03 | 8 | Hidden auth secret binding exists | Deployment output | Observed binding | Present as hidden Secret | Value not read | Live verification |
| P8-04 | 8 | Live HTTP checks | `curl` against the Worker | Executed | Metadata 200; `/get-session` 200; unauth `/mcp` 401 with `WWW-Authenticate` | No authenticated tool call | Live verification |
| P8-05 | 8 | Deploy preflight | `src/deploy-preflight.ts`; `test/deploy-preflight.test.ts`; `npm run deploy:preflight` | Focused suite and command | Passed; `READY=true` | Local configuration only | Implementation + local verification |
| P8-06 | 8 | Storage and EXPLAIN measured | `RETRIEVAL.md` | Historical measurement | Recorded | Not rerun in this phase | Historical analysis |
| P8-07 | 8 | HNSW not justified | `RETRIEVAL.md`; EXPLAIN record | Analysis | No index added | Small corpus | AI analysis |
| P8-08 | 8 | Workers AI cost | `RETRIEVAL.md` | Inspection | Unmeasured | No usage or price data | AI analysis |
| P8-09 | 8 | Claude/ChatGPT tests and screenshots | `CLIENT-TESTING.md`; `NOTES.md` | Inspection | Not done; files missing | Needs owner client access | Not verified |
| P8-10 | 8 | Client test instructions | `CLIENT-TESTING.md` | Inspection | Prepared | Not executed | Implementation |
