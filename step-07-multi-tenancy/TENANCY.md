# TENANCY.md: Multi-Tenancy Decision Record for Stockroom

This is Step 07's architecture decision record for Stockroom's sales assistant. It compares the
three ways to keep companies' data apart, records the hybrid model the bootcamp uses, and
describes the tenant context, helpers, router, tools, migrations and tests that later prompts in
this step will build.

It is a plan, not a description of finished code. Nothing in it has been implemented beyond the
Step 06 foundation that was copied into this folder.

## How to read this document

Every statement is tagged by where it comes from:

| Tag | Meaning |
| --- | --- |
| **[BOOK]** | Stated in The AI Agent Factory, Chapter 18 or 19 (lessons 18.9, 18.10, 18.12, 18.14, 19.7, 19.9, 19.11, 19.12, or field guides F9/F7). |
| **[DOCS]** | Stated in the official documentation of Neon, PostgreSQL, Better Auth or Cloudflare. |
| **[CODE]** | A fact about the Step 06 code copied into this step, read from source. |
| **[REC]** | This document's recommendation or design proposal. Not implemented, not approved. |
| **[ASSUMPTION]** | Unverified. Must be checked before it is relied on. |

Decisions are marked **DECIDED**, **PROPOSED**, **OPEN** or **NOT VERIFIED**.

---

## 1. Purpose and business scenario

Stockroom sells AI-native back-office software to small distributors and retailers. Its
customers (the *tenants*) are companies, and Stockroom's sales assistant is one MCP deployment
serving all of them.

The Step 07 scenario, from the step's README:

> Stockroom is signing many small distributors on a shared plan and one large retailer that
> insists on its own database and its own sign-in. One deployment must serve them all, and a
> single leak between them would end Stockroom's business.

So this step must show two things at once:

1. Ten small companies share one database cheaply and safely.
2. One enterprise company can be moved to its own database without forking the application.

A tenant is one customer company. A membership links one person to one company with a role
**[BOOK 18.9]**. One person may belong to several companies **[BOOK 18.9]**.

## 2. Requirements and constraints

**Requirements (from the Step 07 README and AGENTS.md):**

- One deployment serves companies on both database models.
- Company identity comes only from the verified token, never from a tool argument, header,
  URL or model text **[BOOK 18.10]**.
- Membership and the current role are re-queried in application code on every request, using
  ordinary non-session D1 queries. Cloudflare documents those as executing on the primary even
  when read replication is enabled; a live two-organization revocation test is still pending.
  KV is never an authorization source.
- Shared tier: shared Neon database, shared tables, PostgreSQL row-level security (RLS), and a
  shared Hyperdrive configuration.
- Enterprise tier: a dedicated Neon database behind its own Hyperdrive configuration.
- The same MCP tools serve both tiers; no tool may know which database a company uses.
- Per-company settings (currency, fiscal year start, sales threshold) live in the database and
  are cached in Workers KV under a company-scoped key.
- Members are invited and removed through the server; no email is sent, so acceptance is limited
  to a signed-in user whose verified email matches the invitation.
- A cross-tenant test suite proves every route across the line fails.

**Constraints (from the repository):**

- TypeScript strict mode, Zod 4 for every tool input/output, MCP SDK v2 and Cloudflare's
  stateless `createMcpHandler` **[CODE]**.
- The Worker reaches Neon only through Hyperdrive; it holds no connection string
  **[CODE, `src/db-config.ts`]**.
- Workers Free plan: 10 D1 databases per account, 10 Neon branches per project
  **[DOCS, `docs/costs-and-cleanup.md`]**.
- No new language, host, auth library or database without a maintainer asking.
- The maintainer-owned step `README.md` is never edited.

## 2.1 Implementation status

Updated after Prompt 5 (routing integrated into the request lifecycle). The markers here are the
authoritative status; the design sections below describe the full target and are not yet built.

| Item | Status | Evidence |
| --- | --- | --- |
| `TenantContext` carries `tier: TenantTier \| null` | **IMPLEMENTED** | `src/identity.ts`; `null` is the explicit unresolved state |
| Strict tier parsing and fail-closed resolution | **IMPLEMENTED** and unit-tested | `src/tenancy.ts` (`parseTenantTier`, `resolveTenantTier`, `requireTier`) |
| `TenantTierSource` interface and the D1-backed source | **IMPLEMENTED** and unit-tested: the routing table source is `migrations/0004_tenants.sql` and the lookup is `d1TenantTierSource` in `src/tenant-router.ts`. The migration is **NOT APPLIED**, no production routing records exist, the lookup is **NOT YET CONNECTED** to `resolveTenant` or the MCP request lifecycle, and the remote `read_replication` setting is **NOT VERIFIED** | `src/tenancy.ts`; `src/tenant-router.ts`; `test/tenancy/routing.test.ts` |
| `tenantKey(ctx, ...parts)`, `tenantObjectName(ctx)`, `TenantEnvelope` | **IMPLEMENTED** and unit-tested | `src/tenancy.ts`; `test/tenancy/helpers.test.ts` |
| Membership and role re-queried in application code on every request | **VERIFIED** in code and tests: non-session D1 reads, documented as primary-executed; a live revocation test remains **NOT VERIFIED** | `src/identity.ts`; `test/tenancy/identity.test.ts`; `test/tenancy/tier.test.ts` |
| Primary-read consistency for authorization queries | **VERIFIED by documentation and source** for non-session reads; a live revocation test and the remote `read_replication` setting are **NOT VERIFIED** | Every membership, role and routing read is `prepare().bind()` without `withSession`; `test/tenancy/primary-reads.test.ts`; see §8.1 |
| D1 `tenants` migration | **IMPLEMENTED** as source only (`migrations/0004_tenants.sql`); it was never applied to any database | Table schema, checks and the `organization` foreign key |
| D1 routing record reader and D1 tier source | **IMPLEMENTED** and unit-tested with a fake D1 | `src/tenant-router.ts`; `test/tenancy/routing.test.ts` |
| Symbolic database router | **IMPLEMENTED**, unit-tested, and connected to `forTenant` | `routeTenantDatabase`; `src/tenant-db.ts`; `test/tenancy/routing.test.ts`; `test/tenant-db.test.ts` |
| Tenant database boundary | **IMPLEMENTED**: `forTenant` is the only production entry; the raw helpers require a routed binding | `src/tenant-db.ts`, `src/sales-db.ts`; `test/tenancy/tier.test.ts` |
| Company tools (`list_my_companies`, settings, invite, remove) | **IMPLEMENTED** | `src/server.ts`, `src/company-settings.ts`; `test/tenancy/identity.test.ts`, `test/tenancy/settings.test.ts` |
| Invitation acceptance page | **IMPLEMENTED** (browser page, not MCP) | `src/pages.ts`, `src/routing.ts`; `test/invitation-page.test.ts` |
| `TENANT_KV` binding | **DECLARED** with a pending namespace ID; cache only, never authorization | `cloudflare.config.ts` |
| `company_settings` migration | **IMPLEMENTED** as source only (`db/migrations/0008_company_settings.sql`); not applied to any database | RLS policy, connector grants and self-check |
| Invitation expiry, existing-member and owner-role guards; conditional removal | **IMPLEMENTED** and unit-tested | `src/server.ts`, `src/pages.ts`, `src/auth.ts`; `test/tenancy/identity.test.ts`, `test/invitation-page.test.ts` |
| Organization-to-tenant routing provisioning | **IMPLEMENTED** and unit-tested; D1 migration `0006` is source only (not applied remotely) | `migrations/0006_organization_tenant_provisioning.sql`; `test/tenancy/identity.test.ts` |
| Expired invitation cleanup and uniqueness-conflict translation | **IMPLEMENTED** and unit-tested; unique indexes still pending | `src/invitations.ts`, `src/index.ts`, `src/auth.ts`, `src/server.ts`, `src/pages.ts`; `test/invitation-cleanup.test.ts` |
| Per-company SSO (README Prompt 6, **OPTIONAL**) | **IMPLEMENTED** by the existing SSO plugin (organization-linked providers, member-only provisioning) and now documented; a two-company provider test was added. Real OIDC sign-in **NOT VERIFIED** | `src/auth.ts`, `src/sso.ts`; `test/sso.test.ts` |
| Tier resolution in the request path | **IMPLEMENTED**: `resolveTenant` reads the D1 routing record through the reader `mcp-auth.ts` supplies | `src/identity.ts`, `src/mcp-auth.ts`; lifecycle tests in `test/tenancy/identity.test.ts` |
| Hyperdrive bindings (`shared`, `enterprise`) | **NOT CONFIGURED** | No binding was added to `cloudflare.config.ts`; no ID was invented |
| Cross-tenant database suite | **NOT IMPLEMENTED** | Only unit tests for identity, helpers and routing exist |

