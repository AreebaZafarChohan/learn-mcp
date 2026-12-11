/**
 * Secret bindings that `wrangler types` cannot infer.
 *
 * `wrangler types` reads `wrangler.jsonc`, which holds no secrets, so the
 * generated `Env` in `worker-configuration.d.ts` does not list `DATABASE_URL`.
 * Declaring it here merges into the same global `Env` interface and keeps the
 * value out of configuration files. It is optional because a missing value
 * must fail with the clear message in `db-config.ts`, not while types load.
 */
interface Env {
  DATABASE_URL?: string;
}
