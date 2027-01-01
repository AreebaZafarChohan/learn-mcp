/**
 * Atomic persistence for a database-backed evaluation report.
 *
 * This is Node-only: it writes a JSON file outside the Worker runtime. It
 * never touches a database, a model or a configuration file. The destination
 * is validated first, an existing file is refused unless `overwrite` is true,
 * and the content is written to a temporary sibling before a rename.
 */

import { randomUUID } from "node:crypto";
import { access, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import {
  assertReportDestinationAvailable,
  validateReportOutputPath,
} from "../src/db-retrieval-eval.ts";

/** True when the path already exists, without reading it. */
async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch (error) {
    if ((error as { code?: string }).code === "ENOENT") return false;
    throw error;
  }
}

/**
 * Writes one report and returns the absolute destination.
 *
 * A failed write removes its temporary file. A destination that is a
 * directory fails at the rename, after which the temporary file is removed
 * too.
 */
export async function writeReportFile(
  path: string,
  report: unknown,
  overwrite: boolean,
): Promise<string> {
  const destination = resolve(validateReportOutputPath(path));
  assertReportDestinationAvailable(
    await pathExists(destination),
    overwrite,
  );

  await mkdir(dirname(destination), { recursive: true });
  const temporary = `${destination}.tmp-${process.pid}-${randomUUID()}`;

  try {
    await writeFile(temporary, JSON.stringify(report, null, 2), {
      encoding: "utf8",
      flag: "wx",
    });
    if (overwrite) await rm(destination, { force: true });
    await rename(temporary, destination);
    return destination;
  } catch (error) {
    await rm(temporary, { force: true }).catch(() => undefined);
    throw error;
  }
}
