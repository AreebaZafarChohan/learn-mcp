# The work-checker skill: check a step before you commit it

The **work-checker** is one of the bootcamp's two skills (in [`skills/work-checker/`](../skills/work-checker/), with a zip to upload in [`skills/`](../skills/)). You add it to your Claude account in [Step 00](../step-00-readiness-check/README.md#build-it-with-claude-code), instruction 2. Then, before you commit a step, you ask for a check in that step's thread in your Claude project:

```text
Use the work-checker skill to check my step 07 before I commit.
```

Once the step is deployed and its `/mcp` URL is the first line of the step's `NOTES.md`, the same prompt also checks the live server. To check only the live server, for example right after a deploy, ask:

```text
Use the work-checker skill to check that my step 07 server is live and refuses anyone who hasn't signed in.
```

## What it does

It works in two halves, kept apart:

1. **Code checks the rules** (`scripts/check.py`, no AI inside, so the same folder always gives the same report). It finds:
   - **missing files**: the code files, `claude.png` and `chatgpt.png`, `.dev.vars.example`, and the documents the step's submission checklist names (`TENANCY.md`, `SECURITY.md`, `CLIENT.md`, `evals/...`);
   - **gaps in `NOTES.md`**: the live `/mcp` URL first, your route and hours, the `Practice:` line, the defence link at a milestone, the three reflection lines ([the layout](notes-template.md));
   - **secrets**: API keys, Stripe keys, connection strings with a password, private keys, and files that must never be committed (`.dev.vars`, `node_modules/`, `.wrangler/`, `.cloudflare/`, `dist/`);
   - **the bootcamp's rules** from `AGENTS.md`: the Worker's name, `cloudflare.config.ts` and no `wrangler.jsonc`, `compatibilityDate` and no `nodejs_compat`, MCP SDK v2 and `createMcpHandler` (never `McpAgent`), Zod 4 with `z.object(...)` schemas, no data kept in the Worker's memory, no tool that takes a company or user ID, forced row-level security and no `BYPASSRLS`, the driver kept inside the tenant module, a cross-tenant test suite, and from step 17 `ARCHITECTURE.md` and its check;
   - **whether it runs**: in your project thread it runs `npm run typecheck`, `npm test` and, from step 17, the architecture check, and reports what passed and what failed;
   - **whether your deployed server answers**: it calls the `/mcp` URL at the top of your `NOTES.md` without signing in, as a stranger would. Steps 1 to 3 must list their tools; from step 4 the server must refuse the call (401) and point to where to sign in, and must refuse a made-up token. A server that answers a stranger from step 4 on is a cross-tenant leak. It never signs in and never sends a key.
2. **Claude reviews what code can't judge**: each item of the step's submission checklist against your files, where the company really comes from, whether your cross-tenant tests try to cross the line, whether your tool names and descriptions read well to a model. Every lead comes with a quote, the file and the line.

It saves the code's report unedited as `step-check.md` in the step's folder (with a seal, so an edit shows), and Claude's review beside it as `step-check-review.md`. In the chat you get four short parts: **Passed**, **To look into**, **Your decisions** and **Ready to commit**. Commit the two files with the step if you like; they help a grader see what you checked.

## What it doesn't do

- **It doesn't fix your work.** It points to the file and the line; you fix it in your step's thread.
- **It doesn't grade.** Only the rubric in [SUBMITTING, section 9](../SUBMITTING.md#9-how-each-step-is-graded) and the grader do. "Ready to commit" means it found nothing blocking, not that the step will pass.
- **It isn't proof.** A rule that holds in the code is not a server that is safe. Your own cross-tenant suite, acting as another company, is the proof; the checker only makes sure it is there and passing.
- **It never commits, tags, pushes or deploys.** You do those in GitHub Desktop, as always.

## Where to run it

| Where | What it can check |
| --- | --- |
| A thread of your Claude project (the usual place) | Everything, including the typecheck, the tests, git and tags. Run `npm install` in the step first if you haven't |
| The Code tab of Claude Desktop | The same; the skill is already in `.claude/skills/` |
| The chat tab, with files attached | Files, notes, secrets and rules only: no tests, git or tags. Use it only when you can't open your project |

The first time in a conversation it runs its own self-test (38 planted mistakes, each caught); if the self-test fails, don't trust the report.
