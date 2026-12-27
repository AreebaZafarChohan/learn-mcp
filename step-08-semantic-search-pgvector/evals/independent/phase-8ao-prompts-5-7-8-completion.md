# Phase 8AO: Final engineering for README Prompts 5, 7 and 8

Status: **LOCAL ENGINEERING COMPLETE. EXTERNAL CLIENT AND HUMAN EVIDENCE PENDING.**

No prompt was marked COMPLETE without acceptance evidence.

## 1. README requirement-by-requirement status

### Prompt 5 — Search that cites or abstains

| Requirement | Status | Evidence |
| --- | --- | --- |
| `search_sales_policy` embeds and finds three nearest company passages | COMPLETE | `src/retrieval.ts`, production SQL |
| Returns document, line and similarity | COMPLETE | Real DB run: 44/44 expected citations |
| Below threshold: no passages, `abstained: true`, message | IMPLEMENTED, NOT EFFECTIVE | 0/60 correct abstentions at 0.3 |
| `find_products` by meaning | COMPLETE | Product smoke tests and tool tests |
| Read-only tools with citation guidance | COMPLETE | Tool annotations and descriptions |
| Test one company never returns another's passage | COMPLETE | Cross-tier live suite 6/6 on 2026-12-22 |

Prompt 5 remains **PARTIAL** because the abstention outcome is not achieved.

### Prompt 7 — Measure retrieval

| Requirement | Status | Evidence |
| --- | --- | --- |
| 12-question set with expected document/line or abstain | COMPLETE | `evals/retrieval.json` |
| `npm run eval:retrieval` reports top-three and abstention | COMPLETE | Deterministic command |
| Run with the real model and tune the threshold | PARTIAL | Real runs exist; no defensible threshold |
| CI uses the test embedder and fails on a drop | COMPLETE | `test:ci`, 8-worker baseline |
| Product-code word versus meaning experiment | COMPLETE | `evals/product-code-search.json`; hybrid not added |

Prompt 7 remains **PARTIAL** because threshold selection is unresolved.

### Prompt 8 — Indexes, cost, deploy and test

| Requirement | Status | Evidence |
| --- | --- | --- |
| EXPLAIN whether a vector index is used | COMPLETE | Measured on both databases; btree tenant path plus sort |
| Add HNSW and explain when it matters | NOT JUSTIFIED | Small tenant sets; no measurement supports it |
| Estimate storage and Workers AI cost per 1,000 passages | PARTIAL | Storage measured; AI usage/cost unmeasured |
| Deploy | COMPLETE | `learn-mcp-step-08`, version `6901bfe4-0225-4bbd-ad09-bcc2b4e50eae` |
| Claude/ChatGPT prompts and tests | NOT DONE | Needs owner client access |
| Unsupported question must abstain | KNOWN FAILURE | No validated threshold |
| Same question under two companies returns each company's rule | LOCALLY/DB VERIFIED; CLIENT PENDING | Cross-tier and DB runs pass; UI not tested |

Prompt 8 remains **PARTIAL** because client testing and screenshots are missing.

## 2. Actual changes

- Added `src/combined-support-decision.ts`, a separate experimental arm that applies the support guard after similarity.
- Added `test/combined-support-decision.test.ts` with four tests.
- Added `scripts/analyze-evidence-decisions.ts` and `npm run eval:evidence:analyze` for reproducible comparison of the four arms from a saved report.
- Documented the client evidence matrix in `CLIENT-TESTING.md`.
- Updated the CI baseline and prompt evidence in `RETRIEVAL.md` and `STEP08-STATUS.md`.

An initial attempt added the new arm directly to the frozen `combined-decision.ts`. The manifest test failed, so it was reverted. The final hash matches the Phase 6R manifest:

`579ef7786e9175d6f678763bd5c1ad96f137723a884f12a7dea91b0a041ecabc`

## 3. Baseline versus new metrics

| Measure | Baseline | New |
| --- | ---: | ---: |
| `test:ci` passed | 859 | **863** |
| Test files | 50 | **51** |
| Todo | 10 | 10 |
| Evidence modes on the saved 104-case artifact | 104/104 correct each | 104/104 correct each |
| Blind-set validator | 28/44 | 28/44 (no rerun) |
| Real abstention at 0.3 | 0/60 | 0/60 (no rerun) |

The saved artifact has informed rule development. Its 104/104 result is diagnostic, not acceptance evidence. The blind set is the honest generalization evidence: validator 28/44, combined 25/44 with zero false supports and seventeen false abstentions.

## 4. Production integration decision

**NOT INTEGRATED.**

Reasons:

- The blind evaluation does not support reliable abstention.
- The safe support checks are narrow and can reject legitimate answers.
- The score ranges overlap; no threshold is validated.
- Integration would change `search_sales_policy` behavior without independent acceptance evidence.

Production threshold remains **0.5**. The experimental arm stays outside the production path.

## 5. CI, typecheck and build

| Command | Result |
| --- | --- |
| Focused five-file suite | **45 passed** |
| `npm run test:ci` | **51 files passed; 863 passed; 10 todo** |
| `npm run typecheck` | **Passed** |
| `npm run build` | **Passed** |

GitHub Actions has no runs (`gh run list` returned none).

## 6. Deployment and client-independent evidence

Verified previously and recorded: Worker URL, deployed version, D1 migrations 6/6, hidden auth secret binding, OAuth metadata 200, `/get-session` 200, unauthenticated `/mcp` 401 with `WWW-Authenticate`, and the live cross-tier suite 6/6. No client UI test has been run.

## 7. Remaining external evidence

- Claude and ChatGPT connection tests, genuine screenshots and tool results.
- Independent human evaluation with authentic participants, reviews, adjudication and a sealed key.
- New independent data for threshold validation.
- Git push (owner action).

## 8. Exact final prompt statuses

| Prompt | Status |
| --- | --- |
| 2 | **COMPLETE (owner-attested; no transcript)** |
| 5 | **PARTIAL** |
| 7 | **PARTIAL** |
| 8 | **PARTIAL** |

## 9. Git status

Branch `main`, HEAD `379b36450acb4438edd249ad236627556df947bc`, **2 ahead / 0 behind** `origin/main`, not pushed. The files above are uncommitted and unstaged. No Git mutation occurred.

## 10. Frozen data and Step 07

Corpus manifest SHA-256 remains:

`943f641d2591dbf37a13851f0fb1cedfa083e9638c8c096aa6ebd256f21cdcaa`

Step 07 status is empty. No Workers AI, Neon, SQL, Cloudflare, deployment, credential or Git mutation occurred in this phase.
