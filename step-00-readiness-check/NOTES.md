# Step 00: Are You Ready? Readiness Check — Notes

**Learner:** Areeba Zafar
**Date:** 2 December 2026
**AI coding assistant:** OpenCode (no Claude Pro subscription; no Claude Project was used)

This file records my tool versions and the result of each of the seven readiness checks.
It contains no secrets: every key, token and connection string stays in `.dev.vars` or in
Wrangler secrets, never here.

## 1. Environment versions

| Tool / environment | Version | Checked with |
| --- | --- | --- |
| Node.js | v26.13.1 | `node --version` |
| npm | 11.20.0 | `npm --version` |
| Git | 2.56.1.windows.1 | `git --version` |
| Wrangler | 4.170.0 | `npx wrangler --version` |
| Operating system | Windows | — |
| Shell | PowerShell 5.1 | `$PSVersionTable.PSVersion` |

Node.js is well above the bootcamp's minimum of version 24.

## 2. The seven readiness checks

### Check 1 — Git and GitHub

- GitHub fork created.
- Repository cloned locally.
- GitHub Desktop installed (version 3.7.1) and signed in.
- Existing local `learn-mcp` repository added to GitHub Desktop.
- Current branch verified as `main`.
- `origin` verified as `https://github.com/AreebaZafarChohan/learn-mcp.git`.
- Working tree was clean during inspection (`git status`: "nothing to commit, working tree clean").
- Commit, tag `step-00-done`, and push are still pending.

### Check 2 — The Terminal

- Verified Node.js, npm, Git, and Wrangler versions (see the table above).
- Tested PowerShell environment variable assignment: `$env:STOCKROOM_ENV = "dev"` then
  `echo $env:STOCKROOM_ENV` printed `dev`.
- Confirmed that process environment variables do not automatically carry over to a
  separate terminal window: a second window printed nothing, because each PowerShell window
  is a separate process with its own copy of the environment.
- Readiness check completed.

### Check 3 — Reading TypeScript

- Practised understanding Zod `safeParse()` validation and what it returns
  (`{ success: true, data }` or `{ success: false, error }`).
- Understood why quantity `2.5` fails `.int().positive()`: it is a number and positive, but
  it is not a whole number, so validation fails before any request is sent.
- Understood `await` and asynchronous `fetch`: `fetch` returns a promise, and `await` waits
  for the response before the next line uses it.
- Understood how HTTP 404 is handled: `fetch` does not throw for 404, `res.ok` is false
  outside 200–299, and the function returns `{ ok: false, message: "Stock service answered 404" }`.
- Initial confusion between the input object and the function's return value was corrected
  on retry.
- Readiness check passed after correction.

### Check 4 — HTTP, JSON and APIs

- Used `curl.exe` to inspect the GitHub API response (on Windows, `curl.exe`, not `curl`).
- Verified HTTP `200 OK`.
- Verified `Content-Type: application/json; charset=utf-8`.
- Verified `default_branch: main`.
- Verified that a nonexistent repository returns HTTP 404 with a JSON body
  (`{"message": "Not Found", ...}`).
- Required questions answered correctly.
- Also reviewed HTTP 401/403 and JSON parsing errors as additional learning points: 401 means
  "who are you?", 403 means "I know who you are, but you may not", a rate-limit 403 is not my
  mistake, and `res.json()` throws if the body is not JSON (for example an HTML error page).
- Readiness check passed.

### Check 5 — SQL Basics

- Practised `SELECT`, `WHERE`, `JOIN`, `GROUP BY`, and aggregate functions.
- Understood primary keys (unique, not-null row identity, e.g. `customers.id`) and foreign
  keys (a column pointing at another table's primary key, e.g. `orders.customer_id`).
- Predicted the query result correctly: one row, **Karachi Foods = 500**. Explained that
  **Lahore Traders does not appear at all**, because `WHERE o.total > 100` removes its only
  order (total 50) before grouping, so no row for that customer survives. The 50 is that
  order's total, not a sales total for the customer.
- Understood the difference between filtering rows with `WHERE` (before grouping) and
  filtering groups with `HAVING` (after grouping), and that an aggregate plus a plain column
  requires `GROUP BY`.
- Readiness check passed.

### Check 6 — Keeping Secrets Safe

- Understood `.dev.vars`, `.gitignore`, and `.dev.vars.example`: the real file is ignored,
  the example file is committed with placeholders only.
- Understood local environment variables versus production Wrangler secrets.
- Understood `wrangler secret put NEON_URL` for production, and `env.NEON_URL` in the code
  for both local and production.
- Understood that an exposed credential must first be revoked/rotated, and that deleting the
  commit is not enough because the fork is public.
- Readiness check passed.
- No real secrets or credentials appear anywhere in this file.

### Check 7 — Working with an AI Coding Assistant

- Used OpenCode with the repository's existing `AGENTS.md` and `CLAUDE.md` instructions.
- Used the `build-mcp-server` skill.
- Practised asking for explanations and plans before changes, and kept every session
  read-only until I asked for a change.
- Reviewed permissions and prohibited unauthorized Git operations: no commit, push, tag,
  reset or deploy was run by the assistant.
- Identified remote Streamable HTTP as the suitable deployment model for a server that must
  be reachable by Claude and ChatGPT.
- OpenCode was used instead of Claude. No actual Claude Project was set up or used, and no
  Claude-specific screenshots were taken (Step 00 does not require them).

## 3. Final notes

- Repository: `https://github.com/AreebaZafarChohan/learn-mcp`
- Local repository is connected to my own fork through `origin`.
- GitHub Desktop setup is complete.
- OpenCode was used as the AI coding assistant.
- Commit, tag `step-00-done`, and push are pending.

## 4. Reflection

**What did I learn?**
I learned how the bootcamp's toolchain fits together: Git and GitHub Desktop for saving and
publishing work, Node.js and npm for running the tooling, Wrangler for Cloudflare Workers, and
how a remote MCP server will eventually be reached by Claude and ChatGPT over the internet. I
also practised reading TypeScript I did not write: Zod schemas and `safeParse()`, `await` with
`fetch`, and handling an HTTP 404 without crashing. On the data side I learned how `JOIN`,
`WHERE`, `GROUP BY` and `SUM` combine, and why a filter on an order can remove a whole customer
from the result. Finally, I learned that secrets belong in `.dev.vars` locally and in Wrangler
secrets in production, and that a leaked key must be rotated first, before any cleanup.

**What was difficult, and how did I overcome it?**
The hardest part was reading code accurately rather than quickly. In Check 3 I described the
input object instead of the function's return value, and I did not know that `fetch` does not
throw on a 404. In Check 4 I wrongly treated a 403 rate limit as my own mistake. I got past
these by predicting the answer first, then checking it against the README's expected answers
and the real `curl.exe` output, and by re-answering the questions in my own words instead of
copying the explanation. I also had to work without a Claude Pro subscription, so I used
OpenCode with the repository's `AGENTS.md` instructions and the `build-mcp-server` skill
instead of a Claude Project.

**What will I study next?**
Next I will continue with Step 01, the minimal remote MCP server on Cloudflare, and read the
book lessons it links before I start. Alongside it I want to get comfortable with `wrangler dev`
and the MCP Inspector, and to keep practising reading a diff in GitHub Desktop before every
commit, because that habit is what keeps mistakes on my computer instead of on GitHub.
