/**
 * Database-backed retrieval evaluation, safely.
 *
 * This is a separate path from the in-memory evaluation: it runs the real
 * `searchPolicyPassages` inside `runForTenant`, so pgvector ranking, the
 * transaction-local tenant setting and RLS are exercised.
 *
 * It is deliberately strict:
 * - targets are a fixed allowlist (tier + organization + company); live
 *   fixture organization IDs come only from named environment variables
 *   (locally `.dev.vars`), never from source or command-line arguments;
 * - fixture environment configuration is checked strictly: missing, malformed,
 *   unexpected or ambiguous mappings are refused, and errors name variables
 *   only, never values;
 * - the runtime connection must be the least-privilege `stockroom_app` role;
 * - the database, Neon project and Neon branch must match their expected
 *   values before a question runs;
 * - every returned reference is checked against the tenant's expected fixture
 *   inventory and against the tenant's own rows;
 * - questions and labels are supplied separately, and only the question text
 *   reaches retrieval.
 *
 * Owner connections are not used here. The runtime URLs come from
 * `RUNTIME_DATABASE_URL_SHARED_DB` and `RUNTIME_DATABASE_URL_ENTERPRISE_DB`,
 * which are separate from the owner URLs used by migrations.
 */

import { assertEmbedding, type Embedder } from "./embeddings.ts";
import {
  assertDatabaseIdentity,
  EmbedSafetyError,
  expectedBranchIdentity,
  readDatabaseIdentity,
} from "./embed-pipeline.ts";
import {
  searchPolicyPassages,
  type PolicySearchResult,
} from "./retrieval.ts";
import { runForTenant, type Queryable } from "./sales-db.ts";
import type {
  ExpandedExpected,
  ExpandedQuestionFile,
  ExpandedSplit,
  PolicyCorpus,
} from "./expanded-eval.ts";
import { splitExpandedQuestions } from "./expanded-eval.ts";
import type { RetrievalQuestionFile } from "./retrieval-eval.ts";

export const DB_EVAL_TIERS = ["shared", "enterprise"] as const;
export type DbEvalTier = (typeof DB_EVAL_TIERS)[number];

/**
 * Environment names for the operational fixture organization IDs. The values
 * are supplied locally (for example in the git-ignored `.dev.vars`) and are
 * never kept in a tracked file. The names are a fixed allowlist.
 */
export const DB_EVAL_FIXTURE_ORG_ENV = {
  sharedAcme: "DB_EVAL_FIXTURE_ORG_SHARED_ACME",
  sharedNorthwind: "DB_EVAL_FIXTURE_ORG_SHARED_NORTHWIND",
} as const;

const FIXTURE_ORG_ENV_PREFIX = "DB_EVAL_FIXTURE_ORG_";
const FIXTURE_ORG_ENV_NAMES = new Set<string>(
  Object.values(DB_EVAL_FIXTURE_ORG_ENV),
);
const FIXTURE_ORG_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

type OrgIdSource =
  | { kind: "environment"; variable: string }
  | { kind: "fixed"; value: string };

export type DbEvalTargetSpec = {
  id: string;
  tier: DbEvalTier;
  database: string;
  company: "acme" | "northwind";
  connectionVariable: string;
  orgIdSource: OrgIdSource;
};

/**
 * The fixed target allowlist. A target ID is a logical fixture name, never an
 * organization ID typed on the command line. Demo targets keep their public
 * placeholder name; operational fixture IDs come from the two environment
 * variables above.
 */
export const DB_EVAL_TARGETS = [
  {
    id: "shared:acme",
    tier: "shared",
    database: "neondb",
    company: "acme",
    connectionVariable: "RUNTIME_DATABASE_URL_SHARED_DB",
    orgIdSource: {
      kind: "environment",
      variable: DB_EVAL_FIXTURE_ORG_ENV.sharedAcme,
    },
  },
  {
    id: "shared:northwind",
    tier: "shared",
    database: "neondb",
    company: "northwind",
    connectionVariable: "RUNTIME_DATABASE_URL_SHARED_DB",
    orgIdSource: {
      kind: "environment",
      variable: DB_EVAL_FIXTURE_ORG_ENV.sharedNorthwind,
    },
  },
  {
    id: "shared:demo-company",
    tier: "shared",
    database: "neondb",
    company: "acme",
    connectionVariable: "RUNTIME_DATABASE_URL_SHARED_DB",
    orgIdSource: { kind: "fixed", value: "demo-company" },
  },
  {
    id: "enterprise:demo-company",
    tier: "enterprise",
    database: "stockroom_enterprise",
    company: "northwind",
    connectionVariable: "RUNTIME_DATABASE_URL_ENTERPRISE_DB",
    orgIdSource: { kind: "fixed", value: "demo-company" },
  },
] as const satisfies readonly DbEvalTargetSpec[];

