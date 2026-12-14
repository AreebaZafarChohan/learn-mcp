# Step 06 - Production Data Tools on Neon

**Step 06 production MCP endpoint:** https://learn-mcp-step-06.areebazafar715.workers.dev/mcp

## What Hyperdrive pooling changes

Hyperdrive sits between the Worker and Neon. The Worker connects to
Hyperdrive, and Hyperdrive keeps a pool of connections to the database and
reuses them across requests. The number of connections Neon sees is bounded by
that pool (this step's Hyperdrive configuration sets a connection limit of 20),
not by the number of Worker requests or isolates.

Without it, every tool call that creates a `pg` client opens a new direct
PostgreSQL connection. Neon has a connection limit, so under concurrent MCP
calls the database starts refusing connections - the `53300` error this
project already maps to a "no free connections" message.

In this project the difference is visible in the code:

- `src/db-config.ts` reads the connection string from
  `env.HYPERDRIVE.connectionString`. In production the Worker never holds a
  direct Neon URL.
- `src/db.ts` still creates one `pg.Client` per tool call, and `src/sales-db.ts`
  closes it in `finally`. That is not a contradiction: the client is
  short-lived, while the expensive PostgreSQL connections behind Hyperdrive are
  reused.
- `application_name` is set on each client so this step's connections are easy
  to spot in Neon's monitoring.

Because a backend connection is reused, session state can outlive one request:
a session-level `SET`, a temporary table, a session advisory lock or an open
transaction left on a connection may be seen by a later request that gets the
same backend. This project therefore keeps state transaction-scoped. The
read-only wrapper runs `BEGIN` -> `SET TRANSACTION READ ONLY` -> queries ->
`ROLLBACK`, so nothing survives the call. When tenant context is added, it must
use `set_config('app.tenant_id', $1, true)` inside the transaction (the `true`
means "local to this transaction"), never a session-level `SET`.

Local development is different. `cf dev` uses the binding's
`dev.connectionString`, supplied through
`CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` in the shell or a
git-ignored `.env`. Cloudflare's documentation says a local connection string
connects directly to the database, so Hyperdrive's pooling (and query caching)
do not take effect locally; they are what the deployed Worker gets.

Limitation: Cloudflare's documentation does not promise that Hyperdrive resets
session state between clients, so the safe rule above assumes it may not. Exact
pool sizing and reuse order are Hyperdrive settings, not something the
application code controls.

## Why query caching is disabled

Hyperdrive query caching stores a query's result so the same query text can be
answered without going to Postgres. That is fine when the answer is the same
for every caller. It is not fine when the answer depends on the current
company.

This server sets the company for a transaction with
`set_config('app.tenant_id', $1, true)`, and row-level security policies compare
`org_id` with `current_setting('app.tenant_id', true)`. Two companies can send
the identical query text - for example `SELECT * FROM orders LIMIT 20` - while
the policy must return different rows to each. The cache keys on the query
text, not on the company set in the transaction, so it cannot tell them apart.
Company B could then receive company A's cached rows. That is exactly the leak
row-level security exists to prevent, and it would happen even though the
policy itself is correct: a cached result is returned without re-running the
query, so the policy is never evaluated for it.

For that reason this project's Hyperdrive query caching is disabled, as a
safety measure. It can be reconsidered only if the cache key can include the
tenant.

## Prompt 4: the list and summary tools

Two read-only tools were added beside the four from Step 05.

**`list_orders`** filters by order-date range, exact customer name or email, and product name or ID, and pages with a cursor. Ordering is `order_date DESC, order_id DESC`; the order ID is unique within a company, so a page never repeats or skips a row. The cursor carries only the last row's date and ID and is validated on the way back in. The page size defaults to 20 and is capped at 50; the SQL always has a `LIMIT`, and one extra row is read only to decide whether a next page exists. The company is `$1` from the signed-in connection, never an input.

**`get_sales_summary`** groups by month, product or customer, with an optional date range. Without dates it reuses the fixed SQL behind `answer_business_question` (`monthly_revenue`, `top_products`, `best_customers`); with dates it runs the same query shape with `$2`/`$3` bounds. Results stay within the fixed queries' own limits (36 months, 10 products, 10 customers).

## Prompt 6: row-level security, forTenant and the data matrix

### 1. RLS design

`db/migrations/0006_row_level_security.sql` protects seven business tables.
Each has one policy named `tenant_isolation`, `FOR ALL TO PUBLIC`, with the
same tenant predicate in both clauses:

| Protected table | Policy | Clauses |
| --- | --- | --- |
| `public.customers` | `tenant_isolation` | `USING` and `WITH CHECK` |
| `public.categories` | `tenant_isolation` | `USING` and `WITH CHECK` |
| `public.products` | `tenant_isolation` | `USING` and `WITH CHECK` |
| `public.orders` | `tenant_isolation` | `USING` and `WITH CHECK` |
| `public.order_items` | `tenant_isolation` | `USING` and `WITH CHECK` |
| `staging.flat_sales` | `tenant_isolation` | `USING` and `WITH CHECK` |
| `staging.flat_sales_1nf` | `tenant_isolation` | `USING` and `WITH CHECK` |

Verified in production on 2026-12-14: seven policies, each `FOR ALL TO PUBLIC`,
with both `USING` and `WITH CHECK` present.

The staging tables hold the same customers' data as the normalized tables, so
they get the same boundary even though the connector may only read them.

The predicate in both clauses is:

```sql
USING      (org_id = current_setting('app.tenant_id', true))
WITH CHECK (org_id = current_setting('app.tenant_id', true))
```

`FOR ALL` covers SELECT, INSERT, UPDATE and DELETE. `TO PUBLIC` means every
role, not just the connector: a policy for one role would leave the owner (or a
future role) outside it.

### 2. ENABLE versus FORCE

`ENABLE ROW LEVEL SECURITY` turns policies on for ordinary roles.
`FORCE ROW LEVEL SECURITY` also applies them to the table's owner, which
otherwise skips its own policies. Both are set on all seven tables.

There is an honest limit: on Neon the owner role (`neondb_owner`) has
`BYPASSRLS` through `neon_superuser`, and a probe confirmed that `BYPASSRLS`
still skips policies even with FORCE (the owner saw both companies' rows while
the tenant was set). FORCE is still correct and protects an owner without that
attribute, but the real boundary for the Worker is `stockroom_app`, the
least-privilege role from 0005 with `NOBYPASSRLS`. The Worker must always
connect as that role; the owner role is for migrations only.

### 3. USING versus WITH CHECK

`USING` decides which existing rows a SELECT, UPDATE or DELETE may see.
`WITH CHECK` decides which rows an INSERT or UPDATE may write. A policy with
only `WITH CHECK (true)` would let a company insert another company's row, so
both clauses use the same tenant predicate. Migration 0006's self-check refuses
a policy without both clauses or without `app.tenant_id`.

### 4. Missing tenant context fails closed

`current_setting('app.tenant_id', true)` returns NULL when the setting was
never made (`true` means "return null instead of raising"), and PostgreSQL
leaves an empty string after a transaction-local setting ends. That was
verified on the test database: NULL before any set, the company inside the
transaction, and `''` after COMMIT (and in the next transaction on the same
connection). `org_id` is NOT NULL on every table, and all seven now check
`btrim(org_id) <> ''`: the six normalized/staging tables had the check from
migrations 0002 to 0004, and `0007_flat_sales_org_id_check.sql` adds it to
`staging.flat_sales` (0001 had only `org_id text NOT NULL`). So `org_id = NULL`
is never true, and neither `''` nor a whitespace-only value can equal a row's
`org_id`. In production both are now verified (2026-12-14): all seven
constraints are installed, and the 2026-12-13 read-only check found no row with
an empty `org_id` in any table. That earlier check was a statement about the
data, not about which constraints existed. Migration 0007 refuses to run, and
rolls back, if any
row would violate the check; it never deletes or rewrites a row. The data
matrix checks the constraint on all seven tables and, on
`staging.flat_sales`, tries `''` and `'   '` (both refused with SQLSTATE 23514)
and a real company ID (accepted). For non-empty company IDs the matrix asserts
both: zero rows from every table without context, and an INSERT refused with
SQLSTATE 42501.

### 5. forTenant and transaction-local set_config

`src/tenant-db.ts` exports `forTenant(ctx, run, options?)`. It takes the
company only from `TenantContext.orgId` (produced by `tenantFromAuthInfo` after
the token and D1 membership checks), opens the existing Hyperdrive client path
and delegates to `runForTenant` in `src/sales-db.ts`. The sequence is:

```
BEGIN
[SET TRANSACTION READ ONLY]         -- read tools only
SELECT set_config('app.tenant_id', $1, true)
... the tool's queries ...
COMMIT                              -- or ROLLBACK on any failure
```

`$1` is the verified company and the third argument is always `true`. Read
tools keep the database's read-only guard; `create_order` runs in one
read-write transaction, and `createOrder` itself never issues BEGIN or COMMIT,
so there is no nested transaction.

Before the transaction starts, `withBusinessClient` runs the connector-role
guard (`assertConnectorRoleDoesNotBypassRls`). It reads `rolbypassrls` and
`rolsuper` for `current_user`, the role the connection actually authenticated
as (not a hardcoded role name), and refuses the connection when either is true,
when the role is missing, or when the check itself cannot be run. A Worker that
connected with the owner's credential therefore fails closed too. The migration
and seed scripts do not use this path: they connect as the owner on purpose.

### 6. Why pooled connections require transaction-local context

Hyperdrive reuses a small pool of PostgreSQL connections across many Worker
requests. A session-level `SET app.tenant_id` would outlive the request and the
next request on that connection could inherit the previous company.
`set_config(..., true)` (or `SET LOCAL`) ends at COMMIT or ROLLBACK, so the
setting can never cross a request boundary. Hyperdrive query caching stays
disabled for the same reason: a cache keyed on query text, not on the tenant,
could return one company's result to another (see "Why query caching is
disabled" above).

### 7. Owner and connector privileges

- `stockroom_app`: `NOBYPASSRLS`, not a superuser, SELECT/INSERT on the five
  normalized tables, SELECT on staging, no UPDATE/DELETE, no TRUNCATE.
- `neondb_owner` (actual `relowner` of all seven tables): owns them and has
  `BYPASSRLS`; 0006 revokes TRUNCATE from it, discovered through the catalog.
- Runtime guard: the Worker's connection path refuses a role whose
  `current_user` has `BYPASSRLS` or is a superuser (see section 5), so the
  owner's credential cannot silently be used by the Worker.
- A probe on a table owned by `neondb_owner` showed that after
  `REVOKE TRUNCATE`, `has_table_privilege` is false and an actual `TRUNCATE` is
  refused with 42501. The owner can still grant TRUNCATE back to itself, so
  this is a guardrail against accidents, not a boundary against a malicious
  owner.

### 8. SECURITY DEFINER, views, materialized views, TRUNCATE, caching and logs

- SECURITY DEFINER functions: none exist in `public`/`staging`; 0006 fails if
  the connector can execute one.
- Views: none exist; 0006 fails if the connector can read a view that is not
  `security_invoker = true`.
- Materialized views: none exist; 0006 fails if the connector can read one.
- TRUNCATE: not covered by RLS at all, so it is removed by privilege from the
  connector and the owner, and checked for both.
- Hyperdrive query caching: disabled for this database. The cache keys on query
  text, not on the company set in the transaction, so it could hand one
  company's rows to another (see "Why query caching is disabled" above).
- Logs and errors: `databaseFailureMessage` maps only SQLSTATE codes to fixed
  text; `failureForLog` records only an error class and code. No statement,
  parameter, row, host or credential is returned or logged. Write states 23505,
  23503, 23514, 22001, 40001 and 40P01 have their own safe explanations.

### 9. Data-matrix design

`test-integration/rls-matrix.test.ts` runs against `neondb_test` inside one
outer transaction that is rolled back. It applies every file in
db/migrations (0001–0007), seeds
two companies (A and B) with the same local IDs in every table, then runs as
`stockroom_app` for each check. Because the persistent membership has `ADMIN`
but not `SET`, the test does `GRANT stockroom_app TO CURRENT_USER WITH SET TRUE`
inside each savepoint, runs `SET LOCAL ROLE stockroom_app`, and rolls the
savepoint back. Per test it checks current_user and `rolbypassrls = false`.

For every table it checks: A reads its own row, A sees none of B's, A cannot
insert/update/delete B's rows, and (where the connector's privileges allow)
A can insert, update and delete its own. It also checks no-context fail-closed,
that the setting does not survive a COMMIT on the same connection, all five
business tools, and that the connector's real privileges were not changed by
the test.

