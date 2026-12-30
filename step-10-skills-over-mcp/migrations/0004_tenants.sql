-- Tenant routing metadata: which database serves each company.
--
-- This is control-plane data in the sign-in database, not business data.
-- `database_binding` is a SYMBOLIC name only (for example SHARED_DB or
-- ENTERPRISE_DB): the Worker maps it to a Hyperdrive binding, and Hyperdrive
-- holds the database credential. Never store a URL, host, password, token or
-- connection string in this table.
--
-- `org_id` is Better Auth's organization ID. The foreign key was written after
-- checking `migrations/0001_better_auth_schema.sql`, where `organization.id`
-- is the primary key, so a routing row cannot outlive its company.
--
-- This migration inserts no rows. Creating a company's routing record is an
-- operator decision, made per tenant, never a migration (a migration would
-- give every learner a fake production tenant).
create table if not exists "tenants" (
  "org_id" text not null primary key references "organization" ("id") on delete cascade,
  "tier" text not null check ("tier" in ('shared', 'enterprise')),
  "database_binding" text not null check (length(trim("database_binding")) > 0),
  "createdAt" date not null default current_timestamp,
  "updatedAt" date not null default current_timestamp
);