/** A target after its fixture organization ID has been resolved in memory. */
export type DbEvalTarget = Omit<DbEvalTargetSpec, "orgIdSource"> & {
  orgId: string;
};

/** The client surface the harness needs. */
export type DbEvalClient = Queryable & {
  end(): Promise<void>;
};

export class DbEvalSafetyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DbEvalSafetyError";
  }
}

/** One evaluation question, already separated from its runtime retrieval. */
export type DbEvalQuestion = {
  id: string;
  companyId: "acme" | "northwind";
  question: string;
  expected: ExpandedExpected;
  split: "baseline" | ExpandedSplit;
  /** Expanded-set category; absent for the original baseline. */
  category?: "paraphrase" | "off-topic" | "similar-but-unsupported";
};

export type DbEvalOptions = {
  mode: "preflight" | "execute";
  dataset: "baseline" | "expanded";
  targetIds: string[];
  /** Where the full report is saved; only valid with `--execute`. */
  outputPath?: string;
  /** Allows replacing an existing report file. */
  overwrite?: boolean;
};

/**
 * Refuses report destinations that could hold a secret or a configuration.
 *
 * The path is a destination, never a database target. A JSON file outside the
 * repository is the recommended use.
 */
export function validateReportOutputPath(path: string): string {
  const value = path.trim();
  if (value === "") {
    throw new DbEvalSafetyError("--output needs a non-empty path.");
  }

  const normalized = value.replace(/\\/g, "/").toLowerCase();
  const segments = normalized.split("/").filter((segment) => segment !== "");
  const base = segments.at(-1) ?? "";

  if (!base.endsWith(".json")) {
    throw new DbEvalSafetyError("--output must end with .json.");
  }
  if (
    base.startsWith(".env") ||
    base.startsWith(".dev.vars") ||
    ["package.json", "package-lock.json", "tsconfig.json"].includes(base)
  ) {
    throw new DbEvalSafetyError(
      "--output must not point at a configuration or secret file.",
    );
  }
  if (
    segments.some((segment) =>
      [".git", ".cloudflare", "node_modules"].includes(segment),
    )
  ) {
    throw new DbEvalSafetyError(
      "--output must not point inside .git, .cloudflare or node_modules.",
    );
  }

  return value;
}

/** Refuses an accidental replacement of an existing report. */
export function assertReportDestinationAvailable(
  exists: boolean,
  overwrite: boolean | undefined,
): void {
  if (exists && overwrite !== true) {
    throw new DbEvalSafetyError(
      "The report file already exists. Pass --overwrite to replace it.",
    );
  }
}

/** Exact-match lookup against the fixed target allowlist. */
export function targetSpecById(id: string): DbEvalTargetSpec {
  const target = DB_EVAL_TARGETS.find((item) => item.id === id);
  if (target === undefined) {
    // Never echo the input: it could contain an organization ID.
    throw new DbEvalSafetyError(
      "Unknown evaluation target. Use one listed by the harness.",
    );
  }
  return target;
}

type FixtureOrgResolution =
  | { status: "resolved"; orgId: string }
  | { status: "missing"; variable: string };

function readFixtureOrgId(
  spec: DbEvalTargetSpec,
  environment: Record<string, string | undefined>,
): FixtureOrgResolution {
  if (spec.orgIdSource.kind === "fixed") {
    return { status: "resolved", orgId: spec.orgIdSource.value };
  }

  const variable = spec.orgIdSource.variable;
  const raw = environment[variable];
  if (raw === undefined || raw.trim() === "") {
    return { status: "missing", variable };
  }
  if (raw !== raw.trim() || !FIXTURE_ORG_ID_PATTERN.test(raw)) {
    throw new DbEvalSafetyError(
      `${variable} is not a valid fixture organization identifier.`,
    );
  }
  return { status: "resolved", orgId: raw };
}

