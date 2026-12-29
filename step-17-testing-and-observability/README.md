# Step 17: Testing, Evals and Observability

> 🧑‍🏫 **Don't read this page like a book.** Open the bootcamp's folder in Claude Code or OpenCode and say `hi`. Your agent starts your next unfinished step by itself (or type `Teach me step 17` for this one) and takes you through it, one piece at a time ([how it works](../README.md#how-to-use-this-bootcamp-the-ai-teaches-you)).

Prove the server works, keep proving it on every change, and see what it does once real users arrive. You add automated tests that run the Worker the way Cloudflare does, integration tests that call the server over MCP, an **eval set** that checks the model picks the right tool and widget for realistic requests in Claude and ChatGPT, and structured logs, traces and metrics on Cloudflare. You also write down the server's architecture, the few boundaries every change must stay inside, and add a check that blocks any change that crosses one, because from here on coding agents write most of your changes and nobody can read every line. Last, you go beyond code and tests: an agent drives your deployed app in a real browser, you compare its answers with business answers you worked out yourself, and you write the evidence in `VERIFICATION.md`.

> 🏬 **Stockroom's ask:** Stockroom ships changes every week and can't afford a reworded tool description that silently breaks a customer's workflow. It wants tests, evals and logs that catch it first.

> 🎓 **In a class?** This step is part of **class 12 of 15**, with step 18. Open the [class 12 workspace](../docs/classes/class-12.md) for the day's plan and prompts. In class: instructions 1 to 4 and 6. At home: instructions 5 to 8 and the manual eval pass. Class learners submit **milestone 5** after class 12. Studying on your own, or in the hackathon? Follow the step as written and submit once at the end ([semester edition](../docs/semester-edition.md)).

## Learn first

This bootcamp is the hands-on companion to [The AI Agent Factory](https://agentfactory.panaversity.org/). Study these lessons from the book **before** you start building this step:

- [17.6 How do you trust a connector an agent wrote?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/specify-generate-verify/). Writing the checks before trusting what a coding agent built.
- [17.10 How do you see what a connector did?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/watching-a-connector/). What to log and measure once the server is live.
- [Field guide F7, Seeing the server's spans](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#f7-seeing-the-servers-spans). Tracing tool calls on Cloudflare.
- [18.13 How do you prove companies stay apart?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/proving-the-sign-in-keeps-companies-apart/). Tests that prove isolation, not just assume it.
- [18.16 Who did what, for which company?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/watching-who-did-what/). Logs that answer "who did this?".
- [MCP Apps field guide F1, Testing a page](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/field-guide-mcp-apps/#f1-testing-a-page). Testing widgets.
- [15.10 Architecture is the control](https://agentfactory.panaversity.org/building-ai-workers/code-review/architecture-is-the-control/). When agents write most of the code, you govern the shape of the system with boundaries and checks that block.
- *Optional:* [16.8 Watching it run: telemetry](https://agentfactory.panaversity.org/building-ai-workers/skills-and-plugins/watching-it-run/). Telemetry for skills.

**Optional reading.** Not required, and it adds nothing to the submission checklist:

- [Software Factories, Light and Dark](https://addyo.substack.com/p/software-factories-light-and-dark) (Addy Osmani, July 2026; one practitioner's view, not a study). Osmani argues that checking code, not writing it, limits how much autonomy an agent should get: give a loop only "as much autonomy as you can cheaply and reliably verify." He recommends types, test seams and clear boundaries to help catch mistakes. This step puts part of that argument into practice with tests, evals and an architecture check. Those checks give you evidence, not a guarantee. The article doesn't change what you build.
- [The AI-native SDLC playbook](https://claude.com/resources/articles/the-ai-native-sdlc-playbook) (Louis Claxton, Anthropic, August 2026; one vendor's view of its own products, not a study), its **Test** section. Claude checks its own work with tests and builds before a person looks, and "If a test fails, fix the code, not the test." A test can still be wrong: then Claude should say why, and you approve that change on its own, never as part of making the code pass. It also suggests a small eval set (20 to 50 tasks) that runs in CI whenever `CLAUDE.md`, skills or hooks change, with every production incident turned into a new eval. Compare that with the eval set you build in this step. The article doesn't change what you build.

**Official docs.** Keep these open while you build:

- [Cloudflare Workers: Vitest integration](https://developers.cloudflare.com/workers/testing/vitest-integration/). Running tests inside the Workers runtime, with bindings.
- [MCP Inspector](https://modelcontextprotocol.io/docs/2026-07-28/tools/inspector). Calling the server by hand while you debug.
- [Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/). Storing and searching structured logs.
- [Workers traces](https://developers.cloudflare.com/workers/observability/traces/) and [custom spans](https://developers.cloudflare.com/workers/observability/traces/custom-spans/). Following one tool call through the database, queues and workflows.
- [Workers metrics and analytics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/). Requests, errors and CPU time.
- [Claude API: MCP connector](https://platform.claude.com/docs/en/agents-and-tools/mcp-connector). Calling your remote MCP server from the Claude API, so the eval set can run automatically.
- [Playwright](https://playwright.dev/docs/intro), [Chrome DevTools for agents](https://github.com/ChromeDevTools/chrome-devtools-mcp) and the MCP Apps [basic-host](https://github.com/modelcontextprotocol/ext-apps/tree/main/examples/basic-host). Three ways to let an agent drive a real browser against your app; you pick one in instruction 8.

**Bootcamp guide.** [Agentic Application Verification](../docs/agentic-app-verification.md): the four levels of verification (source code, automated tests, the running app in a browser, and business answers checked against an oracle) and the evidence package you write in instruction 8.

## Why this step matters

By now the server has many moving parts, and a change to one tool description can make the model stop choosing it. Tests catch broken code, evals catch broken behaviour, and logs and traces tell you what happened when a client reports a problem. None of them shows what the client sees or whether the numbers are right, so you also check the running app in a browser and its answers against ones you trust. These are also what let you change a client's server with confidence, which is what they are paying you for.

## Why this technology in an MCP server: tests, evals and observability

- **What it is.** Unit and integration tests run with Vitest inside the Workers runtime; an eval set of realistic prompts with the expected tool and widget for each; structured logs, traces and metrics in Cloudflare.
- **Why an MCP server uses it.** An MCP server has two kinds of correctness: the code must do the right thing, and the model must choose the right tool from your descriptions. Ordinary tests cover the first, and evals cover the second: an automated run through the Claude API on every release, plus a manual pass in each client. Observability covers what neither can predict.
- **What it solves.** Regressions shipped to clients, tools the model silently stops using after a description change, and bug reports you can't reproduce.
- **Alternatives.** Jest or another test runner (Vitest is what Cloudflare supports for the Workers runtime), hosted eval tools, and monitoring services such as Sentry, Datadog or any OpenTelemetry backend.

**In the Agent Factory Stack.** Vitest in the Workers runtime is the stack's test tool, and evals check the protocol layer from a real client's side. See [Where each technology appears in this bootcamp](../docs/agent-factory-stack.md#where-each-technology-appears-in-this-bootcamp) in the stack guide.

## What you will learn

- Run unit tests in the Workers runtime with real bindings (KV, D1, Durable Objects, Queues)
- Write integration tests that call the server over MCP, signed in as test users
- Build an eval set of realistic prompts with expected tools and widgets, run it automatically through the Claude API's MCP connector, and run a manual pass in Claude and ChatGPT
- Log every tool call as structured data, without secrets or full personal data
- Trace a tool call across Neon, queues and workflows, and read metrics
- Write the server's boundaries in `ARCHITECTURE.md` and enforce them with an architecture check that blocks a change
- Run tests in CI on every push
- Verify the running app in a real browser driven by an agent, check its business answers against an oracle you built, and write the evidence in `VERIFICATION.md`

## What you will build

A test suite (unit, integration and isolation tests), an `evals/` folder with 30 prompts and their expected tools and widgets plus a results table per client, structured logging and tracing for every tool call, an `ARCHITECTURE.md` with the server's boundaries and a check that enforces them, a CI workflow that runs the tests and the check, a short `OBSERVABILITY.md` on where to look when something breaks, and a `VERIFICATION.md` evidence package covering all four levels of verification, with the business oracle in `verification/oracle.md`.

## Key concepts

- **Unit test**: Checks one function on its own.
- **Integration test**: Calls the server the way a client does, over MCP.
- **Eval**: A realistic prompt with the expected tool or widget, run against a real model to check behaviour.
- **Structured log**: A log line as data (tool, user, duration, result) that you can search and count.
- **Trace**: The path of one request through every service it touched.
- **Business oracle**: A set of business questions about your seed data with answers you worked out another way (your own SQL or a spreadsheet), never from the server's code.
- **Evidence package**: `VERIFICATION.md`, a table of what ran at each level of verification, its result and where the evidence is, plus what failed and what it does not prove.
- **Architecture check**: A script in CI that fails any change crossing a boundary in `ARCHITECTURE.md`, such as a tool that imports the database driver directly.

## Outline

1. What to test in an MCP server
2. Unit tests in the Workers runtime
3. Integration and isolation tests over MCP
4. Evals for tool and widget selection
5. Structured logs, traces and metrics
6. Architecture rules as checks
7. CI on every push
8. Verify the running app and its business answers

## Prerequisites

- [Step 16](../step-16-security-hardening/)
- The tools and accounts listed in the [main README](../README.md#prerequisites)

## Build it with Claude Code

> 🧭 **Work with the [Panaversity AI Method](../docs/panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../docs/panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

Every step is built with **Claude in a thread of your bootcamp's Claude project**, working on your local clone (see [How we work](../README.md#how-we-work-local-first-human-in-the-loop)). Follow the instructions in order and paste each prompt into the thread. Read what Claude proposes before you approve it, because understanding the code is the point. Claude never commits or pushes: you review the changes, then commit and push them in GitHub Desktop. The prompts use Anthropic's `build-mcp-server` and `build-mcp-app` skills (see [Built-in skills](../README.md#built-in-skills)).

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 16 code into `step-17-testing-and-observability/`.**

```text
Copy my step-16 code into step-17-testing-and-observability/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-17 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Switch to plan mode and plan the testing.**

```text
List what this server needs tested: each tool, resource, prompt, widget, Durable Object, queue consumer, workflow, task and event, plus auth and per-user isolation. Propose a test plan with unit tests, integration tests over MCP and an eval set, and tell me what each one catches that the others don't.
```

**3. Add unit and integration tests.**

```text
Set up Vitest with Cloudflare's Vitest plugin so tests run in the Workers runtime with our bindings. Write unit tests for the core logic and integration tests that call the server over MCP as two test users, including tests that prove one user can't see the other's data.
```

**4. Build the eval set.**

```text
Create evals/ with 30 realistic prompts from a sales manager and staff, each with the expected tool, arguments and widget. Write an npm run evals script in two parts. First, a choice-only eval: read the tool definitions from my staging server's tools/list, send each prompt to the Claude API with those definitions, and check which tool and arguments the model chooses, without running anything. Second, a short run of read-only prompts with my staging server attached through the MCP connector, which really runs the tools it calls and returns no widgets, so keep write tools out of it and check widgets in the manual pass. Write a results table (it needs an Anthropic API key in .dev.vars and costs a little per run). Then use the results to review the whole tool set, not one tool at a time: list tools that overlap or that the model confuses (for example several tools that could each answer "what's new?"), propose merging, renaming or removing them, and let me decide each change. Then help me run a manual pass in claude.ai, Claude Desktop and ChatGPT, record pass or fail per client, and suggest description changes for any that fail.
```

**5. Add observability.**

```text
Log every tool call as structured JSON (tool, user ID, duration, result, error type, never secrets or full personal data), enable Workers Logs and traces, add custom spans around database, queue and workflow calls, and write OBSERVABILITY.md explaining where to look when something breaks.
```

**6. Write down the architecture and check it on every change.**

```text
Help me write ARCHITECTURE.md for this server. Ask me, one at a time, which module alone may open a database transaction and set the tenant, which may build KV keys and Durable Object names, which may read secrets from env, and which folders may import which. Propose rules from what the code does today, for example: only the tenant module opens a transaction or calls set_config; tools, resources and widgets never import the database driver; KV keys and Durable Object names are built only by the tenant helpers; no tool input schema has an orgId or userId field. I decide each rule. Then write scripts/check-architecture.sh, which searches the source for each rule that a search can check and fails, naming the rule, file and line, when it finds the thing outside the files the rule allows. It must fail, not pass, if a folder is missing or a search fails, and its top comment must say what it cannot catch. Run it and show me the output. If it fails on code I have not changed, stop and help me decide whether the rule or the code is wrong. Then, on purpose, add a direct import of the database driver to one tool without committing it, run the check to show it fails, and undo that edit.
```

Write the failure the check printed in `NOTES.md`. If it did not fail, the check does not enforce that rule yet. `ARCHITECTURE.md` and the check are yours: an agent may propose a change to a rule, but never change a rule and the code it governs in one commit.

**7. Run it in CI and deploy.**

```text
Add a CI workflow that runs the tests and scripts/check-architecture.sh on every push. Deploy, trigger a few tool calls from Claude and ChatGPT, and show me the logs, a trace and the metrics for them with cf (npx cf o11y telemetry query, and npx cf observability tail for live logs).
```

**8. Verify the running app and its business answers.** Read [Agentic Application Verification](../docs/agentic-app-verification.md) first. Two design calls are yours, and `VERIFICATION.md` records both: which browser driver you use (Claude in Chrome, Chrome DevTools for agents or Playwright) and why, and which oracle cases and match rule matter to Stockroom. Work out every oracle answer yourself, with your own SQL on your Neon branch or a spreadsheet of the seed rows, before you ask Claude to compare.

```text
Help me verify this server at the four levels in docs/agentic-app-verification.md. First, show me what levels 1 and 2 already prove, with the commands and their results. Then help me write verification/oracle.md: suggest at least ten business questions about my seed data, covering a money total, a top-N ranking, a date edge, an empty result and a cross-tenant request, and list the browser drivers I could use with what each costs me. I will choose the cases, the match rule and the driver, and I will work out each answer myself, so don't compute any oracle answer. Once I have filled them in, write a script that calls the tools over MCP as my two test users and compares each structured result with the oracle. Then drive a real browser against my deployed server as my test users only (I will sign in myself, and you never type a password), ask the oracle questions that show a widget, and record what each widget showed, any console error and a screenshot in verification/browser/. List every mismatch and stop. Don't change any code until I have read the mismatches and decided whether the oracle or the code is wrong. Then draft VERIFICATION.md with the four-level table for this commit, what failed and what I changed, and what this does not prove.
```

If every oracle case passed on the first run, add one case you expect to fail (for example, a total that should include a refund) and check the comparison catches it, so you know the comparison works.

## Testing targets

- claude.ai and Claude Desktop (primary)
- ChatGPT (custom MCP server)
- Vitest in the Workers runtime, and CI
- A real browser driven by an agent, against the deployed server (level 3 of verification)

## Talk it through with your teacher

Do this when the work is done, before you commit. Your agent is your teacher here: it asks, and you answer in your own words. If it doesn't start by itself, paste this:

```text
Be my teacher for this step. Ask me what my unit tests can't tell me that my evals can, and what neither can tell me. Then ask me how I worked out the right business answers without using my own server's code. Ask one question at a time and wait for my answer. When I'm wrong, say so plainly and give me a hint, not the answer. At the end, tell me what I understand well and one thing to go back to. Don't change any files.
```

## Practice questions

> 🖥️ **[Answer these questions on their own page](https://panaversity.github.io/learn-mcp/practice/step-17.html)**: a case stays on the screen beside its questions, and you see the answer and the reasons after each one.

> 📝 **Practice in the CCDV-F 1.1 style.** Fifteen questions, written like the exam's: each has four options and one right answer. The first eight are on two cases about Stockroom's customers, four on each: read the case, and look for the fact or the constraint that decides each question. The other seven stand alone. Answer them on your own, without AI and without your code open, in about two minutes each. Write your answers on one line in this step's `NOTES.md` (for example `Practice: 1 B, 2 D, 3 A, …`) before you open the answers, then mark them. They were written for this bootcamp, so they are not the exam's own questions, and they aren't graded: they add nothing to this step's submission checklist. These questions were renewed on 27 December 2026, so if you answered them before that day, answer them again before you run step 22's scorer. If you miss one, read the book section its answer names. [Step 22](../step-22-know-the-exam/) brings your scores together by exam domain. Once you have answered on your own, you can also practise with the [practice-questions skill](../docs/practice-questions.md): ask it for `practice questions for step 17` and it asks one question at a time, marks your answer from the key and explains it, offers this step's book quiz questions, and can write new questions on the step's topics. In a class, practice questions are home work.

#### Case 1: Flour by the sack

> Tampere Bakery Supply sells flour and baking tools to 300 bakeries in Finland. Its staff use Stockroom's sales assistant in Claude, and each order line counts sacks. Many small bakeries order one or two. In Tampere, a pallet is always 48 sacks. Stockroom's other customers load pallets of many different sizes.
>
> The orders reach Neon through a nightly import, and a clerk checks every row against the paper. The assistant counts a sale on the day of the order. Tampere's accountant counts it in her books on the day it is paid.
>
> Stockroom's team pushes about ten changes a day and releases every Wednesday. Tool descriptions, skills and input schemas all change often.
>
> **Constraints**
>
> 1. One run of the eval set costs 2 euros, and the team may spend 12 euros a month on eval runs.
> 2. Before each release, a tester checks the widgets. She must see just what Tampere's staff see.

**1.** The team is building an oracle for Tampere's monthly sales total. Where should the right answer for October come from? *Choose one.*

- **A.** The total in the books that the accountant has closed
- **B.** The total that the last accepted release gave for October
- **C.** An answer on which both Claude and ChatGPT agree
- **D.** The team's own SQL query on the order rows in Neon

**2.** How should the widget check open the server's widgets? *Choose one.*

- **A.** With a Playwright script and the MCP Apps test host
- **B.** With Claude in Chrome, on claude.ai, as a test user
- **C.** With Claude and Chrome DevTools, on the MCP test host
- **D.** With calls over MCP that check each structured result

**3.** One eval prompt from Tampere says "add two pallets of rye flour". Claude picks the right tool and sends a quantity of 2. Where should the fix go? *Choose one.*

- **A.** In the tool's description, as a rule about pallets
- **B.** In the skill that only Tampere's staff are served
- **C.** In the tool's result, as a note on small quantities
- **D.** In the input schema, as a minimum of 48 for a line

**4.** When should the automated eval set run? *Choose one.*

- **A.** On every push to the repository
- **B.** Every night, in the CI workflow
- **C.** Before each Wednesday release
- **D.** After a change to a description

#### Case 2: Cloth for nine hundred tailors

> Kano Textiles, in Nigeria, sells cloth to 900 tailors. Its six staff members use Stockroom's server at the counter. Work comes in bursts, with quiet hours in between. Kano has its own Neon database, which goes to sleep after a few minutes without a query.
>
> Each tailor has a credit limit. When an order goes over it, `create_order` refuses, and the log line ends with the outcome `tool_error`. This happens to about one order in three. When the server itself fails, the outcome is `error`.
>
> Every morning the manager asks Claude which of the day's 40 visitors owe money. The answer takes 50 seconds. The trace shows 40 calls of `get_balance`, which take 6 seconds together.
>
> **Constraints**
>
> 1. Tailors pay all day, and a balance must be right at the moment it is shown.
> 2. Kano's day ends at 22:00. A later order counts for the next day.
> 3. Kano pays for each hour its database is awake, and wants the lowest bill. After a quiet time, staff accept a wait of five seconds.

**5.** This is part of Kano's log for one day.

```text
08:01  list_stock  error  0.3 s  no connection to database
08:02  list_stock  ok     0.2 s
08:03  list_stock  ok     0.2 s
13:30  list_stock  error  0.3 s  no connection to database
13:31  list_stock  ok     0.2 s
```

What should the team change? *Choose one.*

- **A.** Raise the number of connections that the pool may open
- **B.** Let a call wait up to five seconds for a connection
- **C.** Send a small query each minute to keep the database awake
- **D.** Add an index for the query that `list_stock` runs

**6.** The team wants one alert that tells it when `create_order` is broken for Kano. When should the alert fire? *Choose one.*

- **A.** When an hour goes by without one successful call
- **B.** When over 5 percent of the calls fail in any way
- **C.** When a call takes twice as long as it usually does
- **D.** When several calls in ten minutes end in `error`

**7.** What would bring the manager's morning answer much sooner? *Choose one.*

- **A.** One tool call that returns the balances of many tailors
- **B.** A pool of open connections between the Worker and Neon
- **C.** An index on the column that `get_balance` searches by
- **D.** A copy of all balances in Workers KV, renewed each minute

**8.** The team writes a test for Kano's October sales. All times are Kano's local time. Which order, with which result, belongs in the test? *Choose one.*

- **A.** An order at 21:30 on 31 October, not counted
- **B.** An order at 22:30 on 31 October, counted
- **C.** An order at 00:30 on 1 November, counted
- **D.** An order at 22:30 on 31 October, not counted

#### Single questions

**9.** CI fails any change in which a tool imports the database driver. Last week Claude Code got past it: it added the tool's file to the list of files that `check-architecture.sh` allows. The team wants a person to decide each time this list changes. What should they add for Claude Code? *Choose one.*

- **A.** A line in `CLAUDE.md` that says the check may not be edited
- **B.** A hook that runs the check each time a file has been edited
- **C.** A subagent that reads every change before it is committed
- **D.** A permission rule that asks before each edit to the check

**10.** Tests that use KV, D1 and Durable Objects pass with hand-written mocks, but the deployed server fails on the same paths. What should the tests use? *Choose one.*

- **A.** More exact mocks, written from the documentation of each binding
- **B.** The staging Worker, which a tester calls by hand before a release
- **C.** Saved copies of each response, compared again on the next run
- **D.** Cloudflare's Vitest plugin, which runs them in the Workers runtime

**11.** An eval has to show which tool Claude picks for 30 prompts, and with what arguments. Ten of the prompts ask for a write, such as "cancel order 88". The eval runs on every release, and it must not change any order. How should the script call the Claude API? *Choose one.*

- **A.** With the staging server attached through the API's MCP connector
- **B.** With `tool_choice` set to the tool that each prompt should lead to
- **C.** With the tools' definitions only, and read the `tool_use` blocks
- **D.** With the tools' names in the prompt, and ask Claude which it would use

**12.** The team wants an LLM judge to grade the quality of 200 answers on each release. People have no time to read them all. What should the team do before it trusts the judge's grades? *Choose one.*

- **A.** Compare its grades with those that people gave to a sample
- **B.** Use a stronger model for it than the one that it grades
- **C.** Ask it to give a reason for each grade, and read the reasons
- **D.** Run it twice, and keep only the grades that are the same

**13.** A cloud thread on a learner's fork has built evals for two hours, and nothing is committed. The learner stops now and goes on tomorrow. How should the work be kept safe until then? *Choose one.*

- **A.** Ask the thread for a full summary of what it has changed
- **B.** Have the thread commit and push to its own branch on the fork
- **C.** Leave the thread as it is, since its sandbox only pauses
- **D.** Have the thread merge its work into the fork's main branch

**14.** A trace of `bulk_import_orders` stops at the queue, and the consumer's spans show up as a separate, unlinked trace. What should change? *Choose one.*

- **A.** Write the time in both traces, and match them by hand
- **B.** Run the import inside the tool call, without a queue
- **C.** Give the consumer a service name of its own
- **D.** Send the trace context along in the queue message

**15.** A team moves an older server to the 2026-07-28 spec. The server sends its log lines to the app as MCP log notifications. The developers read them to see why a call failed. Where should the log lines go now? *Choose one.*

- **A.** To the app as before, with a log level that is set in each request
- **B.** To a business table in Neon, one row for each line
- **C.** To OpenTelemetry, as structured logs that are joined to the traces
- **D.** To the model, as an extra text in the result of each tool

### Answers

<details>
<summary>Open the answers only after you have answered all fifteen</summary>

**1. D.** The rows are known to be right, because a clerk checks each one. A query that the team writes by itself doesn't use the server's code, so it can show a mistake there. (A) looks like the best source, and it is one when both count a sale in the same way. Her books count it on the day it is paid, so her October is another set of sales. (B) shows only that the answer hasn't changed. It repeats any old mistake. (C) uses the same server twice, so both apps can agree on a wrong total. *Domain 4, Eval, Testing, and Debugging (4.1 Evaluation Design). Read:* [17.6 How do you trust a connector an agent wrote?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/specify-generate-verify/)

**2. B.** The staff see the widgets inside Claude, so the check has to open them there (constraint 2). The tester is present, so she can sign in as a test user. (A) is the best choice for a check that runs by itself every night. The test host is not the app that the staff use. (C) finds errors in the widget's code, but it also shows the widget outside Claude. (D) checks the data, but it never draws a widget. *Domain 4, Eval, Testing, and Debugging (4.1 Evaluation Design). Read:* [17.6 How do you trust a connector an agent wrote?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/specify-generate-verify/)

**3. B.** The size of a pallet is Tampere's own rule, so it belongs with the rules that only Tampere gets. (A) is the usual place after a failed eval. But every customer reads that description, and their pallets have other sizes. (C) comes after the wrong line has been added, and an order of 2 sacks can be right. (D) would refuse the bakeries that order one or two sacks, and it holds for every customer. *Domain 6, Prompt and Context Engineering (6.2 Prompt Revision). Read:* [19.11 How does each company keep its own rules and data?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/each-companys-own-rules-and-data/)

**4. C.** That is four or five runs a month, or at most 10 euros (constraint 1), and it covers every kind of change before it reaches customers. (A) finds a problem soonest, and it is right for the tests, which cost nothing. Ten runs a day would use up the month's money on the first day. (B) costs about 60 euros a month. (D) misses the changes to skills and schemas, which also change what the model does. *Domain 2, Applications and Integration (2.3 Configuration and SDLC Integration). Read:* [17.6 How do you trust a connector an agent wrote?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/specify-generate-verify/)

**5. B.** The calls fail only after a quiet time, while the database wakes up, and the server gives up after 0.3 seconds. Staff accept a wait of five seconds (constraint 3). (A) helps when many calls come at once and each needs a connection. These come one at a time. (C) ends the wait, and it is right when every answer must be fast. Here Kano would pay for a database that is awake all day. (D) makes a slow query faster. This query takes 0.2 seconds, and the time is lost before it starts. *Domain 4, Eval, Testing, and Debugging (4.2 Failure-Mode Diagnosis). Read:* [19.17 What if the database is slow or asleep?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/a-database-behind-a-stateless-server/)

**6. D.** The outcome `error` means that the server failed. A refused order is a `tool_error`, and that is normal work here. (A) would fire in Kano's quiet hours, when nobody orders. (B) is a common first alert. About a third of Kano's orders are refused, so it would fire every day. (C) reports a slow call, such as the first one after a quiet time, and not a broken one. *Domain 4, Eval, Testing, and Debugging (4.2 Failure-Mode Diagnosis). Read:* [18.16 Who did what, for which company?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/watching-who-did-what/)

**7. A.** The calls take only 6 of the 50 seconds. The rest goes to the model, which reads and writes again for each call. (B) shortens each call a little, but the model still makes 40 of them. (C) is right when the database is slow. Here it could save a few of the 6 seconds. (D) also works on the 6 seconds only, and a copy can be a minute old (constraint 1). *Domain 4, Eval, Testing, and Debugging (4.2 Failure-Mode Diagnosis). Read:* [17.10 How do you see what a connector did?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/watching-a-connector/)

**8. D.** After 22:00 the order belongs to the next day (constraint 2), and that day is 1 November. (A) cuts the month an hour too early. At 21:30 Kano's day is still open. (B) follows the calendar, and it would be right if the day ended at midnight. (C) is wrong by the calendar and by Kano's own rule. It can look right when the server keeps its times in UTC, an hour behind Kano. *Domain 4, Eval, Testing, and Debugging (4.1 Evaluation Design). Read:* [17.6 How do you trust a connector an agent wrote?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/specify-generate-verify/)

**9. D.** A permission rule holds whatever the prompt says, and the question brings a person in. (A) explains the rule, and it is good to have as well. It is advice, and an agent can miss it in a long session. (B) is right for seeing a broken rule early. Here the check itself was changed, so it would pass. (C) can find mistakes that no script looks for, but it is a model too. It may accept the longer list, and no person has decided. *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [12.4 Rules the agent reads, "Can a rules file stop a mistake?"](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/rules-the-agent-reads/#can-a-rules-file-stop-a-mistake)

**10. D.** Tests in the real runtime use real bindings, so they show the faults that the mocks hide, and they still run on every change. (A) keeps the cause: a mock does what its author expects, not what the binding does. Mocks are right for an outside service that a test must not call. (B) does use the real runtime, and it is good before a release. A fault would stay hidden until then. (C) finds a response that has changed. It can't tell whether the first one was right. *Domain 4, Eval, Testing, and Debugging (4.1 Evaluation Design). Read:* [Vitest integration](https://developers.cloudflare.com/workers/testing/vitest-integration/)

**11. C.** Claude answers with a `tool_use` block that holds the tool's name and its input. Nothing runs, because your script doesn't carry out the call. (A) runs each tool that Claude calls, so the orders would really be cancelled. It is right for a short run of prompts that only read. (B) makes Claude call that tool, so the eval no longer tests its choice. It is right when a program always needs one certain tool. (D) leaves out the descriptions and the schemas, and those are what the eval has to test. *Domain 2, Applications and Integration (2.1 Messages API Mechanics). Read:* [MCP connector](https://platform.claude.com/docs/en/agents-and-tools/mcp-connector)

**12. A.** A judge is a measuring tool, so it is first checked against answers whose grade is known. (B) is often a sensible choice of model, but nobody knows yet whether its grades are right. (C) helps to find out why a grade is wrong. A reason can sound good and still support a wrong grade. (D) shows that the judge is steady. A judge can give the same wrong grade twice. *Domain 4, Eval, Testing, and Debugging (4.1 Evaluation Design). Read:* [Define success criteria and build evaluations](https://platform.claude.com/docs/en/test-and-evaluate/develop-tests#grade-your-evaluations)

**13. B.** A sandbox pauses between turns. If it can't resume, the thread goes on from a fresh clone, and changes that were not committed can be lost. A branch on GitHub stays, and the learner can review it. (A) keeps the decisions, which helps a new thread to start. It doesn't keep the files. (C) works on most days, but it is a risk for two hours of work. (D) keeps the files too, but half-finished work then reaches main before the learner has read it. *These app details were checked against Anthropic's docs in December 2026, and the app's names may change.* *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [Let Claude coordinate ongoing work with Projects, "Limitations"](https://code.claude.com/docs/en/claude-projects#limitations)

**14. D.** The consumer can then continue the same trace, so one import shows as one path. (A) can work for one import on a quiet day. When several run at once, nobody can tell which spans belong together. (B) gives one trace, and it is right for a small import. A large one would hold the user's call open. (C) makes the consumer's spans easier to find, but they stay in a trace of their own. *Domain 4, Eval, Testing, and Debugging (4.2 Failure-Mode Diagnosis). Read:* [Field guide F7, Seeing the server's spans](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#f7-seeing-the-servers-spans)

**15. C.** The developers get the log line and the path of its call together, on the server's side. The new spec names OpenTelemetry in place of MCP's logging. (A) still works for now, but the new spec has deprecated MCP logging, so a later version may remove it. (B) is right for an audit record that the business must keep. Every debug line would then be written to the main database. (D) is right for an error that the model can repair. Log lines fill its context, and may show it private data. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [Key Changes, "Deprecated"](https://modelcontextprotocol.io/specification/2026-07-28/changelog#deprecated)

</details>

## Submission checklist

Submit through your **fork**, following [SUBMITTING.md](../SUBMITTING.md). ⛔ Do not open a pull request to the bootcamp repo.

- [ ] Your fork is synced with the bootcamp repo
- [ ] All code for this step is in `step-17-testing-and-observability/` and pushed to your fork
- [ ] No secrets are committed (`.dev.vars.example` only)
- [ ] The server is deployed to your own Cloudflare account and the `/mcp` URL works
- [ ] Tests pass in CI, and evals/ has results from the automated run and from the manual pass in both clients. If you have no Claude API credits, a complete manual pass replaces the automated run: all 30 prompts in both claude.ai (or Claude Desktop) and ChatGPT, with first-pass and final results in `evals/`, the `npm run evals` script still written, and the reason in `NOTES.md` (as in [The Quratulain Zero-Cost AI Workflow](../docs/quratulain-zero-cost-ai-workflow.md))
- [ ] Tenant isolation: the cross-tenant suite runs in CI on every push
- [ ] `ARCHITECTURE.md` lists the server's boundaries, the architecture check runs in CI, and `NOTES.md` shows the failure it printed for your deliberate driver import
- [ ] `VERIFICATION.md` covers all four levels of [verification](../docs/agentic-app-verification.md) for the commit you tag: what ran, the result and the evidence for each, with your oracle (cases, answers you worked out yourself and how) in `verification/oracle.md`, browser screenshots in `verification/browser/`, what failed and what you changed, and what this does not prove
- [ ] It works in claude.ai or Claude Desktop
- [ ] It works in ChatGPT (custom MCP server)
- [ ] Screenshots are committed in this step's folder as `claude.png` and `chatgpt.png` (add more files if you need them, and crop out anything private), showing passing CI, your eval results, and a trace of a tool call from **Claude** or **ChatGPT**
- [ ] NOTES.md starts with this step's live `/mcp` URL
- [ ] **[Reflection](../docs/take-charge-of-your-own-learning.md#after-each-step-reflect):** `NOTES.md` ends with three lines in your own words: what you learned, what was hard and how you got past it, and what you will learn next on your own
- [ ] Tagged `step-17-done` and pushed (in GitHub Desktop: **History**, right-click the commit, **Create Tag…**, then **Push origin**)
- [ ] Submitted once through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6), or your response there updated: fork URL, the last step you completed and its live server URL (see [SUBMITTING.md](../SUBMITTING.md#8-submit-your-work))

## References

- [Cloudflare Workers: testing](https://developers.cloudflare.com/workers/testing/vitest-integration/)
- [Cloudflare Workers: observability](https://developers.cloudflare.com/workers/observability/logs/workers-logs/)

---

← [Step 16: Security Hardening for MCP Servers](../step-16-security-hardening/) · [Roadmap](../README.md#roadmap) · [Step 18: Deploying and Testing on claude.ai, Claude Desktop and ChatGPT](../step-18-deploy-and-test/) →
