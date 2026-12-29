# Step 18: Deploying and Testing on claude.ai, Claude Desktop and ChatGPT

> 🧑‍🏫 **Don't read this page like a book.** Open the bootcamp's folder in Claude Code or OpenCode and say `hi`. Your agent starts your next unfinished step by itself (or type `Teach me step 18` for this one) and takes you through it, one piece at a time ([how it works](../README.md#how-to-use-this-bootcamp-the-ai-teaches-you)).

Take the server to production on Cloudflare and verify it properly across all target clients: separate environments, a custom domain, secrets per environment, a CI pipeline that runs the step 17 tests and gates each deploy, safe releases with rollbacks, and a cross-client test plan.

> 🏬 **Stockroom's ask:** Stockroom is going live with paying customers. It needs staging and production, safe releases with a rollback, and proof that everything works in each AI app its customers use.

> 🎓 **In a class?** This step is part of **class 12 of 15**, with step 17. Open the [class 12 workspace](../docs/classes/class-12.md) for the day's plan and prompts. In class: instructions 1 to 3; an AI-free challenge and a defence rehearsal. At home: instructions 4 to 6, a second AI's review, **defence 5**. Class learners submit **milestone 5** after class 12. Studying on your own, or in the hackathon? Follow the step as written and submit once at the end ([semester edition](../docs/semester-edition.md)).

## Learn first

This bootcamp is the hands-on companion to [The AI Agent Factory](https://agentfactory.panaversity.org/). Study these lessons from the book **before** you start building this step:

- [17.8 How do you put a connector online safely?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/securing-a-remote-server/). Access keys, Origin checks and staging.
- [Field guide F6, Deploying to Cloudflare Workers](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#f6-deploying-to-cloudflare-workers). Deploying step by step.
- [17.6 How do you trust a connector an agent wrote?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/specify-generate-verify/). Testing what the agent built.
- [20.16 How do today's products do this?, "How to show your connector's screen in your app"](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/how-todays-tools-realize-it/#how-to-show-your-connectors-screen-in-your-app) and [MCP Apps field guide F1, Testing a page](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/field-guide-mcp-apps/#f1-testing-a-page). What Claude and ChatGPT support today, and how to connect and test in each, step by step.

**Optional reading.** Not required, and it adds nothing to the submission checklist:

- [The AI-native SDLC playbook](https://claude.com/resources/articles/the-ai-native-sdlc-playbook) (Louis Claxton, Anthropic, August 2026; one vendor's view of its own products, not a study), its **Deploy** and **Maintain** sections. Its rule for releases is "The agent does everything up to the production gate and nothing past it": Claude can review a pull request against a written policy and run steps in CI, but a named person approves the production deploy. That is the gate you build in this step, where CI runs the checks and staging comes first, and you decide when production changes. The **Maintain** section turns each incident into a new plan and a new eval. A bad release you roll back in this step is the kind of event it means. The article doesn't change what you build.

**Official docs.** Keep these open while you build:

- [Cloudflare CLI: modes](https://developers.cloudflare.com/cf/projects/#modes). Separate dev, staging and production from one `cloudflare.config.ts`, selected with `--mode`.
- [Cloudflare CLI: use cf in CI](https://developers.cloudflare.com/cf/ci/). Build once with `cf build`, then deploy that exact build with `cf deploy --prebuilt`.
- [Cloudflare Workers: secrets](https://developers.cloudflare.com/workers/configuration/secrets/). Secrets per environment.
- [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/). Viewing your structured tool-call logs.
- [Workers metrics and analytics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/). Requests, errors and CPU time.
- [Cloudflare: GitHub Actions](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/). Running tests and deploys in CI.
- [Cloudflare: rollbacks](https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/). Undoing a bad release.
- [Neon: branching](https://neon.com/docs/introduction/branching). A database branch per environment.
- [MCP security best practices](https://modelcontextprotocol.io/docs/2026-07-28/tutorials/security/security_best_practices). The release security checklist.

## Why this step matters

A server that works on your laptop isn't done. This step covers what it takes to run reliably for real users in Claude and ChatGPT, and how to catch client-specific differences before your users do.

## Why this technology in an MCP server: environments, CI/CD and safe releases

- **What it is.** Separate dev, staging and production modes in `cloudflare.config.ts`, each with its own secrets, D1, Neon branch and bindings; a CI/CD pipeline that tests and deploys; versioned releases with rollbacks; and a manual test plan for each client.
- **Why an MCP server uses it.** An MCP server is used by real people through several hosts, and Claude and ChatGPT don't behave identically. Clients paying for your server expect it to stay up, to be changed safely and to be fixed quickly when something breaks.
- **What it solves.** Releasing untested changes straight to clients, not knowing why a tool call failed, and client-specific bugs that only users discover.
- **Alternatives.** Other CI/CD services, Cloudflare's own Git integration (Workers Builds), or deploying by hand from a laptop, which doesn't scale past one developer and one client.

**In the Agent Factory Stack.** Before a production deploy, know which parts of the stack move with you and which tie you to Cloudflare. See [The honest trade-off: lock-in](../docs/agent-factory-stack.md#the-honest-trade-off-lock-in) in the stack guide.

## What you will learn

- Set up separate dev, staging and production modes with the Cloudflare CLI
- Manage secrets and configuration safely
- Run the step 17 tests and automated evals in a CI/CD pipeline that gates every deploy
- Release safely with versions, gradual rollout and rollbacks
- Run a manual test plan in claude.ai, Claude Desktop and ChatGPT
- Watch production with the logs and traces from step 17 after each release

## What you will build

A production deployment of the sales server on a custom domain, staging and production environments, a CI/CD pipeline that tests before it deploys, a release checklist with rollback steps, and a cross-client test plan. Two working files guide the work: `plan.md`, the production plan you approve before Claude changes anything, and `REVIEW.md`, the rules you approve for reviewing each release. They carry no marks of their own, but keep them in the step folder.

## Key concepts

- **Environments**: Isolated configs and databases per stage.
- **CI/CD**: Tests run automatically on every push, and deploys happen only when they pass.
- **Rollback**: Returning production to the previous version in one step.
- **Cross-client testing**: Same server, different hosts. Verify behavior in each.

## Outline

1. Environments and custom domains
2. Secrets and configuration
3. CI/CD with the step 17 tests
4. Releases and rollbacks
5. Cross-client manual test plan
6. Release checklist

## Prerequisites

- [Step 17](../step-17-testing-and-observability/)
- The tools and accounts listed in the [main README](../README.md#prerequisites)

## Build it with Claude Code

> 🧭 **Work with the [Panaversity AI Method](../docs/panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../docs/panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

Every step is built with **Claude in a thread of your bootcamp's Claude project**, working on your local clone (see [How we work](../README.md#how-we-work-local-first-human-in-the-loop)). Follow the instructions in order and paste each prompt into the thread. Read what Claude proposes before you approve it, because understanding the code is the point. Claude never commits or pushes: you review the changes, then commit and push them in GitHub Desktop. The prompts use Anthropic's `build-mcp-server` and `build-mcp-app` skills (see [Built-in skills](../README.md#built-in-skills)).

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 17 code into `step-18-deploy-and-test/`.**

```text
Copy my step-17 code into step-18-deploy-and-test/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-18 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Plan the production setup.**

```text
Plan a production setup for this server on Cloudflare: separate dev, staging and production environments, custom domain (declared under domains in cloudflare.config.ts, so cf deploy attaches it), secrets, separate D1 and Neon databases per environment, and the Durable Object, Queues and Workflow from steps 11 to 13 bound in each environment. Write the plan to step-18-deploy-and-test/plan.md, and wait for me to read and approve it before you change anything.
```

**3. Configure environments.**

```text
Implement the modes in cloudflare.config.ts (a switch on mode) and add npm scripts that deploy each one with cf deploy --mode. In CI, build once with cf build and deploy that build with cf deploy --prebuilt. Make sure no secret is committed.
```

**4. Add CI/CD.**

```text
Extend the CI workflow from step 17 so every push runs the tests, merges to main deploy to staging, and a manual approval deploys to production. Before that approval, run the step 17 automated eval script against staging (with the Anthropic API key as a CI secret) and block the release if the pass rate drops.
```

**5. Run the cross-client test plan.**

```text
Write a manual test plan as a markdown checklist covering every tool and widget in claude.ai, Claude Desktop and ChatGPT, then walk me through running it.
```

**6. Prepare the release.**

```text
Create a release checklist covering versioning, changelog, gradual rollout, rollback and what to watch in the logs and traces after each release. Add a release gate from docs/agentic-app-verification.md: before production, rerun the oracle comparison and the browser check on staging and update VERIFICATION.md for the commit being released. Also draft step-18-deploy-and-test/REVIEW.md, the rules every release is reviewed against before I approve production: it does what the approved plan says, with no change outside it; tenant isolation, permissions and secrets; the rules in ARCHITECTURE.md; tool schemas, descriptions and annotations; and VERIFICATION.md matching the commit being released. Mark each finding blocking, important or minor. Wait for me to approve REVIEW.md, then use it to review this release. Don't deploy to production while any blocking finding or required check is unresolved. If the work has to depart from the approved plan, explain why and wait for me to approve the revised plan. After each fix, rerun the affected checks and update the release evidence. Then do a practice rollback.
```

## Testing targets

- claude.ai and Claude Desktop (primary)
- ChatGPT (custom MCP server)

## Talk it through with your teacher

Do this when the work is done, before you commit. Your agent is your teacher here: it asks, and you answer in your own words. If it doesn't start by itself, paste this:

```text
Be my teacher for this step. Ask me to walk you through a release that goes wrong at five in the afternoon: how I notice, how I go back and who I tell. Then ask me about one difference I found between Claude and ChatGPT. Ask one question at a time and wait for my answer. When I'm wrong, say so plainly and give me a hint, not the answer. At the end, tell me what I understand well and one thing to go back to. Don't change any files.
```

## Practice questions

> 🖥️ **[Answer these questions on their own page](https://panaversity.github.io/learn-mcp/practice/step-18.html)**: a case stays on the screen beside its questions, and you see the answer and the reasons after each one.

> 📝 **Practice in the CCDV-F 1.1 style.** Fifteen questions, written like the exam's: each has four options and one right answer. The first eight are on two cases about Stockroom's customers, four on each: read the case, and look for the fact or the constraint that decides each question. The other seven stand alone. Answer them on your own, without AI and without your code open, in about two minutes each. Write your answers on one line in this step's `NOTES.md` (for example `Practice: 1 B, 2 D, 3 A, …`) before you open the answers, then mark them. They were written for this bootcamp, so they are not the exam's own questions, and they aren't graded: they add nothing to this step's submission checklist. These questions were renewed on 27 December 2026, so if you answered them before that day, answer them again before you run step 22's scorer. If you miss one, read the book section its answer names. [Step 22](../step-22-know-the-exam/) brings your scores together by exam domain. Once you have answered on your own, you can also practise with the [practice-questions skill](../docs/practice-questions.md): ask it for `practice questions for step 18` and it asks one question at a time, marks your answer from the key and explains it, offers this step's book quiz questions, and can write new questions on the step's topics. In a class, practice questions are home work.

#### Case 1: The Wednesday release

> You release Stockroom's server every Wednesday at 15:00. CI builds a commit once, deploys that build to staging, and later deploys the same build to production. Sana, Stockroom's product lead, approves each release by its commit.
>
> This week's release holds three things. The first is a new look for the sales table. The second is a new discount rule, which customers expect today. It has no flag to turn it off. The third is that `export_orders` is removed. Stockroom's website now makes that file, and customers were told in November.
>
> The new version keeps discounts in a new table. The database copies each one to the old column, `orders.discount`, where last week's version reads it. The copying slows down every order, so it should end as soon as the rules allow.
>
> **Constraints**
>
> 1. For two days after a release, you must be able to go back to the version before it. Later faults are repaired with a new release.
> 2. A release stops if fewer eval prompts pass than for the last release.

**1.** At 14:50 on Wednesday, a new commit reaches the main branch. It corrects a spelling mistake in the README. Sana gave her approval in the morning. What should go to production at 15:00? *Choose one.*

- **A.** Nothing, until Sana has approved the new commit
- **B.** The build that Sana approved in the morning
- **C.** A new build, once it has passed all the tests
- **D.** A new build, since only the README is different

**2.** An hour after the release, customers report that the new discounts are wrong. What should you do first? *Choose one.*

- **A.** Roll back to last week's version
- **B.** Send a fix through the pipeline
- **C.** Go back to an earlier database copy
- **D.** Turn off the new discount rule

**3.** Last week, 30 of 30 eval prompts passed. Today, this is the result on staging.

```text
29 of 30 passed
FAILED  12  "Give me all of May's orders as a file"
            expected tool: export_orders
            Claude called no tool, and named the website's export page
```

What should you do about prompt 12? *Choose one.*

- **A.** Reword the other tools until Claude picks one of them
- **B.** Put `export_orders` back, and stop the release for today
- **C.** Change what it expects, in a reviewed change of its own
- **D.** Leave it as it is, and accept 29 of 30 for this release

**4.** When should a migration remove the old discount column? *Choose one.*

- **A.** Two weeks after this release, or later
- **B.** Today, just before the new version runs
- **C.** With the next release, a week from now
- **D.** Today, as soon as the new version runs

#### Case 2: Toys before the holidays

> Dhaka Toys, a wholesaler in Bangladesh, uses Stockroom's server. Its 40 sales people take orders in ChatGPT. Its three office workers read reports in Claude. Dhaka has its own Neon database. The other customers share one, and the same Worker serves everybody.
>
> The tool `book_delivery` calls a local courier. The courier has one kind of key and no test service. Each booking it accepts sends a van within the hour.
>
> All staff still connect to the server's `workers.dev` address. Stockroom is getting an address under its own name.
>
> **Constraints**
>
> 1. From 1 to 24 December, Dhaka's staff must not have to sign in again or learn anything new.
> 2. The full manual test plan takes one hour for each AI app. You have one hour for each release.
> 3. New code must also run on the tables as they were before its migration.

**5.** On 3 December, the new address is ready and tested. What should you do about Dhaka's staff? *Choose one.*

- **A.** Let the new address accept the old address's tokens
- **B.** Keep both addresses, and move the staff later
- **C.** Redirect every call from the old address to the new
- **D.** Move the staff tonight, while nobody is working

**6.** A release has a new look for the report widget and a new description for `add_order_line`. How should you use the time for manual tests? *Choose one.*

- **A.** Test the orders in ChatGPT and the reports in Claude
- **B.** Open every widget once in each app, and skip the prompts
- **C.** Run the full plan in ChatGPT, where most staff work
- **D.** Run the full plan in Claude, the main test client

**7.** Staging has to test `book_delivery` before each release. What should staging use for the courier? *Choose one.*

- **A.** Production's key, with each test booking cancelled
- **B.** No courier, with the first test made in production
- **C.** A stand-in that gives the same answers as the courier
- **D.** A second key from the courier, kept for staging only

**8.** Two other customers can't take orders until today's release is live. Its migration ran on the shared database, but it stopped on Dhaka's, because 14 rows break a new rule. What should you do first? *Choose one.*

- **A.** Edit the migration, then run it again on both databases
- **B.** Undo the migration, then plan a new release for tomorrow
- **C.** Deploy the new code, then repair Dhaka's 14 rows
- **D.** Repair Dhaka's 14 rows, then deploy the new code

#### Single questions

**9.** A learner works in cloud threads on a fork. Each new thread should know from its start that the learner's Neon project is in Singapore. The fork's `CLAUDE.md` comes from the bootcamp and must stay unchanged. Where should this fact go? *Choose one.*

- **A.** In the project's memory, by asking Claude to remember it
- **B.** In the first message of each thread, typed by the learner
- **C.** In `NOTES.md`, in the folder of the step
- **D.** In `.dev.vars`, beside the connection string

**10.** A teammate wrote the Stripe secret key as plain text in `cloudflare.config.ts`, with one value for staging and one for production. The file is committed. Both keys are being replaced. Where should the new ones go? *Choose one.*

- **A.** In the CI settings, from which each build copies them into the code
- **B.** In a Worker secret, set once for staging and once for production
- **C.** In Workers KV, with one namespace for each environment
- **D.** In `.dev.vars`, with one file for each environment

**11.** After a release, calls of `get_sales_trend` drop from 200 a day to 20. Users ask as many questions about sales as before, but `list_orders` is now called for most of them. No call fails, and none is slower. What should the team check first? *Choose one.*

- **A.** The database plan of the query behind `get_sales_trend`
- **B.** The sign-in log, for users who could not connect again
- **C.** The error log of `get_sales_trend`, at a higher level of detail
- **D.** The tool descriptions that changed, with the eval prompts

**12.** CI runs the eval set against staging through the Claude API. It uses the team lead's own API key, which belongs to the same workspace as the key of a live product. What should CI use? *Choose one.*

- **A.** The lead's key, kept as a CI secret and changed each month
- **B.** One key for the whole team, kept in its password manager
- **C.** A key in a git-ignored `.env` file on the build machine
- **D.** A key from a workspace for evals, kept as a CI secret

**13.** A team's release checklist for deploying and testing the server should be used the same way by every developer in Claude Code, and updated through review. Where should it live? *Choose one.*

- **A.** As a skill in the repository's `.claude/skills/` folder, reviewed like any other change
- **B.** In each developer's `~/.claude/skills/` folder, synced from a team template
- **C.** In a wiki page the team links from `CLAUDE.md`, edited by whoever releases
- **D.** In a hook that prints the checklist whenever a session in this repository starts

**14.** Staging and production share one KV namespace and one Neon branch. A staging test overwrote production settings. What should change? *Choose one.*

- **A.** Modes in the `cf` config, each with its own bindings and secrets
- **B.** A prefix `staging:` on each key that the staging Worker writes
- **C.** A fixed hour at night, when only the staging tests may run
- **D.** A second Worker name for staging, with the same resource IDs

**15.** A production deploy has just ended. Within a minute, the team wants to know whether the new version really serves its users. What should it do? *Choose one.*

- **A.** Open the Worker's address in a browser, and look for an error page
- **B.** List the tools at production's `/mcp`, and make one read call as a test user
- **C.** Compare the version ID that is live with the one that CI has built
- **D.** Run the full eval set against production, and compare the pass rate

### Answers

<details>
<summary>Open the answers only after you have answered all fifteen</summary>

**1. B.** The approved build already exists and is ready to deploy. The new commit isn't in it and can go out next week. (A) would be right if the deploy always took the newest commit. Here the approved build is still there, and customers expect the new rule today. (C) has the tests but not the approval, which Sana gave for another commit. (D) deploys a commit that nobody approved. Small changes need an approval too. *Domain 2, Applications and Integration (2.3 Configuration and SDLC Integration). Read:* [15.8 Human approval, scaled by risk](https://agentfactory.panaversity.org/building-ai-workers/code-review/approval-scaled-by-risk/)

**2. A.** No new order gets a wrong discount from then on, and last week's version still finds its data in the old column. The orders of the last hour are corrected afterwards. The new look can wait for the next release. (B) is the next step. Until the fix is approved and live, customers keep getting wrong discounts. (C) would lose the orders that came in since then, and the wrong rule would still run. (D) is the usual first step, because it leaves the rest of a release in place. This rule has no flag, so nothing can turn it off. *Domain 2, Applications and Integration (2.3 Configuration and SDLC Integration). Read:* [15.9 After the merge](https://agentfactory.panaversity.org/building-ai-workers/code-review/after-the-merge/)

**3. C.** The tool was removed on purpose, and Claude's answer is now the right one. The expected result is out of date, so the eval set has to change. (A) makes Claude call a tool that can't make the file. (B) would be right if the tool had gone missing by mistake. A failed test usually means that the code is wrong, but not here. (D) breaks the rule for a release (constraint 2), and the prompt would fail again every week. *Domain 4, Eval, Testing, and Debugging (4.1 Evaluation Design). Read:* [17.6 How do you trust a connector an agent wrote?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/specify-generate-verify/)

**4. C.** Last week's version reads the column, and you may go back to it for two days (constraint 1). After a week nobody needs the column, and the copying can end. (A) is careful, and it would be right if you might still go back in the second week. Here it slows down every order for another week. (B) breaks the version that is still running. This order is right for a migration that adds something. (D) leaves nothing to go back to: last week's version would fail at once. *Domain 2, Applications and Integration (2.4 Integration Resilience). Read:* [19.6 How do you change tables that are in use?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/changing-the-tables-safely/)

**5. B.** A token is made for one address, so a move means a new sign-in for everybody. That has to wait until after 24 December (constraint 1). (A) saves the sign-in, but it gives up the check that a token was made for this address. (C) sends tokens that were made for the old address, and the new one has to refuse them. The staff would still need to sign in. (D) is the simplest plan in a quiet month. Tomorrow, all 43 people would have to connect and sign in again. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [18.6 Is this token real, and is it for this connector?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/a-token-made-for-one-door/)

**6. A.** Each change is tested in the app where people use it, and two short parts fit in the hour (constraint 2). (B) checks the look, but not whether ChatGPT still picks the order tool. (C) uses the whole hour there, and nobody sees the new report in the office's app. (D) leaves out ChatGPT, where the sales people depend on the new description. *Domain 2, Applications and Integration (2.2 Application Boundary and Surface Behavior). Read:* [20.15 How do the pieces fit together?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/how-the-pieces-fit/)

**7. C.** Any key books a real van, so staging needs something that only answers like the courier. (A) sends a van for each test, and it puts a production secret in staging. (B) means that a fault reaches Dhaka's customers before anybody has tried the tool. (D) is the usual way to keep two environments apart. This courier has no test service, so that key would send vans too. *Domain 2, Applications and Integration (2.3 Configuration and SDLC Integration). Read:* [17.8 How do you put a connector online safely?, "Where do the secrets live?"](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/securing-a-remote-server/#where-do-the-secrets-live)

**8. C.** The new code also runs on Dhaka's old tables (constraint 3), so the two customers don't have to wait for the repair. (A) changes a file that has already run on one database. A migration that has run is never edited: a new one is added. (B) leaves two customers without orders for another day, though the release works on both databases. (D) is right when new code needs the new tables. Here it only keeps two customers waiting. *Domain 2, Applications and Integration (2.4 Integration Resilience). Read:* [19.6 How do you change tables that are in use?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/changing-the-tables-safely/)

**9. A.** Every cloud thread reads the index of the project's memory when it starts, and nothing in the repository changes. (B) is right for a fact that only one thread needs. Here the learner would have to type it each time, and could forget it. (C) is the place for the learner's own write-up. A new thread reads it only when somebody asks it to. (D) is for secret values on one computer. Git ignores that file, so it never reaches a cloud thread. *These app details were checked against Anthropic's docs in December 2026, and the app's names may change.* *Domain 3, Claude Code (3.2 Claude Code Customization and Extension). Read:* [Let Claude coordinate ongoing work with Projects, "Give a project standing context"](https://code.claude.com/docs/en/claude-projects#give-a-project-standing-context)

**10. B.** A Worker secret is kept outside the repository, and each environment has its own value. (A) is right for a key that only CI uses. Here the key would end up inside the built code, where anybody who can read the build can read it. (C) suits settings that change often and may be seen. KV is a data store, not a place for secrets. (D) is right for local values on the developer's computer. A deployed Worker doesn't read that file. *Domain 7, Security and Safety (7.3 API Key and Credential Handling). Read:* [17.8 How do you put a connector online safely?, "Where do the secrets live?"](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/securing-a-remote-server/#where-do-the-secrets-live)

**11. D.** The model now picks another tool for the same questions, and it picks by the descriptions. The eval prompts show which change caused it. (A) is right when calls have become slow. These take as long as before. (B) is right when the calls of every tool drop together. Here the users are connected and ask as before. (C) is right when calls fail. The calls that are missing were never made, so no log line exists for them. *Domain 4, Eval, Testing, and Debugging (4.2 Failure-Mode Diagnosis). Read:* [17.2 How does the model pick the right tool?, "How does a model choose a tool?"](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/a-tool-is-its-description/#how-does-a-model-choose-a-tool)

**12. D.** The key then serves only the evals. If it leaks, it can be switched off without stopping the product or the lead. (A) stores the key safely, but a leak still opens the live product's workspace, and the evals stop when the lead leaves. (B) is a safe place for keys that people type. Nobody could tell who used a shared key, and CI can't read it there. (C) is right for local work. A CI machine starts from a fresh clone, so the ignored file isn't there. *Domain 7, Security and Safety (7.3 API Key and Credential Handling). Read:* [17.8 How do you put a connector online safely?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/securing-a-remote-server/)

**13. A.** A project skill travels with the repository, loads when a release is under way, and changes through review. (B) is right for a personal way of working. The copies would soon differ from one computer to the next. (C) is right for text that people read. Anybody can edit the page without a review. (D) is right for something that must happen in every session. Here the list would fill the context in sessions that release nothing. *Domain 3, Claude Code (3.2 Claude Code Customization and Extension). Read:* [16.5 What a plugin bundles](https://agentfactory.panaversity.org/building-ai-workers/skills-and-plugins/what-a-plugin-bundles/)

**14. A.** With its own KV namespace, Neon branch and secrets, staging has no way to reach production's data. (B) keeps the KV keys apart as long as no line of code forgets the prefix. The rows in the Neon branch stay shared. (C) means fewer users see a mistake, but a test can still overwrite a setting. (D) gives staging an address of its own. The IDs still point at production's data. *Domain 2, Applications and Integration (2.3 Configuration and SDLC Integration). Read:* [Field guide F6, Deploying to Cloudflare Workers](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#f6-deploying-to-cloudflare-workers)

**15. B.** One read call goes through the sign-in, the tool and the database, and it takes seconds. (A) shows that the Worker answers. It doesn't use MCP, the sign-in or the data. (C) is right for the question which build is live. The right build can still have a missing secret. (D) shows whether the model still picks the right tools. It takes much longer, and it belongs before the deploy, on staging. *Domain 4, Eval, Testing, and Debugging (4.2 Failure-Mode Diagnosis). Read:* [17.10 How do you see what a connector did?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/watching-a-connector/)

</details>

## Submission checklist

Submit through your **fork**, following [SUBMITTING.md](../SUBMITTING.md). ⛔ Do not open a pull request to the bootcamp repo.

- [ ] Your fork is synced with the bootcamp repo
- [ ] All code for this step is in `step-18-deploy-and-test/` and pushed to your fork
- [ ] No secrets are committed (`.dev.vars.example` only)
- [ ] The server is deployed to your own Cloudflare account and the `/mcp` URL works
- [ ] Tenant isolation: the cross-tenant suite passes against staging before each production release, and no tenant data or settings are shared between environments
- [ ] `VERIFICATION.md` is updated for the commit you released, with the oracle comparison and the browser check rerun on staging ([Agentic Application Verification](../docs/agentic-app-verification.md))
- [ ] It works in claude.ai or Claude Desktop
- [ ] It works in ChatGPT (custom MCP server)
- [ ] Project defence recorded (up to five minutes: it works, one tool end to end, one tenant-isolation decision, one change you made; see [SUBMITTING.md](../SUBMITTING.md#10-defend-your-project)) and its link added to this step's NOTES.md
- [ ] Screenshots are committed in this step's folder as `claude.png` and `chatgpt.png` (add more files if you need them, and crop out anything private), showing your production server passing the cross-client test plan in **Claude** and **ChatGPT**
- [ ] NOTES.md starts with this step's live `/mcp` URL
- [ ] **[Reflection](../docs/take-charge-of-your-own-learning.md#after-each-step-reflect):** `NOTES.md` ends with three lines in your own words: what you learned, what was hard and how you got past it, and what you will learn next on your own
- [ ] Tagged `step-18-done` and pushed (in GitHub Desktop: **History**, right-click the commit, **Create Tag…**, then **Push origin**)
- [ ] Submitted once through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6), or your response there updated: fork URL, the last step you completed and its live server URL (see [SUBMITTING.md](../SUBMITTING.md#8-submit-your-work))

## References

- [Cloudflare: Model Context Protocol](https://developers.cloudflare.com/agents/model-context-protocol/)
- [Extensions client support matrix](https://modelcontextprotocol.io/extensions/client-matrix)

---

← [Step 17: Testing, Evals and Observability](../step-17-testing-and-observability/) · [Roadmap](../README.md#roadmap) · [Step 19: Generative UI: An Intent-Driven Sales Dashboard](../step-19-generative-ui-dashboard/) →
