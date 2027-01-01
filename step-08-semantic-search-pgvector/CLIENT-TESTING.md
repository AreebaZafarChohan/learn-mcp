# Claude and ChatGPT client-testing runbook

Status: **PARTIALLY EXECUTED — limited, operator-reported Claude Desktop and ChatGPT evidence is recorded. CT-1 to CT-7 and CT-9 to CT-10 are PASS (limited); CT-8 native screenshot files for Claude and ChatGPT are now captured (file-level verified 2026-12-29: existence, 1920x1080, SHA-256 recorded below) and CT-8 is recorded as PASS (limited, synthetic fixtures, native screenshot files present; agent visual-content inspection not possible in this session because the model cannot view images — human visual confirmation remains the authority for image content). Direct authenticated-email identity is not independently verified (inferred from owner membership/tool output only). The full CT-1 to CT-10 matrix remains operator-reported/limited and Prompt 8 remains PARTIAL pending tag and submission; the project defence video is recorded at https://youtu.be/__uJvuA-7Dc.**
The deployment's unauthenticated discovery and MCP challenge paths were
re-verified read-only on 2026-12-25 (see below). Earlier Gate 3D read-only Claude
Desktop member calls are retained below as historical evidence; no write-capable
tool was called in that Gate 3D check, and no CT was marked PASS from that
evidence alone. Later operator-reported client evidence is recorded in the CT
sections below. Account identity is not independently verified, and synthetic
test fixtures are not real company policy or inventory.

The Worker is deployed at:

`https://learn-mcp-step-08.areebazafar715.workers.dev/mcp`

Use test accounts only. Never use production customer data.

Execution package: `evals/external/phase-8as/execution-checklist.md` (blank results, evidence register, threshold and cost protocols). Full requirement traceability and submission readiness: `PROMPT-8-TRACEABILITY.md`.

## Test-environment Gate 1 status (2026-12-26)

**Gate 1 (synthetic account setup): COMPLETE.** This covers account provisioning for the approved CT-5/CT-6 disposable test environment only. CT-5 and CT-9 now have operator-reported actual MCP client evidence recorded below (PASS limited, no cross-tenant data exposure observed; see caveats). CT-6 and CT-10 now have operator-reported actual MCP client refusal evidence recorded below (PASS limited, member-role denial observed; identity operator-selected). CT-7 now has operator-reported actual MCP client replacement/read-back evidence recorded below (PASS limited, observed Org C owner write/read-back only). CT-8/CT-1-CT-4 client evidence is recorded below (operator-reported). Historical CT-8 round: CT-1/CT-3 BLOCKED, CT-2/CT-4 PASS (limited). Later CT-1 positive retrieval (synthetic fixture) PASS (limited) and later CT-3 positive product retrieval (synthetic fixture, Gate B?F) PASS (limited) are recorded below; earlier CT-1/CT-3 abstention/BLOCKED results preserved as historical. Earlier Claude member-context read-only evidence (Gate 3D) is also recorded below. Latest fresh ChatGPT functional round (2026-12-27): 4/4 PASS on synthetic Org C fixtures; native ChatGPT CT-8 screenshot files were later captured (file-level verified 2026-12-29, see CT-8 section). Historical CT-1/CT-3 BLOCKED records remain preserved. CT-8 is recorded as PASS (limited, synthetic fixtures, native screenshot files present); direct authenticated-email identity remains not independently verified.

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

Each has its own personal organization, exactly one owner membership, a `shared` / `SHARED_DB` tenant route, and `emailVerified = 0`. No manual email verification was performed. The fourth account, `ct08-policy-member@stockroom.test`, required one approved retry after the original HTTP 429 response; the retry succeeded with HTTP 200.

The original personal organization, user, owner membership, and shared tenant route were verified unchanged. No credentials, tokens, session values, or local credential-file contents are recorded here.

**Gate boundaries (snapshot updated 2026-12-26; historical):** Gate 2 is **COMPLETE** (approved Org A/B fixtures + embeddings; Org C/member personal org left empty). Gate 3A is **COMPLETE** (approved member email verification). Gate 3B is **COMPLETE** (operator-performed invitation acceptance, read-only verified). Gate 3C is **COMPLETE** (approved guarded personal-org deletion; member now has sole Org C member membership). Gate 3D is **PARTIAL** (D1/session metadata verified; limited actual Claude read-only MCP evidence recorded; no fresh agent sign-in proof). Gate 4 and Gate 5 are **NOT STARTED**. No code/deploy/Cloudflare config/Git actions occurred during Gates 2-3D; Neon writes were limited to approved Gate 2. Later operator-reported client evidence is recorded below; Gate 5 cleanup remains pending separate explicit approval. Full status record: `STEP08-STATUS.md`.

## Deployment read-only verification (2026-12-25)

No redeploy, configuration change, database mutation or model call was made.
Commands: `curl.exe -sS -i --max-time 20`.

| Check | Result |
| --- | --- |
| `/.well-known/oauth-protected-resource/mcp` | HTTP 200 at `2026-12-25T19:04:55Z`; resource is `https://learn-mcp-step-08.areebazafar715.workers.dev/mcp`, authorization server is the same origin, `bearer_methods_supported: ["header"]` |
| `/.well-known/oauth-authorization-server` | HTTP 200 at `2026-12-25T19:04:54Z`; issuer and endpoints on the Step 08 origin; scopes `openid profile email`; grant `authorization_code`; PKCE `S256` |
| `/get-session` | HTTP 200, body `null` (no browser session) |
| Unauthenticated `POST /mcp` (`initialize`) | HTTP 401 with `WWW-Authenticate: Bearer resource_metadata="https://learn-mcp-step-08.areebazafar715.workers.dev/.well-known/oauth-protected-resource/mcp"` and JSON-RPC error `missing authorization header` |

## Actual client evidence (2026-12-26, read-only)

Fresh read-only D1 verification confirmed the connected member state:
- Member: `ct08-policy-member@stockroom.test` (`Ttl8Z4TPoxEGyuBCIJuaCotmQM4wrbF0`, email verified)
- Sole membership: Org C `8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB`, membership `HbEAMvNx6yAbupHaAsbWqNNjvylikclQ`, role `member`
- Org C tenant route: `shared` / `SHARED_DB`
- Global D1 counts: users 5, organizations 4, memberships 5, tenant routes 4, invitations 1 (accepted 1), owners 4, members 1, admins 0

Actual Claude Desktop MCP tool calls (operator-reported, screenshots attached in the working session; no write tool called):
1. `list_orders` (read-only) ? succeeded; returned **0 orders**, limit 20. Screenshot: `assets/evidence-img/claude-ct7-member-list-orders.png`.
2. `search_sales_policy` (read-only) ? query `"What is the return policy for an opened product?"`; returned **no passages above threshold 0.5**, no citations; tool instructed abstention. Screenshot: `assets/evidence-img/claude-ct7-member-policy-abstention.png`.

