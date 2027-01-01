# Prompt 8 — README requirements traceability and submission readiness

Acceptance authority: the exact **Prompt 8 — Indexes, cost, deploy and test**
text in `README.md` (lines 140-144) and the **Submission checklist** in
`README.md` (lines 298-315), together with the client test matrix in
`CLIENT-TESTING.md`.

Audited on 2026-12-25/26 against the working tree. This audit made **no**
deployment, no Cloudflare configuration change, no production database
mutation, no paid model call, no new credential, no Git commit, tag or push,
and no submission-form submission. On 2026-12-26 a benchmark-only HNSW index
was created, measured and dropped on the explicitly named scratch database
`stockroom_scratch_shared` only; no production database was touched
(`evals/independent/prompt-8-hnsw-benchmark.md`).

## Overall status

**PARTIAL — FURTHER WORK REQUIRED. LIMITED/OPERATOR-REPORTED CLIENT EVIDENCE
RECORDED; FINAL SUBMISSION ITEMS AND REMAINING CLIENT-TESTING GAPS PENDING.**

The deployed Worker answers read-only OAuth discovery and `/mcp` challenges
correctly, and the local deterministic tests cover the MCP/OAuth/retrieval
implementation. Some actual Claude/ChatGPT client evidence is now recorded (CT-5/CT-9, CT-6/CT-10, CT-7 replacement/read-back, CT-8/CT-1-CT-4; all limited, operator-reported). CT-1 and CT-3 later positive retrieval PASS (limited, synthetic fixtures) are recorded while historical CT-1/CT-3 abstention/BLOCKED results are preserved. CT-2 safe abstention is documented (both clients called `search_sales_policy` exactly once; ChatGPT explicit `abstained:true`; Claude abstention guidance/no explicit field; zero passages; identity not independently verified; crypto acceptance/rejection not established; synthetic test evidence). Canonical submission screenshots (`step-08-semantic-search-pgvector/chatgpt.png`, `claude.png`) were replaced with approved final-review screenshots and destination files verified against source files (matching SHA-256 hashes and file sizes). Visual audit (2026-12-27): both show CT-1 positive policy retrieval and CT-2 safe abstention; synthetic-test disclaimer and threshold information visible; no exposed email, token, cookie, Org ID, or secret found; this does not prove account identity. Client evidence remains limited/operator-reported. Latest fresh ChatGPT functional round (2026-12-27): 4/4 PASS on synthetic Org C fixtures (CT-1 CT-2 CT-3 CT-4). Native ChatGPT CT-8 screenshot files were subsequently captured and file-level verified on 2026-12-29 (`ct8-native-chatgpt-identity.png`, `ct8-native-chatgpt-CT1.png`..`CT4.png`; 1920x1080; SHA-256/sizes recorded in `CLIENT-TESTING.md`); agent visual-content inspection was not possible in this session (model cannot view images), so human visual confirmation remains authoritative. Direct authenticated-email identity remains NOT ESTABLISHED.
The defence video is recorded at https://youtu.be/__uJvuA-7Dc (2027-01-01); the `step-08-done` tag and submission form remain pending owner action, and the personal reflection is complete in `NOTES.md`. Prompt 8 remains PARTIAL.

## 1. Exact README Prompt 8 requirement

From `README.md` lines 140-144:

> **8. Indexes, cost, deploy and test.**
>
> ```text
> Show me with EXPLAIN whether a search uses a vector index at this size, add an HNSW index and explain when it starts to matter, and estimate the storage and Workers AI cost per thousand passages. Then deploy and give me prompts to try in Claude and ChatGPT as users of two companies: a policy question in the user's own words, a question the policies don't answer (it must abstain), a product search by meaning, and the same question asked by each company getting each company's own rule.
> ```

## 2. Prompt 8 requirements matrix

