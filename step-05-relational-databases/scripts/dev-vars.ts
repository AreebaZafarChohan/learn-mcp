/**
 * Loads `.dev.vars` into `process.env` for this step's command-line scripts.
 *
 * Wrangler reads this file for `wrangler dev`; a plain Node process does not,
 * so `db:migrate` and `db:seed` read it themselves and both commands use one
 * source. An existing environment variable always wins, which is how a script
 * can be pointed at another Neon branch for one run without editing the file.
 *
 * Parsing stays deliberately small: `KEY=VALUE` lines, optional `export`,
 * `#` comment lines, and optional surrounding quotes. A line that does not fit
 * is skipped rather than guessed at. Nothing here ever prints a value.
 */

import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const DEV_VARS_FILE = fileURLToPath(
  new URL("../.dev.vars", import.meta.url).href,
);

export async function loadDevVars(): Promise<void> {
  let text: string;
  try {
    text = await readFile(DEV_VARS_FILE, "utf8");
  } catch {
    // No local file is normal for CI and for a deployed run.
    return;
  }

  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("#")) continue;

    const withoutExport = trimmed.startsWith("export ")
      ? trimmed.slice("export ".length)
      : trimmed;
    const separator = withoutExport.indexOf("=");
    if (separator <= 0) continue;

    const key = withoutExport.slice(0, separator).trim();
    if (key === "") continue;

    let value = withoutExport.slice(separator + 1).trim();
    const quoted =
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"));
    if (quoted && value.length >= 2) value = value.slice(1, -1);

    if (process.env[key] === undefined) process.env[key] = value;
  }
}
