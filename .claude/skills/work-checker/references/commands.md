# The code half's commands

Run every command from the root of the learner's fork, with the path to `scripts/check.py` wherever this skill is installed. Add `--save FILE` to keep the report; a saved report ends with a seal, so a later `stepcheck` can tell if it was edited.

## stepcheck STEP [--run] [--live] [--url URL]

The check before a commit. It reads the step's README (its **Submission checklist**) and the step's files, and reports in sections:

| Section | What it looks for |
| --- | --- |
| Files the step asks for | Steps 1 to 21: `package.json`, `cloudflare.config.ts`, `tsconfig.json`, `NOTES.md`, `claude.png`, `chatgpt.png`, `.dev.vars.example` (from step 5), and the documents the checklist names (`TENANCY.md`, `SECURITY.md`, `DISTRIBUTION.md`, `CLIENT.md`, `evals/...`). Steps 22 to 24: the `work/` and `scorer/` files their checklists name |
| NOTES.md | The live `/mcp` URL in the first lines (and that it is this step's Worker), a `Route:` line with one route, an `Hours:` line with numbers, the `Practice:` answers line that step 22's scorer reads, a defence video link at steps 4, 8, 10, 15, 18 and 21 (and a demo video at 21), and the three reflection lines |
| Git | `.dev.vars`, `.env`, `node_modules/`, `.wrangler/`, `.cloudflare/` or `dist/` tracked by git; a lockfile committed; the `step-NN-done` tag; files not committed yet |
| Secrets | Anthropic, OpenAI, Stripe and GitHub keys, webhook secrets, private keys, Cloudflare tokens, Postgres connection strings with a password, and secrets assigned in code or config. Placeholders (`<...>`, `your-...`, `PASSWORD@`) are ignored |
| Stack and tenancy rules (steps 1 to 21) | From `AGENTS.md`: no `wrangler.jsonc`, `wrangler.toml` or `wrangler` dependency; `compatibilityDate` set, no `nodejs_compat`; the Worker named `learn-mcp-step-NN` and no earlier step's name left; MCP SDK v2, not `@modelcontextprotocol/sdk`; `createMcpHandler`, never `McpAgent`; Zod 4, with input schemas wrapped in `z.object(...)`; the `dev`, `deploy`, `typecheck`, `test` (from 7) and `build:widgets` (from 9) scripts; no module-level collection written to (data kept in memory); from step 4, no tool input with a company or user ID field; from step 6, `FORCE ROW LEVEL SECURITY` in the migrations, no `BYPASSRLS` grant, `set_config` used; from step 7, the database driver imported by at most two files in `src/` and a cross-tenant test file; from step 17, `ARCHITECTURE.md` and `scripts/check-architecture.sh` |
| Exam rules (steps 22 to 24) | No Mock A or Mock B question copied into a file the learner wrote (code compares the text; you never read the mocks) |
| Typecheck, tests and architecture (`--run`) | `npm run typecheck`, `npm test -- --run` and, from step 17, `bash scripts/check-architecture.sh`, each with its exit code and last lines. Needs `npm install` first. Not available in the chat tab |
| The live server (`--live`, steps 1 to 21) | Calls the `/mcp` URL from the first lines of `NOTES.md` (or `--url`) with a `tools/list` request in the 2026-07-28 shape (`MCP-Protocol-Version`, `Mcp-Method` and the `_meta` envelope), without signing in, one try, 20-second timeout, no secret sent. Steps 1 to 3: it must answer with its tools, which are listed. From step 4: it must not list tools (if it does, anyone can reach it, and the other live checks are skipped); it must answer 401 with `WWW-Authenticate: Bearer resource_metadata="…"`; that metadata must name `authorization_servers`; and the token `not-a-real-token` must be refused. Tools behind sign-in are not called: the screenshots cover them. An unreachable server is a lead, unless the checker's computer has no network |
| Saved checker reports | Any report in the step edited after it was saved |

The rule checks read the code's text, not its meaning: a hit is a lead. A module-level `Map` that only holds constants, or an ID field in a schema that is not a tool's input, is fine once the learner has looked. Comments are ignored.

## rules STEP

Only the stack and tenancy rules above, for one step.

## secrets FOLDER

Only the secret scan, for any folder (for example the whole fork before the first push).

## selftest

Builds a tiny fork in a temporary folder with planted mistakes (a wrong Worker name, `McpAgent`, Zod 3, a company ID in a tool's input, a connection string, a committed `.dev.vars`, an edited report, a copied mock question, failing tests and more) and shows each one is caught. Run it the first time the skill is used in a conversation.
