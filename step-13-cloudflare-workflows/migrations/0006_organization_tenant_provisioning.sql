-- PROVISION TENANT ROUTING FOR EVERY ORGANIZATION
--
-- Every company in the sign-in database needs exactly one routing row before
-- the tenant router can serve it. The trigger makes that row part of the same
-- INSERT that creates the company, so the two cannot disagree or half-happen.
--
-- The default is the shared database. Moving a company to the enterprise tier
-- stays an operator UPDATE on tenants, never a tool input.
--
-- The backfill preserves existing rows (INSERT OR IGNORE): an enterprise
-- company keeps its tier and binding, and a retry changes nothing.
insert or ignore into tenants (org_id, tier, database_binding)
select id, 'shared', 'SHARED_DB' from organization;

create trigger if not exists organization_tenant_provisioning
after insert on organization
begin
  insert or ignore into tenants (org_id, tier, database_binding)
  values (new.id, 'shared', 'SHARED_DB');
end;
