# Step 08 status

Project: Stockroom MCP server, `step-08-semantic-search-pgvector`
Worker: `learn-mcp-step-08`

## Freeze and Git

| Item | Value |
| --- | --- |
| Branch | `main` |
| HEAD | `ab2d98af0f3724c8e141b2632a0e16718eb6b83a` |
| Freeze commit | `ab2d98af0f3724c8e141b2632a0e16718eb6b83a` |
| Relationship | Freeze commit **is HEAD** and an ancestor of HEAD |
| Commit line | `ab2d98a 2026-12-20 step-08: implement semantic retrieval and independent evaluation preparation` |
| Upstream | `origin/main` |
| Ahead / behind | **1 ahead / 0 behind** |
| Push status | **LOCAL ONLY, not pushed** |

The verified hash is now recorded in `evals/independent/FREEZE.md` and the hash-log template. The commit is local only; the push is pending.

## Evidence labels

- **IMPLEMENTED**: code or documentation exists.
- **VERIFIED**: tests or other appropriate evidence confirm it.
- **HUMAN-APPROVED**: a person explicitly reviewed or approved the relevant result.

These are not interchangeable. No Step 08 result is marked human-approved for submission here.

## Overall progress

| Dimension | Status |
| --- | --- |
| Implementation (prompts 1–8) | **PARTIAL** |
| Human evaluation | **NOT STARTED** (package prepared) |
| Deployment | **NOT DEPLOYED, NOT APPROVED** |
| Client testing | **NOT DONE** |
| Final submission | **NOT READY** |

## The eight original README prompts

| # | Exact README title | Status | Labels | Evidence | Remaining work / blockers |
| --- | --- | --- | --- | --- | --- |
| 1 | Start a new thread for this step in your bootcamp's Claude project, then copy your step 7 code into `step-08-semantic-search-pgvector/`. | **COMPLETE** | IMPLEMENTED, VERIFIED | Independent Worker identity and Step 08 D1, KV and Hyperdrive resources; typecheck, tests and build | Deployment belongs to prompt 8 |
| 2 | Switch to plan mode and plan retrieval. | **PARTIAL** | IMPLEMENTED | `RETRIEVAL.md` records the design | No preserved evidence that the learner actually switched to plan mode |
| 3 | Add pgvector and the passages. | **COMPLETE** | IMPLEMENTED, VERIFIED | Migration 0009 applied and verified on both databases; forced RLS; `vector(1024)` | None |
| 4 | Embed the documents. | **COMPLETE** | IMPLEMENTED, VERIFIED | `AI` binding, BGE-M3, dimension checks, deterministic test selection, real embeddings for four tenant fixtures | None |
| 5 | Search that cites or abstains. | **PARTIAL** | IMPLEMENTED, VERIFIED for citations | Tools exist; real database run returned 44/44 answerable citations but 0/60 correct abstentions | Abstention behavior is not effective |
| 6 | Let admins add documents. | **COMPLETE** | IMPLEMENTED, VERIFIED | Admin gate, size bounds, splitting, dimension validation, atomic replacement, refusal tests | No live MCP call |
| 7 | Measure retrieval. | **PARTIAL** | IMPLEMENTED, VERIFIED as measurement only | Baseline, expanded and database-backed evaluations; product-code experiment | No defensible production threshold or abstention strategy |
| 8 | Indexes, cost, deploy and test. | **PARTIAL** | IMPLEMENTED, PARTIALLY VERIFIED | EXPLAIN and storage measured; no HNSW; cost methodology documented | AI cost unmeasured; deployment and client testing not done |

Prompt status: **4 COMPLETE** (1, 3, 4, 6), **4 PARTIAL** (2, 5, 7, 8).
Prompt 8 is **PARTIAL**. No production threshold changed: evaluation is 0.3, production is 0.5.

## Deployment and client testing

- No `learn-mcp-step-08` deployment has been verified.
- `BETTER_AUTH_SECRET` is declared as a binding but its deployed value is not verified.
- Claude and ChatGPT testing, screenshots and live `/mcp` verification are pending.
- Deployment is not approved.

## Human review

**NOT STARTED.** Recruitment package, schemas and protocol exist, but there are no participants, independent questions, reviews, adjudications, sealed key or blind evaluation. See `evals/independent/PROGRESS-TRACKER.md`.

## Other known blockers

- The cross-tier Vitest suite is blocked by missing scratch-database credentials.
- Ten todo tests remain, all needing a real database or a feature not present.
- HNSW has no measured justification.

## Next recommended phase

Collect the independent human evaluation data, or run the pre-registered evidence-sufficiency experiment once that data and its authors/reviewers exist. Do not deploy while abstention is unresolved.