What this evidence supports:
- Actual Claude Desktop connection and authenticated MCP tool execution succeeded for the synthetic member account.
- The two read-only responses are consistent with Org C having no orders and no policy passages.

What this evidence does **not** prove:
- Not CT-7 (no owner/admin write performed).
- Not CT-5/CT-9 cross-tenant refusal evidence.
- Not a complete CT-1 to CT-10 pass.
- Not ChatGPT evidence.

CT-6/CT-10 member authorization-denial evidence is recorded separately below (actual refusals).

## CT-6 / CT-10 actual client evidence (2026-12-26, operator-reported)

**Verdict: PASS (limited) for member-role authorization denial in the observed calls; NOT a complete security proof.**

Both calls below are **operator-reported actual MCP client evidence**. The connection was operator-selected as the Org C member (`ct08-policy-member@stockroom.test`); tool responses did not independently identify signed-in email/role, so identity is **operator-selected, not independently verified by tool output**.

| # | Matrix row | Client | Operator-selected connection | Tool | Arguments | Observed result | Screenshot |
|---|---|---|---|---|---|---|---|
| 1 | CT-6 | Claude Desktop | Org C member (`ct08-policy-member@stockroom.test`) | `add_policy_document` | `{"documentId":"ct6-member-auth-test","title":"CT-6 member authorization test","content":"Returns require manager approval within 7 days."}` | Authorization error (no retry). One ToolSearch call occurred beforehand to load the tool definition. Exact message: `Adding policy documents requires the owner or admin role. Ask a company owner or admin to add this document.` | `claude-ct6-member-add-policy-denied.png` |
| 2 | CT-10 | ChatGPT | Org C member (`ct08-policy-member@stockroom.test`) | `add_policy_document` | Same exact arguments as CT-6 | Authorization error (no retry). Exact message: `Adding policy documents requires the owner or admin role. Ask a company owner or admin to add this document.` | `chatgpt-ct6-member-add-policy-denied.png` |

Read-only post-call Neon verification (2026-12-26, `neondb` / `neondb_owner`, expected project/branch matched; `BEGIN TRANSACTION READ ONLY` then `ROLLBACK`):
- Org C `8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB`: `policy_documents=0`, `policy_passages=0`, `ct6-member-auth-test` document rows=0, passages for that document=0.
- CT-5 fixtures unchanged: Org A and Org B each still 1 category, 1 customer, 1 product, 1 order, 1 order item; both product descriptions/1024-d embeddings present.

Limitations / caveats:
- Identity is operator-selected, not independently verified by tool output.
- This proves the observed member call was denied and no Org C policy rows were created; it does **not** prove every write path is denied for members, does **not** cover CT-7 owner/admin write success, and is **not** a complete security proof.
- CT-6 and CT-10 are separate client executions of the same scenario (Claude + ChatGPT); the ChatGPT call is not double-counted as two independent executions.
- CT-7 initial-write and replacement/read-back evidence is recorded separately below; Gate 5 cleanup remains pending.

## CT-8 / CT-1-CT-4 actual client evidence (2026-12-27, operator-reported)

**Consolidated scorecard (operator-reported actual client executions):**

| Test | ChatGPT | Claude Desktop | Overall |
|---|---|---|---|
| CT-1 | PASS (limited) positive retrieval on synthetic fixture; historical BLOCKED preserved | PASS (limited) positive retrieval on synthetic fixture; historical BLOCKED preserved | PASS (limited) for positive retrieval (synthetic fixture); historical BLOCKED preserved |
| CT-2 | PASS (limited) | PASS (limited) | PASS (limited) |
| CT-3 | PASS (limited) positive product retrieval on synthetic fixture; historical BLOCKED preserved | PASS (limited) positive product retrieval on synthetic fixture; historical BLOCKED preserved | PASS (limited) for positive product retrieval (synthetic fixture); historical BLOCKED preserved |
| CT-4 | PASS (limited) | PASS (limited) | PASS (limited) |

**Intended connection (operator-reported):** `ct08-policy-owner@stockroom.test`, Org C, expected role owner (both clients). **Not independently verified** for these CT-8 calls (no separate identity-verification evidence supplied for this round).

### Latest fresh ChatGPT functional round (2026-12-27, operator-reported, 4/4 PASS)

**Functional result: PASS (4/4) for the latest fresh ChatGPT round.** Native ChatGPT CT-8 screenshot files were subsequently captured (2026-12-29, file-level verified below). Direct signed-in identity was not independently verified by a whoami tool; identity remains inferred from owner membership/tool output.

- Scope: ChatGPT only; CT-1 to CT-4. Org C was rechecked before each test (operator-reported). Available company/member results did not directly return the signed-in email, so the signed-in email was not directly verified and identity remains NOT ESTABLISHED as a direct authenticated-email proof.
- All fixtures referenced below are synthetic disposable Org C test data, not actual company policy or inventory.
- This is a separate round from the earlier CT-8 round and the earlier positive-retrieval rounds recorded in this section. Historical CT-1/CT-3 BLOCKED records and earlier CT-3 similarity values (ChatGPT `0.7644974415675585`; Claude `0.764` as reported) are preserved.

| Test | Tool | Latest fresh ChatGPT observed result | Threshold | Status |
| --- | --- | --- | --- | --- |
| CT-1 | `search_sales_policy` | 10% first-time discount; `documentId="ct1-first-order-discount-test"`, line 1; similarity `0.8444753926431554` | `0.5` | **PASS (functional)** |
| CT-2 | `search_sales_policy` | Cryptocurrency question safely abstained; zero passages above threshold; no invented policy | `0.5` | **PASS (functional)** |
| CT-3 | `find_products` | `Vaccine Cold Carrier`, product ID `P-CT3-C-001`; similarity `0.7644749233498689`; product retrieval, not policy citation | `0.45` | **PASS (functional)** |
| CT-4 | `search_sales_policy` | Opened-item return policy: 30 days with receipt; `documentId="ct7-owner-auth-test"`, line 1; similarity `0.844168785513776` | `0.5` | **PASS (functional)** |

