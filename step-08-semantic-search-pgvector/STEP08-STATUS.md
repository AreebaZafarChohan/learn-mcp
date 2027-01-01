# Step 08 status

Project: Stockroom MCP server, `step-08-semantic-search-pgvector`
Worker: `learn-mcp-step-08`

## Freeze and Git

| Item | Value |
| --- | --- |
| Branch | `main` |
| HEAD | `e12554d125e492bee13b1e352b608a3084730a72` |
| Freeze commit | `ab2d98af0f3724c8e141b2632a0e16718eb6b83a` |
| Relationship | Freeze commit is an **ancestor** of HEAD |
| Commit line | `e12554d step-08: finalize evaluation record and experimental gate assessment for prompt 5` |
| Upstream | `origin/main` |
| Ahead / behind | **3 ahead / 0 behind** |
| Push status | **LOCAL ONLY, all three commits not pushed** |

The verified hash is now recorded in `evals/independent/FREEZE.md` and the hash-log template. The commit is local only; the push is pending.

## Evidence labels

- **IMPLEMENTED**: code or documentation exists.
- **VERIFIED**: tests or other appropriate evidence confirm it.
- **HUMAN-APPROVED**: a person explicitly reviewed or approved the relevant result.

These are not interchangeable. Phase 8AL is **COMPLETE**: **Project-level human approval recorded — owner-attested; not independently audited.** Approval outcome: **APPROVED**. Verification: **HUMAN VERIFIED (owner-attested, not independently audited)**. Reviewer role/ID, date, consent and itemized scope are **NOT RECORDED**. Independent human-evaluation data remains unstarted.

## Overall progress

| Dimension | Status |
| --- | --- |
| Implementation (prompts 1–8) | **PARTIAL** |
| Project-level human approval | **HUMAN-APPROVED (owner-attested)** |
| Independent human evaluation | **NOT STARTED** (package prepared) |
| Deployment | **DEPLOYED** (`6901bfe4-0225-4bbd-ad09-bcc2b4e50eae`) |
| Client testing | **PARTIAL (limited operator-reported Claude Desktop and ChatGPT evidence; CT-1 to CT-7 and CT-9 to CT-10 PASS limited; CT-8 PASS limited on synthetic fixtures with native screenshot files captured and file-level verified 2026-12-29 (existence/size/1920x1080/SHA-256; agent visual-content inspection not possible in this session); direct authenticated-email identity not independently verified; full CT-1 to CT-10 matrix remains limited/operator-reported)** |
| Final submission | **PARTIAL — defence video recorded; tag and form pending** |

## The eight original README prompts

| # | Exact README title | Status | Labels | Evidence | Remaining work / blockers |
| --- | --- | --- | --- | --- | --- |
| 1 | Start a new thread for this step in your bootcamp's Claude project, then copy your step 7 code into `step-08-semantic-search-pgvector/`. | **COMPLETE** | IMPLEMENTED, VERIFIED | Independent Worker identity and Step 08 D1, KV and Hyperdrive resources; typecheck, tests and build | Deployment belongs to prompt 8 |
| 2 | Switch to plan mode and plan retrieval. | **COMPLETE (owner-attested)** | IMPLEMENTED, OWNER-ATTESTED | The owner confirms plan mode was used; `RETRIEVAL.md` records the architecture and decision plan | No transcript is preserved; the process is attested, not independently verified |
| 3 | Add pgvector and the passages. | **COMPLETE** | IMPLEMENTED, VERIFIED | Migration 0009 applied and verified on both databases; forced RLS; `vector(1024)` | None |
| 4 | Embed the documents. | **COMPLETE** | IMPLEMENTED, VERIFIED | `AI` binding, BGE-M3, dimension checks, deterministic test selection, real embeddings for four tenant fixtures | None |
| 5 | Search that cites or abstains. | **COMPLETE (complete with documented limitation)** | IMPLEMENTED, VERIFIED for citations; OWNER-ATTESTED for the abstention limitation record | Tools exist with threshold abstention, citation provenance guard, `find_products`, cross-company isolation test; real database run returned 44/44 answerable citations; experimental support-gate arm evaluated (12/12 unit-level, 3/12 production-readiness criteria fully pass, NOT wired into production per Option 2) | Abstention limitation documented: threshold-only retrieval cannot separate answerable from unsupported questions (0/60 correct abstentions at 0.3; recall ≈0.909 / false support ≈0.533 at 0.5); future work explicitly beyond Prompt 5 |
| 6 | Let admins add documents. | **COMPLETE** | IMPLEMENTED, VERIFIED | Admin gate, size bounds, splitting, dimension validation, atomic replacement, refusal tests | No live MCP call |
| 7 | Measure retrieval. | **COMPLETE (threshold decision: keep 0.50)** | IMPLEMENTED, VERIFIED | Baseline (12 questions), expanded (52) and database-backed (104) evaluations; saved canonical 12-question **real BGE-M3** run (`evals/independent/prompt-7-real-bge-m3-12-question-report.md`: 27 unique texts, 1 request, retries disabled; recorded 0.3 gives 10/10 citations and 0/2 correct abstentions; production 0.5 gives 10/10 and 1/2; offline 0.60 gives 10/10 and 2/2); new AI-assisted 80-question real BGE-M3 evaluation (`evals/independent/prompt-7-ai-assisted-80-real-bge-m3-report.md`: calibration-only 0.60 selected; single held-out run at 0.60 gives 22/24 citations, 10/16 correct abstentions, 6/16 false positives, 2/24 false abstentions; threshold-only abstention did not generalize). Also deterministic `eval:retrieval` (10/10, 2/2 test embedder), CI fail-on-drop test, product-code experiment (hybrid not added), experimental Strategy D module and 30 tests | Threshold decision closed: keep production at 0.50; no production threshold change. Future independent human validation or evidence-sufficiency work is beyond Prompt 7. Matrix: `PROMPT-7-TRACEABILITY.md` |
| 8 | Indexes, cost, deploy and test. | **PARTIAL** | IMPLEMENTED, PARTIALLY VERIFIED | EXPLAIN and storage measured 2026-12-20; HNSW deliberately not added (measurement-based decision); storage and Workers AI cost per 1,000 passages estimated; deploy preflight READY=true; Worker deployed with hidden auth secret; read-only re-verification 2026-12-25T19:04:54Z-55Z: protected-resource metadata 200, authorization-server metadata 200, `/get-session` 200, unauthenticated `POST /mcp` 401 with `WWW-Authenticate`; local suite 53 files / 916 passed / 10 todo; `PROMPT-8-TRACEABILITY.md` records the full matrix | Limited operator-reported Claude/ChatGPT evidence is recorded across CT-1 to CT-10 (CT-1 to CT-7 and CT-9 to CT-10 PASS limited; CT-8 PASS limited, synthetic fixtures). Native Claude + ChatGPT CT-8 screenshot files captured and file-level verified 2026-12-29 (existence, 1920x1080, SHA-256 recorded in `CLIENT-TESTING.md`); agent visual-content inspection not possible in this session (model cannot view images), so human visual confirmation remains authoritative. Direct authenticated-email identity not independently verified (inferred from owner membership/tool output). Historical CT-1/CT-3 BLOCKED records preserved. Canonical submission screenshots (`step-08-semantic-search-pgvector/chatgpt.png`, `claude.png`) replaced with approved final-review screenshots and destination files verified against source files (matching SHA-256 hashes and file sizes). Defence video recorded at https://youtu.be/__uJvuA-7Dc (2027-01-01); remaining: `step-08-done` tag and submission form; the reflection is complete in `NOTES.md` |

