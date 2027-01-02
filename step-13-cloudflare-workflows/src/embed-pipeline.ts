/**
 * Safety rules for the embedding script, kept away from Node and the database.
 *
 * The script that writes embeddings must know three things before it touches a
 * row: which tier it targets, that the connected database really is that
 * tier's Step 09 database, and which organization it acts for. These helpers
 * decide those questions from explicit values, and every message names a
 * variable or a database, never a connection string.
 */

import type { Queryable, SqlRow } from "./sales-db.ts";
import {
  splitPolicyDocument,
  type PolicyPassageInput,
} from "./retrieval.ts";

/** The two tiers the script may target. */
export const EMBED_TIERS = ["shared", "enterprise"] as const;
export type EmbedTier = (typeof EMBED_TIERS)[number];

/** The exact `.dev.vars` name for each tier's owner connection. */
export const EMBED_CONNECTION_VARIABLE: Record<EmbedTier, string> = {
  shared: "TENANT_DATABASE_URL_SHARED_DB",
  enterprise: "TENANT_DATABASE_URL_ENTERPRISE_DB",
};

/** The database each tier must resolve to. */
export const EMBED_DATABASE_NAME: Record<EmbedTier, string> = {
  shared: "neondb",
  enterprise: "stockroom_enterprise",
};

/** Names the script reads. Only the tenant URLs must come from `.dev.vars`. */
export const EMBED_MANAGED_VARIABLES = [
  EMBED_CONNECTION_VARIABLE.shared,
  EMBED_CONNECTION_VARIABLE.enterprise,
  "CLOUDFLARE_ACCOUNT_ID",
  "WORKERS_AI_API_TOKEN",
  "EMBEDDING_PROVIDER",
  "EMBEDDING_BATCH_TEXTS",
  "EMBEDDING_BATCH_CHARS",
  "WORKERS_AI_TIMEOUT_MS",
  "WORKERS_AI_MAX_ATTEMPTS",
  "EXPECTED_NEON_PROJECT_ID",
  "EXPECTED_NEON_BRANCH_ID",
] as const;

/** A safety refusal. Messages never carry a secret or a connection string. */
export class EmbedSafetyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmbedSafetyError";
  }
}

// ---------------------------------------------------------------------------
// Arguments
// ---------------------------------------------------------------------------

export type EmbedOptions = {
  tier: EmbedTier;
  orgId: string;
  company?: "acme" | "northwind";
  products: boolean;
  dryRun: boolean;
};

/** True for one of the tiers this script knows. */
export function isEmbedTier(value: unknown): value is EmbedTier {
  return (
    typeof value === "string" &&
    (EMBED_TIERS as readonly string[]).includes(value)
  );
}

/**
 * Parses the CLI. Tier and organization are required, and at least one kind of
 * work must be chosen; there is no implicit "all tenants" mode.
 */
export function parseEmbedOptions(argv: readonly string[]): EmbedOptions {
  let tier: EmbedTier | undefined;
  let orgId: string | undefined;
  let company: EmbedOptions["company"];
  let products = false;
  let dryRun = false;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    const value = (): string => {
      const next = argv[index + 1];
      if (next === undefined || next.startsWith("--")) {
        throw new EmbedSafetyError(`${argument} needs a value.`);
      }
      index += 1;
      return next.trim();
    };

    switch (argument) {
      case "--tier": {
        const raw = value();
        if (!isEmbedTier(raw)) {
          throw new EmbedSafetyError(
            "--tier must be shared or enterprise.",
          );
        }
        tier = raw;
        break;
      }
      case "--org": {
        const raw = value();
        if (raw === "") {
          throw new EmbedSafetyError("--org must not be empty.");
        }
        orgId = raw;
        break;
      }
      case "--company": {
        const raw = value();
        if (raw !== "acme" && raw !== "northwind") {
          throw new EmbedSafetyError("--company must be acme or northwind.");
        }
        company = raw;
        break;
      }
      case "--products":
        products = true;
        break;
      case "--dry-run":
        dryRun = true;
        break;
      default:
        throw new EmbedSafetyError(
          `Unknown argument "${argument}". Use --tier, --org, --company, ` +
            "--products or --dry-run.",
        );
    }
  }

  if (tier === undefined) {
    throw new EmbedSafetyError("Pass --tier shared or --tier enterprise.");
  }
  if (orgId === undefined) {
    throw new EmbedSafetyError("Pass the company with --org <organization-id>.");
  }
  if (company === undefined && !products) {
    throw new EmbedSafetyError(
      "Pass --company acme, --company northwind, or --products.",
    );
  }

  return { tier, orgId, company, products, dryRun };
}