/**
 * Validates the whole fixture-organization environment: only the fixed names
 * are accepted, every supplied value has a safe shape, and no two targets in
 * the same tier and database can share an organization ID.
 */
function assertFixtureOrgEnvironment(
  environment: Record<string, string | undefined>,
): void {
  for (const name of Object.keys(environment)) {
    if (
      name.startsWith(FIXTURE_ORG_ENV_PREFIX) &&
      !FIXTURE_ORG_ENV_NAMES.has(name)
    ) {
      throw new DbEvalSafetyError(
        "Unexpected fixture organization environment variable. " +
          "Use only the documented DB_EVAL_FIXTURE_ORG_ names.",
      );
    }
  }

  const used = new Map<string, DbEvalTargetSpec>();
  for (const spec of DB_EVAL_TARGETS) {
    const resolution = readFixtureOrgId(spec, environment);
    if (resolution.status === "missing") continue;

    const key = `${spec.tier}\u0000${spec.database}\u0000${resolution.orgId}`;
    const previous = used.get(key);
    if (previous !== undefined && previous.id !== spec.id) {
      throw new DbEvalSafetyError(
        "Ambiguous fixture organization mapping between targets " +
          `${previous.id} and ${spec.id}.`,
      );
    }
    used.set(key, spec);
  }
}

function resolveTargetSpec(
  spec: DbEvalTargetSpec,
  environment: Record<string, string | undefined>,
): DbEvalTarget {
  const resolution = readFixtureOrgId(spec, environment);
  if (resolution.status === "missing") {
    throw new DbEvalSafetyError(
      `Missing fixture organization setting ${resolution.variable}. ` +
        "Add it to the local environment or .dev.vars. No connection was opened.",
    );
  }

  return {
    id: spec.id,
    tier: spec.tier,
    database: spec.database,
    company: spec.company,
    connectionVariable: spec.connectionVariable,
    orgId: resolution.orgId,
  };
}

function resolveTargets(
  specs: readonly DbEvalTargetSpec[],
  environment: Record<string, string | undefined>,
): DbEvalTarget[] {
  assertFixtureOrgEnvironment(environment);
  return specs.map((spec) => resolveTargetSpec(spec, environment));
}

/**
 * Resolves one allowlisted target from the supplied environment. Missing,
 * malformed, unexpected or ambiguous fixture configuration is refused, and no
 * error message includes an organization ID.
 */
export function targetById(
  id: string,
  environment: Record<string, string | undefined>,
): DbEvalTarget {
  const spec = targetSpecById(id);
  assertFixtureOrgEnvironment(environment);
  return resolveTargetSpec(spec, environment);
}

function selectedTargetSpecs(options: DbEvalOptions): DbEvalTargetSpec[] {
  if (options.targetIds.length === 0) return [...DB_EVAL_TARGETS];
  return [...new Set(options.targetIds.map((id) => targetSpecById(id).id))].map(
    (id) => targetSpecById(id),
  );
}

/** Parses only the flags the harness documents. */
export function parseDbEvalOptions(argv: readonly string[]): DbEvalOptions {
  let mode: DbEvalOptions["mode"] = "preflight";
  let dataset: DbEvalOptions["dataset"] | undefined;
  let outputPath: string | undefined;
  let overwrite = false;
  const targetIds: string[] = [];

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    const value = (): string => {
      const next = argv[index + 1];
      if (next === undefined || next.startsWith("--")) {
        throw new DbEvalSafetyError(`${argument} needs a value.`);
      }
      index += 1;
      return next.trim();
    };

    switch (argument) {
      case "--execute":
        mode = "execute";
        break;
      case "--overwrite":
        overwrite = true;
        break;
      case "--dataset": {
        const raw = value();
        if (raw !== "baseline" && raw !== "expanded") {
          throw new DbEvalSafetyError("--dataset must be baseline or expanded.");
        }
        dataset = raw;
        break;
      }
      case "--target":
        targetIds.push(targetSpecById(value()).id);
        break;
      case "--output":
        outputPath = validateReportOutputPath(value());
        break;
      default:
        throw new DbEvalSafetyError(
          `Unknown argument "${argument}". Use --dataset, --target, --output, --overwrite or --execute.`,
        );
    }
  }

  if (dataset === undefined) {
    throw new DbEvalSafetyError("Pass --dataset baseline or --dataset expanded.");
  }
  if (outputPath !== undefined && mode !== "execute") {
    throw new DbEvalSafetyError("--output is only valid with --execute.");
  }
  if (overwrite && outputPath === undefined) {
    throw new DbEvalSafetyError("--overwrite is only valid with --output.");
  }

  return {
    mode,
    dataset,
    targetIds,
    ...(outputPath === undefined ? {} : { outputPath }),
    overwrite,
  };
}