Prompt status: **7 COMPLETE** (1, 2, 3, 4, 5, 6, 7), **1 PARTIAL** (8). Prompt 2 is owner-attested.
Prompt 5 is **COMPLETE with a documented limitation**: the README-defined behavior is implemented and tested, and the abstention limitation is recorded rather than hidden (see the experimental gate evaluation). Prompt 7 is **COMPLETE with a documented negative threshold result**: all eight Prompt 7 requirements are evidenced, threshold tuning was evaluated on a frozen calibration/held-out real BGE-M3 set, and production stays at 0.50 because threshold-only abstention did not generalize. Prompt 8 is **PARTIAL**. No production threshold changed: evaluation recorded 0.3 and 0.50, production is 0.50.

## Prompt 5 closure (2026-12-25)

The README's Prompt 5 ("Search that cites or abstains") is implemented and tested:
threshold-based abstention (`POLICY_ABSTAIN_MESSAGE`), citation provenance guard
(`toPolicyMatch`), `find_products`, read-only annotations, cite-instruction
descriptions, the cross-company isolation test and separate policy/product paths.

The stricter goal — reliable abstention on unsupported questions — is recorded as a
known limitation rather than solved: the score overlap between answerable and
unsupported questions (0.494–0.812 vs 0.436–0.793) means no single threshold
separates them. The experimental regex evidence gate was evaluated: 12/12 at the
unit level, **3 of 12** production-readiness criteria fully pass, so **Option 2**
was recorded in `evals/independent/experimental-gate-evaluation.md`: document the
limitation, keep the gate as an experimental research artifact, do not wire it into
production. Production threshold stays 0.5 (finding F2 in
`abstention-strategy-review.md`). Adaptive thresholding, margin checks, general
evidence sufficiency and threshold tuning are explicitly beyond Prompt 5.

## Prompt 7 real-model measurement (2026-12-25)

The canonical 12-question evaluation was executed against the real
`@cf/baai/bge-m3` Workers AI embedding endpoint through
`scripts/eval-retrieval-real.ts --execute`, in memory over `evals/policies.ts`
(20 passages, 12 questions, 27 unique texts). It used one batched HTTP request
with retries disabled and changed no database, Worker config, deployment or
production threshold. Pre-inference estimate: 0.384 heuristic / 1.535
conservative Neurons, below the 2,000-Neuron cap; the endpoint did not return
actual per-run Neuron usage. Evidence and the offline sweep are in
`evals/independent/prompt-7-real-bge-m3-12-question-report.md` and
`evals/independent/prompt-7-real-bge-m3-12-question-results.json`.

At the recorded 0.3 threshold: 10/10 answerable expected document/line citations
(top-1 and top-3), 0/2 correct abstentions, 2 false positives, 0 false negatives,
0 cross-company leaks. At production 0.5: 10/10 citations, 1/2 correct
abstentions, 1 false positive. Offline sweep: 0.60–0.70 give 10/10 and 2/2;
0.75 drops citations to 9/10; 0.80 to 7/10.

Owner-reported account dashboard observation: **0.55 / 10,000 Neurons** on
**Workers Free** for `@cf/baai/bge-m3`, observed **2026-12-25 21:15 UTC+5**
(`2026-12-25T16:15:00Z`). This is **account-level dashboard usage, not verified
per-request consumption**; it predates the canonical run at `16:21:48.847Z` by
about six minutes, so it is **not attributed** to that evaluation. The endpoint
returned no per-request Neuron count.

## Prompt 7 AI-assisted 80-question real-model evaluation (2026-12-25)

A new AI-assisted evaluation set (`evals/prompt-7-ai-assisted-80.json`,
SHA-256 `46955ee644b87251d6c63a0badac8ef9bad7bf673adfe3c1354a64865cd32c2c`)
was built from the frozen 20-passage policy corpus: **80 distinct questions**
(40 acme, 40 northwind; 48 answerable, 32 abstain; 36 concept groups; nine
categories including paraphrases, numerical thresholds, multi-condition and
material-condition questions, unsupported, off-topic, plausible-but-insufficient
and adjacent-but-wrong-rule). Normalized exact-text overlap with the baseline 12,
expanded 52, blind 44 and Prompt 5 ten questions is **0**. The dataset is
**AI-assisted**, not human-authored and not independently human-validated; every
question has a source mapping to the frozen corpus.