### 10. Planted bugs and the checks that detect them

| Security bug | Which test detects it |
| --- | --- |
| Unsafe `WITH CHECK (true)` | Data matrix: `bug 1: the matrix detects WITH CHECK (true)` |
| Query outside `forTenant` | Data matrix: `bug 2: the matrix detects a query outside forTenant` |
| Missing explicit `org_id` in a query | Query-level check: `test/query-security.test.ts` (`planted bug 3`) |

Bug 1 plants the policy in a savepoint, shows A can then insert B's row (the
matrix's "A cannot insert a row for B" expectation fails), and rolls back to
the real policy, which refuses it again. Bug 2 runs `list_orders` with no tenant
context: it fails closed and returns nothing although A has an order, so the
matrix's "A reads its own row" expectation fails; with the context the same
call returns A's order. Bug 3 removes `org_id = $1` from a copy of
`LIST_ORDERS_SQL`: as A under RLS it still returns exactly A's one order, so
the matrix cannot tell, while the static check in `test/query-security.test.ts`
requires `org_id = $1` in every read statement and `org_id`/`$1` in every
insert, and fails on the mutant.

### 11. Commands and results

Confirmed again on 2026-12-14, after migration 0007 and the tenant-id checks:

- Full unit suite: `npm test` -> 378 passed, 10 todo (19 files).
- `npm run typecheck` -> passed.
- Integration: `npm run test:integration` -> 78 passed (2 files: 22 sales SQL + 56 RLS matrix) against the disposable `neondb_test` database on the step 06 development branch. Every migration runs inside a transaction that is rolled back, so nothing is left behind. This run is what confirms the tenant-id checks added with 0007 (catalog check on all seven tables, and the empty/whitespace `org_id` refusal on `staging.flat_sales`); the earlier entry recorded 76 passed before those checks existed.