// ---------------------------------------------------------------------------
// Environment and identity
// ---------------------------------------------------------------------------

/**
 * Reads one tier's owner connection, with no fallback.
 *
 * `DATABASE_URL` is deliberately ignored: a single unlabelled URL is how a
 * run reaches the wrong database.
 */
export function resolveTierConnection(
  environment: Record<string, string | undefined>,
  tier: EmbedTier,
): string {
  const name = EMBED_CONNECTION_VARIABLE[tier];
  const value = environment[name]?.trim();

  if (value === undefined || value === "") {
    throw new EmbedSafetyError(
      `${name} is not set. Add it to the local .dev.vars; ` +
        "DATABASE_URL is not a fallback.",
    );
  }

  return value;
}

/** The HTTP embedder's optional numeric settings, as read from the environment. */
export type HttpEmbeddingSettings = {
  batch: { maxTexts?: number; maxChars?: number };
  timeoutMs?: number;
  maxAttempts?: number;
};

/** Reads the optional HTTP settings; the embedder validates and defaults them. */
export function httpEmbeddingSettings(
  environment: Record<string, string | undefined>,
): HttpEmbeddingSettings {
  const number = (name: string): number | undefined => {
    const value = environment[name]?.trim();
    if (value === undefined || value === "") return undefined;
    return Number(value);
  };

  return {
    batch: {
      maxTexts: number("EMBEDDING_BATCH_TEXTS"),
      maxChars: number("EMBEDDING_BATCH_CHARS"),
    },
    timeoutMs: number("WORKERS_AI_TIMEOUT_MS"),
    maxAttempts: number("WORKERS_AI_MAX_ATTEMPTS"),
  };
}

/** The Neon identity settings, read only when present. */
export type ExpectedBranchIdentity = {
  projectId?: string;
  branchId?: string;
};

function nonEmpty(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed === undefined || trimmed === "" ? undefined : trimmed;
}

/** Reads the optional expected project and branch IDs. */
export function expectedBranchIdentity(
  environment: Record<string, string | undefined>,
): ExpectedBranchIdentity {
  const projectId = nonEmpty(environment.EXPECTED_NEON_PROJECT_ID);
  const branchId = nonEmpty(environment.EXPECTED_NEON_BRANCH_ID);

  return {
    ...(projectId === undefined ? {} : { projectId }),
    ...(branchId === undefined ? {} : { branchId }),
  };
}

/** The identity a connection reports. */
export type DatabaseIdentity = {
  database: string;
  ownerRole: string;
  projectId?: string | null;
  branchId?: string | null;
};

/** Reads the database name, owner and any Neon identity settings. */
export const DATABASE_IDENTITY_SQL =
  "select current_database() as database, current_user as \"ownerRole\", " +
  "current_setting('neon.project_id', true) as \"projectId\", " +
  "current_setting('neon.branch_id', true) as \"branchId\"";

export async function readDatabaseIdentity(
  queryable: Queryable,
): Promise<DatabaseIdentity> {
  const { rows } = await queryable.query(DATABASE_IDENTITY_SQL);
  const row = rows[0] ?? {};

  return {
    database: String(row.database ?? ""),
    ownerRole: String(row.ownerRole ?? ""),
    projectId:
      row.projectId === undefined || row.projectId === null
        ? null
        : String(row.projectId),
    branchId:
      row.branchId === undefined || row.branchId === null
        ? null
        : String(row.branchId),
  };
}

