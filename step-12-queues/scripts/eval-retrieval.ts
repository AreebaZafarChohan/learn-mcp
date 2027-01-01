/**
 * `npm run eval:retrieval`: the fixed 12-question retrieval evaluation.
 *
 * By default it uses the deterministic test embedder, so it needs no network,
 * no database and no credentials, and its numbers are comparable from run to
 * run. `--real` uses Workers AI instead, which needs `WORKERS_AI_API_TOKEN`,
 * `CLOUDFLARE_ACCOUNT_ID` and the git-ignored `.dev.vars`; that run measures
 * the real model and is what tunes the threshold.
 *
 * The exit code is non-zero when either README number drops below its minimum.
 */

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EVAL_POLICIES } from "../evals/policies.ts";
import { deterministicTestEmbedder, type Embedder } from "../src/embeddings.ts";
import {
  renderRetrievalEvalReport,
  retrievalQuestionFileSchema,
  runRetrievalEval,
} from "../src/retrieval-eval.ts";
import { createHttpEmbedder } from "./workers-ai-http.ts";

async function main(): Promise<void> {
  const scriptDirectory = dirname(fileURLToPath(import.meta.url));
  const raw = await readFile(
    join(scriptDirectory, "..", "evals", "retrieval.json"),
    "utf8",
  );
  const questionFile = retrievalQuestionFileSchema.parse(JSON.parse(raw));

  let embedder: Embedder = deterministicTestEmbedder;

  if (process.argv.includes("--real")) {
    const { loadDevVars } = await import("./dev-vars.ts");
    await loadDevVars();

    embedder = createHttpEmbedder({
      accountId: process.env.CLOUDFLARE_ACCOUNT_ID ?? "",
      apiToken: process.env.WORKERS_AI_API_TOKEN ?? "",
    });
  }

  const report = await runRetrievalEval({
    policies: EVAL_POLICIES,
    questionFile,
    embedder,
  });

  console.log(renderRetrievalEvalReport(report));
  process.exitCode = report.passed ? 0 : 1;
}

try {
  await main();
} catch (error) {
  // Never print a connection string or token: these errors do not carry one.
  console.error(
    "The retrieval evaluation could not run:",
    error instanceof Error ? error.message : "unknown error",
  );
  process.exitCode = 1;
}