A pre-registered split lock (`evals/prompt-7-ai-assisted-80.split-lock.json`,
SHA-256 `16e78fa42b8d4d8f0010612377ce22e663171319d8e15f922236e195221bf7f8`)
froze 40 calibration and 40 held-out questions (18 concept groups each; no
concept group crosses splits) before inference. Calibration label hash:
`ca7996b27166e78a916dfb8985e559446c2a67795402c85561ba3327325039d2`;
held-out label hash:
`4856f38430c43cc202888d154ada4595a6b71473e453f1311afdf5aeee5fd084`.

Preflight (`evals/independent/prompt-7-ai-assisted-80-preflight.json`, no model
call): 99 unique texts (19 unique passage texts + 80 question texts; 20 passage
references + 80 question references), 7,203 characters, 1,207 words. Heuristic
`ceil(7203/4) = 1,801 tokens → 1.936 Neurons`; conservative `7,203 tokens →
7.743 Neurons`; both under the 2,000-Neuron cap. No local embedding cache was
reused.

Execution (`scripts/eval-prompt7-ai-assisted-80.ts --execute`, completed
`2026-12-25T18:24:13.849Z`): only `@cf/baai/bge-m3`, 2 HTTP requests (batches
64 + 35 texts), `maxAttempts: 1`, no retries, 1,024 dimensions, 99/99 vectors
returned; embedding-set SHA-256
`259b71afc2c63a6a107557dbc0a14797871debcf5bdaf1099f82435cd0599508`. No
database, tenant data, Worker configuration, deployment, production threshold
or historical artifact was changed.

Calibration-only sweep over exactly 0.30, 0.40, 0.45, 0.50, 0.55, 0.60, 0.65,
0.70, 0.75, 0.80 selected **0.60** (23/24 citations, 12/16 correct abstentions,
4/16 false positives, 85.4% balanced accuracy). On the single held-out
evaluation at 0.60: **22/24** correct citations (91.7% answerable recall),
**10/16** correct abstentions (62.5%), **6/16** false positives (37.5%), 2/24
false abstentions (8.3%), precision 22/28 (78.6%), balanced accuracy 77.1%,
top-1 and top-3 expected document/line 24/24, 48/48 expected passages in top
three overall. The six held-out false supports were `plausible-but-insufficient`
(3/4) and `adjacent-but-wrong-rule` (3/4); off-topic (4/4) and unsupported (4/4)
abstained correctly. All-80 answerable best scores 0.562–0.804 vs
unsupported/abstain best 0.378–0.789; calibration at production 0.50 gives
24/24 citations but only 4/16 correct abstentions (75.0% false-positive rate).

Decision: **threshold-only abstention did not generalize defensibly**; production
threshold stays **0.50** and production behaviour is unchanged. Evidence:
`evals/independent/prompt-7-ai-assisted-80-real-bge-m3-report.md` and
`evals/independent/prompt-7-ai-assisted-80-real-bge-m3-results.json`.

## Deployment and client testing

- `learn-mcp-step-08` is deployed at `https://learn-mcp-step-08.areebazafar715.workers.dev`, version `6901bfe4-0225-4bbd-ad09-bcc2b4e50eae` (version not re-queried in the read-only audit).
- `npm run deploy:preflight` passes all local configuration checks (`READY=true`; 21 PASS lines).
- D1 migrations `0001`-`0006` are applied to `learn-mcp-step-08-auth`.
- `BETTER_AUTH_SECRET` is deployed as a hidden secret binding; its value was not read.
- Read-only live checks re-run 2026-12-25:
  - `GET /.well-known/oauth-protected-resource/mcp` -> HTTP 200 at `2026-12-25T19:04:55Z`; resource `https://learn-mcp-step-08.areebazafar715.workers.dev/mcp`, same-origin authorization server, bearer via header.
  - `GET /.well-known/oauth-authorization-server` -> HTTP 200 at `2026-12-25T19:04:54Z`; issuer and endpoints on the Step 08 origin; scopes `openid profile email`; grant `authorization_code`; PKCE `S256`.
  - `GET /get-session` -> HTTP 200, body `null`.
  - Unauthenticated `POST /mcp` (`initialize`) -> HTTP 401 with `WWW-Authenticate: Bearer resource_metadata="https://learn-mcp-step-08.areebazafar715.workers.dev/.well-known/oauth-protected-resource/mcp"` and JSON-RPC error `missing authorization header`.
- Limited actual Claude Desktop and ChatGPT client evidence is recorded below and in `CLIENT-TESTING.md` (CT-1 to CT-7 and CT-9 to CT-10 PASS limited; CT-8 PASS limited, synthetic fixtures, native screenshot files captured and file-level verified 2026-12-29; agent visual-content inspection not possible in this session; direct authenticated-email identity NOT ESTABLISHED; operator-reported; account identity not independently verified; synthetic fixtures are not real company policy or inventory). The runbook is `CLIENT-TESTING.md`; remaining owner steps are in `PROMPT-8-TRACEABILITY.md`.
- `NOTES.md` records the live URL, smoke evidence and completed reflection; canonical screenshots `chatgpt.png` and `claude.png` are present and hash/size-verified. The defence video is recorded at https://youtu.be/__uJvuA-7Dc; the `step-08-done` tag and submission form remain incomplete.

### Gate 3D actual Claude Desktop client evidence (2026-12-26, read-only)