### 12. Remaining limitations

- The Neon owner role has `BYPASSRLS`, so FORCE RLS does not stop it. Removing that would be a role change; the Worker must use `stockroom_app`, and the runtime guard refuses any connection whose role bypasses RLS.
- The owner can re-grant TRUNCATE to itself.
- The matrix assumes the connector role through a rolled-back membership grant because the persistent membership has no SET option. No persistent role change is made.
- The seed script was run against the production branch for the signed-in
  organization on 2026-12-14 and copied 311 rows (73 `flat_sales`, 77
  `flat_sales_1nf`, 8 `categories`, 14 `customers`, 12 `products`, 50 `orders`,
  77 `order_items`) in one transaction. The script itself checks row counts and
  row fingerprints before `COMMIT` and rolls back on any mismatch
  (source-verified); this note reports the resulting row count, not the guard's
  own output. Its tenant handling is the same `TENANT_SETTING_SQL` the tools and
  the data matrix exercise, and it refuses a partial target, so it can only have
  run against all-empty or exact-copy tables.
- The tenant-id checks in the data matrix are confirmed by the `neondb_test` run recorded in section 11.
- `stockroom_connector` has been deleted from the `step-06` branch, so the bypass risk it represented no longer applies there.
- PITR availability on the production branch is verified (Neon Console, 2026-12-14): a 6-hour history window applies to all branches, and Backup & Restore offers a timestamp-based restore; selecting a valid timestamp enables the Restore button. A successful restore is not verified: none was performed, no manual snapshot is listed and no backup schedule is set.

## Production preflight and Prompt 6 status (2026-12-13)

A fresh read-only preflight ran against the production branch with
`PROD_READONLY_DATABASE_URL` (no credential was printed):

- **Identity:** the endpoint is
  `ep-plain-sun-biuosmk2.c-5.ap-southeast-1.aws.neon.tech`, database `neondb`,
  project `soft-silence-49165003`, branch ID
  `br-sparkling-waterfall-bi0g2cat`, connected as `neondb_owner`. The branch
  name is not exposed by SQL; the endpoint matches the documented production
  host, and the database is not `neondb_test`.
