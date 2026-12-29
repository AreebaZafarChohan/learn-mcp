/**
 * `npm run deploy:preflight`: local-only deployment configuration check.
 *
 * It reads `cloudflare.config.ts`, checks names and bindings, and prints
 * PASS/FAIL lines. It never reads a secret value, contacts Cloudflare or
 * deploys anything.
 */

import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import config from "../cloudflare.config.ts";
import {
  checkDeploymentConfig,
  snapshotFromWorkerConfig,
} from "../src/deploy-preflight.ts";

const result = checkDeploymentConfig(snapshotFromWorkerConfig(config));

const wranglerPath = fileURLToPath(
  new URL("../wrangler.toml", import.meta.url).href,
);
const checks = [
  ...result.checks,
  {
    name: "Single deployment configuration",
    ok: !existsSync(wranglerPath),
    detail: "no wrangler.toml beside cloudflare.config.ts",
  },
];

for (const check of checks) {
  console.log(`${check.ok ? "PASS" : "FAIL"} ${check.name}: ${check.detail}`);
}

const ready = checks.every((check) => check.ok);
console.log(`READY=${ready}`);
console.log("Deployment still requires explicit owner approval.");

if (!ready) process.exitCode = 1;