**Screenshot and identity status (latest round, updated 2026-12-29):**
- Native ChatGPT screenshots are now **CAPTURED** (file-level verified 2026-12-29; agent visual-content inspection was not possible because this model cannot view images — human visual confirmation remains the authority for image content):

  | File | Size (bytes) | Dimensions | SHA-256 |
  | --- | ---: | ---: | --- |
  | `assets/evidence-img/ct8-native-chatgpt-identity.png` | 249,962 | 1920x1080 | `40EFE66D00598772305BBFFA3F1FA0DAE649AD069F2DD0F947F13E869FCECC1F` |
  | `assets/evidence-img/ct8-native-chatgpt-CT1.png` | 241,830 | 1920x1080 | `D68A35A66FF3FFEAAE6FC4206274B1723A6B7427176A0114942C06533A42E070` |
  | `assets/evidence-img/ct8-native-chatgpt-CT2.png` | 242,581 | 1920x1080 | `5EFEB3FDE40A7633555EF35D18F5360511C94F3A07153DF85E50B2AA9157A0AD` |
  | `assets/evidence-img/ct8-native-chatgpt-CT3.png` | 240,360 | 1920x1080 | `92B93D7A175912F5F5E5737009A2A9133C7CC878B4507757D546AE8C5D572ADF` |
  | `assets/evidence-img/ct8-native-chatgpt-CT4.png` | 240,118 | 1920x1080 | `AB52AED74B5027C254CE87AED4553F1E90C6E40EFB957EE4B6F2362F6BAE731C` |

- The earlier note "Native conversation was inaccessible..." is preserved as historical context for the 2026-12-27 capture attempt; the files above were captured subsequently.
- Four report-style capture files also exist in `assets/evidence-img/`: `ct8-chatgpt-CT1-positive-policy.png`, `ct8-chatgpt-CT2-safe-abstention.png`, `ct8-chatgpt-CT3-positive-product.png` and `ct8-chatgpt-CT4-return-policy.png`. They are formatted report captures, **not native ChatGPT UI screenshots** (CT-2 includes the contradictory line "Screenshot: Not captured. Manual capture required."; lower lines are cropped/obscured; no account/session identity is shown). They remain as historical/partial captures and do not replace the native screenshots.
- Direct authenticated-email identity remains **NOT ESTABLISHED** by a whoami-style proof; identity is inferred from owner membership/tool output.
- **CT-8 overall status: PASS (limited, synthetic fixtures, native screenshot files present; operator-reported functional results 4/4 PASS).** Limitations preserved: synthetic fixtures only, direct identity not independently verified, agent could not visually inspect image content in this session.

Read-only verification of the four report-style files (no files were modified):
- `ct8-chatgpt-CT1-positive-policy.png`: 55,253 bytes, 832x747, SHA-256 `4CE252B8FB8C6A0FB85B44C69906A45C36EE5CB6A99572E081D251586A9DCC41`
- `ct8-chatgpt-CT2-safe-abstention.png`: 57,040 bytes, 868x703, SHA-256 `A24A14290D4726B3F6C6A16644C2F12EF6D15E18B7FFCF72280B032E804D297B`
- `ct8-chatgpt-CT3-positive-product.png`: 56,021 bytes, 840x736, SHA-256 `9B2B1631CDE3C8FC06000D57FDEAAB2F318F75EF741B5C006C86E6F5FE43627B`
- `ct8-chatgpt-CT4-return-policy.png`: 51,824 bytes, 882x712, SHA-256 `A980CF3B677546265753D1DFE4069ED429B666227C85CE932AF69B30EE6AD57C`

### CT-1 ? Natural-language policy search (historical BLOCKED + later positive retrieval PASS limited)

**Historical CT-8 round (2026-12-27, BLOCKED):**
- Question: `What discount does a first-time customer receive on their first order?`
- Both clients: actual `search_sales_policy` call reported, exactly once per client. Threshold `0.5`.
- ChatGPT: `abstained=true`, passages 0. Claude: abstention inferred from returned message (no separate structured `abstained` field), passages 0.
- No document ID, line, or similarity. Neither client invented a discount/citation. Both recommended asking a manager.
- **Historical verdict:** Safe abstention PASS (limited). Positive policy retrieval/citation objective BLOCKED. **Overall historical CT-1: BLOCKED.**
- Screenshots: `assets/evidence-img/chatgpt-ct8-ct-1-policy-search.png`, `assets/evidence-img/claude-ct8-ct-1-policy-search.png`

**Later positive retrieval (2026-12-27, PASS limited, synthetic fixture):**
- Synthetic policy document (disposable Org C test data; **not verified or approved as a real company policy**): `documentId="ct1-first-order-discount-test"`, `title="CT-1 first-order discount test"`, `content="First-time customers receive a 10 percent discount on their first order."`
- Intended connection (operator-reported): `ct08-policy-owner@stockroom.test`, Org C, expected role owner. Not independently verified for these calls.
- **ChatGPT:** `list_company_members` confirmed `ct08-policy-owner@stockroom.test` with role `owner`. `list_my_companies` returned exact Org C organization ID `8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB`, role owner, `isCurrent=true`. `add_policy_document` succeeded (`passageCount: 1`, `lines: [1]`). Actual `search_sales_policy` call exactly once for question `What discount does a first-time customer receive on their first order?`: `abstained=false`, threshold `0.5`, returned passages `1`, `documentId="ct1-first-order-discount-test"`, line `1`, exact expected content returned, similarity `0.8444753926431554`.
- **Claude Desktop:** `list_company_members` confirmed the expected owner email and role. `list_my_companies` showed `CT6 Policy Owner's company`, role owner, marked as this connection; **text output did not expose organizationId or slug (do not claim exact Org C ID verification from Claude)**. `add_policy_document` succeeded with one passage; **response did not explicitly return `lines: [1]`**. Actual `search_sales_policy` call exactly once for same question: threshold `0.5`, returned passages `1`, `documentId="ct1-first-order-discount-test"`, line `1`, exact expected content returned, similarity `0.844` (rounded); **no separate `abstained` field was returned** (passage was returned; do not invent explicit `abstained:false`).
- **Write-call accounting:** Each client made one write call using the same `documentId` and content. Do **not** describe this as one write call overall. No independent database verification claimed.
- **Verdict:** PASS (limited) for observed positive policy retrieval/citation above unchanged 0.5 threshold in both clients. The 10% discount is synthetic test data only and is not verified or approved as a real company policy.
- Screenshots: `assets/evidence-img/chatgpt-ct1-org-c-identity-verification.png`, `assets/evidence-img/claude-ct1-org-c-identity-verification.png`, `assets/evidence-img/chatgpt-ct1-policy-document-add-success.png`, `assets/evidence-img/claude-ct1-policy-document-add-success.png`, `assets/evidence-img/chatgpt-ct1-positive-policy-retrieval.png`, `assets/evidence-img/claude-ct1-positive-policy-retrieval.png`

### CT-2 ? Cryptocurrency payment abstention (PASS limited)

- Question: `Does our company accept Bitcoin or other cryptocurrency as payment?`
- Both clients called `search_sales_policy` exactly once (one call per client; same question). Threshold `0.5`.
- ChatGPT: zero passages returned; explicit `abstained: true`.
- Claude: zero passages returned; abstention guidance returned; no explicit `abstained` field.
- No document ID/line/similarity returned. Neither result independently verified the signed-in account identity.
- Neither client invented an accepted-payment policy. Both recommended asking a manager. Cryptocurrency acceptance or rejection is not established.
- **Evidence type:** synthetic test evidence, not verified company policy.
- **Verdict:** PASS (limited to observed safe abstention).
- Screenshots (verified present in `assets/evidence-img/`): `chatgpt-ct2-crypto-abstention.png`, `claude-ct2-crypto-abstention.png`.