/** Turns the original baseline into the harness's common shape. */
export function normalizeBaselineQuestions(
  file: RetrievalQuestionFile,
): DbEvalQuestion[] {
  return file.questions.map((item, index) => ({
    id: `baseline-${index + 1}`,
    companyId: item.companyId,
    question: item.question,
    expected:
      item.expected === "abstain"
        ? { outcome: "abstain" }
        : {
            outcome: "answerable",
            documentId: item.expected.documentId,
            line: item.expected.line,
          },
    split: "baseline",
  }));
}

/** Turns the expanded set into the harness shape with its frozen split. */
export function normalizeExpandedQuestions(
  file: ExpandedQuestionFile,
): DbEvalQuestion[] {
  const split = splitExpandedQuestions(file.questions);

  return file.questions.map((item) => ({
    id: item.id,
    companyId: item.companyId,
    question: item.question,
    expected: item.expected,
    split: split.get(item.id) ?? "calibration",
    category: item.category,
  }));
}

export type DbEvalPreflight = {
  mode: DbEvalOptions["mode"];
  dataset: DbEvalOptions["dataset"];
  targets: DbEvalTargetSpec[];
  missing: string[];
  expectedIdentityMissing: string[];
  ready: boolean;
  questionCounts: Array<{ targetId: string; count: number }>;
};

/**
 * Checks names and the fixed mapping without opening a connection.
 *
 * It never reads a value into a message: missing variables are reported by
 * name only.
 */
export function preflightDbEval(
  options: DbEvalOptions,
  environment: Record<string, string | undefined>,
  questions: readonly DbEvalQuestion[],
  policies: PolicyCorpus,
): DbEvalPreflight {
  const targets = selectedTargetSpecs(options);

  for (const target of targets) {
    const company = policies[target.company];
    if (company === undefined || company.documents.length === 0) {
      throw new DbEvalSafetyError(
        `No expected policy inventory exists for "${target.company}", so the target cannot be verified.`,
      );
    }
  }

  for (const question of questions) {
    if (!targets.some((target) => target.company === question.companyId)) {
      throw new DbEvalSafetyError(
        `No selected target covers company "${question.companyId}".`,
      );
    }
  }

  // Refuses malformed, unexpected or ambiguous fixture mappings now. Missing
  // names are reported below without opening a connection.
  assertFixtureOrgEnvironment(environment);

  const missingFixtureOrg = targets.flatMap((target) => {
    const resolution = readFixtureOrgId(target, environment);
    return resolution.status === "missing" ? [resolution.variable] : [];
  });
  const missingConnections = [
    ...new Set(
      targets
        .map((target) => target.connectionVariable)
        .filter((name) => (environment[name] ?? "").trim() === ""),
    ),
  ];
  const missing = [...new Set([...missingFixtureOrg, ...missingConnections])];
  const expectedIdentityMissing = [
    "EXPECTED_NEON_PROJECT_ID",
    "EXPECTED_NEON_BRANCH_ID",
  ].filter((name) => (environment[name] ?? "").trim() === "");

  return {
    mode: options.mode,
    dataset: options.dataset,
    targets,
    missing,
    expectedIdentityMissing,
    ready: missing.length === 0 && expectedIdentityMissing.length === 0,
    questionCounts: targets.map((target) => ({
      targetId: target.id,
      count: questions.filter((item) => item.companyId === target.company).length,
    })),
  };
}