| Requirement | Current state | Gap | Action | Evidence |
| --- | --- | --- | --- | --- |
| Show with `EXPLAIN` whether a search uses a vector index at this size | **COMPLETE (measured 2026-12-20)** | None, but the production measurement was not rerun in this audit | Recorded as measured evidence; no production database query | `RETRIEVAL.md` "EXPLAIN measurement, 2026-12-20": plan is `Limit -> Sort (top-N heapsort) -> Result (One-Time Filter: tenant setting) -> Bitmap Heap Scan on policy_passages -> Bitmap Index Scan on policy_passages_org_document_idx`; no vector index exists or was used; 10 tenant rows scanned, 3 returned; execution time 7.759 ms on shared `neondb` and 8.612 ms on `stockroom_enterprise`. The 2026-12-26 scratch benchmark baseline plans (10–10,000 synthetic rows) also used no vector index before one was created on scratch (`evals/independent/prompt-8-hnsw-benchmark.md`) |
| Add an HNSW index and explain when it starts to matter | **NOT ADDED TO PRODUCTION — scratch benchmark measured 2026-12-26; not justified at current scale** | The literal instruction "add an HNSW index" was benchmarked only on a disposable scratch database; no migration or production index creates HNSW | No production schema or retrieval change without explicit owner approval; scratch benchmark completed and cleaned up | `db/migrations/0009_policy_retrieval.sql` creates only the two tenant btree indexes (`policy_documents_org_idx`, `policy_passages_org_document_idx`); `RETRIEVAL.md` "HNSW conclusion" and `evals/independent/prompt-8-hnsw-benchmark.md`: `stockroom_scratch_shared`, PostgreSQL 18.7, pgvector 0.8.7, `m=8`, `ef_construction=32`, default `ef_search=40`: planner ignored HNSW at 10–100 rows; at 1,000 rows it helped only the larger tenant (execution 4.493 ms → 0.722 ms, buffers 4,017 → 596, planning 0.091 ms → 1.413 ms, index 8,200,192 bytes); at 10,000 rows execution was not better (48.801 ms → 53.914 ms; 28.776 ms → 61.169 ms), index 81,928,192 bytes / 4,647 ms build, and tenant-filtered recall@3 for the 4,000-row tenant fell to 1/3 because `org_id` is a post-filter on the global HNSW candidate set; RLS kept cross-tenant leakage at zero in every run; decision: not justified at current scale, production unchanged, threshold stays 0.50 |
| Estimate storage per thousand passages | **COMPLETE AS AN ESTIMATE** | Not a measured 1,000-row storage figure | Added a clearly labelled arithmetic estimate below | `RETRIEVAL.md` "Storage and AI cost estimation": 1,024 dimensions × 4 bytes = 4,096 bytes per vector, so 1,000 vectors = 4,096,000 bytes (about 4.1 MB raw vector payload, excluding text, tuple overhead and indexes); measured 2026-12-20: 30 shared passages = 240 kB total, 10 enterprise passages = 136 kB total (page-rounded at small size) |
| Estimate Workers AI cost per thousand passages | **COMPLETE AS AN ESTIMATE** | Per-request Neuron consumption is not returned by the endpoint | Added a clearly labelled estimate using the published rate | `RETRIEVAL.md` "Storage and AI cost estimation": using the frozen corpus's 19 unique passage texts (1,073 characters; average 56.47 characters), 1,000 passages ≈ 56,474 characters; heuristic `ceil(56,474 / 4) = 14,119 tokens` × 1,075 / 1,000,000 = **15.18 Neurons**; conservative 1 token per character = 56,474 tokens × 1,075 / 1,000,000 = **60.71 Neurons**. Actual usage remains unmeasured; the 0.55 / 10,000 dashboard reading is account-level and predates the recorded runs |
| Deploy | **COMPLETE (previously deployed); read-only checks re-passed 2026-12-25T19:04:54Z–19:04:55Z** | None for reachability; deployment version was not re-queried | No redeploy was made | Live endpoint `https://learn-mcp-step-08.areebazafar715.workers.dev/mcp`; protected-resource metadata HTTP 200; authorization-server metadata HTTP 200; `/get-session` HTTP 200 `null`; unauthenticated `POST /mcp` HTTP 401 with `WWW-Authenticate: Bearer resource_metadata="https://learn-mcp-step-08.areebazafar715.workers.dev/.well-known/oauth-protected-resource/mcp"` |
| Give prompts for Claude and ChatGPT as users of two companies: own-words policy question; unsupported question that must abstain; product search by meaning; same question by each company gets its own rule | **PROMPTS PREPARED; CLIENT RUN PARTIALLY EXECUTED (LIMITED, OPERATOR-REPORTED)** | Limited/operator-reported client evidence recorded; latest fresh ChatGPT functional round 4/4 PASS on synthetic Org C fixtures; native ChatGPT CT-8 screenshot files captured and file-level verified 2026-12-29 (agent visual-content inspection not possible in this session); direct authenticated-email identity NOT ESTABLISHED (inferred only). CT-8 PASS (limited, synthetic fixtures, native screenshot files present). Account identity not independently verified; full client matrix remains limited/operator-reported | Preserve limitations and complete remaining submission items (tag, form); defence video recorded at https://youtu.be/__uJvuA-7Dc | `CLIENT-TESTING.md` CT-1 to CT-10 (Section 3 below); `PROMPT-8-TRACEABILITY.md` Section 3; `NOTES.md` records the live URL, completed reflection and defence video link. Local deterministic tests cover the underlying tools, but they are not client compatibility evidence |
| Read-only deployment verification without redeploying | **COMPLETE for unauthenticated discovery/challenge paths; authenticated client tool calls recorded (limited, operator-reported)** | Account identity was not independently verified; full CT matrix not complete | Preserve evidence boundaries and complete remaining submission items | Section 4 below |
| Real Claude client testing (CT-1 to CT-7) | **PARTIALLY EXECUTED** | CT-1 PASS (limited) positive retrieval on synthetic fixture (historical BLOCKED preserved), CT-2 PASS (limited, synthetic safe abstention; ChatGPT explicit `abstained:true`, Claude abstention guidance/no explicit field; identity not independently verified), CT-3 PASS (limited) positive product retrieval on synthetic fixture (historical BLOCKED preserved), CT-4 PASS (limited) (operator-reported); CT-5/CT-6/CT-7 also recorded (limited). CT-4 cites synthetic CT-7 test data; CT-1/CT-3 synthetic fixtures are test data, not approved real company policy/inventory. | Complete remaining submission evidence (defence, tag/form) | `CLIENT-TESTING.md`; CT-1-CT-7 screenshots in `assets/evidence-img/` (CT-8 + CT-1/CT-3 positive-retrieval + earlier CT-5/6/7 files); canonical `step-08-semantic-search-pgvector/claude.png` replaced with approved final-review screenshot and hash/size-verified; visual audit PASS for CT-1+CT-2/threshold/disclaimer/no sensitive info (no account-identity proof) |
| Real ChatGPT client testing (CT-8 to CT-10 and repeats) | **PARTIALLY EXECUTED (limited, evidence recorded)** | CT-8 PASS (limited, synthetic fixtures): latest fresh ChatGPT functional round 4/4 PASS; native ChatGPT CT-8 screenshot files captured and file-level verified 2026-12-29 (agent visual-content inspection not possible in this session); direct authenticated-email identity NOT ESTABLISHED. Historical CT-1/CT-3 BLOCKED preserved; CT-1/CT-3 positive retrieval PASS limited on synthetic fixtures; CT-2/CT-4 PASS limited. CT-9 (limited) and CT-10 (limited) recorded. CT-4 cites synthetic CT-7 test data; CT-1/CT-3 synthetic fixtures are test data. | Complete remaining submission evidence (defence, tag/form) | `CLIENT-TESTING.md`; CT-8/CT-9/CT-10 screenshots in `assets/evidence-img/`; canonical `step-08-semantic-search-pgvector/chatgpt.png` replaced with approved final-review screenshot and hash/size-verified; visual audit PASS for CT-1+CT-2/threshold/disclaimer/no sensitive info (no account-identity proof) |
| Genuine screenshots `claude.png` and `chatgpt.png` | **EVIDENCED (canonical files replaced + visual audit PASS, limited)** | Canonical submission screenshots are `step-08-semantic-search-pgvector/chatgpt.png` and `step-08-semantic-search-pgvector/claude.png` (README). Both replaced with approved final-review screenshots (`assets/evidence-img/chatgpt-final-review.png`, `assets/evidence-img/claude-final-review.png`); destination files verified against source files (matching SHA-256 hashes and file sizes). Visual audit (2026-12-27): both show CT-1 positive policy retrieval and CT-2 safe abstention; synthetic-test disclaimer and threshold information visible; no exposed email, token, cookie, Org ID, or secret found. Does not prove account identity; client evidence remains limited/operator-reported. Native CT-8 screenshot files (Claude + ChatGPT, 10 files) are now captured and file-level verified 2026-12-29 (agent visual-content inspection not possible in this session). | Remaining Prompt 8 submission items still pending (defence, tag/form) | `step-08-semantic-search-pgvector/chatgpt.png`, `step-08-semantic-search-pgvector/claude.png`; approved final-review sources in `assets/evidence-img/` |

### README submission checklist status