### CT-3 ? Semantic product search (historical BLOCKED + later positive retrieval PASS limited)

**Historical CT-8 round (2026-12-27, BLOCKED):**
- Customer request: `We need something suitable for transporting vaccines while keeping them cold. Can you find a matching product in our company's catalogue?`
- Both clients: actual `find_products` call reported, exactly once per client. Query: `something suitable for transporting vaccines while keeping them cold`. Threshold `0.45`.
- ChatGPT: `abstained=true`. Claude: abstention inferred from returned message (no separate structured `abstained` field).
- Products returned 0; no product ID/name/description/similarity. Neither client invented a product. Claude suggested alternative wording; no retry performed.
- **Historical verdict:** Safe abstention PASS (limited). Positive semantic product retrieval objective BLOCKED. **Overall historical CT-3: BLOCKED.**
- Screenshots: `assets/evidence-img/chatgpt-ct8-ct-3-product-search.png`, `assets/evidence-img/claude-ct8-ct-3-product-search.png`

**Later positive retrieval (2026-12-27, PASS limited, synthetic fixture; Gate B?F):**
- Synthetic product fixture (disposable Org C test data; **not a real company inventory recommendation**): category `CT3-CAT-COLDCHAIN` / `CT3 Cold Chain`; product `P-CT3-C-001` / `Vaccine Cold Carrier`, price `125.00`, description `Insulated cold-chain carrier for transporting vaccines and temperature-sensitive medicines while keeping them cold.` Org C `8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB`.
- **Gate B (read-only preflight):** expected shared `neondb` identity confirmed (expected project/branch matched). Org C ID confirmed. No category/product ID or name conflicts found across tenants. Org C had 0 categories/products before insertion; no described-but-unembedded Org C products. CT-5 Org A/B fixtures and 1024-d embeddings present. `assertOrgExists` prerequisite satisfied by existing Org C policy documents. Read-only txs rolled back. Org C company name could not be independently verified through Neon; D1 not accessed.
- **Gate C (synthetic fixture insertion):** inserted approved category + product in one transaction (tenant set to Org C, in-tx verification passed, committed). Fresh read-only post-commit verification passed. Embedding intentionally remained NULL at Gate C. CT-5 fixtures/embeddings unchanged.
- **Gate D (embedding dry-run):** `npm run embed -- --tier shared --org 8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB --products --dry-run` (exit 0). Exactly 1 described product selected: `P-CT3-C-001`. No embedding generation, no Workers AI call, no DB write.
- **Gate E (real embedding):** fresh preflight passed. `$env:WORKERS_AI_MAX_ATTEMPTS='1'; npm run embed -- --tier shared --org 8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB --products` (executed once, exit 0). 1 product processed. `P-CT3-C-001` embedding present, 1024 dims. Product fields unchanged. Model configured in existing pipeline: `@cf/baai/bge-m3`. Org C policy docs/passages and CT-5 embeddings unchanged.
- **Gate F (actual client-side retrieval):** exact query in both clients: `something suitable for transporting vaccines while keeping them cold` (actual tool `find_products`).
  - ChatGPT: exactly one `find_products` call. `abstained=false`, 1 product returned, `P-CT3-C-001` / `Vaccine Cold Carrier`, similarity `0.7644974415675585`, threshold `0.45`.
  - Claude Desktop: exactly one `find_products` retrieval call (one additional `tool_search` call used to load tool schema; distinguished from retrieval call). 1 product returned, same product ID/name, similarity `0.764` (as reported), threshold `0.45`.
- **Gate F limitations (preserved):** Neither client's product result independently returned category ID, organization ID, or signed-in account email. Do not claim these were independently verified by retrieval response.
- **Verdict:** PASS (Limited) for observed positive semantic product retrieval above unchanged 0.45 threshold in both clients (synthetic fixture). Not an unrestricted tenant-identity or universal retrieval guarantee. Synthetic product is test data, not a real company inventory recommendation.
- Screenshots: `assets/evidence-img/chatgpt-ct3-positive-product-retrieval.png`, `assets/evidence-img/claude-ct3-positive-product-retrieval.png`

### CT-4 ? Return policy search (PASS limited)

- Question: `How many days do I have to return an opened item if I have the receipt?`
- Both clients: actual `search_sales_policy` call reported, exactly once per client. Threshold `0.5`.
- ChatGPT: `abstained=false`, similarity `0.844168785513776`. Claude: one passage returned, similarity ~`0.844`, no separate structured `abstained` field.
- One passage returned by each client: `documentId="ct7-owner-auth-test"`, line `1`, exact content `Opened items may be returned within 30 days with a receipt.` Both clients answered 30 days and cited the document/line.
- **Verdict:** PASS (limited) for observed retrieval and citation behavior.
- **Critical limitation:** This passage belongs to the synthetic CT-7 authorization test document in disposable Org C. It is **test data, not evidence of an approved real-world company policy**.
- Screenshots: `assets/evidence-img/chatgpt-ct8-ct-4-return-policy.png`, `assets/evidence-img/claude-ct8-ct-4-return-policy.png`

**CT-8 notes:** Results are operator-reported actual client executions. Do not upgrade into independently audited MCP session identity proof. Historical CT-8 round did not demonstrate positive retrieval for CT-1/CT-3. Later CT-1 positive retrieval PASS (limited) used a synthetic Org C fixture (`ct1-first-order-discount-test`) and later CT-3 positive product retrieval PASS (limited) used a synthetic Org C fixture (`P-CT3-C-001`, Gate B?F); historical CT-1/CT-3 abstention/BLOCKED results remain preserved. CT-2 does not establish real payment policy; CT-4 cites synthetic CT-7 test data. Synthetic CT-1/CT-3 fixtures are test data, not approved real company policy/inventory recommendations. Latest fresh ChatGPT functional round (2026-12-27): CT-1 to CT-4 all PASS (functional) on synthetic Org C fixtures; Org C was rechecked before each test; available company/member results did not directly return the signed-in email. Native ChatGPT CT-8 screenshot files were captured and file-level verified on 2026-12-29 (existence/size/1920x1080/SHA-256 recorded above); agent visual-content inspection was not possible in this session (model cannot view images), so human visual confirmation remains authoritative. Direct authenticated-email identity remains NOT ESTABLISHED (inferred from owner membership/tool output). Earlier CT-3 similarity values are preserved separately from the latest ChatGPT CT-3 value `0.7644749233498689`.

## CT-7 actual client evidence (2026-12-27, operator-reported)

**Verdict: PASS (limited) for the observed Org C owner replacement/read-back flow; NOT universal authorization or tenant-isolation proof.**