/**
 * Refuses a connection that is not the chosen tier's database.
 *
 * A real run also requires the expected Neon project and branch, because the
 * same database names exist on earlier steps' branches. A dry run may pass
 * `requireBranch: false` and then reports the branch as unverified.
 */
export function assertDatabaseIdentity(
  identity: DatabaseIdentity,
  tier: EmbedTier,
  expected: ExpectedBranchIdentity,
  options: { requireBranch: boolean },
): void {
  const required = EMBED_DATABASE_NAME[tier];
  if (identity.database !== required) {
    throw new EmbedSafetyError(
      `The connection is not the ${tier} Step 09 database: ` +
        `expected "${required}", refused.`,
    );
  }

  if (options.requireBranch) {
    if (
      expected.projectId === undefined ||
      expected.branchId === undefined ||
      nonEmpty(identity.projectId ?? undefined) === undefined ||
      nonEmpty(identity.branchId ?? undefined) === undefined
    ) {
      throw new EmbedSafetyError(
        "The Neon branch identity cannot be verified. Set " +
          "EXPECTED_NEON_PROJECT_ID and EXPECTED_NEON_BRANCH_ID from the Step 09 " +
          "branch before a real embedding run.",
      );
    }
  }

  if (
    expected.projectId !== undefined &&
    identity.projectId !== expected.projectId
  ) {
    throw new EmbedSafetyError(
      "The Neon project identity does not match EXPECTED_NEON_PROJECT_ID.",
    );
  }
  if (
    expected.branchId !== undefined &&
    identity.branchId !== expected.branchId
  ) {
    throw new EmbedSafetyError(
      "The Neon branch identity does not match EXPECTED_NEON_BRANCH_ID.",
    );
  }
}

// ---------------------------------------------------------------------------
// Tenant selection
// ---------------------------------------------------------------------------

/**
 * True when the company has at least one business row here.
 *
 * This checks the target database, not D1: a Node script has no Worker
 * bindings, so it cannot prove the organization is a Step 09 organization.
 * The branch identity check is what keeps it on the Step 09 branch.
 */
export const ORG_PRESENCE_SQL =
  "select (exists (select 1 from public.products where org_id = $1) " +
  "or exists (select 1 from public.policy_documents where org_id = $1)) as present";

export async function assertOrgExists(
  queryable: Queryable,
  orgId: string,
): Promise<void> {
  const { rows } = await queryable.query(ORG_PRESENCE_SQL, [orgId]);
  if (rows[0]?.present !== true) {
    throw new EmbedSafetyError(
      `The organization "${orgId}" has no rows in this database. ` +
        "Check that it belongs to this Step 09 database.",
    );
  }
}

// ---------------------------------------------------------------------------
// Policy idempotency
// ---------------------------------------------------------------------------

/** One stored passage, without its vector. */
export type ExistingPolicyPassage = {
  line: number;
  content: string;
  embedded: boolean;
};

/** Reads a document's current passages, tenant first. */
export const READ_POLICY_PASSAGES_SQL =
  "SELECT line, content, (embedding IS NOT NULL) AS embedded " +
  "FROM public.policy_passages WHERE org_id = $1 AND document_id = $2 " +
  "ORDER BY line";

function isTrue(value: unknown): boolean {
  return value === true || value === 1 || value === "1" || value === "t";
}

export async function readExistingPolicyPassages(
  queryable: Queryable,
  orgId: string,
  documentId: string,
): Promise<ExistingPolicyPassage[]> {
  const { rows } = await queryable.query(READ_POLICY_PASSAGES_SQL, [
    orgId,
    documentId,
  ]);

  return rows.map((row: SqlRow) => ({
    line: Number(row.line ?? 0),
    content: String(row.content ?? ""),
    embedded: isTrue(row.embedded),
  }));
}

/**
 * True when the document must be embedded again.
 *
 * Same lines, same text and every stored vector present means the document is
 * unchanged. Anything else (new rules, edited text, a missing vector) means
 * replace it atomically.
 */
