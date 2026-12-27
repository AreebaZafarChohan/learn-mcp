# Independent human evaluation progress tracker

Status: **HUMAN INPUT REQUIRED**

This tracks the independent evaluation workflow. Preparation documents and
schemas do not count as completed human work. No participant, question, label,
adjudication, prediction or score is recorded here.

## Summary

| Measure | Value |
| --- | --- |
| Stages tracked | 12 |
| Human stages completed | **0** |
| Stages with preparation material | 12 |
| Stages requiring human input | 12 |
| Corpus freeze | Manifest frozen; commit recorded locally; push pending |

## Project-level human approval

| Field | Value |
| --- | --- |
| Phase 8AL | **COMPLETE** |
| Qualification | **Project-level human approval recorded — owner-attested; not independently audited** |
| Human review | **COMPLETED (owner-attested)** |
| Approval outcome | **APPROVED** |
| Verification status | **HUMAN VERIFIED (owner-attested, not independently audited)** |
| Reviewer role/ID | **NOT RECORDED** |
| Review date | **NOT RECORDED** |
| Consent/declaration | **NOT RECORDED** |
| Itemized review scope | **NOT RECORDED** |

This is a project-level attestation by the owner. It does not create the independent-evaluation data below, and it does not complete any of the 12 workflow stages. Record: `phase-8al-human-review-approval.md`.

## Eight README prompts: separate evidence states

`YES` means evidence exists, `PARTIAL` means only part is evidenced, and `NO`
means it is not evidenced. Human-approved is never inferred from implemented.

| # | Exact README title | Implemented | Verified | Human-approved |
| --- | --- | --- | --- | --- |
| 1 | Start a new thread for this step in your bootcamp's Claude project, then copy your step 7 code into `step-08-semantic-search-pgvector/`. | YES | YES | NO |
| 2 | Switch to plan mode and plan retrieval. | YES | PARTIAL: owner attests plan mode was used; no transcript | OWNER-ATTESTED |
| 3 | Add pgvector and the passages. | YES | YES | NO |
| 4 | Embed the documents. | YES | YES | NO |
| 5 | Search that cites or abstains. | YES | PARTIAL: citations verified, abstention fails | NO |
| 6 | Let admins add documents. | YES | YES | NO |
| 7 | Measure retrieval. | YES | PARTIAL: measured, no defensible threshold | NO |
| 8 | Indexes, cost, deploy and test. | PARTIAL | PARTIAL: EXPLAIN and storage measured, no deploy/client test | NO |

Counts: Implemented **YES 7, PARTIAL 1**; Verified **YES 4, PARTIAL 4**; Human-approved **NO 7, OWNER-ATTESTED 1**.

Prompt 2 is `OWNER-ATTESTED` for the plan-mode process only; the project-level approval above is not an itemized approval of each prompt.

### Prompt evidence map

| # | Exact original requirement | Implementation evidence | Verification evidence | Human approval | Remaining blocker / source |
| --- | --- | --- | --- | --- | --- |
| 1 | Copy step 7 into `step-08-semantic-search-pgvector/` as a new step with its own resources. | Step 08 tree; `cloudflare.config.ts`; `src/db-config.ts`; Step 08 D1, KV and Hyperdrive. | Typecheck, full suite and build; `deploy:preflight` passes. | Not given. | Deployment is prompt 8. Source: `STEP08-STATUS.md`. |
| 2 | Switch to plan mode and plan retrieval. | `RETRIEVAL.md` architecture and decision plan. | No preserved evidence that plan mode was used. | Not given. | Process requirement unverified, so PARTIAL. Source: `README.md`. |
| 3 | Add pgvector and the passages. | `db/migrations/0009_policy_retrieval.sql`. | Applied and verified on both databases; RLS, vector(1024), grants. | Not given. | None. |
| 4 | Embed the documents. | `src/embeddings.ts`; `scripts/embed.ts`; `scripts/workers-ai-http.ts`; `AI` binding. | Real BGE-M3 runs for four tenant fixtures; dimension and focused tests. | Not given. | None. |
| 5 | Search that cites or abstains. | `src/retrieval.ts`; `search_sales_policy` and `find_products` in `src/server.ts`. | Database run: 44/44 citations, 0/60 abstentions; unit tests. | Not given. | Abstention quality unresolved. |
| 6 | Let admins add documents. | `add_policy_document`; atomic replacement in `src/retrieval.ts`. | Member refusal, bounds, splitting and atomic replacement tests. | Not given. | No live MCP call. |
| 7 | Measure retrieval. | `evals/*.json`; evaluation scripts; `RETRIEVAL.md`. | Baseline, expanded and database-backed real runs; product-code experiment; thresholds 0.3 and 0.5 unchanged. | Not given. | No defensible threshold. |
| 8 | Indexes, cost, deploy and test. | `cloudflare.config.ts`; `scripts/deploy-preflight.ts`; `RETRIEVAL.md`. | EXPLAIN and storage measured; no HNSW; preflight passes. | Not given. | D1 migrations and deployed secret unverified; no deploy or client test. |