- **Hyperdrive:** the binding is `HYPERDRIVE`; the config is `learn-mcp-step-06`
  and its ID in source is `88f338651b8d47729adaee2924fb925a`
  (`src/db-config.ts:16`, spread into `cloudflare.config.ts:23`) - the only
  Hyperdrive ID in Step 06. The config is documented as pointing at that host,
  database `neondb`, user `stockroom_app`, connection limit 20, query caching
  disabled. The source configuration was inspected; the live Cloudflare
  Hyperdrive resource was not queried or changed. **Consistent with 2026-12-14
  evidence:** successful business-tool calls from Claude and ChatGPT are
  consistent with the queries having reached Neon through this binding, because
  the inspected source reads only `env.HYPERDRIVE.connectionString` and has no
  `DATABASE_URL` fallback (`src/db-config.ts:71-77`). They do not prove it: the
  deployed build's identity and the live binding configuration are both
  unverified. **Also unverified:** the name of the role the connections
  authenticate as, which is a dashboard/API fact, not a source fact.
- **Migration history:** versions 0001-0007 are present in the production
  branch, verified on 2026-12-14 (7 distinct rows, no gaps). The 2026-12-13
  preflight recorded 0001-0005 only and is superseded. Nothing was altered.
- **Tables:** all seven exist and are owned by `neondb_owner`. All seven have
  row-level security enabled and forced, and each carries one
  `tenant_isolation` policy (`FOR ALL TO PUBLIC`, with both `USING` and
  `WITH CHECK`). Verified in production on 2026-12-14; the 2026-12-13 preflight
  found no RLS and is superseded. Note that `neondb_owner` has `BYPASSRLS`, so
  `FORCE` does not constrain an owner-run session (section 2).
- **Tenant checks:** all seven protected tables carry
  `CHECK (btrim(org_id) <> '')`: six from migrations 0003/0004, and the seventh
  (`staging.flat_sales`) from 0007. Verified in production on 2026-12-14.
- **`stockroom_app` migration definition:** migration 0005 defines this role as
  LOGIN and NOBYPASSRLS, without superuser privileges or memberships at
  migration time. The deployed Worker's runtime role name remains unverified;
  successful calls are consistent with a connected role that is neither
  `BYPASSRLS` nor a superuser, but they do not independently establish its live
  attributes. Migration-time grants are SELECT/INSERT on the five normalized
  tables, SELECT on the two staging tables, no UPDATE/DELETE/TRUNCATE, and no
  read on `schema_migrations`.
  (`neondb_owner` is a member of `stockroom_app` with ADMIN OPTION; not the
  reverse.)
- **`stockroom_connector` (the blocker):** LOGIN, BYPASSRLS, CREATEROLE,
  CREATEDB, REPLICATION, and member of `neon_superuser`, `pg_read_all_data`,
  `pg_write_all_data`, `pg_monitor`, `pg_maintain`, `pg_create_subscription`,
  `pg_signal_backend`, `pg_signal_autovacuum_worker`, `pg_stat_scan_tables`,
  `pg_read_all_settings` and `pg_read_all_stats`. Effective
  SELECT/INSERT/UPDATE/DELETE on all seven tables. No owned objects in
  `neondb`, no explicit table ACL entries, no active sessions and no reference
  anywhere in this repository. An inactive role is not proof of disuse, so it
  was not treated as unused.
- **Worker:** deployed and responding. An unauthenticated `GET` to
  `https://learn-mcp-step-06.areebazafar715.workers.dev/mcp` returns the Step 06
  auth guard's `401` with `server: cloudflare` and the body
  `{"jsonrpc":"2.0","error":{"code":-32000,"message":"missing authorization header"}}`.
  Authenticated business-tool calls from Claude and ChatGPT also succeed
  against it (see "Prompt 7" below). The deployed version's build and binding
  set were not inspected, so this is consistent with the Step 06 auth guard
  responding at that hostname, but does not establish the deployed build's
  identity or commit.
- **Recovery:** PITR is available (verified in the Neon Console on 2026-12-14):
  the project's history window is 6 hours and applies to all branches, and
  Backup & Restore offers a timestamp-based restore for the `step-06` branch;
  selecting a valid timestamp enables the Restore button. Availability is
  verified, but a successful restore is not: none was performed, no manual
  snapshot is listed, no backup schedule is set, and Preview Data was not used.
  A restore also overwrites the whole branch, not one database.
- **Migration credential:** a mutation-capable production credential was used
  to apply migrations 0006 and 0007 and to seed 311 rows, so this gate is
  closed; the read-only URL remains enough for inspection only.

**Result at the 2026-12-13 preflight: migration 0006 had not been applied to
the production branch**, and had run only inside rolled-back test transactions
against `neondb_test`. 0007 was written after that preflight. The preflight
gates were three: the `stockroom_connector` bypass risk, an unverified restore
point, and a mutation-capable production credential.

**Status update (2026-12-14).** Migrations 0006 and 0007 are now applied to the
production branch and verified in `public.schema_migrations` (versions
0001-0007, no gaps). `stockroom_connector` was deleted from the `step-06` branch
by the project owner, closing that gate, and a mutation-capable production
credential was used to apply the migrations and seed 311 rows, closing that one
too. The only gate still open is a tested restore (PITR is available).
Prompt 6's deliverable - the RLS implementation and its tests - passes locally
(section 11) and is now applied in production.

Resolving `stockroom_connector` needs a role change: `neondb_owner` is not a
superuser and has no ADMIN OPTION on `neon_superuser` or on
`stockroom_connector`, and the Neon Console/CLI/API document only create,
delete and password-reset operations for roles. The supported next actions are
for the project owner (or Neon Support) to remove the role's BYPASSRLS and
privileged memberships, or to approve replacing it with a least-privilege role
and deleting it after its consumers are inventoried. Until then, anyone with
its credential can read and write every company's rows regardless of RLS.

### `stockroom_connector` dependency inventory (2026-12-13, read-only)

This records a read-only catalog inspection. No role, branch, credential or
resource was changed, and no decision to delete the role was made.
`stockroom_connector` is **not** the Worker's role: the Worker is designed to
connect as `stockroom_app`, and the deployed role name is unverified.

