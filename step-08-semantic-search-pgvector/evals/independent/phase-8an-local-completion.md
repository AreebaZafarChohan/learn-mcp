# Phase 8AN: Local partial completion for Prompts 5, 7 and 8

Status: **LOCAL WORK COMPLETE. EXTERNAL TESTS PENDING.**

No prompt was marked COMPLETE without acceptance evidence.

## 1. README requirements addressed

- Prompt 5: evidence checks for receipt, approval and discount stacking; no unsafe production integration.
- Prompt 7: metrics hardening, invalid-input handling, reproducible combined summary, deduplication.
- Prompt 8: deployment/client evidence matrix and index/cost review.
- Prompt 2: unchanged, COMPLETE by owner attestation only.

## 2. Files changed

- `src/retrieval-metrics.ts`: threshold validation and `summarizeEvaluation`.
- `test/retrieval-metrics.test.ts`: two additional tests.
- `CLIENT-TESTING.md`: deployment/client evidence matrix.
- `RETRIEVAL.md`: current CI and metric-test baselines.
- `evals/independent/PROGRESS-TRACKER.md`: Phase 8AN development record.
- `evals/independent/phase-8an-local-completion.md` (new).

## 3. Implementation details

### Prompt 5

The support gate is **not integrated into production**. It calls the frozen validator and only downgrades supported results when:

- a receipt is asked about and absent from every passage;
- approval is asked about and absent;
- separate discount rules are assumed stackable.

It never upgrades, never changes a contradiction or grounded negative, and has seven regression tests. Integration is unsafe because:

- real score ranges still overlap;
- the gate has produced false supports and false abstentions;
- no independent real-model evaluation validates the current rule set;
- production threshold 0.5 is itself unvalidated.

A narrow rule would prevent some unsupported claims but could reject legitimate answers. Without evidence, that trade-off is arbitrary.

### Prompt 7

- `thresholdMetrics`, `questionLevelMetrics` and `summarizeEvaluation` now refuse non-finite or out-of-range thresholds.
- `summarizeEvaluation` reports raw records, distinct questions, conflicts, missing identities, fixture metrics, question-level metrics and candidate recall together.
- Canonical identity is `companyId::questionId` when company is present, otherwise `questionId`. Tenant is never part of it.
- Conflicting labels/citations are quarantined and excluded from question-level denominators.
- Historical artifact: 104 raw records, 52 distinct questions, 52 duplicates, 0 conflicts, 0 missing identities.
- `gh run list` returned no workflow runs, so GitHub Actions is not verified.

### Prompt 8

`CLIENT-TESTING.md` now separates:

- locally verified checks;
- previously deployed and evidenced items;
- items not independently reverified;
- items requiring actual Claude/ChatGPT testing.

No HNSW index was added. The measured tenant B-tree plan and small corpus do not justify it. Storage and EXPLAIN evidence remain historical measurements, not new runs.

## 4. Baseline versus updated metrics

| Measure | Baseline | Updated |
| --- | ---: | ---: |
| Support-gate tests | 7 | 7 |
| Retrieval-metric tests | 11 | **13** |
| `test:ci` passed | 857 | **859** |
| `test:ci` todo | 10 | 10 |
| Test files | 50 | 50 |
| Real BGE-M3 results | 44/44 citations, 0/60 abstentions at 0.3 | Unchanged |

No real-model evaluation was rerun. Historical results are not presented as new.

## 5. Tests and build results

| Command | Result |
| --- | --- |
| `npx vitest run test/evidence-support-gate.test.ts test/retrieval-metrics.test.ts test/deploy-preflight.test.ts --maxWorkers=1` | **33 passed** |
| `npm run test:ci` | **50 files passed; 859 passed; 10 todo** |
| `npm run typecheck` | **Passed** |
| `npm run build` | **Passed** |

## 6. Remaining defects

- No validated threshold or abstention strategy.
- No independent human evaluation.
- No client tests or screenshots.
- GitHub Actions has not run.
- Two local commits remain unpushed.
- Workers AI cost remains unmeasured.

## 7. Final prompt classifications

| Prompt | Classification | Why |
| --- | --- | --- |
| 2 | **COMPLETE (owner-attested)** | Design documented; owner states plan mode was used; no transcript |
| 5 | **PARTIAL** | Citations strong; abstention fails |
| 7 | **PARTIAL** | Metrics improved; no defensible threshold |
| 8 | **PARTIAL** | Deployed and smoke-checked; client tests pending |

## 8. Why unresolved requirements cannot be completed locally

- A defensible abstention rule needs independent real-model questions and labels.
- Claude/ChatGPT tests need owner accounts and UI access.
- Human evaluation needs real participants and a sealed key.
- GitHub Actions needs the commits pushed.
- Screenshots and submission need the deployed client experience.

## 9. Boundary confirmation

Step 07 is untouched. Corpus manifest SHA-256 remains:

`943f641d2591dbf37a13851f0fb1cedfa083e9638c8c096aa6ebd256f21cdcaa`

No production database mutation, migration, Cloudflare operation, deployment, secret rotation, Workers AI call or Git mutation occurred in this phase.