## Historical work recovery

Evidence legend: **I** implemented, **T** locally tested, **E** experimentally evaluated, **A** acceptance criterion satisfied, **P** production verified, **H** independently human-approved. `PARTIAL` means only part is evidenced; `N/A` means the state does not apply.

| Phase | Existing artifact | I | T | E | A | P | H | Current status | Genuine remaining gap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2F Hyperdrive | `cloudflare.config.ts`, `src/db-config.ts` | YES | PARTIAL | N/A | PARTIAL | NO | NO | COMPLETE for configuration | Live shared/enterprise verification and caching-disabled proof are not stored in the repo |
| 2G database configuration | `src/db-config.ts` | YES | YES | N/A | YES | NO | NO | COMPLETE locally | None local; live binding unverified |
| 3A semantic retrieval | `0009_policy_retrieval.sql`, `src/retrieval.ts`, `src/server.ts`, 12-question eval | YES | YES | YES | PARTIAL | NO | NO | COMPLETE implementation; PARTIAL performance | Real-model abstention does not meet the requirement |
| 6N real BGE-M3 evaluation | Saved report outside the repo; results in `RETRIEVAL.md` | YES | YES | YES | NO | NO | NO | PARTIAL | No defensible threshold; 0/60 abstentions at 0.3 |
| 6Q evidence precision | `src/evidence-validation.ts`, `src/combined-decision.ts`, tests | YES | YES | YES | NO | NO | NO | PARTIAL, experimental | Blind set scored 28/44; not production-proven |
| Product-code experiment | `evals/product-code-search.json`, `src/product-code-search.ts`, tests | YES | YES | YES | N/A | NO | NO | COMPLETE as an experiment | Hybrid did not beat lexical; no production change |
| 8A Prompt 8 preflight | `RETRIEVAL.md`, `scripts/deploy-preflight.ts` | YES | YES | PARTIAL | NO | NO | NO | PARTIAL | No production deployment or client testing |
| 8F onward independent package | `evals/independent/` schemas, protocol, human-review package | YES | YES | NO | NO | NO | NO | HUMAN INPUT REQUIRED | No participants, questions, labels, key or predictions |
| 8H-I/J F9/F18 and sanitization | `experiment-protocol.md` F9/F18; manifest v2 symbolic references | YES | YES | N/A | YES for documentation | N/A | NO | COMPLETE as documentation | Human review has not approved it |
| 8H-K/L freeze and mapping | `FREEZE.md`, `PROGRESS-TRACKER.md`, `STEP08-STATUS.md`, `RETRIEVAL.md` | YES | YES | N/A | PARTIAL | NO | NO | PARTIAL | Push and human approval pending |

An unsuccessful experiment is still a completed experiment. Phase 6N and Phase 6Q are recognized as executed evaluations whose acceptance criteria were not met; they are not "not started".

## Development record: not human stages