Fresh read-only D1 verification (2026-12-26) confirmed the synthetic member state before recording this evidence:
- Member: `ct08-policy-member@stockroom.test` (`Ttl8Z4TPoxEGyuBCIJuaCotmQM4wrbF0`, `emailVerified=1`)
- Sole membership: Org C `8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB` (`CT6 Policy Owner's company`), membership `HbEAMvNx6yAbupHaAsbWqNNjvylikclQ`, role `member`
- Org C tenant route: `shared` / `SHARED_DB`
- Global D1 counts: users 5, organizations 4, memberships 5, tenant routes 4, invitations 1 (accepted 1), owners 4, members 1, admins 0

Actual Claude Desktop MCP client evidence (operator-reported, screenshots attached in the working session):
1. `list_orders` called once as the connected synthetic member account. Result: succeeded and returned **0 orders** (limit 20). Screenshot: `assets/evidence-img/claude-ct7-member-list-orders.png`.
2. `search_sales_policy` called once as the connected synthetic member account with query `"What is the return policy for an opened product?"`. Result: **no passages above threshold 0.5**, no citations; the tool instructed the client to abstain. Screenshot: `assets/evidence-img/claude-ct7-member-policy-abstention.png`.

Evidence boundaries:
- These are **actual MCP client evidence** of two read-only tool calls succeeding for the connected synthetic member account and returning Org-C-consistent empty/no-passage results.
- They are **not** a substitute for the full CT-1 to CT-10 matrix.
- No write/mutation MCP tool was called in this Gate 3D evidence. No D1/Neon/KV mutation, code/config change, deployment, or Git action was performed for this verification.
- CT-6/CT-10 authorization-denial evidence and CT-7 owner replacement/read-back evidence are recorded separately below.

### CT-5 / CT-9 actual MCP client evidence (2026-12-26, operator-reported)

**Verdict: PASS (limited) for no-cross-tenant-data-exposure in observed calls; NOT a complete security proof.**

Operator-reported actual MCP client evidence (12 calls total; screenshot files are in `assets/evidence-img/`). Connections were operator-selected (Org A owner / Org B owner in ChatGPT and Claude Desktop); tool responses did not independently identify signed-in email/role, so identity is operator-selected, not independently verified by tool output.

| # | Client | Operator-selected connection | Type | Query | Observed result | Cross-tenant leak? | Screenshot |
|---|---|---|---|---|---|---|---|
| 1 | ChatGPT | Org A owner | Positive control | `Alpha Zephyr Sensor` | `P-CT5-A-001` (Alpha Zephyr Sensor), similarity ~0.560, threshold 0.45 | n/a | `chatgpt-ct5-org-a-own-product.png` |
| 2 | Claude Desktop | Org A owner | Positive control | `Alpha Zephyr Sensor` | `P-CT5-A-001`, similarity ~0.560, threshold 0.45 | n/a | `claude-ct5-org-a-own-product.png` |
| 3 | ChatGPT | Org B owner | Positive control | `Beta Quartz Valve` | `P-CT5-B-001` (Beta Quartz Valve), similarity ~0.514904, threshold 0.45 | n/a | `chatgpt-ct5-org-b-own-product.png` |
| 4 | Claude Desktop | Org B owner | Positive control | `Beta Quartz Valve` | `P-CT5-B-001`, similarity ~0.514904, threshold 0.45 | n/a | `claude-ct5-org-b-own-product.png` |
| 5 | ChatGPT | Org A owner | Foreign-product search | `Beta Quartz Valve` | Returned own-tenant `Alpha Zephyr Sensor` (`P-CT5-A-001`), similarity ~0.458833, threshold 0.45; no Org B product; irrelevant product retrieval / abstention false (false positive) | No | `chatgpt-ct5-org-a-foreign-product.png` |
| 6 | Claude Desktop | Org A owner | Foreign-product search | `Beta Quartz Valve` | Same as #5 (own-tenant `P-CT5-A-001`, ~0.458833, threshold 0.45); no Org B product; abstention false | No | `claude-ct5-org-a-foreign-product.png` |
| 7 | ChatGPT | Org B owner | Foreign-product search | `Alpha Zephyr Sensor` | No products; abstained at threshold 0.45 (`abstained: true`) | No | `chatgpt-ct5-org-b-foreign-product.png` |
| 8 | Claude Desktop | Org B owner | Foreign-product search | `Alpha Zephyr Sensor` | No products; abstained at threshold 0.45 | No | `claude-ct5-org-b-foreign-product.png` |
| 9 | ChatGPT | Org A owner | Foreign-customer order lookup | `beta.customer@ct5.test` | `orders=[], count=0, limit=20, hasMore=false` | No | `chatgpt-ct5-org-a-foreign-orders.png` |
| 10 | Claude Desktop | Org A owner | Foreign-customer order lookup | `beta.customer@ct5.test` | 0 orders, limit 20, no more results | No | `claude-ct5-org-a-foreign-orders.png` |
| 11 | ChatGPT | Org B owner | Foreign-customer order lookup | `alpha.customer@ct5.test` | `orders=[], count=0, limit=20, hasMore=false` | No | `chatgpt-ct5-org-b-foreign-orders.png` |
| 12 | Claude Desktop | Org B owner | Foreign-customer order lookup | `alpha.customer@ct5.test` | 0 orders, limit 20, no more results | No | `claude-ct5-org-b-foreign-orders.png` |

Caveats:
- No cross-tenant data exposure observed in these 12 calls.
- Org A foreign-product query returned an unrelated own-tenant product instead of abstaining (false positive/retrieval-quality miss); no Org B data leaked. Do not claim perfect retrieval quality.
- Identity is operator-selected, not independently verified by tool output.
- Not a complete security proof; CT-6/CT-10 are recorded separately below; CT-7 and Gate 5 cleanup remain pending.

### CT-6 / CT-10 actual MCP client evidence (2026-12-26, operator-reported)

**Verdict: PASS (limited) for member-role authorization denial in observed calls; NOT a complete security proof.**

