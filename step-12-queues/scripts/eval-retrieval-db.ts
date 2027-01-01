/**
 * `npm run eval:retrieval:db`: database-backed retrieval evaluation.
 *
 * Preflight is the default and opens no connection. `--execute` is the explicit
 * opt-in and needs runtime-role connection strings and the operational fixture
 * organization IDs in `.dev.vars`:
 *
 *   RUNTIME_DATABASE_URL_SHARED_DB
 *   RUNTIME_DATABASE_URL_ENTERPRISE_DB
 *   DB_EVAL_FIXTURE_ORG_SHARED_ACME
 *   DB_EVAL_FIXTURE_ORG_SHARED_NORTHWIND
 *
 * plus EXPECTED_NEON_PROJECT_ID and EXPECTED_NEON_BRANCH_ID. Owner URLs are
 * never used for retrieval. Missing names are printed; values never are.
 */

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EVAL_POLICIES } from "../evals/policies.ts";
import { createDatabaseClient } from "../src/db.ts";
import {
  normalizeBaselineQuestions,
  normalizeExpandedQuestions,
  parseDbEvalOptions,
  preflightDbEval,
  runDatabaseBackedEval,
} from "../src/db-retrieval-eval.ts";
import {
  deterministicTestEmbedder,
  type Embedder,
} from "../src/embeddings.ts";
import { expandedQuestionFileSchema } from "../src/expanded-eval.ts";
import { retrievalQuestionFileSchema } from "../src/retrieval-eval.ts";
import { loadDevVarsStrict } from "./dev-vars.ts";
import { writeReportFile } from "./report-file.ts";
import { createHttpEmbedder } from "./workers-ai-http.ts";

/** Matches the fixed evaluation; the production default stays 0.5. */
export const DB_EVAL_THRESHOLD = 0.3;

const MANAGED_VARIABLES = [
  "RUNTIME_DATABASE_URL_SHARED_DB",
  "RUNTIME_DATABASE_URL_ENTERPRISE_DB",
  "EXPECTED_NEON_PROJECT_ID",
  "EXPECTED_NEON_BRANCH_ID",
  "CLOUDFLARE_ACCOUNT_ID",
  "WORKERS_AI_API_TOKEN",
  "EMBEDDING_PROVIDER",
  "DB_EVAL_FIXTURE_ORG_SHARED_ACME",
  "DB_EVAL_FIXTURE_ORG_SHARED_NORTHWIND",
] as const;

function chooseEmbedder(
  environment: Record<string, string | undefined>,
): Embedder {
  if ((environment.EMBEDDING_PROVIDER ?? "").trim().toLowerCase() === "test") {
    return deterministicTestEmbedder;
  }

  return createHttpEmbedder({
    accountId: environment.CLOUDFLARE_ACCOUNT_ID ?? "",
    apiToken: environment.WORKERS_AI_API_TOKEN ?? "",
  });
}

async function main(): Promise<void> {
  const options = parseDbEvalOptions(process.argv.slice(2));
  await loadDevVarsStrict(MANAGED_VARIABLES);

  const scriptDirectory = dirname(fileURLToPath(import.meta.url));
  const evalsDirectory = join(scriptDirectory, "..", "evals");

  const questions =
    options.dataset === "baseline"
      ? normalizeBaselineQuestions(
          retrievalQuestionFileSchema.parse(
            JSON.parse(
              await readFile(join(evalsDirectory, "retrieval.json"), "utf8"),
            ),
          ),
        )
      : normalizeExpandedQuestions(
          expandedQuestionFileSchema.parse(
            JSON.parse(
              await readFile(
                join(evalsDirectory, "expanded-retrieval.json"),
                "utf8",
              ),
            ),
          ),
        );

  const preflight = preflightDbEval(
    options,
    process.env,
    questions,
    EVAL_POLICIES,
  );

  console.log(
    JSON.stringify(
      {
        mode: preflight.mode,
        dataset: preflight.dataset,
        targets: preflight.targets.map((target) => ({
          id: target.id,
          tier: target.tier,
          database: target.database,
          company: target.company,
          connectionVariable: target.connectionVariable,
        })),
        missing: preflight.missing,
        expectedIdentityMissing: preflight.expectedIdentityMissing,
        ready: preflight.ready,
        questionCounts: preflight.questionCounts,
      },
      null,
      2,
    ),
  );

  if (!preflight.ready) {
    process.exitCode = 1;
    return;
  }

  if (options.mode !== "execute") return;

  const embedder = chooseEmbedder(process.env);
  const report = await runDatabaseBackedEval(options, questions, {
    environment: process.env,
    policies: EVAL_POLICIES,
    embedder,
    threshold: DB_EVAL_THRESHOLD,
    connect: async (connectionString) => {
      const client = createDatabaseClient(connectionString);
      await client.connect();

      return {
        async query(sql, params = []) {
          const result = await client.query(sql, params);
          return { rows: result.rows };
        },
        end: () => client.end(),
      };
    },
  });

  console.log(JSON.stringify(report, null, 2));

  if (options.outputPath !== undefined) {
    const written = await writeReportFile(
      options.outputPath,
      report,
      options.overwrite === true,
    );
    console.error(`Report written to ${written}`);
  }
}

try {
  await main();
} catch (error) {
  // The harness's errors name variables or targets, never values.
  console.error(
    "The database-backed evaluation could not run:",
    error instanceof Error ? error.message : "unknown error",
  );
  process.exitCode = 1;
}