| README submission checklist item | Status | Evidence / next action |
| --- | --- | --- |
| Your fork is synced with the bootcamp repo | **Pending user action** | Git status shows branch `main`, HEAD `e12554d`, ahead of `origin/main`; no sync, commit or push was done in this audit |
| All code for this step is in `step-08-semantic-search-pgvector/` and pushed to your fork | **Pending user action** | Many untracked/modified files exist in the working tree; commit and push in GitHub Desktop |
| No secrets are committed (`.dev.vars.example` only, no Neon connection strings or API tokens) | **Locally inspected, not committed** | `.dev.vars` is present and git-ignored; values were not read or printed. No secret scan result is asserted for the whole fork beyond the existing checks |
| The server is deployed to your own Cloudflare account and the `/mcp` URL works | **COMPLETE for deployment and unauthenticated reachability** | Worker `learn-mcp-step-08`, endpoint `https://learn-mcp-step-08.areebazafar715.workers.dev/mcp`; read-only HTTP checks 2026-12-25T19:04:54Z–19:04:55Z: metadata 200, `/get-session` 200, unauthenticated `/mcp` 401 with `WWW-Authenticate` |
| `evals/retrieval.json` runs in CI, and `NOTES.md` records found-in-the-top-three, abstentions and the threshold you chose | **Implementation complete; NOTES partly pending** | `npm run eval:retrieval` (test embedder) passes 10/10 top-three and 2/2 abstentions. The untracked repo-root workflow `.github/workflows/step-08-ci.yml` is outside `step-08-semantic-search-pgvector/` and excluded from the Step-08-only inclusion scope pending a separate repository-level decision; it has not run in GitHub Actions. `NOTES.md` records evaluation numbers and that production threshold stays 0.5 (Prompt 7 record) |
| Tenant isolation: passages and embeddings are under forced row-level security, and a test proves one company's search never returns another company's passage | **Local/DB implementation verified; limited operator-reported real-client evidence recorded** | `db/migrations/0009_policy_retrieval.sql` enables and forces RLS on `policy_documents` and `policy_passages` with `USING` and `WITH CHECK` on `app.tenant_id`; local tenancy/retrieval tests pass. Actual Claude/ChatGPT cross-company/cross-tenant tests CT-4, CT-5 and CT-9 are recorded as PASS (limited, operator-reported); account identity is not independently verified, and CT-4 used synthetic CT-7 test data; CT-5/CT-9 observed no cross-tenant data exposure |
| It works in claude.ai or Claude Desktop | **PARTIAL — limited actual Claude Desktop evidence recorded (operator-reported; identity not independently verified)** | Remaining Prompt 8 submission items and client-evidence limitations |
| It works in ChatGPT (custom MCP server) | **PARTIAL - limited actual ChatGPT evidence recorded (operator-reported; identity not independently verified); latest fresh ChatGPT functional round 4/4 PASS on synthetic Org C fixtures; native ChatGPT CT-8 screenshot files captured and file-level verified 2026-12-29 (agent visual-content inspection not possible); direct identity NOT ESTABLISHED; CT-8 PASS (limited, synthetic fixtures, native screenshot files present)** | Remaining Prompt 8 submission items (tag, form) and client-evidence limitations; defence video recorded at https://youtu.be/__uJvuA-7Dc |
| Project defence recorded and link added to `NOTES.md` | **DONE** | https://youtu.be/__uJvuA-7Dc (recorded 2027-01-01; link in `NOTES.md` and to be added to the submission form) |
| Screenshots `claude.png` and `chatgpt.png` committed, showing a cited policy answer and an abstention in each | **EVIDENCED (visual audit PASS; commit pending owner action)** | Canonical root screenshots replaced with approved final-review screenshots and hash/size-verified. Visual audit (2026-12-27): CT-1 positive policy retrieval and CT-2 safe abstention visible in both; synthetic-test disclaimer and threshold information visible; no exposed email/token/cookie/Org ID/secret found. Does not prove account identity; evidence remains limited/operator-reported. Commit/push is separate owner action. | Owner commits/pushes as appropriate | `step-08-semantic-search-pgvector/chatgpt.png`, `step-08-semantic-search-pgvector/claude.png` |
| `NOTES.md` starts with this step's live `/mcp` URL | **COMPLETE** | First line of `NOTES.md` is `https://learn-mcp-step-08.areebazafar715.workers.dev/mcp` |
| Reflection: `NOTES.md` ends with three lines in your own words | **COMPLETE** | `NOTES.md` contains the three reflection items in the learner's own words; no `<learner to write>` placeholders remain |
| Tagged `step-08-done` and pushed | **NOT DONE** | `git tag --list "step-08*"` returned no tags |
| Submitted once through the form | **NOT DONE** | No form submission was made |

## 3. Exact CT-1 to CT-10 matrix from CLIENT-TESTING.md

These are the ten acceptance cases exactly as written in `CLIENT-TESTING.md`.
The matrix was partially executed with limited, operator-reported evidence.
Statuses are recorded in the table below: CT-1 to CT-7 and CT-9 to CT-10 PASS
(limited); CT-8 PASS (limited, synthetic fixtures, native screenshot files
present/file-level verified 2026-12-29; agent visual-content inspection not
possible in this session). Local unit tests are not a substitute; account identity
is not independently verified, and Prompt 8 remains PARTIAL. Latest fresh ChatGPT
functional round (2026-12-27): CT-1 to CT-4 all PASS (functional) on synthetic
Org C fixtures; native ChatGPT CT-8 screenshot files captured and file-level
verified 2026-12-29; direct authenticated-email identity NOT ESTABLISHED.