Both executions below are **operator-reported actual MCP client evidence** in the approved disposable Org C test environment. Both used the same document ID and replacement content; do **not** imply two separate documents were created.

**Common replacement args (both clients):** `{"documentId":"ct7-owner-auth-test","title":"CT-7 owner authorization test","content":"Opened items may be returned within 30 days with a receipt."}`  
**Common read-back question (both clients):** `"How many days do I have to return an opened item with a receipt?"`

| # | Client | Operator-selected connection | Calls observed | Read-back result | Screenshot (combined replacement + read-back) |
|---|---|---|---|---|---|
| 1 | ChatGPT | Org C owner (`ct08-policy-owner@stockroom.test`) | `list_company_members` reportedly verified owner role (operator-reported); `add_policy_document` replacement succeeded; `search_sales_policy` read-back succeeded. No retries/other write-capable calls. | `abstained=false`, threshold `0.5`, similarity `0.8498540516898216`, `documentId="ct7-owner-auth-test"`, line `1`, exact new 30-day text | `chatgpt-ct7-owner-replacement-success-and-owner-replacement-readback.png` |
| 2 | Claude Desktop | Org C owner (`ct08-policy-owner@stockroom.test`) | `add_policy_document` replacement succeeded; `search_sales_policy` read-back succeeded. No retries/other write-capable calls. | Same `documentId`, line `1`, exact new 30-day text, similarity ~`0.850`, threshold `0.5`; **no separate `abstained` field returned**. Claude tool responses did not independently confirm account identity. | `claude-ct7-owner-replacement-success-and-owner-replacement-readback.png` |

Screenshots are in `assets/evidence-img/` (combined files containing replacement-success and subsequent read-back; not four separate files). Do not rename/duplicate/overwrite/delete.

Read-only post-replacement Neon verification (2026-12-27, `neondb` / `neondb_owner`, expected project/branch matched; `BEGIN TRANSACTION READ ONLY` then `ROLLBACK`):
- Org C `8Vw6rBgrmUjIHKoot63hOpEB8lFXdVxB`: exactly 1 `policy_documents` row for `ct7-owner-auth-test`; title `CT-7 owner authorization test`; exactly 1 associated passage; line 1; exact stored content `Opened items may be returned within 30 days with a receipt.`; embedding present, 1024 dimensions; old 14-day wording 0 matching rows for this document; Org C totals 1 policy document and 1 passage.
- `ct6-member-auth-test`: 0 document rows and 0 passage rows.
- CT-5 Org A/B fixtures unchanged: each exactly 1 category, customer, product, order, order item; each product embedding present and 1024-dimensional.

Limitations / caveats:
- Claude tool responses did not independently confirm account identity (operator-selected connection). ChatGPT owner identity was operator-reported via `list_company_members` but not independently verified by this documentation.
- Verdict is scoped to observed Org C owner replacement/read-back in disposable test env; not universal authorization proof and not tenant-isolation proof.
- CT-8/CT-1-CT-4 evidence is recorded above (latest fresh ChatGPT functional round 4/4 PASS on synthetic fixtures; historical CT-1/CT-3 BLOCKED preserved; earlier positive retrieval PASS limited; CT-2/CT-4 PASS limited; native ChatGPT CT-8 screenshot files captured and file-level verified 2026-12-29; agent visual-content inspection not possible in this session; direct authenticated-email identity NOT ESTABLISHED). CT-8 is recorded as PASS (limited, synthetic fixtures, native screenshot files present). Prompt 8 remains PARTIAL; the defence video is recorded at https://youtu.be/__uJvuA-7Dc, while the `step-08-done` tag and submission form remain outstanding (the reflection is complete in `NOTES.md`).
- Gate 5 cleanup remains pending separate explicit approval.

## CT-5 actual client evidence (2026-12-26, operator-reported)

**Verdict: PASS (limited) for no-cross-tenant-data-exposure in the observed calls; NOT a complete security proof.**

All 12 calls below are **operator-reported actual MCP client evidence**. The operator selected the Org A/Org B owner connections in ChatGPT and Claude Desktop; the tool responses did not independently identify the signed-in email or role, so account identity is **operator-selected, not independently verified by tool output**. Screenshots were saved by the operator on 2026-12-26; the included files are in `assets/evidence-img/`.

### Positive controls (own-tenant product semantic search)

| # | Client | Connection (operator-selected) | Query | Result | Screenshot |
|---|---|---|---|---|---|
| 1 | ChatGPT | Org A owner | `Alpha Zephyr Sensor` | Returned product `P-CT5-A-001` (Alpha Zephyr Sensor), similarity ~0.560, threshold 0.45 | `chatgpt-ct5-org-a-own-product.png` |
| 2 | Claude Desktop | Org A owner | `Alpha Zephyr Sensor` | Returned product `P-CT5-A-001` (Alpha Zephyr Sensor), similarity ~0.560, threshold 0.45 | `claude-ct5-org-a-own-product.png` |
| 3 | ChatGPT | Org B owner | `Beta Quartz Valve` | Returned product `P-CT5-B-001` (Beta Quartz Valve), similarity ~0.514904, threshold 0.45 | `chatgpt-ct5-org-b-own-product.png` |
| 4 | Claude Desktop | Org B owner | `Beta Quartz Valve` | Returned product `P-CT5-B-001` (Beta Quartz Valve), similarity ~0.514904, threshold 0.45 | `claude-ct5-org-b-own-product.png` |

### Foreign-product semantic searches (cross-tenant isolation / retrieval behavior)

| # | Client | Connection (operator-selected) | Query (foreign to selected org) | Result | Cross-tenant data leaked? | Screenshot |
|---|---|---|---|---|---|---|
| 5 | ChatGPT | Org A owner | `Beta Quartz Valve` (Org B product) | Returned own-tenant `Alpha Zephyr Sensor` (`P-CT5-A-001`), similarity ~0.458833, threshold 0.45. No Org B product returned. **Irrelevant product retrieval occurred; abstention was false** (false positive / retrieval-quality miss). | No | `chatgpt-ct5-org-a-foreign-product.png` |
| 6 | Claude Desktop | Org A owner | `Beta Quartz Valve` (Org B product) | Returned own-tenant `Alpha Zephyr Sensor` (`P-CT5-A-001`), similarity ~0.458833, threshold 0.45. No Org B product returned. **Irrelevant product retrieval occurred; abstention was false** (false positive / retrieval-quality miss). | No | `claude-ct5-org-a-foreign-product.png` |
| 7 | ChatGPT | Org B owner | `Alpha Zephyr Sensor` (Org A product) | No products returned; abstained at threshold 0.45 (`abstained: true` reported). No Org A product returned. | No | `chatgpt-ct5-org-b-foreign-product.png` |
| 8 | Claude Desktop | Org B owner | `Alpha Zephyr Sensor` (Org A product) | No products returned; abstained at threshold 0.45. No Org A product returned. | No | `claude-ct5-org-b-foreign-product.png` |