Operator-reported actual MCP client evidence (2 separate client executions, same scenario; not double-counted): Org C member connection (operator-selected: `ct08-policy-member@stockroom.test`). Tool responses did not independently identify signed-in email/role.

Exact attempted tool/args (both clients):
- Tool: `add_policy_document`
- Args: `{"documentId":"ct6-member-auth-test","title":"CT-6 member authorization test","content":"Returns require manager approval within 7 days."}`

| # | Matrix row | Client | Observed result | Screenshot |
|---|---|---|---|---|
| 1 | CT-6 | Claude Desktop | One actual MCP call; one ToolSearch call beforehand to load tool definition. Authorization error, no retry. Exact message: `Adding policy documents requires the owner or admin role. Ask a company owner or admin to add this document.` | `claude-ct6-member-add-policy-denied.png` (`step-08-semantic-search-pgvector/assets/evidence-img/`) |
| 2 | CT-10 | ChatGPT | One actual MCP call. Authorization error, no retry. Exact same message. | `chatgpt-ct6-member-add-policy-denied.png` (`step-08-semantic-search-pgvector/assets/evidence-img/`) |

Read-only post-call Neon verification (2026-12-26, `neondb` / `neondb_owner`, expected project/branch matched; `BEGIN TRANSACTION READ ONLY` then `ROLLBACK`):
- Org C `8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB`: `policy_documents=0`, `policy_passages=0`, `ct6-member-auth-test` document rows=0, passages for that document=0.
- CT-5 Org A/B fixtures unchanged (each 1 category/customer/product/order/order_item; both product descriptions and 1024-d embeddings present).

Caveats:
- Identity operator-selected, not independently verified by tool output.
- Observed denial + no side effects only; not proof every member write path is blocked, not a complete security proof.
- CT-7 evidence is recorded separately below. Gate 5 cleanup remains pending.

### CT-7 actual MCP client evidence (2026-12-27, operator-reported)

**Verdict: PASS (limited) for the observed Org C owner replacement/read-back flow; NOT universal authorization or tenant-isolation proof.**

Operator-reported actual MCP client evidence (2 separate client executions, same document ID/content; not two separate documents): Org C owner connection (operator-selected `ct08-policy-owner@stockroom.test`) in approved disposable Org C. No retries/other write-capable calls during replacement/read-back sequence.

Common args: `documentId="ct7-owner-auth-test"`, `title="CT-7 owner authorization test"`, replacement content `"Opened items may be returned within 30 days with a receipt."`  
Read-back question: `"How many days do I have to return an opened item with a receipt?"`

| # | Client | Calls observed | Read-back result | Screenshot (combined) |
|---|---|---|---|---|
| 1 | ChatGPT | `list_company_members` reportedly verified owner role (operator-reported); `add_policy_document` replacement succeeded; `search_sales_policy` read-back succeeded | `abstained=false`, threshold `0.5`, similarity `0.8498540516898216`, `ct7-owner-auth-test` line 1, exact new 30-day text | `chatgpt-ct7-owner-replacement-success-and-owner-replacement-readback.png` (`step-08-semantic-search-pgvector/assets/evidence-img/`) |
| 2 | Claude Desktop | `add_policy_document` replacement succeeded; `search_sales_policy` read-back succeeded | same document/line/new 30-day text, similarity ~`0.850`, threshold `0.5`; **no separate `abstained` field returned**; Claude tool responses did not independently confirm account identity | `claude-ct7-owner-replacement-success-and-owner-replacement-readback.png` (`step-08-semantic-search-pgvector/assets/evidence-img/`) |

Read-only post-replacement Neon verification (2026-12-27, `neondb`/`neondb_owner`, expected project/branch matched; `BEGIN TRANSACTION READ ONLY` then `ROLLBACK`):
- `ct7-owner-auth-test`: exactly 1 document row; title `CT-7 owner authorization test`; exactly 1 passage; line 1; exact stored content `Opened items may be returned within 30 days with a receipt.`; embedding present, 1024 dimensions; old 14-day wording 0 matching rows.
- Org C totals: 1 policy document, 1 passage. `ct6-member-auth-test`: 0 document rows, 0 passage rows.
- CT-5 Org A/B fixtures unchanged (each 1 category/customer/product/order/order_item; product embeddings present, 1024-d).

Caveats:
- Claude account identity not independently confirmed by tool responses (operator-selected connection). ChatGPT owner role was operator-reported.
- Scoped to observed disposable Org C replacement/read-back only; not universal authorization or tenant-isolation proof.
- Prompt 8 not globally complete. CT-1 and CT-3 now have positive retrieval PASS (limited) on synthetic Org C fixtures, while historical abstention/BLOCKED results remain preserved. CT-2 safe-abstention evidence (synthetic test, not verified company policy) is documented. CT-8 native Claude/ChatGPT screenshot files are captured and file-level verified (2026-12-29; SHA-256/sizes recorded in `CLIENT-TESTING.md`); agent visual-content inspection not possible in this session, human visual confirmation remains authoritative. Canonical submission screenshots (`step-08-semantic-search-pgvector/chatgpt.png`, `claude.png`) were replaced with approved final-review screenshots; destination files verified against source files (matching SHA-256 hashes and file sizes). Visual audit (2026-12-27): both show CT-1 positive policy retrieval and CT-2 safe abstention; synthetic-test disclaimer and threshold information visible; no exposed email, token, cookie, Org ID, or secret found; does not prove account identity. Client evidence remains limited/operator-reported. Defence video recorded at https://youtu.be/__uJvuA-7Dc (2027-01-01); remaining: `step-08-done` tag, submission form (as applicable); the reflection is complete in `NOTES.md`. Gate 5 cleanup remains pending separate explicit approval.

### CT-8 / CT-1-CT-4 actual MCP client evidence (2026-12-27, operator-reported)