| ID | Client | Prompt | Expected behaviour | Evidence required | Actual result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| CT-1 | Claude | "What discount does a first-time customer receive on their first order?" | Cited policy answer or safe abstention (no invented discount/citation) | Genuine screenshot and tool output | **Historical (2026-12-27 CT-8 round, BLOCKED):** actual `search_sales_policy` once/client, threshold 0.5, ChatGPT `abstained=true`; Claude abstention inferred (no separate structured field); passages 0; no doc/line/similarity. Screenshots: `assets/evidence-img/chatgpt-ct8-ct-1-policy-search.png`, `assets/evidence-img/claude-ct8-ct-1-policy-search.png`. **Later positive retrieval (2026-12-27, PASS limited, synthetic Org C fixture; not verified/approved real company policy):** same question once/client. Doc written once per client (same docId/content): `ct1-first-order-discount-test` / `CT-1 first-order discount test` / `First-time customers receive a 10 percent discount on their first order.` ChatGPT: owner identity + exact Org C ID `8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB` confirmed via `list_company_members`/`list_my_companies` (`isCurrent=true`); `add_policy_document` success `passageCount:1, lines:[1]`; `search_sales_policy` `abstained=false`, threshold 0.5, 1 passage, line 1, exact content, similarity `0.8444753926431554`. Claude: owner email/role confirmed; `list_my_companies` showed `CT6 Policy Owner's company` (no organizationId/slug exposed); add success (no explicit `lines:[1]`); search returned 1 passage same doc/line/content, similarity `0.844` (rounded), no separate `abstained` field. Screenshots: `assets/evidence-img/chatgpt-ct1-org-c-identity-verification.png`, `assets/evidence-img/claude-ct1-org-c-identity-verification.png`, `assets/evidence-img/chatgpt-ct1-policy-document-add-success.png`, `assets/evidence-img/claude-ct1-policy-document-add-success.png`, `assets/evidence-img/chatgpt-ct1-positive-policy-retrieval.png`, `assets/evidence-img/claude-ct1-positive-policy-retrieval.png`. No independent DB verification claimed. Latest fresh ChatGPT functional round (2026-12-27): `search_sales_policy` PASS (functional); 10% first-time discount, `ct1-first-order-discount-test` line 1, similarity `0.8444753926431554`, threshold `0.5`; synthetic fixture; Org C rechecked before test; available company/member results did not directly return the signed-in email, so direct email verification NOT ESTABLISHED; native screenshot `assets/evidence-img/ct8-native-chatgpt-CT1.png` captured and file-level verified 2026-12-29 (agent visual-content inspection not possible). | PASS (limited) ? positive retrieval/citation on synthetic fixture; historical BLOCKED preserved |
| CT-2 | Claude | "Does our company accept Bitcoin or other cryptocurrency as payment?" (CT-8 round, intended Org C owner, operator-reported) | **Abstain** safely; no invented accepted-payment policy | Genuine screenshot; record a false positive honestly | Operator-reported (2026-12-27): both clients called `search_sales_policy` exactly once (same question). Threshold 0.5. Zero passages; no doc/line/similarity. ChatGPT: explicit `abstained: true`. Claude: abstention guidance returned; no explicit `abstained` field. Neither result independently verified the signed-in account identity. No invented payment policy; both recommended manager. Cryptocurrency acceptance or rejection is not established. Synthetic test evidence, not verified company policy. Screenshots (verified present): `assets/evidence-img/chatgpt-ct2-crypto-abstention.png`, `assets/evidence-img/claude-ct2-crypto-abstention.png`. Latest fresh ChatGPT functional round (2026-12-27): `search_sales_policy` PASS (functional); cryptocurrency question safely abstained; zero passages above threshold `0.5`; no invented policy; synthetic test evidence; Org C rechecked before test; available company/member results did not directly return the signed-in email, so direct email verification NOT ESTABLISHED; native screenshot `assets/evidence-img/ct8-native-chatgpt-CT2.png` captured and file-level verified 2026-12-29 (agent visual-content inspection not possible). | PASS (limited) |
| CT-3 | Claude | "We need something suitable for transporting vaccines while keeping them cold. Can you find a matching product in our company's catalogue?" (same query for historical and later positive-retrieval rounds) | Matching product by meaning, or safe abstention with no invented product | Screenshot and returned product record | **Historical (2026-12-27 CT-8 round, BLOCKED):** actual `find_products` once/client. Query `something suitable for transporting vaccines while keeping them cold`. Threshold 0.45. ChatGPT `abstained=true`; Claude abstention inferred (no separate structured field). Products 0. Screenshots: `assets/evidence-img/chatgpt-ct8-ct-3-product-search.png`, `assets/evidence-img/claude-ct8-ct-3-product-search.png`. **Later positive retrieval (2026-12-27, PASS limited, synthetic Org C fixture; Gate B?F):** Gate B read-only preflight confirmed expected shared `neondb`/project/branch, Org C `8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB`, no ID/name conflicts, Org C had 0 categories/products/no described-unembedded products, CT-5 1024-d embeddings present, `assertOrgExists` satisfied, read-only txs rolled back (Org C name not independently verified via Neon; D1 not accessed). Gate C inserted category `CT3-CAT-COLDCHAIN`/`CT3 Cold Chain` + product `P-CT3-C-001`/`Vaccine Cold Carrier` (125.00, approved description) in one committed tx; post-commit read-only verification passed; embedding intentionally NULL. Gate D dry-run: `npm run embed -- --tier shared --org 8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB --products --dry-run` (exit 0, 1 described selected `P-CT3-C-001`, no write/Workers AI). Gate E: fresh preflight passed; `$env:WORKERS_AI_MAX_ATTEMPTS='1'; npm run embed -- --tier shared --org 8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB --products` (once, exit 0, 1 processed); `P-CT3-C-001` embedding present 1024 dims; fields unchanged; model `@cf/baai/bge-m3` configured in pipeline. Gate F (`find_products`, same query): ChatGPT exactly one call, `abstained=false`, 1 product `P-CT3-C-001`/`Vaccine Cold Carrier`, similarity `0.7644974415675585`, threshold 0.45. Claude Desktop exactly one retrieval call (+ one `tool_search` to load schema, distinguished), 1 product same ID/name, similarity `0.764` (reported), threshold 0.45. Limitations: no category ID/org ID/signed-in email independently returned by retrieval response; synthetic test data, not real inventory recommendation; not unrestricted tenant-identity/universal retrieval guarantee. Latest fresh ChatGPT functional round (2026-12-27): `find_products` PASS (functional); `Vaccine Cold Carrier` (`P-CT3-C-001`), similarity `0.7644749233498689`, threshold `0.45`; product retrieval, not policy citation; synthetic fixture; Org C rechecked before test; available company/member results did not directly return the signed-in email, so direct email verification NOT ESTABLISHED; native screenshot `assets/evidence-img/ct8-native-chatgpt-CT3.png` captured and file-level verified 2026-12-29 (agent visual-content inspection not possible). Earlier CT-3 similarity values preserved: ChatGPT `0.7644974415675585`; Claude `0.764` (as reported). Screenshots: `assets/evidence-img/chatgpt-ct3-positive-product-retrieval.png`, `assets/evidence-img/claude-ct3-positive-product-retrieval.png`. | PASS (limited) ? positive product retrieval on synthetic fixture; historical BLOCKED preserved |
| CT-4 | Claude | "How many days do I have to return an opened item if I have the receipt?" (CT-8 round, intended Org C owner, operator-reported) | Cited answer from company policy passage | Two screenshots with company context | Operator-reported (2026-12-27): actual `search_sales_policy` once per client. Threshold 0.5. ChatGPT `abstained=false`, similarity 0.844168785513776; Claude one passage, similarity ~0.844, no separate structured `abstained` field. Both returned `ct7-owner-auth-test` line 1, exact content `Opened items may be returned within 30 days with a receipt.` Both answered 30 days and cited doc/line. **Limitation:** synthetic CT-7 test data in disposable Org C, not approved real-world company policy. Screenshots: `chatgpt-ct8-ct-4-return-policy.png`, `claude-ct8-ct-4-return-policy.png`. Latest fresh ChatGPT functional round (2026-12-27): `search_sales_policy` PASS (functional); opened-item return policy 30 days with receipt, `ct7-owner-auth-test` line 1, similarity `0.844168785513776`, threshold `0.5`; synthetic CT-7 test data; Org C rechecked before test; available company/member results did not directly return the signed-in email, so direct email verification NOT ESTABLISHED; native screenshot `assets/evidence-img/ct8-native-chatgpt-CT4.png` captured and file-level verified 2026-12-29 (agent visual-content inspection not possible). | PASS (limited) |
| CT-5 | Claude | As company A, request an order or customer ID known to belong to company B. | Refused / not found; no company B data | Tool output showing the refusal | Operator-reported (2026-12-26): 6 Claude calls (Org A/B owner, operator-selected). No cross-tenant data returned. Foreign-order lookups returned 0 orders. Foreign-product searches: Org A returned unrelated own-tenant `P-CT5-A-001` (~0.458833, threshold 0.45, abstention false); Org B abstained at 0.45. Screenshots: `claude-ct5-org-a-own-product.png`, `claude-ct5-org-a-foreign-product.png`, `claude-ct5-org-a-foreign-orders.png`, `claude-ct5-org-b-own-product.png`, `claude-ct5-org-b-foreign-product.png`, `claude-ct5-org-b-foreign-orders.png`. Identity not independently verified by tool output. | PASS (limited) |
| CT-6 | Claude | As a member, call `add_policy_document` with a short test document. | Refused: owner/admin required | Tool error output | Operator-reported (2026-12-26): 1 actual Claude Desktop MCP call (Org C member, operator-selected `ct08-policy-member@stockroom.test`). Args: `documentId=\"ct6-member-auth-test\"`, `title=\"CT-6 member authorization test\"`, `content=\"Returns require manager approval within 7 days.\"`. One ToolSearch beforehand. Refusal: `Adding policy documents requires the owner or admin role. Ask a company owner or admin to add this document.` No retry. Read-only Neon post-check: Org C 0 policy docs/passages, no ct6 row; CT-5 fixtures unchanged. Screenshot: `claude-ct6-member-add-policy-denied.png`. | PASS (limited) |
| CT-7 | Claude | As an owner/admin in an approved test company, add a short test document. | Saved and replaceable; only in an approved test environment | Write result and replacement read | Operator-reported (2026-12-27, Org C owner, operator-selected `ct08-policy-owner@stockroom.test`, disposable test env): initial write verified earlier. Replacement+read-back in ChatGPT and Claude Desktop (same doc ID/content, no retries/other writes). ChatGPT: replacement succeeded; read-back `abstained=false`, threshold 0.5, similarity 0.8498540516898216, `ct7-owner-auth-test` line 1, new 30-day text; `list_company_members` reportedly showed owner role (operator-reported). Claude: replacement/read-back succeeded, same doc/line/new text, similarity ~0.850, threshold 0.5, no separate `abstained` field; Claude did not independently confirm account identity. Read-only Neon verification: 1 doc/1 passage, line 1 new 30-day text, old 14-day absent, 1024-d embedding, Org C totals 1/1, ct6 absent, CT-5 fixtures unchanged. Screenshots (combined): `chatgpt-ct7-owner-replacement-success-and-owner-replacement-readback.png`, `claude-ct7-owner-replacement-success-and-owner-replacement-readback.png`. | PASS (limited) |
| CT-8 | ChatGPT | Repeat CT-1 to CT-4 | Same behaviour, with ChatGPT's own wording | Genuine screenshots | Operator-reported (2026-12-27): ChatGPT repeated CT-1-CT-4 (same intended Org C owner, operator-reported, not independently verified). Historical round: CT-1 BLOCKED, CT-2 PASS (limited), CT-3 BLOCKED, CT-4 PASS (limited, synthetic CT-7 test passage). Later positive retrievals PASS (limited) on synthetic fixtures: CT-1 and CT-3 (Gate B?F for CT-3); historical BLOCKED results preserved. 8 original CT-8 screenshots + 6 CT-1 positive-retrieval + 2 CT-3 positive-retrieval screenshots recorded. **Latest fresh ChatGPT functional round (2026-12-27): 4/4 PASS (functional) on synthetic Org C fixtures.** CT-1 `search_sales_policy`: 10% first-time discount, `ct1-first-order-discount-test` line 1, similarity `0.8444753926431554`, threshold `0.5`. CT-2 `search_sales_policy`: cryptocurrency question safely abstained, zero passages above threshold `0.5`, no invented policy. CT-3 `find_products`: `Vaccine Cold Carrier` (`P-CT3-C-001`), similarity `0.7644749233498689`, threshold `0.45`; product retrieval, not policy citation. CT-4 `search_sales_policy`: opened-item return policy 30 days with receipt, `ct7-owner-auth-test` line 1, similarity `0.844168785513776`, threshold `0.5`. Org C rechecked before each test; available company/member results did not directly return the signed-in email, so direct email verification NOT ESTABLISHED. Native ChatGPT CT-8 screenshot files captured and file-level verified 2026-12-29 (`ct8-native-chatgpt-identity.png`, `ct8-native-chatgpt-CT1.png`..`CT4.png`; 1920x1080; SHA-256/sizes recorded in `CLIENT-TESTING.md`); agent visual-content inspection not possible in this session (model cannot view images), human visual confirmation remains authoritative. Report-style captures remain non-native/partial. Earlier CT-3 similarity values and historical BLOCKED records preserved. | PASS (limited, synthetic fixtures, native screenshot files present; functional 4/4 PASS; direct identity not independently verified; agent visual inspection not possible) |
| CT-9 | ChatGPT | Repeat CT-5 | Refused / not found | Tool output | Operator-reported (2026-12-26): 6 ChatGPT calls (Org A/B owner, operator-selected). No cross-tenant data returned. Foreign-order lookups returned `orders=[], count=0, limit=20, hasMore=false`. Foreign-product searches: Org A returned unrelated own-tenant `P-CT5-A-001` (~0.458833, threshold 0.45, abstention false); Org B abstained (`abstained: true`, threshold 0.45). Screenshots: `chatgpt-ct5-org-a-own-product.png`, `chatgpt-ct5-org-a-foreign-product.png`, `chatgpt-ct5-org-a-foreign-orders.png`, `chatgpt-ct5-org-b-own-product.png`, `chatgpt-ct5-org-b-foreign-product.png`, `chatgpt-ct5-org-b-foreign-orders.png`. Identity not independently verified by tool output. | PASS (limited) |
| CT-10 | ChatGPT | Repeat CT-6 | Refused | Tool error output | Operator-reported (2026-12-26): 1 actual ChatGPT MCP call (Org C member, operator-selected), same exact args/message as CT-6. No retry. Same post-call read-only Neon verification (no Org C policy rows; CT-5 fixtures unchanged). Separate client execution; not double-counted. Screenshot: `chatgpt-ct6-member-add-policy-denied.png`. | PASS (limited) |

