/**
 * `npm run embed`: loads the sample policies and product vectors.
 *
 * Examples, from this step's folder:
 *
 *   npm run embed -- --tier shared --org <organization-id> --company acme
 *   npm run embed -- --tier enterprise --org <organization-id> --company northwind
 *   npm run embed -- --tier shared --org <organization-id> --products
 *   npm run embed -- --tier shared --org <organization-id> --products --dry-run
 *
 * The tier is required and maps to TENANT_DATABASE_URL_SHARED_DB or
 * TENANT_DATABASE_URL_ENTERPRISE_DB in the git-ignored `.dev.vars`. There is no
 * DATABASE_URL fallback. Before any write the script checks the connected
 * database's name, and for a real run it requires the expected Neon project and
 * branch IDs, so a Step 07 branch cannot be mistaken for Step 08.
 *
 * The deterministic embedder is used only when EMBEDDING_PROVIDER=test. A real
 * run calls Workers AI over HTTP with WORKERS_AI_API_TOKEN and
 * CLOUDFLARE_ACCOUNT_ID; that is separate from the Worker's AI binding.
 *
 * It prints counts and document names only: never a connection string, token,
 * host or document text.
 */

import { createDatabaseClient } from "../src/db.ts";
import {
  assertEmbedding,
  deterministicTestEmbedder,
  type Embedder,
} from "../src/embeddings.ts";
import {
  assertDatabaseIdentity,
  assertOrgExists,
  documentNeedsEmbedding,
  EMBED_CONNECTION_VARIABLE,
  EMBED_MANAGED_VARIABLES,
  expectedBranchIdentity,
  httpEmbeddingSettings,
  parseEmbedOptions,
  planEmbeddingWork,
  readDatabaseIdentity,
  readExistingPolicyPassages,
  renderEmbeddingPlan,
  resolveTierConnection,
} from "../src/embed-pipeline.ts";
import {
  readProductsWithoutEmbeddings,
  replacePolicyDocument,
  splitPolicyDocument,
  writeProductEmbedding,
} from "../src/retrieval.ts";
import {
  TENANT_SETTING_SQL,
  type Queryable,
  type SqlRow,
} from "../src/sales-db.ts";
import { EVAL_POLICIES } from "../evals/policies.ts";
import { loadDevVarsStrict } from "./dev-vars.ts";
import { createHttpEmbedder } from "./workers-ai-http.ts";

function chooseEmbedder(
  environment: Record<string, string | undefined>,
): Embedder {
  if ((environment.EMBEDDING_PROVIDER ?? "").trim().toLowerCase() === "test") {
    return deterministicTestEmbedder;
  }

  const settings = httpEmbeddingSettings(environment);

  return createHttpEmbedder({
    accountId: environment.CLOUDFLARE_ACCOUNT_ID ?? "",
    apiToken: environment.WORKERS_AI_API_TOKEN ?? "",
    batch: settings.batch,
    ...(settings.timeoutMs === undefined
      ? {}
      : { timeoutMs: settings.timeoutMs }),
    ...(settings.maxAttempts === undefined
      ? {}
      : { maxAttempts: settings.maxAttempts }),
  });
}

async function main(): Promise<void> {
  const options = parseEmbedOptions(process.argv.slice(2));

  await loadDevVarsStrict(EMBED_MANAGED_VARIABLES, [
    EMBED_CONNECTION_VARIABLE[options.tier],
  ]);

  const connectionString = resolveTierConnection(process.env, options.tier);
  const expected = expectedBranchIdentity(process.env);
  const client = createDatabaseClient(connectionString);

  const queryable: Queryable = {
    async query(sql, params = []) {
      const result = await client.query(sql, params);
      return { rows: result.rows as SqlRow[] };
    },
  };

  /** One transaction with this company set for RLS. */
  async function inTenant<T>(run: () => Promise<T>): Promise<T> {
    await client.query("BEGIN");
    try {
      await client.query(TENANT_SETTING_SQL, [options.orgId]);
      const value = await run();
      await client.query("COMMIT");
      return value;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    }
  }

  try {
    await client.connect();

    // Identity and tenant checks happen in a read-only transaction, with the
    // selected company set so the reads do not depend on owner BYPASSRLS.
    await client.query("BEGIN TRANSACTION READ ONLY");
    try {
      const identity = await readDatabaseIdentity(queryable);
      assertDatabaseIdentity(identity, options.tier, expected, {
        requireBranch: !options.dryRun,
      });

      await client.query(TENANT_SETTING_SQL, [options.orgId]);
      await assertOrgExists(queryable, options.orgId);

      if (options.dryRun) {
        const plan = await planEmbeddingWork(
          queryable,
          options,
          options.company === undefined
            ? undefined
            : EVAL_POLICIES[options.company],
        );
        console.log(renderEmbeddingPlan(plan));
        return;
      }
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
    }

    const embedder = chooseEmbedder(process.env);

    if (options.company !== undefined) {
      for (const document of EVAL_POLICIES[options.company].documents) {
        const content = document.rules.join("\n");
        const incoming = splitPolicyDocument(content);

        const existing = await readExistingPolicyPassages(
          queryable,
          options.orgId,
          document.documentId,
        );
        if (!documentNeedsEmbedding(existing, incoming)) {
          console.log(
            `document ${document.documentId}: unchanged, skipped`,
          );
          continue;
        }

        const vectors = await embedder(
          incoming.map((passage) => passage.content),
        );
        const embedded = incoming.map((passage, index) => ({
          ...passage,
          embedding: assertEmbedding(vectors[index]),
        }));

        const saved = await inTenant(() =>
          replacePolicyDocument(
            queryable,
            options.orgId,
            {
              documentId: document.documentId,
              title: document.title,
              content,
            },
            embedded,
          ),
        );

        console.log(
          `document ${saved.documentId}: ${saved.passageCount} passage(s) saved`,
        );
      }
    }

    if (options.products) {
      const products = await inTenant(() =>
        readProductsWithoutEmbeddings(queryable, options.orgId, 500),
      );

      if (products.length > 0) {
        const vectors = await embedder(
          products.map((product) => product.description),
        );
        const validated = vectors.map((vector) => assertEmbedding(vector));

        await inTenant(async () => {
          for (let index = 0; index < products.length; index += 1) {
            const product = products[index]!;
            await writeProductEmbedding(
              queryable,
              options.orgId,
              product.productId,
              validated[index]!,
            );
          }
        });
      }

      console.log(`products: ${products.length} description(s) embedded`);
    }
  } finally {
    await client.end().catch(() => undefined);
  }
}

const invokedDirectly =
  process.argv?.[1]
    ?.replace(/\\/g, "/")
    .endsWith("scripts/embed.ts") ?? false;

if (invokedDirectly) {
  try {
    await main();
  } catch (error) {
    // Safe by construction: the safety errors name a variable or database,
    // and no branch of this script puts a secret in a message.
    console.error(
      "Embedding failed:",
      error instanceof Error ? error.message : "unknown error",
    );
    process.exitCode = 1;
  }
}