| Phase | Status | Evidence | Does this advance human evaluation? |
| --- | --- | --- | --- |
| 8N root-cause analysis | **COMPLETE as investigation/design** | Score-overlap analysis, failure layers, sample-size and experiment design | No |
| 8O pilot readiness | **PREPARED** | `pilot-readiness.md`; added access-log, pilot-manifest, prediction-run and deviation templates | No |
| 8Q AI expert review package | **PREPARED** | `ai-expert-review.md`; reusable prompt in `prompts/ai-expert-review-prompt.md`; teacher approval is owner-reported | No: AI-assisted review is not human evaluation |
| 8S evidence preservation and CI | **LOCALLY COMPLETE** | Redacted 104-case historical report plus provenance; `.github/workflows/step-08-ci.yml`; `test:ci` passed locally. GitHub Actions has not run. | No |
| 8V abstention strategy review | **COMPLETE as design investigation** | `abstention-strategy-review.md`: 10 failure modes, 7 strategies, proposed protocol and one next experiment | No: no human data or production change |
| 8W human-pilot readiness | **NOT READY** | `phase-8w-human-pilot-readiness.md`: templates prepared, no participants or data, retention/withdrawal policy missing, approvals pending | No: readiness assessment only |
| 8X multi-agent AI workflow | **PREPARED, NOT RUN** | `ai-multi-agent-workflow.md` and five self-contained role prompts | No: AI-assisted review is not human evaluation |
| 8Z blinded reviewer packet | **READY, REVIEWS NOT RUN** | `ai-diagnostic-reviewer-packet.md`; owner-only mapping; `phase-8z-reviewer-packet-validation.md`; zero duplicate flags | No: AI diagnostic material only |
| 8AB reviewer comparison | **COMPLETE (AI diagnostic)** | `phase-8ab-reviewer-comparison.md`: 32/32 outcome agreement, 12 items differ on confidence/escalation | No: AI comparison, not human adjudication |
| 8AC AI adjudication | **COMPLETE (AI diagnostic)** | `ai-adjudication-report.md`: 27 resolved, 3 need rubric clarification, 2 unresolved; 25/4/2/1 outcomes | No: AI-assisted, not human adjudication |
| 8AD README rubric verification | **COMPLETE (documentation)** | `phase-8ad-readme-rubric-verification.md`: no decision required by README; multi-citation principle consistent; three need owner/teacher clarification | No: verification only |
| 8AE owner decision record | **PARTIAL (documentation)** | `phase-8ae-owner-decision-record.md`: A–C approved interpretations; D–F pending owner clarification | No: records decisions, not human review |
| 8AF owner clarification resolution | **COMPLETE (documentation)** | `phase-8af-owner-clarification-resolution.md`: 6/6 decisions resolved by owner interpretation; RI-29 becomes ambiguous; no teacher approval claimed | No: owner rubric decisions, not human evaluation |
| 8AJ evaluation integrity | **LOCAL IMPLEMENTATION; CI FLAKE REPORTED** | `phase-8aj-evaluation-integrity.md`: tenant deduplication, question-level metrics, artifact check 104→52, 10 metric tests. Full CI had a worker-pool timeout; the file passed alone. | No |
| 8AK CI stability and evaluation closure | **COMPLETE locally (CI baseline)** | `phase-8ak-ci-and-evaluation-closure.md`: `test:ci` uses 8 workers and passed 50 files / 855 tests / 10 todo; composite identity verified 104→52; 11 metric tests | No: no human evaluation |
| 8AL human review approval | **COMPLETE (owner-attested)** | `phase-8al-human-review-approval.md`: project-level approval APPROVED; reviewer metadata and itemized scope NOT RECORDED | No: does not advance the 12-stage independent evaluation |
| 8AM consolidated prompts 2/5/7/8 | **LOCAL WORK COMPLETE; EXTERNAL TESTS PENDING** | `phase-8am-consolidated-completion.md`; 7 support-gate tests; 11 metrics tests; `test:ci` 50 files / 857 passed / 10 todo; client runbook prepared | No: no client test or human evaluation |
| 8AN additional local completion | **LOCAL WORK COMPLETE; EXTERNAL TESTS PENDING** | `phase-8an-local-completion.md`; metrics threshold validation and combined summary; 13 metrics tests; `test:ci` 50 files / 859 passed / 10 todo | No |
| 8AO prompt 5/7/8 engineering | **LOCAL WORK COMPLETE; EXTERNAL TESTS PENDING** | `phase-8ao-prompts-5-7-8-completion.md`; separate support-gate arm (4 tests), offline analysis command, client evidence matrix; `test:ci` 51 files / 863 passed / 10 todo | No |
| 8AQ evidence-backed acceptance | **COMPLETE as documentation** | `phase-8aq-evidence-index.md` and `phase-8aq-evidence-backed-acceptance.md`: 32 evidence rows; human approval owner-attested; Prompts 5/7/8 remain PARTIAL | No: records evidence, not new human review |
| 8AR technical gap closure | **LOCAL COMPLETE; EXTERNAL TESTS PENDING** | `phase-8ar-technical-gap-closure.md`; 9 support-gate, 6 support-decision and 14 metric tests; `test:ci` at 4 workers: 51 files / 868 passed / 10 todo | No: no client test or human evaluation |
| 8AS external validation package | **PREPARED, NOT EXECUTED** | `evals/external/phase-8as/`: client checklists, blank result records, evidence register, human-eval readiness, threshold and cost protocols | No |

None of these phases recruited a participant, produced a human question or label, or changed a stage above.

## Submission and deployment state

| Item | Status |
| --- | --- |
| Deployment readiness | **DEPLOYED**: version `6901bfe4-0225-4bbd-ad09-bcc2b4e50eae`; D1 migrations applied; hidden auth secret present; metadata and 401 smoke checks pass |
| Client testing | **NOT DONE** |
| Required screenshots | **MISSING** (`claude.png`, `chatgpt.png`) |
| `NOTES.md` | **DRAFT INCOMPLETE**: live URL and deployment evidence recorded; screenshots, hours, defence video and reflection pending |
| `step-08-done` tag | **NOT CREATED** |
| Submission form | **NOT SUBMITTED** |

