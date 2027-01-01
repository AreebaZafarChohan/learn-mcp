import { describe, expect, it } from "vitest";
import migration from "../db/migrations/0009_policy_retrieval.sql?raw";

/**
 * Static checks on the prepared migration. They prove the file keeps the
 * tenant guard and the pgvector column; they do not prove PostgreSQL accepts
 * it, which needs a disposable database.
 */

describe("migration 0009: policy retrieval", () => {
  it("enables pgvector and declares the fixed dimension", () => {
    expect(migration).toContain("create extension if not exists vector");
    expect(migration.match(/vector\(1024\)/g)?.length).toBeGreaterThanOrEqual(2);
  });

  it("keeps the company in every key", () => {
    expect(migration).toContain("primary key (org_id, document_id)");
    expect(migration).toContain("primary key (org_id, document_id, line)");
    expect(migration).toContain(
      "foreign key (org_id, document_id)\n    references public.policy_documents (org_id, document_id)",
    );
  });

  it("forces RLS with both policy clauses on both new tables", () => {
    for (const table of ["policy_documents", "policy_passages"]) {
      expect(migration).toContain(
        `alter table public.${table} enable row level security`,
      );
      expect(migration).toContain(
        `alter table public.${table} force row level security`,
      );
      expect(migration).toContain(
        `create policy tenant_isolation on public.${table}`,
      );
    }

    expect(
      migration.match(
        /using \(org_id = current_setting\('app\.tenant_id', true\)\)/g,
      )?.length,
    ).toBeGreaterThanOrEqual(2);
    expect(
      migration.match(
        /with check \(org_id = current_setting\('app\.tenant_id', true\)\)/g,
      )?.length,
    ).toBeGreaterThanOrEqual(2);
  });

  it("grants only the runtime privileges the tools use", () => {
    expect(migration).toContain(
      "grant select, insert, update on table public.policy_documents to stockroom_app",
    );
    expect(migration).toContain(
      "grant select, insert, delete on table public.policy_passages to stockroom_app",
    );
  });

  it("verifies the product backfill instead of assuming owner bypass", () => {
    expect(migration).toContain(
      "perform set_config('app.tenant_id', 'demo-company', true)",
    );
    expect(migration).toContain("if demo_total = 0");
    expect(migration).toContain("if demo_described <> demo_total");
    expect(migration).toContain("if fleet_total = 0");
    expect(migration).toContain("needs BYPASSRLS or a tenant-aware runner");
  });

  it("checks the tenant key and foreign key in the catalog", () => {
    expect(migration).toContain("contype = 'p'");
    expect(migration).toContain("contype = 'f'");
    expect(migration).toContain(
      "FOREIGN KEY (org_id, document_id)%",
    );
  });

  it("adds no vector index before EXPLAIN justifies one", () => {
    expect(migration).not.toMatch(/using\s+hnsw/i);
  });
});