## 3. The three tenancy models

Two different "tenancy models" appear in the bootcamp, and both matter here.

**Sign-in tenancy** (Chapter 18, how the connector is deployed) **[BOOK 18.9]**:

1. One shared connector, one address; the company is a claim in each token.
2. One address per company, same code; a token made for one address is refused at another.
3. One full deployment per company: its own address, keys, sign-in server and data.

Stockroom uses model 1 for sign-in: one MCP deployment, company in the token. The enterprise
retailer's "own sign-in" is handled by SSO linked to its organization, not by a second deployment.

**Data tenancy** (Chapter 19, how business rows are stored) **[BOOK 19.7]**:

1. **Shared tables with RLS.** One set of tables; every row carries `org_id`; policies compare it
   with the company set in the transaction.
2. **Schema per tenant.** One named set of tables per company; the connection's schema setting
   decides which one a query reads.
3. **Database per tenant.** Each company has its own database (or its own Neon project).

## 4. Comparison

The comparison below combines the book's table **[BOOK 19.7]**, Neon's multitenancy guide
**[DOCS]** and engineering judgement **[REC]**. Judgement entries are marked.

| | Shared tables + RLS | Schema per tenant | Database (project) per tenant |
| --- | --- | --- | --- |
| Isolation | Logical: rows filtered by policy **[BOOK]** | Medium: tables separated, same database **[BOOK]** | Strongest: separate database, compute and roles **[BOOK][DOCS]** |
| Security boundary | RLS policy + app filter; a forgotten filter still sees only its company **[BOOK]** | The connection's schema setting; a forgotten filter reads whichever schema is set **[BOOK]** | The connection target; a forgotten filter reads whichever database was opened **[BOOK]** |
| Operational complexity | Lowest: one database, one migration **[BOOK]** | High: thousands of schemas strain the catalog **[BOOK]** | Higher: one database, role, Hyperdrive config and backup policy per tenant **[DOCS]** |
| Cost per extra company | A few rows **[BOOK]** | A set of tables **[BOOK]** | A database, often with its own compute **[BOOK]**; scale-to-zero keeps idle projects cheap **[DOCS]** |
| Migrations | Run once **[BOOK]** | Run once per company **[BOOK]** | Run once per database; needs automation **[DOCS]** |
| Scaling | One company's heavy queries slow the others (noisy neighbour) **[BOOK]** | Catalog growth; still one compute **[BOOK]** | Each project scales independently **[DOCS]** |
| Backup / recovery | Whole database restored together **[BOOK]** | Whole database | Per-project PITR, independent of the fleet **[DOCS]** |
| Suitable for small distributors | **Best fit** **[REC]** | Possible but heavier than shared **[REC]** | Over-provisioned **[REC]** |
| Suitable for enterprise customers | Weaker: all tenants in one database **[REC]** | Middle ground **[REC]** | **Best fit**: compliance, region, independent PITR **[DOCS][REC]** |

What the sources say in their own terms:

- **[BOOK 19.7]** Start every company in shared tables. Move one out only for a reason you can
  write down: a contract, regional data, size, or a backup schedule.
- **[DOCS, Neon multitenancy]** Neon recommends a project per tenant for strong isolation,
  regional compliance and per-customer point-in-time recovery. It notes shared schema is a common
  starting point but becomes harder to govern and tune as the fleet grows.

## 5. Hybrid architecture decision