**Verified target.** `ep-plain-sun-biuosmk2.c-5.ap-southeast-1.aws.neon.tech`,
database `neondb`, inspected as `neondb_owner`, project
`soft-silence-49165003`, branch ID `br-sparkling-waterfall-bi0g2cat`. Only
SELECTs ran, in a read-only transaction that was rolled back.

**Attributes and memberships.**

- LOGIN, INHERIT, CREATEROLE, CREATEDB, REPLICATION and BYPASSRLS; not
  SUPERUSER; connection limit -1; no role settings.
- One direct membership: `stockroom_connector` -> `neon_superuser`, granted by
  `cloud_admin`, with `admin_option=false`, `inherit_option=true` and
  `set_option=true`. The other predefined roles are inherited through
  `neon_superuser`, not granted directly: at depth 2 `pg_read_all_data`,
  `pg_write_all_data`, `pg_monitor`, `pg_maintain`, `pg_create_subscription`,
  `pg_signal_backend`, `pg_signal_autovacuum_worker`; at depth 3, through
  `pg_monitor`, `pg_read_all_settings`, `pg_read_all_stats` and
  `pg_stat_scan_tables`.
- Nothing is a member of `stockroom_connector`, and it has granted no
  memberships.
- Effective privileges on all seven business tables: SELECT, INSERT, UPDATE
  and DELETE true; TRUNCATE false. They come from the inherited memberships,
  not from object grants.

**Ownership, grants and default ACLs.** The role owns no database, tablespace,
schema, relation, function, type, publication, subscription, extension,
language, foreign data wrapper, foreign server, event trigger or large object.
`pg_shdepend` has no rows for it; no object ACL entry names it as grantor or
grantee; there are no user mappings and no `pg_default_acl` entries for it. The
only default ACLs belong to `cloud_admin` and grant `neon_superuser`.

**Sessions and historical evidence.** No `stockroom_connector` session exists
now (the current sessions are `cloud_admin` and this inspection's
`neondb_owner`). That does **not** establish historical non-use: only
`plpgsql` is installed (no `pg_stat_statements` or `pgaudit`), and connection
logs are not available from this environment.

**Replication and publications.** Two physical slots exist,
`wal_proposer_slot` (active) and `wal_retention_slot` (inactive), and there are
no logical slots. They are Neon infrastructure slots: nothing ties them to the
connector (no logical slot, subscription, walsender or active user), and slots
have no owner field. There are no publications and no subscriptions.

**External inventory.**

- No reference to `stockroom_connector` anywhere in the repository; the code's
  connector role is `stockroom_app` (`src/connector-role.ts`).
- Worker binding and secret names: `AUTH_DB`, `HYPERDRIVE`, `BETTER_AUTH_URL`,
  `MCP_RESOURCE_URL`, `BETTER_AUTH_SECRET`. None is the connector.
- Hyperdrive `learn-mcp-step-06` points at the production endpoint, database
  `neondb` and user `stockroom_app`, with caching disabled and a 20-connection
  limit.
- No CI/CD configuration (no `.github`), no Vercel, Netlify, Fly, Render,
  Procfile, docker-compose or `neon.json`; no `NEON_API_KEY`.
- The only scheduled job is the Worker's cron trigger at 14:00 UTC.
- The `neon_superuser` grant came from `cloud_admin`, which suggests the role
  was created through Neon's control plane (Console, API, CLI or an
  integration). That is an inference, not proof.

**Unresolved external uncertainties.**

1. External credential holders or consumers: the password is stored outside
   these catalogs, so the database cannot show who uses it.
2. Whether Neon marks the role as protected or integration-managed: the role
   object has a `protected` field, but without Neon API access it could not be
   read.
3. Historical usage: no audit data is available.

**Retirement prerequisites (not executed).**

- Confirm external consumers with the project owner before any deletion.
- A tested restore remains outstanding: it was not verified before the role
  was deleted. PITR availability is verified (a 6-hour window), but no restore
  has been performed.
- Prefer control-plane role deletion over SQL `DROP ROLE`. SQL role
  administration depends on Postgres privileges: `neondb_owner` has
  CREATEROLE but no ADMIN OPTION on the role, and changing BYPASSRLS needs a
  superuser. Control-plane deletion is authorized at the Neon account or
  project level, but its exact authorization is **unverified for this
  project** until Neon confirms it.
- Neither `REASSIGN OWNED` nor `DROP OWNED` is needed, because the inventory
  found no owned objects.
- If a consumer is found, create a least-privilege replacement first, migrate
  it, verify it, then delete the old role.

**Child-branch rehearsal.** A child branch copies roles (and passwords by
default) from its parent, so a rehearsal could exercise deletion and restore
in isolation. It cannot prove external non-use, does not prove production
deletion authorization, and may not reproduce the control plane's
protected-role semantics. It would also contain production-equivalent role
passwords.

The connector-role blocker closed on 2026-12-14 when the role was deleted. Of
the original three gates, only a tested restore remains: PITR is available,
but no restore has been performed.

### Tests run on 2026-12-13

- `npm test`: 375 passed, 10 todo (19 files).
- `npm run typecheck`: passed.
- `npx vitest run --config vitest.integration.config.ts --no-file-parallelism`
  with `TEST_DATABASE_URL` from `.dev.vars`: 76 passed (22 sales SQL + 54 RLS
  matrix).
- A rolled-back probe on `neondb_test` as `stockroom_app` with tenant A set:
  moving A's customer row to tenant B was refused with SQLSTATE 42501,
  updating A's own row changed 1 row, and only A's row was visible.

At the time of this run the Worker was not deployed; no Cloudflare resource was
changed and no Git operation was performed. The Worker is deployed and serving
requests as of 2026-12-14.

## Prompt 7 Client Testing Plan