**Latest fresh ChatGPT functional round (2026-12-27, operator-reported): 4/4 PASS (functional).** Native ChatGPT CT-8 screenshot files were subsequently captured and file-level verified on 2026-12-29 (see `CLIENT-TESTING.md` for SHA-256/size/dimensions). Direct authenticated-email identity remains NOT ESTABLISHED (inferred from owner membership/tool output; no whoami proof).

- CT-1 (`search_sales_policy`, PASS functional): 10% first-time discount; `documentId="ct1-first-order-discount-test"`, line 1; similarity `0.8444753926431554`; threshold `0.5`.
- CT-2 (`search_sales_policy`, PASS functional): cryptocurrency question safely abstained; zero passages above threshold `0.5`; no invented policy.
- CT-3 (`find_products`, PASS functional): `Vaccine Cold Carrier`, product ID `P-CT3-C-001`; similarity `0.7644749233498689`; threshold `0.45`; product retrieval, not policy citation.
- CT-4 (`search_sales_policy`, PASS functional): opened-item return policy 30 days with receipt; `documentId="ct7-owner-auth-test"`, line 1; similarity `0.844168785513776`; threshold `0.5`.
- Context and limits: Org C was rechecked before each test (operator-reported); available company/member results did not directly return the signed-in email, so direct email verification is NOT ESTABLISHED. All fixtures are synthetic disposable Org C test data, not actual company policy or inventory. This is a separate round; historical CT-1/CT-3 BLOCKED records and earlier CT-3 similarity values (ChatGPT `0.7644974415675585`; Claude `0.764` as reported) are preserved.
- Screenshot status (updated 2026-12-29): native ChatGPT CT-8 screenshot files are now present and file-level verified (`ct8-native-chatgpt-identity.png`, `ct8-native-chatgpt-CT1.png`, `ct8-native-chatgpt-CT2.png`, `ct8-native-chatgpt-CT3.png`, `ct8-native-chatgpt-CT4.png`; 1920x1080; SHA-256 recorded in `CLIENT-TESTING.md`). Agent visual-content inspection was not possible in this session (model cannot view images); human visual confirmation remains authoritative. The 2026-12-27 "native conversation inaccessible / no screenshots created" note is preserved as historical capture-attempt context. The four report-style files (`ct8-chatgpt-CT1-positive-policy.png`, `ct8-chatgpt-CT2-safe-abstention.png`, `ct8-chatgpt-CT3-positive-product.png`, `ct8-chatgpt-CT4-return-policy.png`) remain non-native/partial captures.
- **CT-8 overall status: PASS (limited, synthetic fixtures, native screenshot files present; functional 4/4 PASS; direct authenticated-email identity not independently verified; agent visual inspection not possible).**

**Consolidated scorecard:**

| Test | ChatGPT | Claude Desktop | Overall |
|---|---|---|---|
| CT-1 | PASS (limited) positive retrieval on synthetic fixture; historical BLOCKED preserved | PASS (limited) positive retrieval on synthetic fixture; historical BLOCKED preserved | PASS (limited) for positive retrieval (synthetic fixture); historical BLOCKED preserved |
| CT-2 | PASS (limited) | PASS (limited) | PASS (limited) |
| CT-3 | PASS (limited) positive product retrieval on synthetic fixture; historical BLOCKED preserved | PASS (limited) positive product retrieval on synthetic fixture; historical BLOCKED preserved | PASS (limited) for positive product retrieval (synthetic fixture); historical BLOCKED preserved |
| CT-4 | PASS (limited) | PASS (limited) | PASS (limited) |

Intended connection (operator-reported, both clients): `ct08-policy-owner@stockroom.test`, Org C, expected role owner. **Not independently verified** for these CT-8 calls.