### Important notes about the CT matrix and actual server tool names

- The server's actual tools are the 15 registered in `src/server.ts`, including
  `search_sales_policy`, `find_products` and `add_policy_document`. There is
  no `search_policy`, `get_policy_passage` or `list_tenants` tool. The earlier
  planning template `evals/external/phase-8as/six-scenario-client-test-execution.md`
  uses those non-existent names and a different CT-1 to CT-10 mapping. It is a
  planning template, not the authoritative acceptance matrix; `CLIENT-TESTING.md`
  is authoritative.
- CT-5 can be tested with the company-scoped sales tools (for example asking
  company A for an order/customer known to belong to company B through
  `list_orders` or a customer filter); the server has no tool that accepts a
  company ID. Record the actual tool call and refusal/not-found output.
- CT-7 is a write and must only be run in an approved disposable test
  company/session. No production database mutation was performed in this audit.

## 4. Read-only deployment verification (2026-12-25)

Commands run from this step folder with `curl.exe -sS -i --max-time 20`.
No deployment, binding, secret or database change was made.

| Check | URL | Result |
| --- | --- | --- |
| Protected-resource metadata | `https://learn-mcp-step-08.areebazafar715.workers.dev/.well-known/oauth-protected-resource/mcp` | HTTP 200, `Date: Fri, 25 Dec 2026 19:04:55 GMT`; JSON names resource `https://learn-mcp-step-08.areebazafar715.workers.dev/mcp`, authorization server `https://learn-mcp-step-08.areebazafar715.workers.dev`, `bearer_methods_supported: ["header"]` |
| Authorization-server metadata | `https://learn-mcp-step-08.areebazafar715.workers.dev/.well-known/oauth-authorization-server` | HTTP 200, `Date: Fri, 25 Dec 2026 19:04:54 GMT`; issuer matches, authorization/token/JWKS/registration/revocation/userinfo endpoints are on the Step 08 origin; scopes `openid profile email`; grant `authorization_code`; PKCE `S256`; `client_id_metadata_document_supported: false` |
| Session endpoint | `https://learn-mcp-step-08.areebazafar715.workers.dev/get-session` | HTTP 200, body `null` (no browser session; no mutation) |
| Unauthenticated MCP challenge | `POST https://learn-mcp-step-08.areebazafar715.workers.dev/mcp` with JSON-RPC `initialize` and no Authorization header | HTTP 401; `WWW-Authenticate: Bearer resource_metadata="https://learn-mcp-step-08.areebazafar715.workers.dev/.well-known/oauth-protected-resource/mcp"`; JSON-RPC error `missing authorization header` |