export function documentNeedsEmbedding(
  existing: readonly ExistingPolicyPassage[],
  incoming: readonly PolicyPassageInput[],
): boolean {
  if (existing.length !== incoming.length) return true;

  return incoming.some((passage, index) => {
    const stored = existing[index];
    return (
      stored === undefined ||
      stored.line !== passage.line ||
      stored.content !== passage.content ||
      !stored.embedded
    );
  });
}

// ---------------------------------------------------------------------------
// The dry-run plan
// ---------------------------------------------------------------------------

export type PolicyCompanyFixture = {
  documents: Array<{
    documentId: string;
    title: string;
    rules: string[];
  }>;
};

export type DocumentPlan = {
  documentId: string;
  title: string;
  passageCount: number;
  existingCount: number;
  embeddedCount: number;
  needsEmbedding: boolean;
};

export type ProductPlan = {
  total: number;
  described: number;
  embedded: number;
  missingEmbeddings: number;
};

export type EmbeddingPlan = {
  tier: EmbedTier;
  orgId: string;
  database: string;
  documents: DocumentPlan[];
  products?: ProductPlan;
};

/** Counts the product work for one organization. */
export const PRODUCT_EMBEDDING_PLAN_SQL =
  "select count(*)::int as total, " +
  "count(*) filter (where description is not null and btrim(description) <> '')::int as described, " +
  "count(description_embedding)::int as embedded " +
  "from public.products where org_id = $1";

/**
 * Builds the dry-run plan with reads only.
 *
 * It takes no embedder and writes nothing, so it cannot call Workers AI or
 * change a row. The caller must already have checked the database identity and
 * the organization.
 */
export async function planEmbeddingWork(
  queryable: Queryable,
  options: Pick<EmbedOptions, "tier" | "orgId" | "products">,
  company: PolicyCompanyFixture | undefined,
): Promise<EmbeddingPlan> {
  const documents: DocumentPlan[] = [];

  if (company !== undefined) {
    for (const document of company.documents) {
      const incoming = splitPolicyDocument(document.rules.join("\n"));
      const existing = await readExistingPolicyPassages(
        queryable,
        options.orgId,
        document.documentId,
      );

      documents.push({
        documentId: document.documentId,
        title: document.title,
        passageCount: incoming.length,
        existingCount: existing.length,
        embeddedCount: existing.filter((passage) => passage.embedded).length,
        needsEmbedding: documentNeedsEmbedding(existing, incoming),
      });
    }
  }

  let products: ProductPlan | undefined;
  if (options.products) {
    const { rows } = await queryable.query(PRODUCT_EMBEDDING_PLAN_SQL, [
      options.orgId,
    ]);
    const row = rows[0] ?? {};

    const total = Number(row.total ?? 0);
    const described = Number(row.described ?? 0);
    const embedded = Number(row.embedded ?? 0);

    products = {
      total,
      described,
      embedded,
      missingEmbeddings: Math.max(0, described - embedded),
    };
  }

  return {
    tier: options.tier,
    orgId: options.orgId,
    database: EMBED_DATABASE_NAME[options.tier],
    documents,
    ...(products === undefined ? {} : { products }),
  };
}

/** A counts-only summary for the dry run. */
export function renderEmbeddingPlan(plan: EmbeddingPlan): string {
  const lines = [
    `Dry run for ${plan.database} (${plan.tier}), organization ${plan.orgId}`,
  ];

  for (const document of plan.documents) {
    lines.push(
      `- ${document.documentId}: ${document.passageCount} passage(s), ` +
        `${document.embeddedCount}/${document.existingCount} embedded, ` +
        `${document.needsEmbedding ? "would embed" : "unchanged, would skip"}`,
    );
  }

  if (plan.products !== undefined) {
    lines.push(
      `- products: ${plan.products.described} described of ${plan.products.total}, ` +
        `${plan.products.embedded} embedded, ` +
        `${plan.products.missingEmbeddings} missing`,
    );
  }

  return lines.join("\n");
}