**DECIDED (by the bootcamp's Step 07 README and AGENTS.md).**

```mermaid
flowchart LR
  C[Claude / ChatGPT] -->|bearer token| W[One MCP Worker<br/>learn-mcp-step-07]
  W --> V[Verify token<br/>signature, issuer, audience, expiry]
  V --> I[Identity from claims<br/>sub, azp, org_id]
  I --> M[Current membership and role<br/>from D1, every request]
  M --> T[Trusted tenant record<br/>tier for this org]
  T --> R{Tenant router<br/>the only place that chooses}
  R -->|shared tier| S[Shared Neon database<br/>shared tables + RLS<br/>shared Hyperdrive]
  R -->|enterprise tier| E[Dedicated Neon database<br/>same schema + same RLS<br/>dedicated Hyperdrive]
```

- Most companies: shared database, shared tables, RLS, one shared Hyperdrive configuration.
- Enterprise companies: a dedicated database with the same schema, the same numbered
  migrations, the same RLS policies and its own Hyperdrive configuration.

**Why tools must never decide which database to use [REC].**

1. A tool sees the model's arguments, and the model can be steered by any text it reads. If a
   tool chose a database from an argument, prompt injection could choose another company's
   database.
2. The choice must be made once, from trusted data, and tested in one place. Copies of
   `if (tier === "enterprise")` in every tool are copies of a security decision, and one will
   eventually be wrong (this is Step 07's practice question 13).
3. The tier is a property of the company, not of the call. A tool that never sees it cannot leak
   it, and cannot behave differently between tiers.

The router therefore takes the verified context, looks up the company's tier in a trusted store,
and returns a transaction already scoped to that company. Tools receive the same interface in
both tiers.

## 6. Tenant request lifecycle

**DECIDED for steps 1 to 5 (already in the Step 06 code), PROPOSED for the tier step.**

```mermaid
sequenceDiagram
  participant Client as MCP client
  participant Worker as Worker
  participant D1 as D1 sign-in database
  participant Store as Trusted tenant store
  participant Router as Tenant router
  participant DB as Shared or dedicated Neon

  Client->>Worker: MCP request with bearer token
  Worker->>Worker: 1. Verify signature, issuer, audience, expiry
  Worker->>Worker: 2. Extract sub, azp, org_id claim
  Worker->>D1: 3. Re-check current membership
  D1-->>Worker: member row or none
  Worker->>Worker: 4. Resolve current role
  Worker->>Store: 5. Resolve tier for this org
  Store-->>Worker: shared or enterprise, or none
  Worker->>Router: 6. Attach context to this request
  Router->>DB: Open transaction, set_config tenant, run tool
  DB-->>Client: This company's rows only
  Note over Worker: 7. Any failure above refusals closed: 401, 403 or 503
```

Current implementation **[CODE]**:

1. `requireMcpAuth` (in `src/mcp-auth.ts`) verifies the token.
2. `identityFromClaims` (`src/identity.ts`) reads `sub`, `azp`/`client_id`, the company claim
   (`https://learn-mcp.example/claims/org_id`) and scopes.
3. `resolveTenant` re-reads the `member` row from D1 on every request.
4. The role comes from that row; unknown roles are refused.
5–6. `withTenant` attaches the context to `AuthInfo.extra.tenant`; `createServer` reads it with
   `tenantFromAuthInfo`.
7. A `TenantContext` that is missing or malformed throws `IdentityError`, which is answered with
   a stable reason code and no token content.

**Freshness caveat.** Items 3 and 4 re-query D1 in application code with ordinary non-session
queries. Cloudflare documents non-session D1 queries as executing on the primary even when read
replication is enabled, so no replica can serve them. Do not move these reads into a D1 session
unless it is pinned with `withSession("first-primary")`, and never use KV as an authorization
source. A live two-organization revocation test remains **NOT VERIFIED**.

What Step 07 adds **[REC]; IMPLEMENTED in Prompts 3 to 5**:

- The tenant record lookup (step 5), which yields `tier` plus the database binding name.
- `tier` added to the context. It is resolved from the trusted store, never from the token,
  header or input.
- A router that maps the context to one of the configured database bindings.

The model never supplies tenant identity, role, tier or routing. A user in several companies
reconnects and picks the company on the consent screen; no tool switches organizations
**[BOOK 18.10][REC]**.

## 7. Tenant context and helper interfaces

**Current type [CODE, `src/identity.ts`]:**

```ts
type TenantContext = {
  userId: string;
  clientId: string;
  orgId: string;
  scopes: string[];
  role: "owner" | "admin" | "member";
};
```

**Proposed extension [REC], not implemented:**

```ts
type TenantTier = "shared" | "enterprise";

type TenantContext = {
  orgId: string;      // from the verified token, proven against membership
  userId: string;     // from the verified token
  role: Role;         // read fresh from D1 on this request
  tier: TenantTier;   // from the trusted tenant record, never the token
  clientId: string;
  scopes: string[];
};
```

### Helper interfaces

```ts
// Company-scoped storage key, e.g. tenantKey(ctx, "settings")
//   -> "org:<orgId>:settings"
tenantKey(ctx: Pick<TenantContext, "orgId">, ...parts: string[]): string;

// Durable Object name. Company-wide state: "org:<orgId>".
// Per-user state: "org:<orgId>:user:<userId>".
tenantObjectName(ctx: Pick<TenantContext, "orgId" | "userId">): string;

// What every background message, Workflow run, task or event carries.
type TenantEnvelope = {
  orgId: string;
  userId: string;
  requestId: string;
};
```

**[REC] Rules for the helpers:**

- Every key starts with the company. A key with no company prefix is a bug, not a default.
- The helpers only accept a context, never a raw string from a tool argument.
- `requestId` is generated or taken from the request's own metadata, never from tool input.
  Today no request id exists in the code **[CODE]**, so the tenant module will have to create
  one (assumption: `crypto.randomUUID()`).
- The existing `tenantKey({ orgId, userId })` returns `org:<orgId>:user:<userId>` and keys the
  per-tenant MCP handlers in `src/notifications.ts` **[CODE]**. That use must keep its current
  meaning, because it isolates each tenant's `subscriptions/listen` bus. The variadic
  company-scoped form is a different key space, so the handler key should be renamed
  (`tenantHandlerKey`) or kept as a separate function when this is implemented. Changing it
  silently could let two companies share a notification bus.

**IMPLEMENTED (Prompt 3).** The company-scoped helpers live in `src/tenancy.ts`:
`tenantKey(ctx, ...parts)` joins `org`, the encoded company and each encoded part with `:`;
`tenantObjectName(ctx)` returns `org:<encoded company>`; `tenantEnvelope(ctx)` returns a frozen
`{ orgId, userId, requestId }` with a server-generated UUID. Each segment is percent-encoded, so
a `:` or `%` inside an identifier can never be confused with the delimiter, and empty,
whitespace-only, non-string or oversized segments are refused. `TenantContext.tier` is validated
when a context is re-read (`tenantFromAuthInfo`), and `requireTier` refuses a missing or unknown
tier. The notification handler key in `src/identity.ts` is unchanged, and a test locks its shape
(`org:<orgId>:user:<userId>`).

The tier is **not** wired into the request path yet: `resolveTenant` returns `tier: null`, and
the D1 lookup that will fill it is the unresolved integration point.

## 8. Trusted database routing

The router needs one row per company: which tier it is on, and which binding (or connection)
holds its data. The location of that row is a security decision.

### Options

| Option | Security | Availability | Consistency | Permissions | Failure modes | Operational complexity |
| --- | --- | --- | --- | --- | --- | --- |
| **Shared Neon table** (`tenants` under RLS) | Good if RLS is forced; the connector needs only SELECT | Bad: enterprise requests need the shared database just to learn they are enterprise, so one shared outage stops every tier | Strong (Postgres) | Owner migrates; connector reads | Missing row, stale row, RLS misconfigured on the routing table itself | Medium: one more migration and RLS policy, plus a shared connection before routing |
| **D1 sign-in database** | Good: already the authority for membership; only the Worker holds `AUTH_DB`; parameterized by verified `orgId`; no model access | Same dependency every request already has (membership check), so no new one | Non-session reads execute on the primary even when read replication is enabled **[DOCS D1 read replication]**. Any session must be pinned with `first-primary`. The remote setting is **NOT VERIFIED** for the live database | Worker reads; migrations and admin scripts write | Missing row must fail closed; a stale row routes to the wrong database | Low: one table and one migration beside `organization`/`member` |
| **KV** | Weak for routing: no transactions, account-wide namespace | Good | Eventually consistent, up to about 60 seconds **[DOCS, Workers KV]** | Worker binding | A tier change or removal is not seen at once; a wrong route could persist a minute | Low but unsafe |
| **Worker configuration only** | Good (code review), but no runtime administration | Deployed with the Worker | Exact (a deploy) | Whoever can deploy | Every tenant change needs a code change and deploy | High churn |
| **Separate control-plane service** | Depends on the service | Another dependency | Depends | Another credential | Another system to secure | Out of scope: new technology |

**DECIDED (Prompt 3): D1, the sign-in database.** The user approved it. The evidence supports
it for this project:

- Membership and role already come from D1 on every request **[CODE]**, so the router adds no
  new dependency or credential.
- The enterprise tier's availability should not depend on the shared database it is meant to be
  isolated from.
- Routing changes (moving a company to enterprise) are rare administrative writes.

Two hard requirements remain part of the design:

1. The `tenants` row stores a **symbolic binding name**, never a host, connection string or
   password.
2. Membership and routing reads stay ordinary non-session D1 queries, which Cloudflare
   documents as executing on the primary even when read replication is enabled **[DOCS]**. If a
   session is ever introduced, it must be pinned with `first-primary`. The remote
   `read_replication` setting is **NOT VERIFIED**.

The D1 table is now **IMPLEMENTED as source only** (`migrations/0004_tenants.sql`). It has not
been applied to any database, and no routing row exists anywhere.

### 8.1 The routing table and the fail-closed router

**IMPLEMENTED (source only, Prompt 4).**

The `tenants` table in the D1 sign-in database:

| Column | Meaning |
| --- | --- |
| `org_id` | The company: Better Auth's `organization.id`. Primary key, with a foreign key to `organization(id)` and `ON DELETE CASCADE`, written after checking the actual Better Auth schema. |
| `tier` | `shared` or `enterprise`, enforced by a CHECK. |
| `database_binding` | A **symbolic** binding name (non-empty), such as `SHARED_DB` or `ENTERPRISE_DB`. Never a URL, host, password or connection string. |
| `createdAt`, `updatedAt` | Timestamps, following the Better Auth table convention. |

**What the routing fields mean.** `tier` says which isolation model the company is sold.
`database_binding` says which logical connection serves it. The router validates that the two
agree: `shared` must be `SHARED_DB`, `enterprise` must be `ENTERPRISE_DB`. The Worker's
`cloudflare.config.ts` will map each symbolic name to a Hyperdrive binding; Hyperdrive holds the
credential. Moving an enterprise company to another database is therefore a configuration
change plus one routing row, never a change to tool code.

**Shared versus enterprise routing.**

- Shared company: record `shared` + `SHARED_DB` -> the shared Hyperdrive binding.
- Enterprise company: record `enterprise` + `ENTERPRISE_DB` -> the enterprise Hyperdrive binding.

**Fail-closed behavior, all unit-tested:** missing routing record; unknown tier; unknown
symbolic binding; missing shared binding; missing enterprise binding; shared tier paired with
the enterprise binding; enterprise tier paired with the shared binding; a record that belongs to
another company; a D1 read error; an invalid stored row (empty binding, bad tier). An enterprise
company can never fall back to the shared binding, and error messages name no credential, host
or SQL.

**Provisioning is atomic (IMPLEMENTED, local tests).**
`migrations/0006_organization_tenant_provisioning.sql` backfills every existing company with
`INSERT OR IGNORE` (so an enterprise tier and binding are never overwritten) and adds an
`AFTER INSERT` trigger on `organization` that inserts the shared routing row in the same
statement. A company therefore cannot exist without exactly one routing row, and a failed
routing insert aborts the company insert. The trigger defaults to `shared`/`SHARED_DB`;
enterprise assignment stays an operator `UPDATE` on `tenants`, never a tool input. The migration
is **not applied** to the remote D1 database yet.

**The D1 primary-read rule.** Membership, role, tier and routing reads use ordinary non-session
D1 queries (`db.prepare(...).bind(...)`). Cloudflare documents that read replication is only used
through the D1 Sessions API, so non-session queries execute on the primary even when read
replication is enabled **[DOCS D1 read replication]**. Do not move these reads into a session
unless it is pinned with `withSession("first-primary")`. KV must never become an authorization
source or cache for membership, role or tier. A live two-organization revocation test remains
pending, and the remote `read_replication` setting is **NOT VERIFIED** until a real Step 07 D1
database exists and can be inspected. `test/tenancy/primary-reads.test.ts` fails if an
authorization-sensitive module introduces `.withSession(`.

**Wired in Prompt 5.** `resolveTenant` reads the routing record with the verified company ID
through `readTenantRoutingRecord` (the same D1 lookup `d1TenantTierSource` exposes), and
`mcp-auth.ts` supplies that reader on every authenticated request. `forTenant` calls
`routeTenantDatabase` with the record from the context, so tools keep calling one helper and never
see the tier. The enterprise Hyperdrive binding is still **not configured** in
`cloudflare.config.ts` (no ID is invented), so an enterprise company is refused until it exists;
no production routing records exist and the migration is unapplied.

Whatever the location: the router reads it with the verified `orgId` as a parameter, treats an
unknown or missing row as a refusal (never as "default to shared"), and never accepts a
database or binding name from anywhere but that trusted record.

### 8.2 The one tenant-scoped database boundary

**IMPLEMENTED (Prompt 7).**

- `forTenant(ctx, run, options)` in `src/tenant-db.ts` is the required entry point for
  tenant-scoped business database access. It is the only production path that opens a business
  database connection.
- `withBusinessClient`, `withBusinessDatabase` and `withWritableBusinessDatabase` in
  `src/sales-db.ts` are internal implementation details, not tool-facing APIs. They accept a
  `RoutedTenantDatabase` (the router's result), not raw bindings, so a bare `env.HYPERDRIVE`
  cannot be passed by accident. Tests may call them with a routed fixture.
- No MCP tool opens a business database connection directly: tool handlers in `src/server.ts`
  reach the database only through `forTenant` (`runBusinessTool`).
- Any future database access path (a new tool, a widget, a queue consumer, a Workflow) must
  preserve verified tenant routing and the transaction-scoped `app.tenant_id` setting. A path
  that bypasses them repeats the mistake this boundary exists to prevent.
- This is a source-level boundary. TypeScript narrows what a caller can pass; it does not prove
  production security. The D1 replica setting, the Hyperdrive resources and the dedicated
  database remain **NOT VERIFIED**.

## 9. Shared and dedicated database strategy

### Shared tier

- One Neon branch (`step-07` from `step-06` **[ASSUMPTION: branch strategy per AGENTS.md]**),
  shared tables, RLS forced on every business table, `stockroom_app` as the runtime role.
- One Hyperdrive configuration with query caching **off**, bound as `HYPERDRIVE`.
- Every tool call is one transaction with `set_config('app.tenant_id', $1, true)`
  **[CODE]**.

### Enterprise tier

**Approved design, not provisioned infrastructure.** The comparison:

| Topology | Isolation | Roles | Migrations | Hyperdrive | Backup / recovery | Cost |
| --- | --- | --- | --- | --- | --- | --- |
| **Separate Neon project** | Strongest: own compute, roles, network endpoint **[DOCS]** | Own role and password; no inherited memberships | Needs the project's connection string and the all-tenant script | One config per project | Independent PITR per customer **[DOCS]** | One project per enterprise customer; scale-to-zero keeps idle ones cheap **[DOCS]** |
| **Separate database in the existing project/branch** | Weakest: same compute and cluster; shared roles | The connector role exists cluster-wide, so the same role (and password) reaches both databases | Same connection, simpler script | One more config pointing at the same host with a different database | Restoring the branch restores every company's database together | Cheapest |
| **Separate Neon branch** | Medium: own compute endpoint and PITR, but a copy-on-write copy of the parent, including its rows and its roles/passwords **[DOCS: a new branch keeps the parent's roles and passwords]** | Roles are copied from the parent; passwords must be rotated | Its own connection string; migrations run again | One config per branch | Independent PITR per branch; counts against the 10-branch limit | Low |

**DECIDED for the bootcamp (Prompt 3): a separate database in the Step 07 Neon project.** The
user approved it. It is feasible today because the `stockroom_app` role already exists on the
cluster, so no new credential has to be provisioned, and it is a genuine second database for
demonstrating routing and per-database migrations. Its recorded limitation: it shares compute
and PITR with the shared database, so it is **not** enterprise-grade isolation.

**Still OPEN for production:** a separate Neon project is the only topology that gives an
enterprise customer its own compute, roles, backups and PITR, and no copy of anyone else's rows
**[DOCS]**, but it needs a new runtime role and password on that project. That is blocked on the
credential decision (§5 and §16). A separate branch is not recommended: it starts as a copy of
the shared data and inherits the parent's role passwords.

**Status update (2026-12-19):** this is no longer only a design decision. The enterprise
Hyperdrive binding is configured in `cloudflare.config.ts` and bound by the deployed Worker
version (verified through the Cloudflare API on 2026-12-18), and the learner's recorded live
routing check showed an enterprise request executing on `stockroom_enterprise` as
`stockroom_app`. That routing check is user-reported and was not independently reproduced.
The dedicated database's provisioning details are operator-side and are not recorded in this
repository.

### Provisioning a runtime role

Every database needs a least-privilege login role (today's `stockroom_app`) with a password that
never enters source control. Migration `0005_connector_role.sql` creates the role **without a
password** and assumes it already exists **[CODE]**. How Step 06 set its password is not recorded
anywhere in the repository. **OPEN.** The plan must be agreed before a dedicated database is
created; it likely involves `ALTER ROLE ... PASSWORD` run by the owner in the learner's own
terminal, with the value pasted into the Hyperdrive request and `.dev.vars` by hand.

## 10. Company settings and membership management

**IMPLEMENTED (Prompt 5)** as MCP tools; the invitation acceptance is a browser page, not a tool.

| Tool | Who may call it | What it does | Annotations |
| --- | --- | --- | --- |
| `list_my_companies` | Any authenticated member | Lists only the caller's own memberships from D1 (company name, role, tier if approved to show it). The result says to reconnect to work in another company; there is no switch tool. | `readOnlyHint: true` |
| `get_company_settings` | Any member of the company | Reads the settings row for the caller's company (through RLS) and caches it in KV | `readOnlyHint: true` |
| `update_company_settings` | **Owner or admin** | Validates and writes currency, fiscal year start and sales threshold in one transaction, then clears the KV cache | `readOnlyHint: false`, `destructiveHint: false`, `idempotentHint: true` |
| `invite_member` | **Owner or admin** | Creates an invitation for an email with a role through Better Auth's adapter, inside the verified company | `readOnlyHint: false`, `destructiveHint: false` |
| `remove_member` | **Owner or admin** | Removes a membership (and any pending invitations or sessions as decided) | `readonlyHint: false`, `destructiveHint: true` |

Role rules: `canManageMembers(role)` already returns true only for `owner` and `admin`
**[CODE]**. Members may read settings and member-visible data but not change membership,
settings or roles. A refused call returns a clear 403-style tool error, never another company's
data.

Settings fields **[REC]**:

- `currency`: an ISO 4217 code, uppercase, validated against a fixed list or pattern.
- `fiscal_year_start`: a month (1–12) or a date, one representation.
- `sales_threshold`: a non-negative decimal with a bound, stored as a fixed-scale value, never a
  float for money.

Defaults: a company without a settings row is a loading error, not a silent shared default
**[BOOK 19.11]**. The row is created when the company is created (or by a migration script).

### Access revocation

- **Removed member:** their token may still be valid, but the next request's D1 membership check
  finds no row, so `resolveTenant` refuses with `not_a_member` (403) **[CODE]**.
- **Demoted admin:** the next request reads the new role from D1, so an admin-only tool refuses
  **[CODE]**.
- **Refresh tokens:** this server grants no `offline_access` and issues no refresh tokens
  **[CODE]**, so there is nothing to delete; the per-request check is the enforcement
  **[BOOK 18.14 notes that a token can outlive membership for its remaining lifetime, and
  Step 07 closes that gap by checking every request]**.

Both revocation bullets rely on ordinary non-session D1 reads, which Cloudflare documents as
executing on the primary even when read replication is enabled. A live two-organization
revocation test remains **NOT VERIFIED**; do not claim it has passed.

### Invitation acceptance limitation

Better Auth's organization plugin normally emails an invitation link, and accepting it requires
a signed-in session whose email matches the invitation **[DOCS, Better Auth organization]**.
This server **sends no email** **[CODE: no email provider is configured]**. So:

- `invite_member` only creates the invitation row and returns its details to the admin.
- The invitee accepts on a signed-in page of the server (not through an MCP tool), and only if
  their session's email matches the invitation.
- The `requireEmailVerificationOnInvitation` option should be considered (set to true) so an
  unverified email cannot accept **[DOCS]**.
- This limit is a property of the design, not a solved problem, and is recorded here as the
  README requires.

### Invitation and removal hardening (Phase 1, IMPLEMENTED)

- An **expired** pending invitation is cancelled first (Better Auth's own `canceled` status),
  then a new invitation is inserted. It can no longer block a re-invite forever. The 48-hour
  expiry is unchanged, and an expired row is never made valid again. The cancellation matches
  the invitation ID, the verified company and `status = 'pending'`; a zero-row cancellation is
  refused rather than followed by a possible duplicate.
- Acceptance refuses a signed-in user who is **already a member** of the invitation's company,
  so acceptance cannot add a second membership row or change an existing member's role.
- An invitation can never grant **owner**: the invite tool offers only `member`/`admin`, the
  page refuses an owner-role row, and the organization hook `beforeAcceptInvitation` refuses it
  on every acceptance path.
- `remove_member` repeats its authorization **inside the DELETE**: the caller must still be
  owner/admin, nobody removes themselves, an admin cannot remove an admin or an owner, and the
  last owner is protected. Role tests match whole comma-separated role tokens (Better Auth's
  storage form), so a multi-role value such as `owner,admin` still counts as an owner and
  `co-owner` does not. This closes the check-then-delete TOCTOU window for the role values this
  server writes.
- **Remaining races** that only database constraints can close (Phase 2): two concurrent
  invitations for one company and email, and two concurrent membership creations (acceptance
  or SSO) for one user and company.

### Phase 2 application compatibility (IMPLEMENTED; indexes still pending)

- Expired pending invitations are marked `canceled` (history kept) by the existing daily
  scheduled handler, idempotently, and by the organization hook `beforeCreateInvitation` right
  before Better Auth's own endpoint inserts a replacement. Resend is untouched: it updates the
  same row and never reaches that hook.
- The custom invite tool still cancels the expired row itself, scoped by invitation ID, company
  and pending status, and refuses if the cancellation changed no row.
- A uniqueness conflict is translated into a clear conflict message in `invite_member` and on the
  acceptance page; raw database text is never returned. This branch is only reachable once the
  unique indexes exist.
- SSO provisioning already checks for an existing membership and returns early, preserving the
  role. Its check-then-insert race cannot be intercepted through a supported API, so a
  unique-index violation there would fail that sign-in (a retry then finds the member).
  Documented limitation, not solved.
- Still required: the two D1 unique indexes, a duplicate preflight and human-reviewed cleanup.
  The application does not claim to prevent duplicates.

### Per-company SSO (README Prompt 6, OPTIONAL)

**How it differs from the step 4 setup.** Step 4 added Better Auth SSO to the sign-in server: an
employee's identity provider authenticates them to Stockroom. Step 7 binds each provider to one
organization, so a company's staff who sign in through its provider are provisioned into *that*
company.

**Ownership and authorization (IMPLEMENTED, tested).**
- `/sso/register` requires `organizationId`, and Better Auth checks it against the caller's
  current organization membership and owner/admin role; member and cross-tenant attempts are
  refused.
- `src/sso.ts` refuses caller-supplied `userId`, `orgId`, `organization`, `role`/`roles`,
  `tenant` aliases, caller-set domain verification, wildcard or URL domains, PKCE off and
  `offline_access`.
- Sign-in cannot choose an organization; the provider determines it.
- Each provider row is bound to its own organization. A test registers one provider for company
  A and one for company B, asserts each row keeps its own `organizationId` and issuer, and
  asserts A's administrator cannot register a provider for B (no row is created).

**Provisioning (source-verified; live OIDC not executed).** The SSO plugin's `assignOrganization`
targets `provider.organizationId` only, returns early when the user is already a member (the role
is preserved), skips when a pending invitation exists, and creates the member with
`defaultRole: "member"` (no `getRole`). No owner/admin role comes from identity claims.

**Two-company behavior.** A user who belongs to two companies keeps both memberships; SSO
through A's provider provisions only A. The MCP connector's company is still the one in its
token, chosen at connect, so the user reconnects to work in B. The plugin never switches the
connector's tenant.

**Verification.** Tests cover registration isolation, cross-tenant denial, update/delete
authorization, and role preservation. OIDC authentication itself is **NOT executed**: no real
identity provider is configured, and no mocked OIDC sign-in is claimed as real verification.

**External prerequisites for live verification (user-provided):** an OIDC issuer URL, a client
ID and a client secret, with the redirect URI `https://<worker-origin>/sso/callback/<providerId>`
registered at the IdP (taken from the installed plugin).

## 11. KV isolation

**IMPLEMENTED (Prompt 5); the binding is `TENANT_KV`.** The namespace exists in the Cloudflare
account (`e11668aea9a544db87fb8e1cb92b3a31`, title `learn-mcp-step-07-tenants`; verified
2026-12-18), and the deployed Worker binds the same ID. The local test runtime simulates KV.

- **Key:** `org:<orgId>:settings`, built only by `tenantKey(ctx, "settings")`.
- **Value:** the validated settings object plus a schema version and the time it was cached.
- **Invalidation:** `update_company_settings` deletes the key in the same request that commits
  the database write. A read after a miss reloads from Neon and repopulates.
- **Trusted context:** the key is built from `ctx.orgId` only. If the context is missing, no key
  is built and the call fails; there is no default prefix.
- **Failure behavior:** KV is a cache, never the source of truth. A KV failure falls back to
  Neon (and still returns the right company's data), or fails closed. Authorization decisions
  (role, membership, tier) are never cached in KV: D1 is read on every request.
- **Staleness:** KV is eventually consistent across locations **[DOCS]**, so a stale entry after
  an update is possible; the delete-on-write plus a short TTL bounds it. This is why settings
  are low-risk to cache and roles are not.

## 12. Security boundaries

**Required properties [BOOK 18.12, 19.9, 19.10, 19.12, F9, F7][REC]:**

1. Every request is authenticated with a verified token (signature, issuer, audience, expiry).
2. Membership and the current role are checked against the database on every request.
3. No model-controlled organization or user ID is accepted by any tool, header or route.
4. The tenant context is request-scoped: no module-level variable or cache holds a tenant.
5. The tenant setting is transaction-scoped: `set_config(..., $1, true)`, never a session `SET`.
6. RLS policies use both `USING` and `WITH CHECK` with the same tenant predicate.
7. RLS is enabled and forced on every protected table.
8. The runtime role is `NOBYPASSRLS` and not a superuser; the connector-role guard enforces this.
9. The runtime role is least privilege: no schema changes, no `TRUNCATE`, no update/delete it
   does not need.
10. Routing uses only the trusted tenant record, never input.
11. Routing fails closed: unknown or missing tenant rows are refused.
12. A foreign row looks exactly like a missing one ("not found"), never "you don't have access".
13. Every KV, Durable Object, queue, Workflow, task and event name carries the company.
14. A removal or demotion takes effect on the next request.
15. Tools, resources and prompts all go through the same tenant context and checks.

**Known verification gaps from Step 06. These are gaps, not failures and not successes:**

- **Deployed runtime database identity:** source inspection is consistent with the Worker
  reaching Neon through the `HYPERDRIVE` binding, but the deployed build's identity and
  bindings were not observed. **NOT VERIFIED.**
- **Live Hyperdrive binding and runtime role:** the config ID bound to the deployment, and the
  role its connections authenticate as, are dashboard facts not seen from source.
  **NOT VERIFIED.**
- **Second organization for a live cross-company test:** none was available, so the live check
  was not performed; isolation rests on the rolled-back data matrix. **NOT VERIFIED.**
- **Production restore:** PITR availability (6-hour window) is verified in the console, but no
  restore was performed, no snapshot exists and no schedule is set. **NOT VERIFIED.**
- **Primary-read D1 consistency:** the membership and future routing reads use ordinary
  non-session D1 statements, which Cloudflare documents as primary-executed. A live
  two-organization revocation test and the remote `read_replication` setting are **NOT
  VERIFIED**. KV is not an authorization source.

Step 07 must not claim these are solved. It can close them only with live evidence, recorded.

## 13. Migration strategy

**DECIDED [AGENTS.md]: the same numbered migrations run on the shared and dedicated databases.**

- **History:** each database keeps its own `schema_migrations` table (created by the runner).
  A version is recorded in the same transaction that applied it **[CODE, `src/migrations.ts`]**.
- **Ordering:** numeric prefix, ascending; duplicate versions are refused **[CODE]**.
- **Applying to all tenants:** one script reads the tenant list from the trusted store, and for
  each tenant opens the owner connection (from the learner's `.dev.vars` or environment, never
  the repo) and runs `runMigrations`. It reuses `src/migrations.ts`; it does not reimplement it.
- **Drift detection:** after a run, compare each database's recorded versions with the file
  versions. A database *behind* is a failure to report; a database *ahead* (a version with no
  file) stops the run, because the code is older than the data.
- **Partial failure:** each migration is its own transaction. If one fails it is rolled back,
  not recorded, and the script reports the tenant and version and exits non-zero. It never
  reports success for a fleet with one failed database.
- **Retry safety:** applied versions are skipped, so retrying only re-runs the failed and later
  migrations. Migrations must stay additive and re-runnable where they touch cluster-wide
  objects: `0005` already uses `IF NOT EXISTS` and re-grants **[CODE]**.
- **Post-migration verification:** on each database, check the version count and gaps, that
  every business table has RLS enabled and forced with both policy clauses, that every `org_id`
  has the non-empty check, and that the runtime role is `NOBYPASSRLS` with only the expected
  grants **[CODE: the patterns exist in 0005/0006/0007 and the data matrix]**.

Company settings arrived as `db/migrations/0008_company_settings.sql`: RLS enabled and forced,
its own tenant policy with `USING` and `WITH CHECK`, connector grants for SELECT/INSERT/UPDATE
only, and a self-check. It **is applied** on the two scratch databases used by the cross-tier
tests (each `schema_migrations` holds versions 1 to 8, and the forced RLS, policy and grants
were verified from the catalogs). Whether the production branch has it applied was not
verified. A row-level cross-tenant matrix entry for it in the disposable-database suite is
still pending.

### Running the all-tenant migration (IMPLEMENTED; never executed)

`npm run db:migrate:tenants` runs `scripts/db-migrate-tenants.ts`. The tenant list lives in D1,
but a Node script has no Worker binding and the routing table holds no credentials, so the
operator exports one owner connection string per symbolic binding:
`TENANT_DATABASE_URL_SHARED_DB`, `TENANT_DATABASE_URL_ENTERPRISE_DB`, and so on. The script
sorts the bindings, applies the same `db/migrations/` sequence to each with the existing runner,
takes a PostgreSQL advisory lock per database so two runs cannot migrate one database at once,
prints binding names and counts only (never a connection string), and exits non-zero if any
tenant fails. Limitation: it cannot prove every D1 tenant was exported; the routing table
remains the source of truth. It was **not executed** against any database.

### Execution order and pre-checks (prepared, not run)

1. **D1:** confirm the database name and migration history, record a Time Travel restore
   point, apply `migrations/0001-0005` with `--local` first, then remotely with approval.
2. **Neon shared and dedicated:** confirm the branch and database names in the Neon console,
   run a read-only identity query (`current_database()`, `current_user`), read
   `schema_migrations`, confirm PITR or a backup, and check the roles (`stockroom_app` must not
   bypass RLS). Then run `npm run db:migrate` as the owner on each database.
3. **Tenant records:** insert the `tenants` routing rows for the real organizations (operator
   only, never a migration).
4. **Verification:** run the three integration suites against a disposable test database, then
   the read-only post-migration checks (versions, RLS forced, policy clauses, connector
   privileges) on the real ones.

None of these steps has been executed.

## 14. Cross-tenant testing strategy

**The target design; the current status is recorded below it.** The suite lives in
`test/tenancy/` inside `test/`, so the copied Vitest config runs it with `npm test`.
Database-level checks belong in `test-integration/` against a disposable database whose name
contains "test" or "scratch" **[CODE]**.

| # | Scenario | Level | What must happen |
| --- | --- | --- | --- |
| 1 | Two shared companies | Unit + integration | Each token sees only its own rows; company A cannot read B's. |
| 2 | One shared, one dedicated company | Unit (fake bindings) + integration when the dedicated DB exists | The router returns the right binding for each; tools behave identically. |
| 3 | Cross-company tool access | Unit | A's token calling a tool with B's IDs gets the same result as a nonexistent ID. |
| 4 | Guessed foreign order IDs | Unit | `list_orders`/`create_order` with B's order, customer or product IDs: "not found", no row. |
| 5 | Foreign resource URIs | Unit | Today the server registers **no resources** **[CODE]**; when resources exist, a URI from another company is refused. Not testable today, and the suite must not pretend it is. |
| 6 | Foreign prompts | Unit | Today the server registers **no prompts** **[CODE]**; same rule when they exist. |
| 7 | KV isolation | Unit (mock KV) | Two companies write settings; keys differ; a missing tenant context builds no key. |
| 8 | Missing SQL WHERE condition | Integration + query check | With `org_id = $1` removed, RLS still returns only the tenant's rows (integration), and a static check fails the mutant (unit), as in Step 06's planted bug 3. |
| 9 | Unauthorized company switching | Unit | `orgId`/`company`/`tenant` arguments are rejected by strict schemas; a token naming a company the user is not a member of gets 403. |
| 10 | Access after membership removal | Unit | Delete the member row; the next request is refused `not_a_member`. |
| 11 | Access after role demotion | Unit | Demote admin to member; admin tools refuse on the next call. |
| 12 | Multi-company user | Unit | One user, two memberships, two tokens: each resolves its own company and never guesses. |
| 13 | Correct database routing | Unit | Shared tenant → shared binding; enterprise tenant → dedicated binding; unknown tenant → refusal, never a default. |
| 14 | RLS independent of app filtering | Integration | As the runtime role with A set, a query with no `WHERE` returns only A's rows; as the owner it proves nothing (owner has BYPASSRLS). |

### Recorded results (latest re-audit)

The README asks for the results to be recorded here. Classifications: **executed** (ran with real
application logic under `npm test`), **unit-only** (fake clients or schema-level, not the
isolation behavior), **unexecuted** (written but skipped without a database), **missing**,
**not applicable**.

| # | README Prompt 7 scenario | Status | Evidence |
| --- | --- | --- | --- |
| 1 | Two companies, one shared | Executed (unit) + unexecuted (integration) | `test/tenancy/identity.test.ts`; `test-integration/rls-matrix.test.ts` |
| 2 | Two companies, one dedicated | Executed (scratch Worker runtime, 6/6) for data isolation; unit-only for binding selection | `test/tenancy/cross-tier-isolation.test.ts` (two real scratch databases); fake bindings in `test/tenancy/routing.test.ts`, `test/tenant-db.test.ts` |
| 3 | Through every tool: identity arguments | Executed | `test/tenancy/identity.test.ts`: 12 tools × 8 fields |
| 4 | Through every resource / prompt | Not applicable | None registered |
| 5 | Guessed order IDs | Unexecuted (shared); missing (dedicated) | Matrix business-tool checks; `it.todo` entries |
| 6 | Note and resource URIs | Not applicable | Notes removed at step 5; no resources |
| 7 | KV keys | Executed (tool lifecycle) for read isolation and refused-update non-invalidation; write-path invalidation now executed against the scratch databases (update clears only the caller's key, the other tenant's key is preserved, the next read is fresh and the following read cached); unit-only for foreign/malformed values and KV failures | `test/tenancy/identity.test.ts` ("company settings cache isolation"); `test/tenancy/settings.test.ts`; `test/tenancy/cross-tier-isolation.test.ts` |
| 8 | WHERE clause removed | Unexecuted (RLS); executed (static check) | Matrix planted bug; `test/query-security.test.ts` |
| 9 | Switching to a company you don't belong to | Executed | Foreign-company token → 403 |
| 10 | Access after removal | Executed | Removal → 403 on the next request |
| 11 | Cross-organization `remove_member` (latest test) | Executed | Company A owner cannot remove company B member by ID; target row unchanged |
| 12 | Correct database routing | Unit-only | Router and `forTenant` with fake bindings; no real binding |
| 13 | Shared-tier RLS against the existing Step 07 database | Executed (real PostgreSQL, 6/6) | `test-integration/existing-db-rls.test.ts`, connected directly as `stockroom_app` (`NOBYPASSRLS`, not superuser) to the existing `neondb` |

The existing-database suite passed **6 of 6**: the restricted role; each company reads only its
own orders, customers, products and settings; foreign-ID access is blocked; a WHERE-less query
is blocked by RLS; a foreign settings update affects no row; and the tenant context is restored
after each sequential context. It runs in **one outer transaction with rollback cleanup**, so it
changed no data. Real PostgreSQL **concurrency** remains **NOT VERIFIED**, and enterprise-tier
isolation is verified only in the scratch Worker-runtime suite below, not against production.

**Shared RLS matrix:** written (`test-integration/rls-matrix.test.ts`), **not executed**: it needs
`TEST_DATABASE_URL`, and no verified disposable database exists.

**Company-settings RLS:** written (`test-integration/company-settings-rls.test.ts`), **not
executed** for the same reason.

**Missing-WHERE protection:** the static query check runs and fails the mutant, and WHERE-less
query protection has now been verified against the existing Step 07 Neon PostgreSQL database
(`test-integration/existing-db-rls.test.ts`, 6/6 passed as `stockroom_app`). The broader
disposable-database RLS matrix remains unexecuted. Real PostgreSQL concurrency remains
**NOT VERIFIED**; enterprise-tier isolation is covered only by the scratch suite below.

**Dedicated-tier isolation:** `test/tenancy/cross-tier-isolation.test.ts` passed **6/6** in the
learner's terminal on 2026-12-19, against two real scratch databases driven through the Worker
runtime. It covers the four cross-tier isolation cases (each tier reads only its own database;
shared→dedicated and dedicated→shared foreign customer attempts are refused with "was not
found", so existence is not revealed) and both settings-cache cases (a successful update
invalidates only the updating tenant's KV key, the other tenant's key is preserved, the next
read returns the new values with `cached: false` and the following read `cached: true`; a
refused member update preserves the cache). This is scratch Worker-runtime evidence, **not**
live production verification: the deployed Worker was not exercised here. The RLS matrix on a
dedicated database and real-PostgreSQL concurrency remain unexecuted.

**KV isolation:** key prefix, foreign-value rejection and failure behavior are unit-tested with a
fake KV; no test drives them through the settings tools in the lifecycle.

**Unexecuted integration files (3):** `rls-matrix.test.ts`, `company-settings-rls.test.ts`,
`sales-sql.test.ts`. None is part of `npm test`; all skip without `TEST_DATABASE_URL`.

**Integration readiness:** all three read `TEST_DATABASE_URL` from the shell, refuse a target
whose database name lacks "test"/"scratch", skip when it is unset, refuse a database that
already holds the business tables, apply the migrations inside one outer transaction, and roll
it back (and close the client) in `afterAll`. Run them with `npm run test:integration` once a
verified disposable database exists. None was run.

**Remaining `it.todo` (10):**
- `test/tenancy/identity.test.ts` (5): per-user KV/resource isolation, a tenant-scoped tool
  through the token guard, interleaved concurrent reads, prompt arguments.
- `test/sales-tools.test.ts` (3): database-level proof for the sales tools.
- `test/stateless.test.ts` (2): deferred handler cases.

Why they stay: the notes store, resources and prompts no longer exist or never existed (not
applicable); the rest need a seeded Neon database (interleaved business reads, database-backed
sales proofs, concurrent business rows) or a sales tool that publishes notifications. None was
removed.

**No live-infrastructure verification has occurred:** there is no deployed Worker and no real
D1, Neon branch, Hyperdrive or KV resource, and no second organization. README Prompt 7 is
**not complete**.

**Planted bugs [BOOK 19.12].** A test that has never failed proves nothing. At least these are
planted one at a time and removed:

| Bug | Expected to be caught by |
| --- | --- |
| RLS `WITH CHECK (true)` | Integration matrix: A can insert B's row |
| A query outside the tenant wrapper | Integration matrix: missing tenant context returns nothing where A has rows |
| A tool query with no `org_id` in `WHERE` | The static query check, and only it (RLS still hides the rows) |
| The router defaulting an unknown tenant to shared | Router unit test: unknown tenant must refuse |
| A KV key without the company prefix | KV unit test: two companies collide |

Record which check caught each bug in this file when the suite exists. Only the static query
check has been executed so far; the matrix entries are written but not run.

## 15. Deployment and operational verification

**Current state: the project is not deployable yet.** `cloudflare.config.ts` holds pending
placeholders for the D1 id, and `src/db-config.ts` holds a pending placeholder for the
Hyperdrive id **[CODE]**. Nothing was deployed, and no external resource was created.

When resources exist, the verification plan is:

1. Deploy only with the learner's approval, after the typecheck and unit tests pass.
2. Confirm the deployed Worker answers at the Step 07 `/mcp` URL and refuses an
   unauthenticated request with 401.
3. Sign in with **two organizations** in Claude and in ChatGPT (the check Step 06 could not
   do): each sees only its own orders; a cross-company order ID is refused identically to a
   missing one.
4. Confirm **which database** each company's queries reached (for example by
   `application_name` and `current_database()` in Neon's query history, or a read-only
   diagnostic the tool returns). **OPEN: the exact method.**
5. Repeat for the dedicated-tier company, and confirm it never reaches the shared database.
6. Record the evidence in `NOTES.md` and screenshots, including what remains unverified.

The four Step 06 gaps stay listed until this evidence exists.

## 16. Open decisions and assumptions

### OPEN

1. **Live verification of the D1 primary-read rule.** The rule is documented (§8.1):
   authorization reads stay non-session, and any session must be pinned with `first-primary`.
   What remains is a live two-organization revocation test and inspection of the remote
   `read_replication` setting once a real Step 07 D1 database exists. **NOT VERIFIED.**
2. **How the runtime login role gets its password** on a database, without using the Neon
   console (§9). **BLOCKED**: no documented process exists in the repository.
3. **Worker environment binding names** for the shared and enterprise Hyperdrive configurations
   (the symbolic routing names are defined: `SHARED_DB` and `ENTERPRISE_DB`; the KV binding name
   is decided: `TENANT_KV`).
4. **How to demonstrate which database a request reached** (§15).
5. **The invitation acceptance page**: path, session flow, and whether
   `requireEmailVerificationOnInvitation` is enabled.
6. **When the second Hyperdrive binding and the `TENANT_KV` binding are added to
   `cloudflare.config.ts`.** The user approved that enterprise will have a separate Hyperdrive
   binding, but this prompt adds neither binding: the router and settings do not exist yet, and
   a half-added binding would break local verification. They come with their features.
7. **Production enterprise topology.** The bootcamp uses a separate database in the Step 07
   project (**DECIDED**); a separate Neon project for real enterprise isolation stays open until
   item 2 is solved.

### Implementation status (Prompts 3 and 4)

| Item | In source code | Unit-tested | In the production request path | Provisioned or verified externally |
| --- | --- | --- | --- | --- |
| `TenantContext.tier`, `TenantTier`, `parseTenantTier` | Yes (`src/identity.ts`) | Yes | Yes: resolved from the D1 routing record on each request | Not applicable |
| `resolveTenantTier`, `requireTier`, `withTier`, `TenantTierSource` | Yes (`src/tenancy.ts`) | Yes | No production caller: `resolveTenant` reads the record directly. Available for later tier-only uses | Not applicable |
| `tenantKey`, `tenantObjectName`, `TenantEnvelope` | Yes (`src/tenancy.ts`) | Yes | No caller | Not applicable |
| D1 routing migration | Yes (`migrations/0004_tenants.sql`) | Not applicable | Not applied | **Not applied**; no routing records |
| D1 tier lookup (`d1TenantTierSource`) | Yes (`src/tenant-router.ts`) | Yes | Its D1 read is used in the lifecycle through `readTenantRoutingRecord`; `d1TenantTierSource` is the tier-only view | Non-session reads are primary-executed per D1 docs; the remote setting and live revocation test are **NOT VERIFIED** |
| Symbolic router (`routeTenantDatabase`) | Yes (`src/tenant-router.ts`) | Yes | Yes: `forTenant` calls it | Shared/enterprise Hyperdrive **not provisioned or verified** |
| Shared Hyperdrive resource and binding | Binding declared with a pending ID | Not applicable | Only `HYPERDRIVE` is read | **Not provisioned or verified** |
| Enterprise Hyperdrive resource and binding | No | Not applicable | No | **Not provisioned or verified** |
| `TENANT_KV` binding | No | Not applicable | No | Not provisioned |
| Tenant routing records | No | Not applicable | No | **None provisioned** |
| Company settings and membership tools | No | No | No | Not applicable |
| Cross-tenant database suite | No | No | Not applicable | Not applicable |

No claim of database routing or dedicated-database isolation is made: the routing pieces exist
in source and in unit tests, but they are not connected to the request lifecycle.

### ASSUMPTIONS

- The Step 07 Neon branch is created from Step 06's branch, per AGENTS.md's copy procedure.
- The deployment URL follows Step 06's account subdomain:
  `https://learn-mcp-step-07.areebazafar715.workers.dev`. It is configured but unproven until
  deployed.
- The D1 and Hyperdrive ids are pending placeholders until the learner creates the resources.

### NOT VERIFIED

- The remote D1 `read_replication` setting, and a live two-organization revocation test (the
  non-session primary-read rule is documented, not live-verified).
- The actual shared Hyperdrive resource and its binding.
- The actual enterprise Hyperdrive resource and its binding.
- Enterprise database provisioning and its permissions.
- Runtime role permission verification (`stockroom_app`'s live attributes).
- Production tenant routing records: none exist.
- The four gaps in §12, the deployed build's identity and any restore.

## 17. Official documentation references

**Book lessons (all fetched and read for this document):**

- [18.9 How does one connector serve many companies?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/what-a-tenant-is/)
- [18.10 Which company is this request for?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/where-the-tenant-comes-from/)
- [18.12 What can still leak after the token is checked?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/what-else-carries-the-company/)
- [18.14 How does a company come in, change and leave?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/a-companys-life/)
- [19.7 Shared tables, or a database per company?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/three-ways-to-keep-data-apart/)
- [19.9 What if the last call's company is still set?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/one-company-per-transaction/)
- [19.11 How does each company keep its own rules and data?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/each-companys-own-rules-and-data/)
- [19.12 How do you prove the data stays apart?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/proving-the-data-stays-apart/)
- [F9 The multi-tenant sign-in checklist](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/field-guide-securing-connectors/#f9-the-multi-tenant-sign-in-checklist)
- [F7 The multi-tenant data checklist](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/field-guide-business-data-and-retrieval/#f7-the-multi-tenant-data-checklist)

**Official documentation (fetched and read for this document):**

- [Neon: Multitenancy](https://neon.com/docs/guides/multitenancy)
- [PostgreSQL: Row Security Policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)
- [Better Auth: Organization plugin](https://better-auth.com/docs/plugins/organization)
- [Cloudflare: Hyperdrive with Neon](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/neon/)

**Official documentation (referenced from the bootcamp, not re-fetched here):**

- [Better Auth: SSO plugin](https://better-auth.com/docs/plugins/sso)
- [Cloudflare: Hyperdrive local development](https://developers.cloudflare.com/hyperdrive/configuration/local-development/)
- [Cloudflare: Workers KV](https://developers.cloudflare.com/kv/)
- [PostgreSQL: Schemas](https://www.postgresql.org/docs/current/ddl-schemas.html)

---

*Step 07, Stockroom. This document is a plan; it makes no claim that any proposed component
exists yet.*