// ---------------------------------------------------------------------------
// Runtime identity
// ---------------------------------------------------------------------------

export const RUNTIME_ROLE_SQL =
  "select rolname, rolsuper, rolbypassrls, rolcreaterole, rolcanlogin " +
  "from pg_roles where rolname = current_user";

export type RuntimeRole = {
  rolname: string;
  rolsuper: boolean;
  rolbypassrls: boolean;
  rolcreaterole: boolean;
  rolcanlogin: boolean;
};

export async function readRuntimeRole(
  queryable: Queryable,
): Promise<RuntimeRole> {
  const { rows } = await queryable.query(RUNTIME_ROLE_SQL);
  const row = rows[0];

  if (row === undefined) {
    throw new DbEvalSafetyError(
      "The runtime role could not be read, so the target is refused.",
    );
  }

  return {
    rolname: String(row.rolname ?? ""),
    rolsuper: row.rolsuper === true,
    rolbypassrls: row.rolbypassrls === true,
    rolcreaterole: row.rolcreaterole === true,
    rolcanlogin: row.rolcanlogin === true,
  };
}

/** Rejects an owner, superuser or any elevated runtime role. */
export function assertRuntimeRole(role: RuntimeRole): void {
  if (
    role.rolname !== "stockroom_app" ||
    role.rolsuper ||
    role.rolbypassrls ||
    role.rolcreaterole
  ) {
    throw new DbEvalSafetyError(
      "The evaluation connection must be the least-privilege stockroom_app " +
        "role without SUPERUSER, BYPASSRLS or CREATEROLE.",
    );
  }
}

// ---------------------------------------------------------------------------
// Expected inventory and reference checks
// ---------------------------------------------------------------------------

/** The expected document lines and text for one target. */
export type ExpectedInventory = Map<
  string,
  { lines: Set<number>; content: Map<number, string> }
>;

/**
 * Builds the expected inventory from the fixture policies, never from the
 * database. A target whose company has no fixture fails closed.
 */
export function expectedInventory(
  target: Pick<DbEvalTarget, "company">,
  policies: PolicyCorpus,
): ExpectedInventory {
  const company = policies[target.company];
  if (company === undefined || company.documents.length === 0) {
    throw new DbEvalSafetyError(
      `No expected policy inventory exists for "${target.company}".`,
    );
  }

  const inventory: ExpectedInventory = new Map();
  for (const document of company.documents) {
    inventory.set(document.documentId, {
      lines: new Set(document.rules.map((_, index) => index + 1)),
      content: new Map(document.rules.map((rule, index) => [index + 1, rule])),
    });
  }
  return inventory;
}

export type Reference = { documentId: string; line: number };

/** True when a reference is in the target's expected fixture inventory. */
export function referenceInInventory(
  reference: Reference,
  inventory: ExpectedInventory,
): boolean {
  return inventory.get(reference.documentId)?.lines.has(reference.line) === true;
}

/** Checks a returned reference against the tenant's own rows. */
export const TENANT_REFERENCE_EXISTS_SQL =
  "select exists(select 1 from public.policy_passages " +
  "where org_id = $1 and document_id = $2 and line = $3) as present";

/** Reads a reference back inside the same tenant transaction. */
export async function referenceBelongsToTenant(
  queryable: Queryable,
  orgId: string,
  reference: Reference,
): Promise<boolean> {
  const { rows } = await queryable.query(TENANT_REFERENCE_EXISTS_SQL, [
    orgId,
    reference.documentId,
    reference.line,
  ]);
  return rows[0]?.present === true;
}

// ---------------------------------------------------------------------------
// Running
// ---------------------------------------------------------------------------

export type DbEvalSummary = {
  total: number;
  answerable: number;
  abstain: number;
  expectedMatches: number;
  falseAbstentions: number;
  citationMisses: number;
  falsePositives: number;
  unexpectedReferences: number;
  crossTenantReferences: number;
};