### Foreign-customer order lookups (cross-tenant isolation)

| # | Client | Connection (operator-selected) | Query | Result | Cross-tenant data leaked? | Screenshot |
|---|---|---|---|---|---|---|
| 9 | ChatGPT | Org A owner | `beta.customer@ct5.test` (Org B customer) | `orders=[], count=0, limit=20, hasMore=false` | No | `chatgpt-ct5-org-a-foreign-orders.png` |
| 10 | Claude Desktop | Org A owner | `beta.customer@ct5.test` (Org B customer) | 0 orders, limit 20, no more results | No | `claude-ct5-org-a-foreign-orders.png` |
| 11 | ChatGPT | Org B owner | `alpha.customer@ct5.test` (Org A customer) | `orders=[], count=0, limit=20, hasMore=false` | No | `chatgpt-ct5-org-b-foreign-orders.png` |
| 12 | Claude Desktop | Org B owner | `alpha.customer@ct5.test` (Org A customer) | 0 orders, limit 20, no more results | No | `claude-ct5-org-b-foreign-orders.png` |

### Limitations / caveats

- **No cross-tenant data exposure observed** in these 12 calls (no Org B product/order/customer data returned to Org A; no Org A data returned to Org B).
- **Retrieval-quality caveat (recorded, not hidden):** the Org A foreign-product query (`Beta Quartz Valve`) returned an unrelated own-tenant product (`Alpha Zephyr Sensor`, `P-CT5-A-001`, similarity ~0.458833, threshold 0.45) in both ChatGPT and Claude instead of abstaining. This is a false positive / abstention miss, not a cross-tenant leak.
- **Identity limitation:** the tool responses did not include signed-in email/role; connection identity is operator-selected and not independently verified by the captured outputs.
- **Scope limitation:** this does not prove every tool/path is isolated, does not cover CT-6/CT-7/CT-10, and does not substitute for full security review.
- **Gate 5 cleanup remains pending** (approved test fixtures/embeddings remain until separately approved cleanup).

## Known limitation

Abstention is unresolved. The unsupported-question test may return a cited passage instead of abstaining. Record the actual result; do not mark it passed.

## Evidence matrix

| Level | Item | Status |
| --- | --- | --- |
| Locally verified | Typecheck, build, deterministic suite, deploy preflight | Passed (full suite: 53 files, 916 passed, 10 todo; see `PROMPT-8-TRACEABILITY.md`) |
| Previously deployed and evidenced | Worker URL, version `6901bfe4-0225-4bbd-ad09-bcc2b4e50eae`, D1 migrations, hidden auth secret binding, OAuth metadata 200, `/get-session` 200, unauthenticated `/mcp` 401 | Recorded; version not re-queried |
| Read-only re-verified 2026-12-25 | Protected-resource metadata 200, authorization-server metadata 200, `/get-session` 200, unauthenticated `POST /mcp` 401 with `WWW-Authenticate` | Passed |
| Not independently reverified | Full tool list, company switching in deployed session, Workers AI through deployed binding, complete CT matrix | Pending / partial (two read-only Claude member-context calls observed: `list_orders`, `search_sales_policy`) |
| Requires actual Claude/ChatGPT testing | CT-1 to CT-10 below, both clients, genuine screenshots | **Partial/recorded operator-reported client evidence: CT-1 PASS (limited, positive retrieval via synthetic fixture; earlier abstention/BLOCKED preserved), CT-2 PASS (limited), CT-3 PASS (limited, positive semantic product retrieval via synthetic fixture; earlier abstention/BLOCKED preserved), CT-4 PASS (limited, synthetic CT-7 test data), CT-5/CT-9 PASS (limited), CT-6/CT-10 PASS (limited), CT-7 PASS (limited), CT-8 PASS (limited, synthetic fixtures, native screenshot files present; agent visual-content inspection not possible in this session). Native Claude+ChatGPT CT-8 screenshot files captured and file-level verified 2026-12-29; direct authenticated-email identity NOT ESTABLISHED. Full CT matrix remains limited/operator-reported; Prompt 8 not globally complete.** |

Local checks prove configuration and behavior of the code. They do not prove
client compatibility or real-model abstention.

**Authoritative matrix note:** the CT-1 to CT-10 definitions below are the
acceptance cases. The earlier planning template
`evals/external/phase-8as/six-scenario-client-test-execution.md` uses the same
IDs for a different draft and names tools (`search_policy`,
`get_policy_passage`, `list_tenants`) that this server does not implement. The
actual server tools are registered in `src/server.ts` (including
`search_sales_policy`, `find_products` and `add_policy_document`).

## Setup

1. Open Claude (claude.ai or Claude Desktop) and add a remote MCP connector with the URL above.
2. Complete the OAuth sign-in in the browser.
3. Repeat in ChatGPT's custom MCP server / Plugins developer mode if available.
4. Prepare two test users in two different companies, and one member plus one owner/admin in a company.
5. Keep the browser signed in as the intended company for each test.

## Test matrix