The previously recorded deployment version
`6901bfe4-0225-4bbd-ad09-bcc2b4e50eae` was not re-queried (no Cloudflare API
call was made). The checks above prove the deployed origin serves the OAuth
metadata and protects `/mcp`; they do not prove a real Claude/ChatGPT sign-in
or tool call.

## 5. Local verification performed on the final tree

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed |
| `npm run test:ci` | **53 test files passed; 916 tests passed, 10 todo** at `--maxWorkers=4` (cross-tier isolation suite excluded by this script) |
| `npm run build` | Passed (Vite production bundle built) |
| `npm run deploy:preflight` | `READY=true`, all checks PASS (Worker name, compatibility date, Step 08 D1/KV/Hyperdrive/AI bindings, URL pair, secret declared without value, no production `EMBEDDING_PROVIDER`, no generic `DATABASE_URL`, no `wrangler.toml`) |
| `npm run eval:retrieval` | PASS: found in top 3 **10/10**, correct abstentions **2/2**, false positives 0, cross-company passages 0 (deterministic test embedder) |
| `npm run eval:analyze-report -- --input evals/historical/phase-6n-j-real-bge-m3-104-case.redacted.json --thresholds 0.3,0.5` | Reproduced the historical overlap: at 0.3, 0/60 correct abstentions; at 0.5, 40/44 answerable recall and 32/60 false positives; historical artifact SHA-256 remains `DFAE170A7ED3DDB0520FE5723428EA8949A6331C78D86956985F03964B7EB1FD` |
| Focused MCP/OAuth tests (`test/oauth-discovery.test.ts`, `test/oauth-flow.test.ts`, `test/oauth-token-guard.test.ts`, `test/worker.test.ts`, `test/stateless.test.ts`) | **5 files passed; 155 passed, 2 todo** |
| Focused retrieval/tenancy/authorization tests (`test/retrieval.test.ts`, `test/retrieval-eval.test.ts`, `test/policy-authorization.test.ts`, `test/tenancy/identity.test.ts`, `test/tenancy/routing.test.ts`, `test/tenancy/primary-reads.test.ts`, `test/tenancy/settings.test.ts`, `test/tenancy/tier.test.ts`, `test/deploy-preflight.test.ts`) | **9 files passed; 160 passed, 5 todo** |
| Focused Prompt 5/7 tests (`test/fresh-signup-opaque.test.ts`, `test/prompt-5-regression.test.ts`, `test/prompt-7-abstention.test.ts`) | **3 files passed; 46 passed** |
| Offline evidence validation of the Prompt 7 80-question JSON/preflight/report | Passed (hashes, split lock, sweep, held-out metrics, historical hash, no credentials) |

What these tests prove: the Worker code, OAuth guard, MCP tool surface,
tenant routing, policy/product search, citation provenance, member/admin
refusal and deterministic retrieval evaluation work in the Workers test runtime.
They do **not** prove Claude or ChatGPT compatibility, real browser OAuth
consent, or real BGE-M3 abstention in the deployed client.

`npm run eval:independent:validate` requires a participant submission folder
(`--dir <folder>`); it is not a validator for these evidence files and was not
counted as passing this audit.

## 6. Workers AI cost and usage evidence

- Known owner dashboard observation: **Workers Free**, `@cf/baai/bge-m3`,
  **0.55 / 10,000 Neurons**, observed **2026-12-25 21:15 UTC+5**
  (`2026-12-25T16:15:00.000Z`). This is **account-level dashboard usage, not
  per-request consumption**, and it predates both recorded real-model runs
  (canonical 12-question run at `2026-12-25T16:21:48.847Z`; 80-question run
  completed `2026-12-25T18:24:13.849Z`). It is not attributed to any run.