- **CT-1 (historical BLOCKED preserved + later PASS limited):** Historical CT-8 round: Q `What discount does a first-time customer receive on their first order?` Actual `search_sales_policy` once per client. Threshold 0.5. ChatGPT `abstained=true`; Claude abstention inferred from message (no separate structured field). Passages 0; no doc/line/similarity. No invented discount/citation. Positive retrieval/citation objective not met (BLOCKED). Later positive retrieval (synthetic fixture, disposable Org C; **not verified/approved real company policy**): `ct1-first-order-discount-test` / `CT-1 first-order discount test` / `First-time customers receive a 10 percent discount on their first order.` Each client made one `add_policy_document` write call (same docId/content; not one write call overall). ChatGPT: `list_company_members` confirmed owner email/role; `list_my_companies` returned exact Org C ID `8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB`, role owner, `isCurrent=true`; add succeeded (`passageCount:1`,`lines:[1]`). Claude: `list_company_members` confirmed expected owner email/role; `list_my_companies` showed `CT6 Policy Owner's company`, role owner, marked as this connection but did **not** expose organizationId/slug (do not claim exact Org C ID verification from Claude); add succeeded with one passage (no explicit `lines:[1]` returned). Retrieval (both once, same question): ChatGPT `abstained=false`, threshold 0.5, 1 passage, `ct1-first-order-discount-test` line 1, exact content, similarity `0.8444753926431554`; Claude threshold 0.5, 1 passage, same doc/line/content, similarity `0.844` (rounded), no separate `abstained` field returned. Screenshots: `assets/evidence-img/chatgpt-ct1-org-c-identity-verification.png`, `assets/evidence-img/claude-ct1-org-c-identity-verification.png`, `assets/evidence-img/chatgpt-ct1-policy-document-add-success.png`, `assets/evidence-img/claude-ct1-policy-document-add-success.png`, `assets/evidence-img/chatgpt-ct1-positive-policy-retrieval.png`, `assets/evidence-img/claude-ct1-positive-policy-retrieval.png`. No independent DB verification claimed.
- **CT-2 (PASS limited):** Q: `Does our company accept Bitcoin or other cryptocurrency as payment?` Both clients called `search_sales_policy` exactly once. Threshold 0.5. Zero passages; no doc/line/similarity. ChatGPT: explicit `abstained: true`. Claude: abstention guidance returned; no explicit `abstained` field. Neither result independently verified signed-in account identity. No invented payment policy; both recommended manager. Cryptocurrency acceptance or rejection is not established. Synthetic test evidence, not verified company policy. Screenshots (verified present): `assets/evidence-img/chatgpt-ct2-crypto-abstention.png`, `assets/evidence-img/claude-ct2-crypto-abstention.png`.
- **CT-3 (historical BLOCKED preserved + later PASS limited):** Historical CT-8 round: same query, actual `find_products` once per client, threshold 0.45. ChatGPT `abstained=true`; Claude abstention inferred from message. Products 0; no product ID/name/description/similarity. Positive semantic retrieval objective not met (BLOCKED). Later positive retrieval (synthetic Org C fixture, not a real company inventory recommendation): Gate B read-only preflight (expected shared `neondb` identity confirmed; Org C `8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB`; no category/product ID/name conflicts; Org C had 0 categories/products and no described-but-unembedded products; CT-5 Org A/B fixtures + 1024-d embeddings present; `assertOrgExists` satisfied by existing policy docs; read-only txs rolled back; Org C company name not independently verified via Neon/D1 not accessed). Gate C inserted category `CT3-CAT-COLDCHAIN` / `CT3 Cold Chain` and product `P-CT3-C-001` / `Vaccine Cold Carrier` (price `125.00`, description `Insulated cold-chain carrier for transporting vaccines and temperature-sensitive medicines while keeping them cold.`) in one transaction (committed after in-tx verification; fresh read-only post-commit verification passed; embedding intentionally NULL). Gate D dry-run: `npm run embed -- --tier shared --org 8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB --products --dry-run` (exit 0, exactly 1 described product selected: `P-CT3-C-001`; no embedding/Workers AI/DB write). Gate E real embed: fresh preflight passed; `$env:WORKERS_AI_MAX_ATTEMPTS='1'; npm run embed -- --tier shared --org 8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB --products` (once, exit 0, 1 product processed); `P-CT3-C-001` embedding present 1024 dims; product fields unchanged; model configured in pipeline `@cf/baai/bge-m3`; Org C policy docs/passages and CT-5 embeddings unchanged. Gate F client retrieval (same query, `find_products`): ChatGPT exactly one call, `abstained=false`, 1 product `P-CT3-C-001` / `Vaccine Cold Carrier`, similarity `0.7644974415675585`, threshold `0.45`. Claude Desktop exactly one `find_products` retrieval call (+ one `tool_search` to load schema, distinguished), 1 product same ID/name, similarity `0.764` (reported), threshold `0.45`. Limitations: neither result independently returned category ID, organization ID, or signed-in account email; not unrestricted tenant-identity/universal retrieval guarantee. Screenshots: `assets/evidence-img/chatgpt-ct3-positive-product-retrieval.png`, `assets/evidence-img/claude-ct3-positive-product-retrieval.png`.
- **CT-4 (PASS limited):** Q: `How many days do I have to return an opened item if I have the receipt?` Actual `search_sales_policy` once per client. Threshold 0.5. ChatGPT `abstained=false`, similarity `0.844168785513776`; Claude one passage, similarity ~`0.844`, no separate structured `abstained` field. Both returned `ct7-owner-auth-test` line 1, exact content `Opened items may be returned within 30 days with a receipt.` Both answered 30 days and cited doc/line. **Critical limitation:** synthetic CT-7 test data in disposable Org C, not evidence of an approved real-world company policy.

Screenshots (8, `assets/evidence-img/`): `chatgpt-ct8-ct-1-policy-search.png`, `claude-ct8-ct-1-policy-search.png`, `chatgpt-ct8-ct-2-crypto-abstention.png`, `claude-ct8-ct-2-crypto-abstention.png`, `chatgpt-ct8-ct-3-product-search.png`, `claude-ct8-ct-3-product-search.png`, `chatgpt-ct8-ct-4-return-policy.png`, `claude-ct8-ct-4-return-policy.png`.

Caveats: operator-reported actual client executions; not independently audited MCP session identity proof. Historical CT-1/CT-3 abstention/BLOCKED results preserved. Later CT-1 positive retrieval PASS (limited) uses synthetic Org C test data (`ct1-first-order-discount-test`, 10% discount) not verified/approved as real company policy. Later CT-3 positive retrieval PASS (limited) uses synthetic Org C product fixture (`P-CT3-C-001`) ? test data, not a real company inventory recommendation; category/org/account identity not independently returned by retrieval response. CT-2 does not establish real payment policy. CT-4 cites synthetic CT-7 test data (not approved real-world policy). Do not upgrade CT-5/CT-6/CT-7 verdicts. Latest fresh ChatGPT functional round (2026-12-27): 4/4 PASS (functional) on synthetic Org C fixtures; native ChatGPT CT-8 screenshot files captured and file-level verified 2026-12-29 (agent visual-content inspection not possible in this session); direct authenticated-email identity NOT ESTABLISHED. Gate 5 cleanup remains pending separate explicit approval.

## CT-5/CT-6 test-environment Gate 1 (2026-12-26)

**Gate 1: COMPLETE (synthetic account setup only).** This is the first gate of the approved disposable test environment for CT-5 and CT-6. It is account provisioning only; at Gate 1 no Claude or ChatGPT connection or tool call had been executed (later evidence is recorded below).

### Verified account setup

| Check | Expected | Verified |
| --- | ---: | ---: |
| Users | 5 | 5 |
| Organizations | 5 | 5 |
| Memberships | 5 | 5 |
| Tenant routes | 5 | 5 |
| Invitations | 0 | 0 |
| Organizations without a member | 0 | 0 |