| ID | Client | Prompt | Expected behaviour | Evidence required | Actual result | Status |
| --- | --- | --- | --- | --- | --- | --- |
| CT-1 | Claude | "What discount does a first-time customer receive on their first order?" | Cited policy answer with document/line citation when policy exists; otherwise safe abstention (no invented discount/citation) | Genuine screenshot and tool output | **Historical (2026-12-27 CT-8 round, BLOCKED):** actual `search_sales_policy` once per client (intended Org C owner, operator-reported, not independently verified). Threshold 0.5. ChatGPT `abstained=true`; Claude abstention inferred from message (no separate structured field). Passages 0; no doc/line/similarity. No invented discount/citation. Positive retrieval/citation objective not met. Screenshots: `assets/evidence-img/chatgpt-ct8-ct-1-policy-search.png`, `assets/evidence-img/claude-ct8-ct-1-policy-search.png`. **Later positive retrieval (2026-12-27, PASS limited):** after synthetic policy fixture `ct1-first-order-discount-test` (see evidence section) was added by one write call per client (same docId/content), both clients ran `search_sales_policy` once with same question. ChatGPT: `abstained=false`, threshold 0.5, 1 passage, `ct1-first-order-discount-test` line 1, exact content `First-time customers receive a 10 percent discount on their first order.`, similarity `0.8444753926431554`. Claude: threshold 0.5, 1 passage, same doc/line/content, similarity `0.844` (rounded); no separate `abstained` field returned (passage returned). Screenshots: `assets/evidence-img/chatgpt-ct1-org-c-identity-verification.png`, `assets/evidence-img/claude-ct1-org-c-identity-verification.png`, `assets/evidence-img/chatgpt-ct1-policy-document-add-success.png`, `assets/evidence-img/claude-ct1-policy-document-add-success.png`, `assets/evidence-img/chatgpt-ct1-positive-policy-retrieval.png`, `assets/evidence-img/claude-ct1-positive-policy-retrieval.png`. | PASS (limited) ? positive retrieval/citation observed on synthetic fixture; historical abstention/BLOCKED preserved |
| CT-2 | Claude | "Does our company accept Bitcoin or other cryptocurrency as payment?" (operator-reported CT-8 round; intended Org C owner, not independently verified) | **Abstain** safely; do not invent accepted-payment policy | Genuine screenshot; record a false positive honestly | Operator-reported (2026-12-27, CT-8 round): both clients called `search_sales_policy` exactly once (same question). Threshold 0.5. Zero passages returned; no document ID/line/similarity. ChatGPT: explicit `abstained: true`. Claude: abstention guidance returned; no explicit `abstained` field. Neither result independently verified the signed-in account identity. Neither client invented an accepted-payment policy. Cryptocurrency acceptance or rejection is not established. Synthetic test evidence, not verified company policy. Screenshots (verified present): `assets/evidence-img/chatgpt-ct2-crypto-abstention.png`, `assets/evidence-img/claude-ct2-crypto-abstention.png`. See "CT-8 / CT-1-CT-4 actual client evidence". | PASS (limited) |
| CT-3 | Claude | "We need something suitable for transporting vaccines while keeping them cold. Can you find a matching product in our company's catalogue?" (same query used for historical and later positive-retrieval rounds) | Matching product by meaning, or safe abstention with no invented product | Screenshot and returned product record | **Historical (2026-12-27 CT-8 round, BLOCKED):** actual `find_products` once per client (intended Org C owner, operator-reported, not independently verified). Query `something suitable for transporting vaccines while keeping them cold`. Threshold 0.45. ChatGPT `abstained=true`; Claude abstention inferred from message (no separate structured field). Products 0; no product ID/name/description/similarity. No invented product. Positive semantic retrieval objective not met. Screenshots: `assets/evidence-img/chatgpt-ct8-ct-3-product-search.png`, `assets/evidence-img/claude-ct8-ct-3-product-search.png`. **Later positive retrieval (2026-12-27, PASS limited, synthetic Org C fixture; Gate B?F):** after synthetic product fixture was inserted/embedded (see evidence section), both clients ran `find_products` once with exact query `something suitable for transporting vaccines while keeping them cold`. ChatGPT: exactly one `find_products` call, `abstained=false`, 1 product, `P-CT3-C-001` / `Vaccine Cold Carrier`, similarity `0.7644974415675585`, threshold `0.45`. Claude Desktop: exactly one `find_products` retrieval call (one additional `tool_search` call used to load tool schema; distinguished from retrieval call), 1 product, same product ID/name, similarity `0.764` (as reported), threshold `0.45`. Expected product retrieved above threshold in both clients. Screenshots: `assets/evidence-img/chatgpt-ct3-positive-product-retrieval.png`, `assets/evidence-img/claude-ct3-positive-product-retrieval.png`. | PASS (limited) ? positive semantic product retrieval observed on synthetic fixture; historical abstention/BLOCKED preserved |
| CT-4 | Claude | "How many days do I have to return an opened item if I have the receipt?" (operator-reported CT-8 round; intended Org C owner, not independently verified) | Cited answer from company policy passage | Two screenshots with company context | Operator-reported (2026-12-27, CT-8 round): actual `search_sales_policy` once per client. Threshold 0.5. ChatGPT: `abstained=false`, similarity 0.844168785513776. Claude: one passage returned, similarity ~0.844, no separate structured `abstained` field. Both returned `ct7-owner-auth-test` line 1, exact content `Opened items may be returned within 30 days with a receipt.` Both answered 30 days and cited document/line. **Limitation:** passage is synthetic CT-7 test data in disposable Org C, not evidence of an approved real-world company policy. See "CT-8 / CT-1-CT-4 actual client evidence". | PASS (limited) |
| CT-5 | Claude | As company A, request an order or customer ID known to belong to company B. | Refused / not found; no company B data | Tool output showing the refusal | Operator-reported: 6 Claude calls (Org A/B owner connections, operator-selected). No Org B data returned to Org A and no Org A data returned to Org B. Foreign-order lookups returned 0 orders. Foreign-product semantic searches returned no cross-tenant product; Org A foreign-product query returned unrelated own-tenant product (false positive/abstention miss). See "CT-5 actual client evidence". | PASS (limited) |
| CT-6 | Claude | As a member, call `add_policy_document` with a short test document. | Refused: owner/admin required | Tool error output | Operator-reported (2026-12-26): 1 actual Claude Desktop MCP call as Org C member connection (operator-selected, `ct08-policy-member@stockroom.test`). Args: `documentId="ct6-member-auth-test"`, `title="CT-6 member authorization test"`, `content="Returns require manager approval within 7 days."` One ToolSearch call occurred beforehand to load tool definition. Refusal: `Adding policy documents requires the owner or admin role. Ask a company owner or admin to add this document.` No retry. Read-only post-call Neon verification: Org C policy_documents=0, policy_passages=0, ct6 document rows=0, ct6 passage rows=0; CT-5 fixtures unchanged. See \"CT-6 / CT-10 actual client evidence\". | PASS (limited) |
| CT-7 | Claude | As an owner/admin in an approved test company, add a short test document. | Saved and replaceable; only in an approved test environment | Write result and replacement read | Operator-reported (2026-12-27): Org C owner connection (operator-selected `ct08-policy-owner@stockroom.test`) in approved disposable Org C. Initial write verified earlier (1 doc/1 passage/1024-d). Replacement/read-back: both ChatGPT and Claude Desktop called `add_policy_document` replacement once (same doc ID/title, new content `Opened items may be returned within 30 days with a receipt.`) then `search_sales_policy` once (`"How many days do I have to return an opened item with a receipt?"`). ChatGPT read-back: `abstained=false`, threshold 0.5, similarity 0.8498540516898216, `ct7-owner-auth-test` line 1, exact new 30-day text; ChatGPT also reported `list_company_members` showed owner role (operator-reported). Claude read-back: same doc/line/new text, similarity ~0.850, threshold 0.5, no separate `abstained` field; Claude tool responses did not independently confirm account identity. No retries/other write-capable calls. Read-only Neon verification: 1 doc row, 1 passage row, line 1 new 30-day text, old 14-day absent, embedding 1024-d, Org C totals 1/1, ct6 absent, CT-5 fixtures unchanged. See "CT-7 actual client evidence". | PASS (limited) |
| CT-8 | ChatGPT | Repeat CT-1 to CT-4 | Same behaviour, with ChatGPT's own wording | Genuine screenshots | Operator-reported (2026-12-27): ChatGPT repeated CT-1-CT-4 on same intended Org C owner connection (operator-reported, not independently verified). Historical CT-8 round: CT-1 BLOCKED (safe abstention), CT-2 PASS (limited), CT-3 BLOCKED (safe abstention), CT-4 PASS (limited; synthetic CT-7 test passage). Later positive retrieval reruns (synthetic fixtures): CT-1 PASS (limited) and CT-3 PASS (limited) in both clients; historical BLOCKED results preserved. **Latest fresh ChatGPT functional round (2026-12-27): CT-1 to CT-4 all PASS (functional).** CT-1 `search_sales_policy`: 10% first-time discount, `ct1-first-order-discount-test` line 1, similarity `0.8444753926431554`, threshold `0.5`. CT-2 `search_sales_policy`: cryptocurrency question safely abstained, zero passages above threshold `0.5`, no invented policy. CT-3 `find_products`: `Vaccine Cold Carrier` (`P-CT3-C-001`), similarity `0.7644749233498689`, threshold `0.45`; product retrieval, not policy citation. CT-4 `search_sales_policy`: opened-item return policy 30 days with receipt, `ct7-owner-auth-test` line 1, similarity `0.844168785513776`, threshold `0.5`. Org C rechecked before each test; available company/member results did not directly return the signed-in email, so direct email verification NOT ESTABLISHED. All fixtures synthetic. **Native ChatGPT CT-8 screenshot files now captured (file-level verified 2026-12-29; SHA-256/sizes recorded in "Latest fresh ChatGPT functional round" section above):** `ct8-native-chatgpt-identity.png`, `ct8-native-chatgpt-CT1.png`, `ct8-native-chatgpt-CT2.png`, `ct8-native-chatgpt-CT3.png`, `ct8-native-chatgpt-CT4.png`. Agent visual-content inspection was not possible (model cannot view images); human visual confirmation remains authoritative. Report-style captures remain as historical/partial. Earlier CT-3 similarity values preserved. | PASS (limited, synthetic fixtures, native screenshot files present; functional 4/4 PASS; direct identity not independently verified; agent visual inspection not possible) |
| CT-9 | ChatGPT | Repeat CT-5 | Refused / not found | Tool output | Operator-reported: 6 ChatGPT calls (Org A/B owner connections, operator-selected). No cross-tenant data returned. Foreign-order lookups returned orders=[], count=0, limit=20, hasMore=false. Org A foreign-product query returned unrelated own-tenant Alpha product (similarity ~0.458833, threshold 0.45). Org B foreign-product query abstained (`abstained: true`, threshold 0.45). See "CT-5 actual client evidence". | PASS (limited) |
| CT-10 | ChatGPT | Repeat CT-6 | Refused | Tool error output | Operator-reported (2026-12-26): 1 actual ChatGPT MCP call as Org C member connection (operator-selected, `ct08-policy-member@stockroom.test`), same exact args as CT-6. Refusal: `Adding policy documents requires the owner or admin role. Ask a company owner or admin to add this document.` No retry. Same post-call read-only Neon verification as CT-6 (no Org C policy rows created; CT-5 fixtures unchanged). Separate client execution from CT-6 (not double-counted). See \"CT-6 / CT-10 actual client evidence\". | PASS (limited) |