**Status: complete - both clients exercised the live server.** The Worker
answers at `https://learn-mcp-step-06.areebazafar715.workers.dev/mcp`. Claude
called `list_orders`, created order `SO-2026-0051`, and read it back; ChatGPT
called `list_orders` once with `limit: 5` and received the same five orders.
The prompts below derive from the implemented schemas in `src/server.ts`,
`src/orders-tools.ts`, `src/sales-summary.ts` and `src/tool-inputs.ts`; if a
schema changes, update the plan too.

### Tool surface used below

| Tool | Input (every object is `.strict()`) | Output |
| --- | --- | --- |
| `list_orders` | `from?`, `to?` (YYYY-MM-DD), `customer?` (exact name or email), `product?` (exact name or ID), `limit?` (1–50, default 20), `cursor?` | `orders[]` (`orderId`, `orderDate`, `customerName`, `customerEmail`, `customerCity`, `lineCount`, `units`, `total`), `count`, `limit`, `hasMore`, `nextCursor` (string or null) |
| `get_sales_summary` | `groupBy` (`month` or `product` or `customer`), `from?`, `to?`, `limit?` (1–36; defaults 12/10/10, maxima 36/10/10) | `groupBy`, `columns`, `rows`, `rowCount`, `limit`, `note` (string or null) |
| `create_order` | `customerId`, `orderDate?` (defaults to today UTC), `lines` (1–50) of `{ productId, quantity }` (quantity 1–1000; each product once) | `orderId`, `orderDate`, `customerId`, `customerName`, `lines[]` (`productId`, `productName`, `quantity`, `unitPrice`, `lineTotal`), `lineCount`, `units`, `total` |

Summary columns: `month` gives `month, revenue`; `product` gives
`product, revenue, units`; `customer` gives
`customerId, customer, email, revenue, orders`.

### Before you test: getting valid IDs without inventing them

- **`customerId`:** call `get_sales_summary` with `groupBy: "customer"` (it
  returns `customerId`, `customer` and `email`), or `answer_business_question`
  with `best_customers` / `repeat_customers`, which also return `customerId`.
- **`productId`:** no implemented MCP tool returns product IDs.
  `top_products` and `units_sold_by_product` return product names only, and
  `list_orders` returns order-level rows, not lines. Read it with the
  tenant-scoped query
  `SELECT product_id, name, price FROM public.products WHERE org_id = '<your verified organization id>' ORDER BY product_id LIMIT 20;`
  inside `BEGIN READ ONLY; ... ROLLBACK;`. The `org_id` predicate is mandatory:
  the SQL Editor role is `neondb_owner`, which has `BYPASSRLS` (section 2), so
  the literal filter is the only thing scoping the read. Do not guess an ID such
  as `P-001`.
- **Data is provisioned:** the signed-in organization holds the seeded demo
  copy (311 rows - 73 `flat_sales`, 77 `flat_sales_1nf`, 8 `categories`, 14
  `customers`, 12 `products`, 50 `orders`, 77 `order_items`), so valid customer
  and product IDs exist. Apply the same `org_id` filter to the customer lookup.
- Use the company you are signed in as. An ID from another company is expected
  to look exactly like a missing one ("not found"), by design.
- **Writes:** the production write for this step is already recorded: order
  `SO-2026-0051`, created by Claude during A3 and read back in A4. It is the
  only test record written. No MCP tool deletes a row, so removing it needs
  owner SQL. `create_order` has no idempotency key, so a retried call creates a
  second order: never retry blindly after a timeout.

### A1. List orders and paginate through multiple pages

Prompt (copy-paste):

> Call `list_orders` with `limit: 5` and no filters. Show the text summary and
> the structured fields `count`, `limit`, `hasMore` and `nextCursor`. Then call
> `list_orders` again with `limit: 5` and `cursor` set to exactly the
> `nextCursor` you received. Repeat until `nextCursor` is null. Never edit the
> cursor. At the end, list every `orderId` you saw and say whether any repeated.

Expected observations:

- Each page has `count <= 5`; the last page has `nextCursor: null` and the text
  ends with "No more results." (earlier pages say "More results." and print the
  cursor).
- Ordering is `orderDate` descending, then `orderId` descending; no order ID
  repeats across pages.
- Filters narrow the same set: repeat with `customer: <EMAIL FROM
  get_sales_summary>`, `product: <PRODUCT NAME FROM get_sales_summary>`, and a
  `from`/`to` range covering dates you saw.