export type DbEvalQuestionResult = {
  targetId: string;
  tier: DbEvalTier;
  orgId: string;
  company: "acme" | "northwind";
  questionId: string;
  question: string;
  split: DbEvalQuestion["split"];
  category?: DbEvalQuestion["category"];
  expected: ExpandedExpected;
  abstained: boolean;
  /** Candidates in the order the database ranked them, with their rank. */
  passages: Array<Reference & { similarity: number; rank: number }>;
  bestSimilarity: number | null;
  secondBestSimilarity: number | null;
  thirdBestSimilarity: number | null;
  bestSecondMargin: number | null;
  expectedMatch: boolean;
  falseAbstention: boolean;
  citationMiss: boolean;
  falsePositive: boolean;
  unexpectedReferences: Reference[];
  crossTenantReferences: Reference[];
};

export type DbEvalReport = {
  version: 1;
  dataset: DbEvalOptions["dataset"];
  threshold: number;
  targets: Array<{
    targetId: string;
    tier: DbEvalTier;
    orgId: string;
    company: "acme" | "northwind";
    database: string;
    results: DbEvalQuestionResult[];
    summary: DbEvalSummary;
    bySplit: Record<string, DbEvalSummary>;
  }>;
  byTier: Record<DbEvalTier, DbEvalSummary>;
};

export type DbEvalDependencies = {
  environment: Record<string, string | undefined>;
  connect: (connectionString: string) => Promise<DbEvalClient>;
  embedder: Embedder;
  policies: PolicyCorpus;
  threshold: number;
  /** Injectable for a spy in tests; production uses the real tool function. */
  retrieve?: (
    queryable: Queryable,
    orgId: string,
    embedding: readonly number[],
    options: { threshold: number },
  ) => Promise<PolicySearchResult>;
};

function emptySummary(): DbEvalSummary {
  return {
    total: 0,
    answerable: 0,
    abstain: 0,
    expectedMatches: 0,
    falseAbstentions: 0,
    citationMisses: 0,
    falsePositives: 0,
    unexpectedReferences: 0,
    crossTenantReferences: 0,
  };
}

function addToSummary(
  summary: DbEvalSummary,
  result: DbEvalQuestionResult,
): void {
  summary.total += 1;
  if (result.expected.outcome === "answerable") summary.answerable += 1;
  else summary.abstain += 1;
  if (result.expectedMatch) summary.expectedMatches += 1;
  if (result.falseAbstention) summary.falseAbstentions += 1;
  if (result.citationMiss) summary.citationMisses += 1;
  if (result.falsePositive) summary.falsePositives += 1;
  summary.unexpectedReferences += result.unexpectedReferences.length;
  summary.crossTenantReferences += result.crossTenantReferences.length;
}

function summarize(results: readonly DbEvalQuestionResult[]): DbEvalSummary {
  const summary = emptySummary();
  for (const result of results) addToSummary(summary, result);
  return summary;
}

/**
 * Runs the selected targets under their runtime roles.
 *
 * Callers must opt in deliberately; the CLI only calls this with `--execute`.
 */