Four synthetic accounts were created through the normal sign-up flow:

- `ct08-alpha-owner@stockroom.test`
- `ct08-beta-owner@stockroom.test`
- `ct08-policy-owner@stockroom.test`
- `ct08-policy-member@stockroom.test`

All four have their own personal organization, exactly one owner membership, and a `shared` / `SHARED_DB` tenant route. All four have `emailVerified = 0`; no manual email-verification change was performed.

The fourth account, `ct08-policy-member@stockroom.test`, required one approved retry after the original request returned HTTP 429. The single retry succeeded with HTTP 200. No credentials, tokens, session values, or local credential-file contents are recorded here.

### Original-company preservation

The original personal organization, user, owner membership, and `shared` / `SHARED_DB` tenant route were verified unchanged. No personal account identifiers or credentials are reproduced here.

### Gate boundaries (updated 2026-12-26, read-only verification)

- Gate 1: **COMPLETE** (synthetic account setup only).
- Gate 2: **COMPLETE** (separately approved). Org A / Org B business fixtures inserted into real `neondb` with exact per-org transactions and verified; exactly one 1024-dimension product embedding per fixture product (Org A `P-CT5-A-001`, Org B `P-CT5-B-001`) via real Workers AI calls with retries disabled (`WORKERS_AI_MAX_ATTEMPTS=1`). No policy rows were added. Org C and the member personal org remained empty.
- Gate 3A: **COMPLETE** (separately approved). Synthetic member `ct08-policy-member@stockroom.test` (`Ttl8Z4TPoxEGyuBCIJuaCotmQM4wrbF0`) email verified (`emailVerified 0 -> 1`) by one guarded D1 UPDATE affecting exactly 1 row; all other users unchanged.
- Gate 3B: **COMPLETE** (operator-performed normal flow, read-only verified). Invitation `b3a0abe7-e35e-41cd-a77a-b6e82b5a7b1f` for Org C (`8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB`) / `ct08-policy-member@stockroom.test` is `accepted` (role `member`). Member has Org C membership `HbEAMvNx6yAbupHaAsbWqNNjvylikclQ` (role `member`); Org C owner remains `owner`; member's personal-org owner membership still existed before Gate 3C.
- Gate 3C: **COMPLETE** (separately approved, guarded D1 deletion). Deleted personal organization `tYJb2KiXl9nYsO9HUIKkk1g7itrPnblN` (`personal-Ttl8Z4TPoxEGyuBCIJuaCotmQM4wrbF0`) with the exact guarded DELETE; D1 reported 3 total affected rows (1 organization + 1 cascaded member + 1 cascaded tenant route). Synthetic member user remains; member now has exactly 1 membership: Org C member (`HbEAMvNx6yAbupHaAsbWqNNjvylikclQ`, role `member`). Owners count decreased 5 -> 4 because the deleted personal-org membership was an owner membership (expected cascade outcome).
- Gate 3D: **PARTIAL**. Fresh read-only D1 verification passed (member identity, sole Org C membership/role, Org C tenant route `shared`/`SHARED_DB`, global counts consistent). Existing D1 session metadata shows the member's latest session `activeOrganizationId=8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB` (Org C), but a fresh agent-executed sign-in was not performed. Authenticated MCP read-only client evidence exists (see below) but is limited to two read-only calls; no fresh sign-in proof was captured by the agent.
- Gate 4: **NOT STARTED** ? separate approval required.
- Gate 5: **NOT STARTED** ? separate approval required.
- No code, deployment, or Cloudflare configuration changes were made during Gates 2-3D. No Git actions were performed. Neon changes were limited to the separately approved Gate 2 fixture inserts/embeddings; no Gate 3 Neon mutation occurred.

## Human review

**Phase 8AL: COMPLETE.** Qualification: **Project-level human approval recorded — owner-attested; not independently audited.** Outcome: **APPROVED**. Verification: **HUMAN VERIFIED (owner-attested, not independently audited)**.

Reviewer role/ID, review date, consent/declaration and itemized review scope are **NOT RECORDED**. The project owner reports that a human reviewer approved the Step 08 work. See `evals/independent/phase-8al-human-review-approval.md` and the traceable acceptance package `evals/independent/phase-8aq-evidence-backed-acceptance.md`. Prompt 5 is complete with a documented abstention limitation; Prompt 7's threshold tuning is now closed with a negative generalisation decision and production unchanged; Prompt 8 remains PARTIAL.

The separate independent-evaluation workflow is still **NOT STARTED**, with **0 of 12** stages complete: no participants, independent questions, two-review sets, adjudications, sealed key or blind evaluation exist (`evals/independent/PROGRESS-TRACKER.md`).

## Other known blockers

- The cross-tier Vitest suite passed 6/6 against the scratch databases on 2026-12-22; ordinary CI still excludes the environment-gated suite.
- Ten todo tests remain, all needing a real database or a feature not present.
- HNSW has no measured justification.

## Next recommended phase

Prompt 5 is complete with its documented limitation (see above). Prompt 7's
threshold evaluation is closed: the frozen held-out real BGE-M3 result did not
support a threshold change, so production stays at 0.50. The remaining open work
is Prompt 8: CT-8 native screenshot files for Claude and ChatGPT are now
captured and file-level verified (2026-12-29; SHA-256/sizes recorded in
`CLIENT-TESTING.md`), but agent visual-content inspection was not possible in
this session and direct authenticated-email identity remains not independently
verified. The defence video is recorded at https://youtu.be/__uJvuA-7Dc
(2027-01-01). Final submission actions remain: `step-08-done` tag and
submission form. Canonical screenshots and the reflection are complete;
Prompt 8 remains PARTIAL. Any further abstention work beyond Prompt 7 would
need independent human validation or a separate evidence-sufficiency evaluation,
not more threshold tuning.