- Recoverable errors: `limit: 51` ("Limit must be 50 or fewer."), a made-up
  cursor (invalid-cursor message), and `from` after `to` ("from must not be
  after to.").
- Tenant check: add `orgId` (or `company`) to the arguments. The strict schema
  must reject the call; the tool accepts no company or user input.

### A2. Ask for a sales summary

Prompt (copy-paste):

> Call `get_sales_summary` three times: `groupBy: "month"` with `limit: 12`,
> `groupBy: "product"` with `limit: 5`, and `groupBy: "customer"` with
> `limit: 5`. For each, show `columns` and every row. Then repeat the customer
> summary with `from` set to 30 days ago and `to` set to today. Confirm that the
> columns match the group and that nothing mentions a company other than the
> one I am signed in as.

Expected observations:

- `groupBy` echoes the request; `columns` match the table above; `rowCount <=
  limit`.
- `note` is null or explains a cap ("More groups match..." on the dated path;
  the fixed-query cap note on the undated path when a query returns more than
  the limit).
- `limit: 11` for `product` or `customer`, or `limit: 37` for `month`, is a
  recoverable error, not a clamp.
- Tenant check: the summary reads only the signed-in company; there is no
  company parameter to override.

### A3. Create a new order with valid sample data

Step 1 prompt:

> Call `get_sales_summary` with `groupBy: "customer"` and `limit: 5` and show
> only `customerId`, `customer` and `email`. Do not create anything yet.

Step 2 prompt (fill the two placeholders after step 1 and the product lookup):

> Create exactly one order with `create_order`: `customerId: <CHOSEN CUSTOMER
> ID>`, `orderDate: <YYYY-MM-DD>`, `lines: [{ productId: <PRODUCT ID>,
> quantity: 1 }]`. Show the full result: `orderId`, `orderDate`,
> `customerName`, each line's `productName`, `quantity`, `unitPrice` and
> `lineTotal`, plus `lineCount`, `units` and `total`. Do not retry if the call
> times out; tell me instead.

Expected observations:

- `orderId` has the form `SO-<year>-<number>`, `lineCount` equals the number of
  lines sent, `units` equals the quantities, and `total` equals the sum of the
  line totals. `unitPrice` is the catalog price read by the server; the caller
  cannot send a price or total.
- Negative checks: with `customerId: "C-NOT-A-REAL-ID"` (and a valid product)
  the call fails with a recoverable `Customer "..." was not found.` error and
  creates nothing; an unknown product gives `Product not found: ...`.
- Tenant check: add `orgId`, `company`, `userId` or `unitPrice` to the arguments.
  The strict schema must reject the call before any write.
- The not-found message is the same whether the row is missing or belongs to
  another company (the SQL filters on `org_id = $1`), so it reveals no
  existence information.

### A4. Verify the created order can be retrieved

Prompt (copy-paste):

> Call `list_orders` with `from` and `to` both `<ORDER DATE>`, `customer:
> <CUSTOMER EMAIL>`, and `limit: 20`. Find `orderId` `<NEW ORDER ID>`. If it is
> not on this page, follow `nextCursor` until it appears or `nextCursor` is
> null. Show the matching order and compare its `lineCount`, `units` and
> `total` with the `create_order` result. Do not create another order.

Expected observations: the new order appears with matching totals; if it does
not, report a failed check instead of re-creating it. If `orderDate` was
omitted, it defaulted to today in UTC, so use that date. The `customer` filter
is an exact name or email, matched case-insensitively.

### A5. Tenant-isolation checks

- No tool accepts `orgId`, `company` or `userId`; extra fields are rejected by
  the strict schemas (A1, A3).
- Cross-company IDs produce the same "not found" result as missing IDs (A3).
- If a second company is available, sign in as it and confirm that the order
  created under the first company is absent from its `list_orders` and its
  summary. Never display the second company's rows. **No second
  organization/account was available for this live check, so it was not
  performed.** Cross-tenant isolation is evidenced instead by
  `test-integration/rls-matrix.test.ts`: the per-table matrix, and the
  `list_orders` / `create_order` cross-tenant cases.
- `list_orders` with an email that does not exist returns an empty page, not
  another company's orders.
- These checks exercise the application boundary; row-level security in the
  database is the second guard, and the app derives the tenant only from the
  signed-in token, never from prompt text.

### B. Confirming requests went through Hyperdrive

Status: consistent with Hyperdrive, not proven. Claude and ChatGPT both received
successful business-tool results through this deployment, and the inspected
source reads only `env.HYPERDRIVE.connectionString` with no `DATABASE_URL`
fallback (`src/db-config.ts:71-77`). That makes those queries consistent with
having reached Neon through the `HYPERDRIVE` binding, but it does not prove it:
the deployed build's identity and the live binding configuration remain
unverified, as does the name of the role behind the binding. The checks below
are still needed for all three.

Prerequisites: Cloudflare dashboard access, and this project's Hyperdrive
config `88f338651b8d47729adaee2924fb925a` (`src/db-config.ts`), with query
caching disabled.

1. **Worker logs.** In the Cloudflare dashboard, go to **Workers & Pages**,
   select `learn-mcp-step-06`, then **Observability** (Workers Logs). If
   observability is enabled you can also stream with
   `npx cf observability tail --worker learn-mcp-step-06`. The project's
   `cloudflare.config.ts` does not set an `observability` block, so confirm the
   deployed Worker's setting first; business-tool calls now exist, so invocation
   logs are available if that setting is on, but none have been exported or
   committed.
2. **Record one request.** Send one tool call, then note its invocation log:
   `$metadata.requestId` (shared with that invocation's console logs),
   `$metadata.rayId` for the fetch, the UTC timestamp, the `/mcp` request and
   the response status. This Worker's custom logs are only error and warning
   events (MCP authorization, database connection/close, CSRF and OAuth
   pages); there is no tool-call success log, so the invocation log is the
   correlation anchor.
3. **Hyperdrive metrics.** In the dashboard open the **Hyperdrive** page
   (`dash.cloudflare.com/?to=/:account/workers/hyperdrive`), select
   `learn-mcp-step-06`, then the **Metrics** tab, and choose the same narrow
   time window (the default is the last 24 hours). Cloudflare's docs name the
   **Pool connections** chart there. Query metrics come from the
   `hyperdriveQueriesAdaptiveGroups` dataset: `count` (queries),
   `cacheStatus`, `queryBytes`, `resultBytes`, `connectionLatency`,
   `queryLatency` and `eventStatus` (`complete` or `error`). Pool metrics come
   from `hyperdrivePoolSizesAdaptiveGroups`: average/peak
   `currentPoolSize`, `availablePoolSlots`, `waitingClients` and
   `maxPoolSize`. Both datasets are queried through the GraphQL Analytics API
   with the account ID (and `configId`).
4. **Correlate.** Compare a short window around the request with a quiet
   window before it. With caching disabled, expect `cacheStatus` to be
   `disabled`, never `hit`; expect the query count to rise and pool
   connections to be open during the call (the Worker opens one `pg` client per
   tool call and Hyperdrive pools the database connections).
5. **What is conclusive.**
   - A successful business tool result is consistent with the request reaching
     Neon through the `HYPERDRIVE` binding, but does not independently prove
     it; the deployed build identity and live binding configuration remain
     unverified. In the Worker, `src/db-config.ts` reads only
     `env.HYPERDRIVE.connectionString` and has no `DATABASE_URL` fallback.
   - Hyperdrive metrics corroborate aggregate activity, but they carry no
     request ID, tenant, query text or per-query attribution.
   - Indirect evidence: a query-count or latency change in the matching
     window, pool activity, or a Neon Query History entry with
     `application_name = learn-mcp-step-06` at that time.
   - Not conclusive: matching timestamps alone, because every request shares
     the same Hyperdrive config and the metrics are aggregates.
6. **Limitations.** Hyperdrive's documented dimensions are `cacheStatus` for
   queries and `coloCode` for pool metrics, so per-query attribution is not
   available. Hyperdrive metrics are retained for 31 days; Workers Logs for 7
   days and may be sampled. Query text and the tenant are not in Hyperdrive
   metrics; Neon can show the statements and application name, but not which
   client request sent them. Local `npm run dev` does not use Hyperdrive
   pooling (it connects directly with the local connection string), so this
   check applies only to the deployed Worker. If several clients share the
   config, their activity cannot be told apart.

Sources: Cloudflare's [Hyperdrive metrics and analytics](https://developers.cloudflare.com/hyperdrive/observability/metrics/)
and [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)
documentation (checked 2026-12-13), plus this project's Hyperdrive notes above
and `src/db-config.ts` / `src/db.ts`.

### C. Connector verification record (2026-12-14)

- **Claude:** called `list_orders`, created `SO-2026-0051` with `create_order`,
  and read it back through `list_orders`. The ID is what
  `CREATE_ORDER_NEXT_ID_SQL` produces on top of the 50 seeded orders, which is
  consistent with the 311-row seed and with the write path.
- **ChatGPT:** called `list_orders` exactly once with `limit: 5` and returned
  the same five orders as Claude. That is consistent with both connectors
  resolving to the same organization, but it does not prove organization
  identity on its own: the identifier comes from the access-token claim, and
  neither call was compared against a known-different tenant. It is also not a
  tenant-isolation test, because both clients used the same organization.
- **Tenant check:** neither client supplied a company or user ID; both relied on
  the signed-in connection.
- **Runtime role:** the inspected guard source (`src/connector-role.ts`) rejects
  a connection whose `current_user` has `BYPASSRLS` or is a superuser, and runs
  before every business query. A successful call is therefore consistent with a
  non-bypassing, non-superuser live role, but it does not prove it: the deployed
  build's identity and the exact live role attributes remain unverified, and
  nothing here proves the role is named `stockroom_app`.
- **Evidence still missing:** no Workers Logs export was captured and no
  second-organization live test was performed. No restore was performed or
  tested; PITR availability (a 6-hour window) is verified.

### D. What is still unverified

1. The Hyperdrive config ID actually bound to the deployed Worker; a source
   match is not a deployed-binding observation.
2. The name of the runtime role the Worker's connections authenticate as, and
   that role's live attributes; both remain unverified.
3. The deployed build's identity: that the live version matches this working
   tree.
4. A tested restore: the 6-hour PITR window is verified, but no restore has
   been performed, and there is no manual snapshot or backup schedule.
5. Whether the deployed Worker emits Workers Logs.

**Prompt 7 is complete for both clients**, with the gaps above recorded rather
than inferred.

## Reflection

### 1. What I learned

This step taught me that tenant isolation is built in layers, not one switch. My MCP server on Cloudflare Workers reads its database connection through `env.HYPERDRIVE.connectionString`, while Hyperdrive manages pooled PostgreSQL connections. Because connections can be reused across requests, the tenant ID is set with `set_config('app.tenant_id', $1, true)` inside each transaction, preventing tenant context from leaking between requests.

I also learned that PostgreSQL row-level security requires careful role design. `ENABLE` activates policies, while `FORCE` applies RLS to table owners. However, a role with `BYPASSRLS` can still bypass those policies. That is why the application must use a least-privilege runtime role, and the server checks that its database role is neither a superuser nor allowed to bypass RLS.

I also learned how Better Auth organization membership connects to tenant access: memberships are stored in D1, the access token carries the organization claim, and the server re-checks membership on every request. The MCP tools do not accept a caller-supplied company or user ID to select a tenant.

### 2. What was challenging

The hardest part was distinguishing verified facts from assumptions. I could verify that migrations 0001–0007 were applied, seven tables had RLS enabled and forced, seven tenant-isolation policies existed, and seven `org_id` checks were present. However, the live Hyperdrive binding, actual runtime database role, and deployed build identity were not independently verified. Recording those limitations accurately was an important part of the work.

Understanding the interaction between `FORCE ROW LEVEL SECURITY` and `BYPASSRLS` also required careful investigation. Designing organization lookup safely was another challenge: when membership information is ambiguous, the server must refuse to select an organization rather than guess.

Testing both clients taught me to distinguish successful tool execution from proof of tenant isolation. Claude created order `SO-2026-0051` and read it back, while ChatGPT successfully returned the same five orders. These results demonstrate successful connector usage, but do not independently prove cross-tenant isolation.

### 3. What I want to learn next

I want to become better at verifying production systems directly, including live Hyperdrive configuration, Workers Logs, and the actual runtime database role. I also want to perform a restore-and-recovery drill so I can verify that the recovery process works, rather than relying only on the existence of backups.

I look forward to learning more about dedicated databases and tenant routing, as well as semantic search with pgvector. I also want to improve my habit of documenting and capturing evidence throughout development instead of leaving it until the end.