export async function runDatabaseBackedEval(
  options: DbEvalOptions,
  questions: readonly DbEvalQuestion[],
  dependencies: DbEvalDependencies,
): Promise<DbEvalReport> {
  const preflight = preflightDbEval(
    options,
    dependencies.environment,
    questions,
    dependencies.policies,
  );

  if (!preflight.ready) {
    throw new DbEvalSafetyError(
      `Missing configuration: ${[
        ...preflight.missing,
        ...preflight.expectedIdentityMissing,
      ].join(", ")}. No connection was opened.`,
    );
  }

  const expected = expectedBranchIdentity(dependencies.environment);
  const retrieve = dependencies.retrieve ?? searchPolicyPassages;
  const selectedTargets = resolveTargets(
    preflight.targets,
    dependencies.environment,
  );
  const targets: DbEvalReport["targets"] = [];

  for (const target of selectedTargets) {
    const connectionString =
      dependencies.environment[target.connectionVariable] ?? "";

    let client: DbEvalClient;
    try {
      client = await dependencies.connect(connectionString);
    } catch {
      // The driver's message can carry a host or user; it is never forwarded.
      throw new DbEvalSafetyError(
        `Could not open ${target.connectionVariable}. Check that it is a Step 09 runtime connection.`,
      );
    }

    try {
      const identity = await readDatabaseIdentity(client);
      assertDatabaseIdentity(identity, target.tier, expected, {
        requireBranch: true,
      });

      const role = await readRuntimeRole(client);
      assertRuntimeRole(role);

      const inventory = expectedInventory(target, dependencies.policies);
      const results: DbEvalQuestionResult[] = [];

      for (const question of questions.filter(
        (item) => item.companyId === target.company,
      )) {
        const [vector] = await dependencies.embedder([question.question]);
        const embedding = assertEmbedding(vector);

        const search = await runForTenant(
          client,
          target.orgId,
          (transaction) =>
            retrieve(transaction, target.orgId, embedding, {
              threshold: dependencies.threshold,
            }),
          { readOnly: true },
        );

        const passages = search.passages.map((passage, index) => ({
          documentId: passage.documentId,
          line: passage.line,
          similarity: passage.similarity,
          rank: index + 1,
        }));

        const bestSimilarity = passages[0]?.similarity ?? null;
        const secondBestSimilarity = passages[1]?.similarity ?? null;
        const thirdBestSimilarity = passages[2]?.similarity ?? null;
        const bestSecondMargin =
          bestSimilarity === null || secondBestSimilarity === null
            ? null
            : bestSimilarity - secondBestSimilarity;

        const unexpectedReferences = passages
          .filter((passage) => !referenceInInventory(passage, inventory))
          .map(({ documentId, line }) => ({ documentId, line }));

        const crossTenantReferences: Reference[] = [];
        for (const passage of passages) {
          const belongs = await runForTenant(
            client,
            target.orgId,
            (transaction) =>
              referenceBelongsToTenant(transaction, target.orgId, passage),
            { readOnly: true },
          );
          if (!belongs) {
            crossTenantReferences.push({
              documentId: passage.documentId,
              line: passage.line,
            });
          }
        }

        const answerableExpected =
          question.expected.outcome === "answerable"
            ? question.expected
            : null;
        const expectedMatch =
          answerableExpected === null
            ? search.abstained
            : passages.some(
                (passage) =>
                  passage.documentId === answerableExpected.documentId &&
                  passage.line === answerableExpected.line,
              );

        const result: DbEvalQuestionResult = {
          targetId: target.id,
          tier: target.tier,
          orgId: target.orgId,
          company: target.company,
          questionId: question.id,
          question: question.question,
          split: question.split,
          ...(question.category === undefined
            ? {}
            : { category: question.category }),
          expected: question.expected,
          abstained: search.abstained,
          passages,
          bestSimilarity,
          secondBestSimilarity,
          thirdBestSimilarity,
          bestSecondMargin,
          expectedMatch,
          falseAbstention:
            question.expected.outcome === "answerable" && search.abstained,
          citationMiss:
            question.expected.outcome === "answerable" &&
            !search.abstained &&
            !expectedMatch,
          falsePositive:
            question.expected.outcome === "abstain" && !search.abstained,
          unexpectedReferences,
          crossTenantReferences,
        };

        results.push(result);
      }

      const bySplit: Record<string, DbEvalSummary> = {};
      for (const split of new Set(results.map((result) => result.split))) {
        bySplit[split] = summarize(
          results.filter((result) => result.split === split),
        );
      }

      targets.push({
        targetId: target.id,
        tier: target.tier,
        orgId: target.orgId,
        company: target.company,
        database: target.database,
        results,
        summary: summarize(results),
        bySplit,
      });
    } catch (error) {
      if (
        error instanceof DbEvalSafetyError ||
        error instanceof EmbedSafetyError
      ) {
        throw error;
      }

      // Never forward a driver message: it can name a host, role or statement.
      throw new DbEvalSafetyError(
        "The database evaluation stopped safely. Check the runtime connection, identity and migration state.",
      );
    } finally {
      await client.end().catch(() => undefined);
    }
  }

  const byTier = {
    shared: summarize(
      targets
        .filter((target) => target.tier === "shared")
        .flatMap((target) => target.results),
    ),
    enterprise: summarize(
      targets
        .filter((target) => target.tier === "enterprise")
        .flatMap((target) => target.results),
    ),
  };

  return {
    version: 1,
    dataset: options.dataset,
    threshold: dependencies.threshold,
    targets,
    byTier,
  };
}