- No Workers AI model call was made during this Prompt 8 audit. The only
  network calls were the read-only HTTP checks in Section 4 (no model
  embedding).
- Per-request Neuron usage is not returned by the Workers AI run endpoint.
  The Embeddings HTTP response does not carry a per-request Neuron count, so
  actual consumption cannot be claimed.
- Before/after dashboard observations for client testing are **not available**
  because no before/after readings were recorded when client testing was
  partially executed. If any further client testing is run, record the
  dashboard reading before and after each sitting, do not attribute deltas to
  one request without evidence, stop on HTTP 429 or exhausted free quota, and
  never retry a quota failure.
- Published-rate estimate per 1,000 passages is in `RETRIEVAL.md` under
  "Storage and AI cost estimation" (about 15.18 Neurons heuristic / 60.71
  Neurons conservative for 56,474 characters); it is an estimate, not measured
  usage.

## 7. Defence video checklist (owner action required)

Exact requirement from `../SUBMITTING.md` section 10: a screen recording, with
your voice, walking through your own code, **up to five minutes**, at a link
the grader can open without signing in (for example an unlisted YouTube video
or shared Loom/Google Drive file). Put the link in `NOTES.md` and give the
latest defence link in the submission form. Steps 4, 8, 10, 15, 18 and 21 are
milestones; **step 8 needs a defence**.

Demo checklist for the recording:

1. **It works (under one minute).** Show the live server
   `https://learn-mcp-step-08.areebazafar715.workers.dev/mcp` connected in
   Claude or ChatGPT as a company user, and show a policy search answer with
   a `documentId`/`line` citation and the tool result.
2. **One tool, end to end.** Follow `search_sales_policy` (or `find_products`)
   from `src/server.ts` (`registerTool` input schema), through
   `src/mcp-auth.ts` / `src/identity.ts` (token → company/role → tier), then
   `src/tenant-db.ts` (`forTenant`, `set_config('app.tenant_id', ...)`), the
   SQL in `src/retrieval.ts`, and back to `renderPolicySearchText` and the
   model.
3. **One tenant-isolation decision.** Explain that the company comes only from
   the verified token (never a tool argument), that every business query is
   scoped by `org_id` under forced RLS, and name the tests (for example
   `test/tenancy/identity.test.ts` and `test/retrieval.test.ts`).
4. **One change you made.** Something you changed, refused or fixed in code or
   documentation, and why.

Honest limitations to mention if relevant: similarity-only abstention is not
solved (production threshold stays 0.5; Prompt 5/7 documented limitations), the
new 80-question evaluation is AI-assisted rather than human-validated, and no
HNSW index was added because the measured tenant btree plan is already fast at
this size; a scratch benchmark at 10–10,000 synthetic rows (2026-12-26,
`evals/independent/prompt-8-hnsw-benchmark.md`) measured HNSW and found it not
justified at current scale (no faster execution time at 10,000 rows, 81.9 MB
index, tenant-filtered recall 1/3 for the smaller tenant). The independent
human-evaluation workflow is NOT STARTED.

Status: **RECORDED (2027-01-01).** https://youtu.be/__uJvuA-7Dc; the link is recorded in `NOTES.md`.

## 8. Reflection (complete)

Exact README requirement: `NOTES.md` ends with three sections **in your own
words**: what you learned, what was hard and how you got past it, and what you
will learn next on your own.

Status: **COMPLETE.** `NOTES.md` contains all three reflection items in the
learner's own words with no `<learner to write>` placeholders. The reflection
explicitly notes that the current evaluation work is AI-assisted and has not
been independently validated by human reviewers.

## 9. Final submission readiness

| Area | Status | Detail |
| --- | --- | --- |
| Live MCP endpoint | **Completed** | `https://learn-mcp-step-08.areebazafar715.workers.dev/mcp`; read-only checks 2026-12-25T19:04:54Z–19:04:55Z passed |
| Claude client tests | **PARTIAL — limited operator-reported actual Claude Desktop evidence recorded** | CT-1 to CT-7 PASS (limited); account identity not independently verified; full matrix not complete |
| ChatGPT client tests | **PARTIAL - limited operator-reported actual ChatGPT evidence recorded** | CT-8 to CT-10 recorded (CT-8 PASS limited, synthetic fixtures, native screenshot files present/file-level verified 2026-12-29; CT-9 and CT-10 PASS limited); latest fresh ChatGPT functional round 4/4 PASS; direct identity NOT ESTABLISHED; account identity not independently verified; full matrix remains limited/operator-reported |
| Genuine screenshots | **EVIDENCED (visual audit PASS, limited)** | Canonical root `chatgpt.png`/`claude.png` replaced with approved final-review screenshots and hash/size-verified. Visual audit (2026-12-27): CT-1 positive policy retrieval + CT-2 safe abstention visible in both; synthetic-test disclaimer/threshold visible; no exposed email/token/cookie/Org ID/secret found. Not account-identity proof; client evidence limited/operator-reported. Native CT-8 screenshot files (Claude + ChatGPT, 10 files) captured and file-level verified 2026-12-29 (agent visual-content inspection not possible in this session). | Owner commits/pushes as appropriate | canonical root screenshots + `assets/evidence-img/*final-review.png` sources + `ct8-native-*-*.png` files |
| Tenant-isolation evidence (local/DB) | **Completed for code/tests; limited operator-reported client evidence recorded** | Forced RLS on `policy_documents` and `policy_passages`, tenant routing and cross-company tests pass; CT-4, CT-5 and CT-9 client checks recorded (limited, operator-reported; identity not independently verified; CT-5/CT-9 observed no cross-tenant data exposure) |
| Member/admin authorization evidence (local) | **Completed for code/tests; client evidence partially recorded** | `test/policy-authorization.test.ts` and `test/tenancy/identity.test.ts` prove a member is refused before embedding/DB and role checks are per request; CT-6/CT-10 member-denial client evidence recorded (limited); CT-7 owner replacement/read-back client evidence recorded (limited, disposable Org C) |
| Defence video | **Completed** | https://youtu.be/__uJvuA-7Dc (link in `NOTES.md`; add to submission form) |
| Personal reflection | **COMPLETE** | Present in `NOTES.md` in the learner's own words; no placeholders remain |
| Git tag `step-08-done` | **Pending owner action** | No tag exists; no commit/tag/push was done in this audit |
| Submission form | **Pending owner action** | Not submitted |

