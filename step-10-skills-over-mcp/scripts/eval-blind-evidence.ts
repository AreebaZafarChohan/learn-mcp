/**
 * `npm run eval:evidence:blind`: evaluates the frozen evidence validator on
 * the Phase 6R blind dataset.
 *
 * It is local only: no Workers AI, no Neon, no SQL. The manifest is checked
 * before the run, so a validator or dataset edit cannot be silently included.
 */

import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { EVAL_POLICIES } from "../evals/policies.ts";
import {
  BlindEvalError,
  blindQuestionFileSchema,
  runBlindEvidenceEval,
} from "../src/blind-evidence-eval.ts";

const MANIFEST = {
  algorithm: "sha256",
  files: {} as Record<string, string>,
};

async function main(): Promise<void> {
  const scriptDirectory = dirname(fileURLToPath(import.meta.url));
  const projectRoot = join(scriptDirectory, "..");

  const rawDataset = await readFile(
    join(projectRoot, "evals", "blind-evidence-retrieval.json"),
    "utf8",
  );
  const file = blindQuestionFileSchema.parse(JSON.parse(rawDataset));

  const manifestValue: unknown = JSON.parse(
    await readFile(
      join(projectRoot, "evals", "blind-evidence-manifest.json"),
      "utf8",
    ),
  );
  const manifest = manifestValue as typeof MANIFEST;

  if (manifest.algorithm !== "sha256" || typeof manifest.files !== "object") {
    throw new BlindEvalError("The blind manifest is malformed.");
  }

  const mismatched: string[] = [];
  for (const [path, expected] of Object.entries(manifest.files)) {
    const actual = createHash("sha256")
      .update(await readFile(join(projectRoot, path)))
      .digest("hex");
    if (actual !== expected) mismatched.push(path);
  }

  if (mismatched.length > 0) {
    throw new BlindEvalError(
      `The frozen files changed: ${mismatched.join(", ")}. ` +
        "Do not tune on blind results; update the manifest only for a new phase.",
    );
  }

  const report = runBlindEvidenceEval(file, EVAL_POLICIES, {
    manifestVerified: true,
  });

  console.log(JSON.stringify(report, null, 2));
}

try {
  await main();
} catch (error) {
  console.error(
    "The blind evaluation could not run:",
    error instanceof Error ? error.message : "unknown error",
  );
  process.exitCode = 1;
}
