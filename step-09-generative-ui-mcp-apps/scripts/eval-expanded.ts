/**
 * `npm run eval:expanded`: the 52-question expanded evaluation.
 *
 * It runs in memory over the policy fixtures. Without `--real` it uses the
 * deterministic test embedder; `--real` uses Workers AI through the same HTTP
 * client as the baseline evaluation. Calibration and held-out results are
 * reported separately from one run, with one frozen threshold.
 *
 * No database is opened or written.
 */

import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EVAL_POLICIES } from "../evals/policies.ts";
import {
  deterministicTestEmbedder,
  type Embedder,
} from "../src/embeddings.ts";
import {
  expandedQuestionFileSchema,
  runExpandedRetrievalEval,
  splitExpandedQuestions,
  validateExpandedQuestionFile,
  validateExpandedSplit,
} from "../src/expanded-eval.ts";
import { loadDevVarsStrict } from "./dev-vars.ts";
import { createHttpEmbedder } from "./workers-ai-http.ts";

/** The frozen evaluation threshold; production keeps its own 0.5 default. */
export const EXPANDED_EVAL_THRESHOLD = 0.3;

async function main(): Promise<void> {
  const scriptDirectory = dirname(fileURLToPath(import.meta.url));
  const raw = await readFile(
    join(scriptDirectory, "..", "evals", "expanded-retrieval.json"),
    "utf8",
  );
  const file = expandedQuestionFileSchema.parse(JSON.parse(raw));

  validateExpandedQuestionFile(file, EVAL_POLICIES);
  const split = splitExpandedQuestions(file.questions);
  validateExpandedSplit(file.questions, split);

  let embedder: Embedder = deterministicTestEmbedder;
  if (process.argv.includes("--real")) {
    await loadDevVarsStrict([
      "CLOUDFLARE_ACCOUNT_ID",
      "WORKERS_AI_API_TOKEN",
    ]);
    embedder = createHttpEmbedder({
      accountId: process.env.CLOUDFLARE_ACCOUNT_ID ?? "",
      apiToken: process.env.WORKERS_AI_API_TOKEN ?? "",
    });
  }

  const report = await runExpandedRetrievalEval({
    file,
    policies: EVAL_POLICIES,
    embedder,
    threshold: EXPANDED_EVAL_THRESHOLD,
  });

  console.log(JSON.stringify(report, null, 2));
}

try {
  await main();
} catch (error) {
  console.error(
    "The expanded evaluation could not run:",
    error instanceof Error ? error.message : "unknown error",
  );
  process.exitCode = 1;
}
