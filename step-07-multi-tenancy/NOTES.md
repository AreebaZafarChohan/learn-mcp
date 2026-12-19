https://learn-mcp-step-07.areebazafar715.workers.dev/mcp

# Step 07 - Multi-Tenant MCP Servers and Databases

**Deployed Worker:** https://learn-mcp-step-07.areebazafar715.workers.dev
**MCP endpoint:** https://learn-mcp-step-07.areebazafar715.workers.dev/mcp

## What was built

Stockroom's sales assistant made multi-tenant by design: one MCP Worker serves every company. A company, user and role are resolved from the verified connection on every request; no tool accepts a company or user ID. Companies share one Neon database guarded by row-level security, and an enterprise company can be routed to its own database behind its own Hyperdrive binding. The server also has company settings and membership tools, per-company SSO support, an invitation acceptance page, and a cross-tenant test suite.

Design record: `TENANCY.md`.

## Testing

- **Local unit suite:** `npm test` -> 28 test files, 541 passed, 10 todo. `npx tsc` and `npx tsc -p test` pass.
- **Real Neon PostgreSQL RLS:** `test-integration/existing-db-rls.test.ts` -> 7/7 passed, connected directly as `stockroom_app` to the existing `neondb` (restricted role, own-row reads, foreign-ID reads blocked, WHERE-less query blocked by RLS, foreign settings update blocked, sequential tenant context restored, and `A's list_orders cannot find B's customer by email`). Fixtures run in one outer transaction that is rolled back.
- **Fixture rollback verified independently:** re-checked in `neondb` as `stockroom_app` (`BYPASSRLS=false`). Company A's fixture counts and Company B's fixture counts are all zero. The read-only verification transaction was rolled back and the connection closed.
- **Live deployment (verified 2026-12-17/18):** `/mcp` without a token returns 401; the protected-resource and authorization-server metadata return 200; `/get-session` returns `null` unauthenticated. Deployment version `8b6c79d1-2507-4f67-968d-a14ef7b95645` has bindings `AUTH_DB`, `TENANT_KV`, `HYPERDRIVE`, `ENTERPRISE_HYPERDRIVE`, both URLs and `BETTER_AUTH_SECRET`.
- **Claude:** authenticated connection accepted; read-only calls to `list_my_companies`, `list_company_members`, `get_company_settings` and the tenant-security boundary check returned only the signed-in company's data. No write tools were called.
- **ChatGPT:** the same prompts produced the same read-only results for the same account. No write tools were called.
- **Two companies in both clients:** company 1 (Areeba Zafar's company) and company 2 (Sara Chohan's company) were each listed with `list_my_companies`, and `list_company_members` returned only the members of the company tied to that connection (one member each). Neither client could select the other company's member list, because no tool accepts a company ID (10 pair). That is a tool-contract observation, **not** a foreign-record RLS denial through the Worker.
- **Live member-list separation (read-only):** Company A (Areeba Zafar, Owner, member ID `eGO1fK9pP3dV2iJU6vSUj2NNg7jwUsb2`) and Company B (Sara Chohan, Owner, member ID `Lm9Khnyg3mqGNKF9WTXBDAaZmLsUC2KL`) each called only `list_company_members`, and each result held only its own owner. Company A's member ID was absent from Company B's list. No membership or company data was modified. This is live member-*list* separation evidence, **not** proof that a live `remove_member` call with a foreign member ID is rejected.

## Not verified yet

- A cross-company request that actually reaches a tool with a foreign record ID and is refused by the server. The live clients showed only that the tool contract offers no way to choose another company; the direct Neon RLS run is the evidence for the database refusal.
- Dedicated enterprise-tier isolation through the deployed Worker (no enterprise organization exists in D1; routing is unit-tested only).
- A successful company-settings write and its KV cache invalidation.
- Concurrent tenant isolation against real PostgreSQL.
- The three disposable-database suites (`rls-matrix`, `company-settings-rls`, `sales-sql`): no verified disposable database.
- SSO sign-in against a real external identity provider.
- 10 `it.todo` tests remain, all needing a database or a feature that does not exist here.

One observation Claude raised and I have not resolved: the member list shows `areebachohan777@gmail.com`, while the saved profile shows `areebazafar715@gmail.com`. It is recorded as-is, with no conclusion.

## Evidence

Files are in `assets/evidence-img/`; `claude.png` and `chatgpt.png` at the project root are copies of the 10 pair.

| File | Shows |
| --- | --- |
| `01-claude-oauth-consent..png` / `01-chatgpt-oauth-consent.png` | Connection result and consent context |
| `02-claude-list-my-companies.png` / `02-chatgpt-list-my-companies.png` | Authenticated `list_my_companies` (one company, owner) |
| `03-claude-tenant-context.png` / `03-chatgpt-tenant-context.png` | How the server determines tenant identity |
| `04-claude-company-settings.png` / `04-chatgpt-company-settings.png` | Read-only `get_company_settings` (no settings configured yet) |
| `05-claude-membership-tools.png` / `05-chatgpt-membership-tools.png` | Read-only membership tools |
| `06-claude-tenant-security.png` / `06-chatgpt-tenant-security.png` | Boundary check: no tool accepts tenant identity fields |
| `07-claude-second-company.png` / `07-chatgpt-second-company.png` | Second company (Sara Chohan's company, owner) via `list_my_companies` |
| `08-claude-first-company-members.png` / `08-chatgpt-first-company-members.png` | First company's member list (Areeba Zafar, owner) |
| `09-claude-second-company-members.png` / `09-chatgpt-second-company-members.png` | Second company's member list (Sara Chohan, owner) |
| `10-claude-cross-company-boundary.png` / `10-chatgpt-cross-company-boundary.png` | Cross-company attempt: no tool can select another company's member list |
| `SignUp-SignIn-Form.png` | The Worker's sign-in/sign-up page |
| `Consent-Screen.png` | The Worker's OAuth consent page |
| `Sucessfull-Connection.png` | The Claude connector installed and connected |

## Reflection

- **What I learned:** I learned how to build a multi-tenant MCP application where tenant identity comes from authenticated context, with shared database isolation through PostgreSQL Row-Level Security and dedicated database routing for enterprise tenants.
- **Biggest challenge:** The biggest challenge was understanding and verifying tenant isolation across the application, D1, Neon, and the live MCP Worker while ensuring that database permissions and RLS policies actually protected each company's data.
- **What I will learn next on my own:** how to build dedicated-tenant test fixtures earlier, and how to automate cross-tier checks (including KV cache invalidation) so isolation is proven before deployment instead of after it.