## Corpus freeze

| Item | Status | Evidence |
| --- | --- | --- |
| Corpus manifest v2 | **FROZEN** | `corpus-manifest.json`, SHA-256 `943f641d2591dbf37a13851f0fb1cedfa083e9638c8c096aa6ebd256f21cdcaa` |
| Policy hashes | **VERIFIED** | Six per-document hashes plus the unchanged source corpus hash |
| Git freeze anchor | **RECORDED, PUSH PENDING** | Commit `ab2d98af0f3724c8e141b2632a0e16718eb6b83a` is verified as an ancestor of HEAD `379b36450acb4438edd249ad236627556df947bc` on `main`; it is recorded in `FREEZE.md` and the hash log and has not been pushed |
| Human input required | Yes | Owner pushes and then handles recruitment, which has not started |

## Workflow stages

| Stage | Status | Required evidence | Available now | Pending | Human input |
| --- | --- | --- | --- | --- | --- |
| Question author recruitment | **NOT STARTED** | Intake declarations and an owner-approved roster entry for each author | Recruitment guide, intake template, roster schema | Actual authors | Yes |
| Question authoring | **NOT STARTED** | Schema-valid original questions with topic groups, both companies, no labels | Author instructions, question schema, frozen corpus | Questions | Yes |
| Independent reviewer recruitment | **NOT STARTED** | Two distinct reviewers per question in the roster | Reviewer instructions, intake template | Reviewers | Yes |
| Reviewer intake and conflict checks | **NOT STARTED** | Declared prior exposure, conflicts, independence and consent per reviewer | Roster schema, intake template | Declarations and owner decisions | Yes |
| Two independent reviews | **NOT STARTED** | Two schema-valid reviews per question with no shared access | Review schema, reviewer instructions | Review records | Yes |
| Adjudication | **NOT STARTED** | Every disagreement resolved or explicitly unresolved with rationale | Adjudication schema and instructions | Adjudications | Yes |
| Answer-key sealing | **NOT COMPLETED** | Validated final labels and citations, stored outside the repo, hash recorded, custodian assigned | Answer-key schema, hash-log template | Key, hash and custodian | Yes |
| Calibration/held-out split | **NOT STARTED** | Deterministic grouped assignment after adjudication and before predictions | Split rule with fixed seed and hash | Adjudicated questions | Yes, owner runs and approves |
| Prediction locking | **NOT STARTED** | One sealed prediction per question, hashed before key release | Prediction schema, hash-log template | Operator run and prediction hash | Yes |
| Scoring and metrics | **NOT STARTED** | Scored from the sealed key with pre-registered denominators and Wilson intervals | Scoring map, metric definitions, validator code | Predictions and key | Yes, owner reviews |
| Final evaluation report | **NOT STARTED** | Calibration and held-out results, exclusions, uncertainty and owner sign-off | Reporting definitions | Everything above | Yes |
| Final human approval | **PENDING** | Signed release record after no-leak review | Release-record template | Approval | Yes |

Stage reconciliation: **12 total; 0 COMPLETE; 11 NOT STARTED or NOT COMPLETED; 1 PENDING (final human approval).** No stage is complete without evidence. The project-level owner attestation is not the “Final human approval” stage, which concerns the independent evaluation report.

## What preparation does not prove

The existence of schemas, templates, a split rule, a scoring map or validator
code proves only that the process is documented. It does not prove that a person
was recruited, that a question is independent, that a label is correct or that
the evaluation is complete.

## Unresolved blockers

- **F9:** `tenantCompanyId` is a checked claim, not ownership proof; passage-text verification is conditional on the frozen inventory.
- **Cross-tier tests (resolved):** the suite passed 6/6 against the scratch databases on 2026-12-22; ordinary CI still excludes the environment-gated suite.
- **Human participants:** no authors, reviewers, adjudicator or custodian have been recruited.
- **Human submissions:** no questions, two-review sets or adjudications exist.
- **Answer key:** not written, sealed or hashed.
- **Retention and withdrawal:** no documented retention period or withdrawal/deletion procedure; owner decision required.
- **Original README requirements:** abstention quality, a defensible threshold, deployment, client testing, screenshots and final `NOTES.md` evidence remain open.
- **Git:** the two local commits have not been pushed.

These stay visible until real evidence closes them.

## Next required human actions

1. Owner records the freeze commit in `FREEZE.md`.
2. Recruit and register authors, reviewers, an adjudicator, a custodian and an operator.
3. Collect original questions.
4. Complete two independent reviews per question.
5. Adjudicate disagreements.
6. Seal and hash the answer key.
7. Plan the split, lock predictions and score.
8. Review the final report and approve or reject it.