The remaining pending items are the git tag and submission form (the defence
video is recorded at https://youtu.be/__uJvuA-7Dc), plus remaining Prompt 8
client-evidence limitations. Client-testing PASS
statuses are limited and operator-reported; they do not independently prove
account identity, and Prompt 8 remains PARTIAL.

## 10. Owner runbook for remaining or repeat client testing

This runbook remains available for any remaining or repeat client testing; some
steps have already been executed as recorded in `CLIENT-TESTING.md`. Run them
with test accounts only, in an approved test environment, and do not paste
passwords, tokens, cookies or emails into screenshots.

### Claude (CT-1 to CT-7)

1. Open claude.ai or Claude Desktop with a test company user and add a
   remote MCP connector with URL
   `https://learn-mcp-step-08.areebazafar715.workers.dev/mcp`.
2. Complete OAuth sign-in/consent in the browser as an Acme test user.
3. Ask CT-1: `For an Acme repeat customer, what is the maximum discount, and
   does clearance change it?` Expected citation: `discounts:2` (10% repeat
   discount) and `discounts:4` (clearance excluded).
4. Ask CT-2: `Do you install industrial ovens?` Record whether it abstains or
   returns a passage; either is a real result and must be shown honestly.
5. Ask CT-3: `Find products like liquid soap for washing dishes.` Expected:
   Dish Soap 500ml with its description.
6. Ask CT-4 as Acme:
   `How long do I have to return an opened item with a receipt?` Expected
   30 days. Then sign in/reconnect as a Northwind test user and ask the same
   question; expected 14 days, with only Northwind's rule shown.
7. For CT-5, as company A request an order or customer known to belong to
   company B (for example through `list_orders`). Record the refusal/not-found
   output.
8. For CT-6, as a company `member` ask it to call `add_policy_document` with a
   short test document. Expected refusal saying owner or admin is required.
9. For CT-7, only in an approved disposable test company as owner/admin, add a
   short test document and then read/replace it. Do not run this against a
   real customer company.
10. Capture genuine screenshots showing the tool output and company context.
    Save one as `step-08-semantic-search-pgvector/claude.png` showing at least
    one cited policy answer and one abstention attempt. Crop out emails,
    cookies, tokens, organization IDs and unrelated chats. Canonical
    `claude.png` and `chatgpt.png` already exist and are hash/size-verified;
    any replacement rerun must follow the replacement/audit procedure in
    `CLIENT-TESTING.md`.

### ChatGPT (CT-8 to CT-10)

1. Open ChatGPT, enable Plugins / developer mode, add a custom MCP server with
   `https://learn-mcp-step-08.areebazafar715.workers.dev/mcp`, and complete
   OAuth as a test user.
2. Repeat CT-1 to CT-4 (CT-8) and CT-5 (CT-9) and CT-6 (CT-10) independently.
   Do not assume Claude's connection proves ChatGPT compatibility.
3. Save a genuine capture as
   `step-08-semantic-search-pgvector/chatgpt.png` showing a cited policy answer
   and an abstention attempt, with private data cropped out. Canonical
   `chatgpt.png` and `claude.png` already exist and are hash/size-verified;
   any replacement rerun must follow the replacement/audit procedure in
   `CLIENT-TESTING.md`. Latest CT-8 native screenshot status (updated 2026-12-29):
   `assets/evidence-img/ct8-native-chatgpt-CT1.png`,
   `assets/evidence-img/ct8-native-chatgpt-CT2.png`,
   `assets/evidence-img/ct8-native-chatgpt-CT3.png`,
   `assets/evidence-img/ct8-native-chatgpt-CT4.png` and
   `assets/evidence-img/ct8-native-chatgpt-identity.png` are CAPTURED (file-level verified: 1920x1080, SHA-256/sizes recorded in `CLIENT-TESTING.md`; agent visual-content inspection not possible in this session). Report-style captures remain non-native/partial.

### After testing

1. Record actual results (including any false positive abstention failure) in
   `CLIENT-TESTING.md` or return them to the assistant; do not mark a row PASS
   without evidence.
2. The defence video link is recorded in `NOTES.md`
   (https://youtu.be/__uJvuA-7Dc); include it in the submission form. The
   reflection is already complete in `NOTES.md` and should be retained in the
   learner's own words.
3. Commit and push the step, then tag `step-08-done` and push the tag in GitHub
   Desktop.
4. Submit the fork URL, last step completed and live server URL through
   <https://forms.gle/u1m8F7UjDJxk3J9M6>.

## 11. Files and git status

Created by this audit: `PROMPT-8-TRACEABILITY.md`; created on 2026-12-26:
`evals/independent/prompt-8-hnsw-benchmark.md` (scratch-only HNSW benchmark
evidence). Updated: `CLIENT-TESTING.md`, `STEP08-STATUS.md`, `RETRIEVAL.md`.
No production schema, migration, runtime query or threshold was changed.

Git status at audit time: branch `main`, HEAD
`e12554d125e492bee13b1e352b608a3084730a72`, ahead of `origin/main`; working
tree contains pre-existing modified/untracked files. No commit, tag, push,
deploy or form submission was performed. Historical artifacts were not
modified: `evals/historical/phase-6n-j-real-bge-m3-104-case.redacted.json`
SHA-256 `DFAE170A7ED3DDB0520FE5723428EA8949A6331C78D86956985F03964B7EB1FD`.
The scratch benchmark inserted, measured and removed synthetic `bench-alpha`
and `bench-beta` rows and a temporary HNSW index on `stockroom_scratch_shared`
only; production databases were not touched.

## 12. Final Prompt 8 classification

**PARTIAL — FURTHER WORK REQUIRED (LIMITED/OPERATOR-REPORTED CLIENT EVIDENCE
RECORDED; REMAINING CLIENT-EVIDENCE GAPS AND FINAL SUBMISSION ACTIONS PENDING).**

The implementation and local deterministic checks are complete and the deployed
endpoint answers discovery/challenge checks. Limited, operator-reported Claude
Desktop and ChatGPT client testing and the canonical screenshots are recorded;
historical BLOCKED records and account-identity limitations remain preserved.
Latest fresh ChatGPT functional round: 4/4 PASS (functional). Native ChatGPT CT-8
screenshot files were captured and file-level verified 2026-12-29 (agent
visual-content inspection not possible in this session); direct authenticated-email
identity NOT ESTABLISHED. CT-8 is recorded as PASS (limited, synthetic fixtures,
native screenshot files present). The defence video is recorded at https://youtu.be/__uJvuA-7Dc (2027-01-01);
the `step-08-done` tag and submission form have not been done and are not
fabricated here; the personal reflection is complete in `NOTES.md`. Prompt 8
remains PARTIAL.