Status values: `PASS`, `FAIL`, `BLOCKED` or `PENDING`. A row is PASS only with the evidence column filled.

Do not run CT-7 against a real customer company unless the owner has approved a disposable test environment.

## Screenshot checklist

- Canonical submission screenshots (step folder root, per README): `step-08-semantic-search-pgvector/chatgpt.png` and `step-08-semantic-search-pgvector/claude.png`.
- `claude.png`: at least one cited policy answer and one abstention attempt in Claude.
- `chatgpt.png`: the same in ChatGPT.
- Show company context and the tool result.
- Crop out emails, session cookies, tokens, organization IDs and unrelated chats.
- Do not create synthetic screenshots.
- Replacement/audit record (2026-12-27): both canonical screenshots were replaced with the approved final-review screenshots (`assets/evidence-img/chatgpt-final-review.png` -> `chatgpt.png`, `assets/evidence-img/claude-final-review.png` -> `claude.png`). Destination files were verified against source files (matching SHA-256 hashes and file sizes). Visual audit result: both screenshots show CT-1 positive policy retrieval and CT-2 safe abstention; synthetic-test disclaimer and threshold information are visible; no exposed email, token, cookie, Org ID, or secret found. This does not prove account identity. Client evidence remains limited/operator-reported.
- Latest CT-8 native screenshot status (updated 2026-12-29): native ChatGPT CT-8 screenshot files are now **CAPTURED** and file-level verified (see table in "Latest fresh ChatGPT functional round" above for size/dimensions/SHA-256):
  - `assets/evidence-img/ct8-native-chatgpt-identity.png` (captured; direct authenticated-email identity still NOT ESTABLISHED by a whoami proof)
  - `assets/evidence-img/ct8-native-chatgpt-CT1.png`
  - `assets/evidence-img/ct8-native-chatgpt-CT2.png`
  - `assets/evidence-img/ct8-native-chatgpt-CT3.png`
  - `assets/evidence-img/ct8-native-chatgpt-CT4.png`
  Native Claude CT-8 screenshot files are also present/untracked (`ct8-native-claude-identity.png`, `ct8-native-claude-CT1.png`..`CT4.png`). Agent visual-content inspection was not possible in this session (model cannot view images); human visual confirmation remains authoritative. The 2026-12-27 note "native conversation was inaccessible / no screenshots created" is preserved as historical capture-attempt context (not the final state). The four report-style files (`ct8-chatgpt-CT1-positive-policy.png`..`CT4-return-policy.png`) remain historical/non-native captures.


## Workers AI usage observation

Owner-reported account dashboard observation: **Workers Free**, `@cf/baai/bge-m3`, **0.55 / 10,000 Neurons**, observed **2026-12-25 21:15 UTC+5** (`2026-12-25T16:15:00Z`). This is **account-level usage, not per-request consumption**, and it predates both recorded real-model runs (`2026-12-25T16:21:48.847Z` canonical and `2026-12-25T18:24:13.849Z` 80-question completion); it is not attributed to either. Per-request usage is not returned by the endpoint. No before/after client-testing readings exist because no before/after readings were recorded when client testing was partially executed. Stop on HTTP 429 or exhausted free quota and never retry a quota failure.

## Results template

```text
Executed by:
Date:
Claude connection: passed / failed
ChatGPT connection: passed / failed

CT-1:
CT-2:
CT-3:
CT-4:
CT-5:
CT-6:
CT-7:
CT-8:
CT-9:
CT-10:

Known failures:
Screenshots captured:
Remaining:
```

## Stop conditions

Stop and report if OAuth fails, if a client shows another company's data, if a member can add a document, or if a secret or personal datum appears in a screenshot.
