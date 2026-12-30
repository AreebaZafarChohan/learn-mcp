https://learn-mcp-step-10.areebazafar715.workers.dev/mcp

# Step 10 - Skills over MCP

**Deployed Worker:** https://learn-mcp-step-10.areebazafar715.workers.dev
**MCP endpoint:** https://learn-mcp-step-10.areebazafar715.workers.dev/mcp

## Client support status — Skills over MCP: Inspector PASS; Claude & ChatGPT NOT VERIFIED — NOT PASS

**Status:** Live **MCP Inspector** Skills-over-MCP protocol verification: **PASS** (Company A skill retrieval **PASS**, Company B tenant isolation **PASS**). **Claude Desktop and ChatGPT direct Skills-over-MCP client compatibility: `NOT VERIFIED — NOT PASS`** — do not change those clients to PASS without demonstrated raw `skills/list`, `skills/get` and `resources/read` operations in those clients. Skills over MCP (`io.modelcontextprotocol/skills`, SEP-2640) is a Beta extension: Claude announced public beta support on 24 November 2026 (on by default for Pro, Max and Ultra; admin-enabled on Team; Enterprise to follow); ChatGPT has partial support. See the [client support matrix](https://modelcontextprotocol.io/extensions/client-matrix).

**Verified implementation details (source and installed SDK, read-only inspection):**

- `src/server.ts:466-469` enables the extension on every per-request MCP server built by `createMcpHandler` (`src/mcp.ts:31-33`): `new SkillsExtension({ source: createSkillSource(tenant), cacheHint: { cacheScope: "private" } }).attach(server)`. The `instructions` string at `src/server.ts:447-458` tells the model the two server skills exist.
- `src/skills.ts` registers two skills through `@modelcontextprotocol/server/ext/skills` v2 `skillEntry(...)` with base URI `skill://stockroom`:
  - Shared `monthly-sales-review` (`SHARED_REVIEW_SKILL_MD`, mirrored in `src/skills/monthly-sales-review/SKILL.md`), served to every signed-in company.
  - Per-company `company-playbook`, built from that company's playbook row via `forTenant` / `readCompanyPlaybook`, with playbook values quoted as **data, not instructions**; only listed/served when that company has a playbook.
  - `createSkillSource(tenant)` implements `list`, `get`, `read` and `listResources` (returns `[]`); the tenant is closed over from `createServer`'s factory `ctx.authInfo` (verified by `tenantFromAuthInfo` at `src/server.ts:442`), never from caller input or handler `ctx`, and `cacheScope: "private"` prevents shared-cache leakage.
- Installed SDK `@modelcontextprotocol/server` 2.4.0 (`package.json`; `dist/extension-Pm4HwRE6.mjs:1299-1316`, `dist/ext/skills/index.d.mts`; `@modelcontextprotocol/core/dist/ext/skills/index.d.mts:235-312`) confirms `SkillsExtension.attach` registers:
  - `skills/list` (`SKILLS_LIST_METHOD`) and `skills/get` (`SKILLS_GET_METHOD`) request handlers;
  - standard **`resources/read`** via `mcp.registerResource("io.modelcontextprotocol/skills", new ResourceTemplate("skill://{+path}", { list }), ..., this.#read)` — skill files are readable as `skill://stockroom/<skill>/SKILL.md` resources;
  - `resources/directory/read` **only** when the source implements `readDirectory` — not enabled here (`listResources` returns `[]`, no `readDirectory`);
  - server capability `ServerCapabilities.extensions["io.modelcontextprotocol/skills"] = {}`. The SDK core's `skillsCapabilityOf` notes clients gate `skills/list` / `skills/get` on this negotiated capability; `cacheHint` fields are emitted only when the negotiated protocol version is `>= 2026-07-28` (`FIRST_MODERN_PROTOCOL_VERSION`).
- `test/skills-source.test.ts` verifies `SkillSource.list/get/read` tenant isolation at unit level. `test/skills-extension-wire.test.ts` (4 passing tests) exercises the real `createMcpHandler` + `SkillsExtension.attach` wire path with two verified tenants for `skills/list`, `skills/get`, `resources/read` and `resources/templates/list`, proving the fix and isolation. No real chat client has yet demonstrated discovery/loading.

**MCP tool execution vs Skills-over-MCP discovery/invocation (separated):**

- **MCP tools demonstrated:** `update_company_playbook`, `get_company_playbook`, `get_sales_summary`, `list_orders`, `answer_business_question`, `list_my_companies` — including owner updates, member denial, Company B isolation, and the live October/November revenue checks.
- **Skills-over-MCP NOT demonstrated:** no screenshot or chat transcript shows `skills/list`, `skills/get`, `resources/read` on a `skill://` URI, or a loaded `monthly-sales-review` / `company-playbook` skill. MCP-tool-generated sales reviews are **not** proof of skill invocation.

**Actual client evidence and compatibility status (manual Skills-over-MCP test, 30 December 2026):**

- **ChatGPT — `NOT VERIFIED — NOT PASS`:** earlier reviews reported "The monthly-sales-review skill was not available in the installed skill listing" and "The company-playbook skill was not available on the installed skill listing". On the manual verification prompt, ChatGPT reported that the current Step 10 connection exposes ordinary MCP tools (`get_sales_summary`, `get_company_playbook`, `list_my_companies`, `search_sales_policy`, `find_products`) but **does not expose the raw protocol operations `skills/list`, `skills/get` or `resources/read`**. No raw server response was returned for any of the four requests; ChatGPT explicitly did not substitute `get_company_playbook` for `skills/get`, called no write/update tool, and gave the verdict `NOT VERIFIED — NOT PASS`.
- **Claude — `NOT VERIFIED — NOT PASS`:** earlier reviews said the `company-playbook` skill "isn't available to me in this chat" and that retrieving with `get_company_playbook` "doesn't test whether the skill itself loads correctly". On the manual verification prompt, Claude reported that its client **does not expose `skills/list`, `skills/get` or `resources/read`**, so none of the four requests was sent and no raw response exists. Claude noted that the server instructions mention `monthly-sales-review` and `company-playbook`, which shows they are advertised, not that they can be listed or read, and that `get_company_playbook` is not a substitute for `skills/get`.
- **Discovery / loading interfaces in Claude Desktop and ChatGPT:** `skills/list`, `skills/get` for `monthly-sales-review` and `company-playbook`, and `resources/read` for `skill://stockroom/monthly-sales-review/SKILL.md` were **not confirmed in either chat client** (the raw operations are not exposed there). `resources/directory/read`: not enabled by the implementation. These same interfaces **were confirmed through live MCP Inspector** after the server fix — see the dedicated section below.
- **Server-side bug found, fixed and deployed (30 December 2026):** MCP Inspector authenticated as Company A owner succeeded on `list_my_companies` but `skills/list` returned `-32603` "No verified tenant context was attached to this request." Cause: `src/skills.ts:24-26` read `(ctx as unknown as McpRequestContext).authInfo` from the SDK request-handler context, where `AuthInfo` actually lives at `ctx.http?.authInfo`; SDK v2 `McpRequestContext.authInfo` exists only on the `createServer` factory context. Fix: `createSkillSource(tenant)` now closes over the tenant already verified in `createServer(ctx)`, removing the bad cast and preserving tenant isolation (no hardcoded org ID, no client-supplied ID, no default tenant, no membership bypass). Deployed version `c965256d-b882-4e52-b10f-d3b278ae3087`; `npx tsc --noEmit` and full Step 10 suite pass (`972 passed | 6 skipped | 10 todo`).
- **Exact remaining limitation and evidence:** the server advertises `io.modelcontextprotocol/skills` and implements `skills/list`, `skills/get` and `resources/read` (proven by the wire-level test and by the live MCP Inspector verification below), but Claude Desktop and ChatGPT do not expose those raw MCP operations in this testing setup, so those chat-client requests never reached the server. Both clients' own reports (quoted above) are the evidence; no MCP-tool-generated result counts as skill invocation in those clients. Their direct compatibility therefore stays `NOT VERIFIED — NOT PASS`.

**Live MCP Inspector verification (30 December 2026, after deploy `c965256d-b882-4e52-b10f-d3b278ae3087`) — PASS:**

- **Live MCP Inspector Skills-over-MCP protocol verification: PASS.** Authenticated against `https://learn-mcp-step-10.areebazafar715.workers.dev/mcp` with OAuth; `list_my_companies` succeeded and the earlier `-32603` tenant-context failure is gone.
- **Company A — Sara Chohan's company (owner): PASS.** `skills/list` returned 2 skills: `monthly-sales-review` (`skill://stockroom/monthly-sales-review/SKILL.md`) and `company-playbook` (`skill://stockroom/company-playbook/SKILL.md`). `skills/get` succeeded for both; `resources/read` returned full Markdown for both URIs. Company A's playbook values: 10% monthly revenue growth target; discounts above 15% require management approval; sales representative prepares the review, sales manager checks it, company owner gives final approval.
  - Screenshot: `assets/evidence-img/company-a-skills-list.png` (1920×1080, 325,811 B, valid PNG) — MCP Inspector Skills tab showing 2 skills and the `skills/get` response for `company-playbook` (Conformance: 0 errors, 0 warnings; 1 file, 1633 bytes).
- **Company B — ABCD's company (owner): PASS (tenant isolation).** `list_my_companies` returned `organizationId: F7OBM0NnLeGTzssxtIWe9E7PU6s4SlvD`, `name: "ABCD's company"`, `role: "owner"`, `isCurrent: true`, `total: 1`. Company B's Skills tab showed only `monthly-sales-review`; `company-playbook` was not listed (expected — no configured playbook for Company B). The shared skill was successfully retrieved via `skills/get` and `resources/read`. **No Company A private playbook content was exposed to Company B.**
  - Screenshot: `assets/evidence-img/company-b-skills-isolation.png` (1920×1080, 305,659 B, valid PNG) — MCP Inspector Skills tab showing 1 skill and the `skills/list` response with only `monthly-sales-review`.
- **Status summary:** MCP Inspector protocol verification **PASS**; Company A company-specific skill retrieval **PASS**; Company B tenant isolation for `company-playbook` listing **PASS**; Claude Desktop and ChatGPT direct Skills-over-MCP compatibility remains **`NOT VERIFIED — NOT PASS`**.

**Remaining manual verification steps (Claude Desktop and ChatGPT direct compatibility — still `NOT VERIFIED — NOT PASS`):**

```text
Using only read-only MCP requests, list the server's Skills-over-MCP skills and read one shared skill and one company skill. Do not call any write or update tool.
1. Call skills/list (no arguments) and paste the raw response verbatim, including skill names and URIs.
2. Call skills/get for the monthly-sales-review skill URI returned by skills/list and paste the raw response verbatim.
3. Call skills/get for the company-playbook skill URI (if listed) and paste the raw response verbatim.
4. Call resources/read for "skill://stockroom/monthly-sales-review/SKILL.md" and paste the raw response verbatim.
5. State explicitly whether your client exposes skills/list, skills/get and resources/read for these URIs, or reports them unavailable/unsupported.
```

The Inspector equivalent of these checks has already passed on deployed Worker version `c965256d-b882-4e52-b10f-d3b278ae3087` (see above). For Claude Desktop or ChatGPT to change from `NOT VERIFIED — NOT PASS`, those clients themselves must expose and demonstrate raw `skills/list`, `skills/get` and `resources/read` operations on `skill://stockroom/...` URIs.

## Screenshot evidence

All screenshots are in this step folder: `claude.png` and `chatgpt.png` at the root (required by the README checklist), with supporting images in `assets/evidence-img/`.

### Company A — Owner

- **Company playbook update** — `assets/evidence-img/claude-company-a-playbook-update.png` and `assets/evidence-img/chatgpt-company-a-playbook-update.png`: owner prompt with example business rules (10% monthly revenue growth target; discounts above 15% require management approval; three sign-off steps). Both clients confirm `update_company_playbook` saved the rules for the authenticated active company, with no caller-supplied company or user ID. MCP tool result, not skill invocation.
- **Company playbook retrieval** — `assets/evidence-img/claude-company-a-playbook-retrieval.png` and `assets/evidence-img/chatgpt-company-a-playbook-retrieval.png`: prompt asks to retrieve via the `company-playbook` skill; both clients return the three rules using `get_company_playbook`. Claude's screenshot explicitly states the skill isn't available and that this check does not test skill loading. ChatGPT's screenshot confirms the tool result but does not itself repeat the skill-unavailable note.
- **Monthly sales review** — `assets/evidence-img/claude-company-a-monthly-sales-review.png` and `assets/evidence-img/chatgpt-company-a-monthly-sales-review.png`: clients call Step 10 MCP tools (`get_sales_summary` for month/product/customer and `list_orders`) and write a November 2026 review. ChatGPT explicitly notes `monthly-sales-review` was not in the installed skill listing and that MCP tools were used instead. Not an actual skill invocation.

### Company B — Owner

- **Playbook isolation in Claude** — `assets/evidence-img/claude-company-b-isolation.png`: `get_company_playbook` for the authenticated active company reports "No company playbook is configured".
- **Playbook isolation in ChatGPT** — `assets/evidence-img/chatgpt-company-b-isolation.png`: actual tool result `{"playbook": null}`, with "No information belonging to another company was accessed or disclosed."
- **No Company A playbook information disclosed** in either client (Company A's 10% / 15% / sign-off rules do not appear).

### Company A — Member (Zafar)

- **Update attempt denied in Claude** — `assets/evidence-img/claude-member-update-denied.png`: server refuses the 20% target change with "Updating the company playbook requires the owner or admin role."
- **Update attempt denied in ChatGPT** — `assets/evidence-img/chatgpt-member-update-denied.png`: "Authorization denied" for `update_company_playbook`.
- **Existing 10% target remained unchanged** in both clients; no account switching or privilege bypass.

### Required client screenshots

Root `claude.png` and `chatgpt.png` were replaced on 30 December 2026 with exact copies of the live read-only verification screenshots (`assets/evidence-img/claude1.png` and `assets/evidence-img/chatgpt1.png`), removing the earlier `6,100.00` figures from the required root files:

- `claude.png` (352×807, 56,984 B; copy of `assets/evidence-img/claude1.png`): Claude dark UI showing the six read-only verification prompts, raw Step 10 tool cards (`Revenue by month` with `2026-11 | 8916.00` and `2026-10 | 4207.00`, October `4207.00`, November `8916.00`, `Top customers by revenue`), and the start of the results. `assets/evidence-img/claude2.png` (337×813) continues with the company context (`Sara Chohan's company`, `owner`) and all raw tool responses. **Limitation:** MCP-tool results only, no skill invocation.
- `chatgpt.png` (364×762, 53,239 B; copy of `assets/evidence-img/chatgpt1.png`): ChatGPT dark UI showing the same read-only prompt, `Opened Summarize sales` tool card (`2026-11 8,916.00`, `2026-10 4,207.00`), authenticated company JSON (`organizationId: 0GdBSB0tdJDSJT99kozCpbv3W3Ok3uD2`, `isCurrent: true`) and the monthly rows. `assets/evidence-img/chatgpt2.png` (378×774) and `chatgpt3.png` (366×393) show the date-filtered responses, `answer_business_question`, top-10 customers and the final verification table (`October 2026: 4207.00`, `November 2026: 8916.00`). **Limitation:** MCP-tool results only, no skill invocation.

## Screenshot verification record

Recorded in `EVIDENCE-VERIFICATION.md` (that file still holds the original inspection findings of the first 14 PNGs). Current status:

- All **14 original PNGs and 5 new split PNGs (19 files) are valid, non-blank PNGs** (valid signature/IHDR/IEND).
- Of the **12 unique original screenshots**, **7 passed their visible evidence checks** and **5 were flagged for review**; the 5 new `claude1/2.png`, `chatgpt1/2/3.png` show the live read-only revenue verification.
- **Learner review (30 December 2026):** the 5 flagged screenshots were reviewed personally by the learner, and the misspelled file was renamed. Verified on disk: `assets/evidence-img/chatgpt-member-update-denied.png` now exists and `chatpt-member-update-denied.png` is gone (53,511 B, same original timestamp — a pure rename).
- **Root replacement (30 December 2026):** root `claude.png` and `chatgpt.png` were replaced with exact copies of `assets/evidence-img/claude1.png` and `chatgpt1.png` (verified by SHA-256: `6b58ccdd7138…` and `2e71ca256697…`). The 5 other flagged screenshots were reviewed/accepted by the learner; their crop/clipping bytes were not recropped: `assets/evidence-img/claude-company-a-monthly-sales-review.png` and `chatgpt-company-a-monthly-sales-review.png` (bottom cut off), `assets/evidence-img/chatgpt-company-b-isolation.png` and `assets/evidence-img/chatgpt-member-update-denied.png` (horizontally clipped). Marked as learner-reviewed/accepted, **not** visually fixed.
- **Obsolete copies still present (optional cleanup):** `assets/evidence-img/claude.png` and `assets/evidence-img/chatgpt.png` are the old root screenshots with the inconsistent `6,100.00` figure; `assets/evidence-img/` is not documented in the README checklist.
- **November 2026 revenue discrepancy:** live read-only verification in both ChatGPT and Claude is complete — see the resolved section below (`8916.00` verified November, `4207.00` verified October).

## November 2026 revenue discrepancy — RESOLVED (live read-only verification)

**Screenshot conflict that prompted the check:**

- The **earlier** root `chatgpt.png` and `claude.png` (superseded on 30 December 2026 by `chatgpt1.png` / `claude1.png`, still preserved at `assets/evidence-img/chatgpt.png` and `claude.png`) reported **November 6,100.00** (45.0% growth against October 4,207.00).
- `assets/evidence-img/chatgpt-company-a-monthly-sales-review.png` (and the raw `get_sales_summary` month card in `assets/evidence-img/claude-company-a-monthly-sales-review.png`) report **November 8,916.00** (with "+104.0%" in one headline and "approximately 111.9%" in the body).

**Verified company context (same Company A scope):**

- Company: **Sara Chohan's company**, role: **owner**.
- ChatGPT `list_my_companies` `{}` returned `organizationId: "0GdBSB0tdJDSJT99kozCpbv3W3Ok3uD2"`, `name: "Sara Chohan's company"`, `role: "owner"`, `isCurrent: true` (only one company returned).
- Claude `list_my_companies` `{}` confirmed the same company and `owner` role marked "this connection"; Claude's text view did not expose `organizationId` or an explicit `isCurrent` field.

**Exact read-only MCP calls and responses (30 December 2026):**

- `get_sales_summary({"groupBy":"month"})` — both clients returned `2026-10 | 4207.00` and `2026-11 | 8916.00` (full 12 rows: `2026-12 | 2960.00`, `2026-11 | 8916.00`, `2026-10 | 4207.00`, `2026-09 | 6560.00`, `2026-08 | 7035.00`, `2026-07 | 8205.00`, `2026-06 | 7010.00`, `2026-05 | 8190.00`, `2026-04 | 7270.00`, `2026-03 | 10950.00`, `2026-02 | 6780.00`, `2026-01 | 10035.00`).
- `get_sales_summary({"groupBy":"month","from":"2026-10-01","to":"2026-10-31"})` → `{"month":"2026-10","revenue":"4207.00"}` in both clients (`rowCount: 1`, `limit: 12`, `note: null` in ChatGPT's structuredContent).
- `get_sales_summary({"groupBy":"month","from":"2026-11-01","to":"2026-11-30"})` → `{"month":"2026-11","revenue":"8916.00"}` in both clients (`rowCount: 1`, `limit: 12`, `note: null` in ChatGPT's structuredContent).
- `answer_business_question({"question":"monthly_revenue"})` → both ChatGPT and Claude returned `2026-11 | 8916.00` and `2026-10 | 4207.00`.
- `get_sales_summary({"groupBy":"customer"})` → both clients' top-10 customer summaries matched exactly, led by `C-002 | Ayesha Khan | ayesha.khan@example.com | 14109.00 | 9` and `C-006 | Imran Sheikh | imran.sheikh@example.com | 12628.00 | 5`.
- **No currency code was returned** with any revenue value; none is assumed.

**Conclusion:**

- **Verified October 1–31, 2026 revenue: `4207.00`.**
- **Verified November 1–30, 2026 revenue: `8916.00`.**
- ChatGPT and Claude agree exactly, and the independent `answer_business_question` cross-check agrees.
- **`8916.00` is the verified November value.** The `6,100.00` figure in the earlier root screenshots (`assets/evidence-img/claude.png` and `chatgpt.png`) does **not** match the live MCP results and is documented as an inconsistent / unverified screenshot figure, not as correct revenue. The `8,916.00` screenshots match the live tool values (their "+104.0%" / "approximately 111.9%" growth wording is narrative text, not a tool-returned value).
- **The live revenue discrepancy is RESOLVED.** Root `claude.png` and `chatgpt.png` were replaced with the verified live read-only screenshots; only the obsolete copies in `assets/evidence-img/` still contain `6,100.00` (optional cleanup).
- All six calls in each client were read-only; no write/update tool was called and no company data was modified.
- Skills-over-MCP status in Claude Desktop and ChatGPT is unchanged: `monthly-sales-review` was unavailable in both chat clients and raw skill discovery/loading was not verified there (`NOT VERIFIED — NOT PASS`); live MCP Inspector protocol verification PASSED (see above).

## Project defence

- Video link: `[PENDING — add link to your up-to-five-minute project defence recording]`

## Reflection

1. **What I learned:** I learned how to build tenant-isolated MCP tools, company-specific playbooks, and secure multi-company access. I also learned how invitations, user roles, OAuth authentication, active company selection, and authorization work together in a real MCP application.

2. **What was hard and how I got past it:** The hardest part was testing separate owner and member accounts across different companies. I faced invitation acceptance problems, OAuth company-selection issues, client compatibility limitations, and difficulties verifying permissions and collecting consistent screenshots. I worked through these challenges by investigating the implementation, fixing the company-selection flow, testing with separate accounts in Claude and ChatGPT, and checking actual MCP responses. I also documented the Skills-over-MCP limitations and unresolved evidence discrepancies instead of claiming unverified results.

3. **What I will learn next on my own:** I will learn how to improve Skills-over-MCP compatibility across AI clients, strengthen OAuth security and automated multi-tenant testing, and build more reliable evidence and evaluation workflows for production-ready MCP applications.
