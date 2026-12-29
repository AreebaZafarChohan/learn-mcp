# Class 12: Test, evaluate, observe and release

**Steps:** [Step 17](../../step-17-testing-and-observability/README.md), [Step 18](../../step-18-deploy-and-test/README.md) · **3 hours** · [week by week](README.md) · [the semester timetable](../semester-edition.md)

**The job.** Stockroom ships changes every week and is going live with paying customers. In step 17 you add tests that run the Worker the way Cloudflare does, an eval set that checks the model picks the right tool in each client, logs and traces, and an architecture check, because from here on coding agents write most of your changes. In step 18 you set up staging and production, a pipeline that tests before it deploys, and a release you can roll back. This class may run over two meetings, and it ends milestone 5. The checking you learn: break a boundary on purpose and see the check stop it; run the cross-client plan before every release.

> This page is your workspace for the class: start here, work down it, and tick the boxes at the end. Every prompt you need today is below, copied from the steps; the step READMEs stay the reference for the reading, the full checklists and anything this page doesn't cover.

**Before class: read in the book** (at home, so class time goes on building). Read the starred lesson at least; the rest are each step's *Learn first* lessons.

⭐ **If you read only one:** [17.6 How do you trust a connector an agent wrote?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/specify-generate-verify/), because class 12 builds the tests, evals and release checks that make an agent's code trustworthy.

- **Step 17:** [17.6 How do you trust a connector an agent wrote?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/specify-generate-verify/), [17.10 How do you see what a connector did?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/watching-a-connector/), [Field guide F7, Seeing the server's spans](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#f7-seeing-the-servers-spans), [18.13 How do you prove companies stay apart?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/proving-the-sign-in-keeps-companies-apart/), [18.16 Who did what, for which company?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/watching-who-did-what/), [MCP Apps field guide F1, Testing a page](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/field-guide-mcp-apps/#f1-testing-a-page), [15.10 Architecture is the control](https://agentfactory.panaversity.org/building-ai-workers/code-review/architecture-is-the-control/). Optional: [16.8 Watching it run: telemetry](https://agentfactory.panaversity.org/building-ai-workers/skills-and-plugins/watching-it-run/).
- **Step 18:** [17.8 How do you put a connector online safely?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/securing-a-remote-server/), [Field guide F6, Deploying to Cloudflare Workers](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#f6-deploying-to-cloudflare-workers), [17.6 How do you trust a connector an agent wrote?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/specify-generate-verify/), [20.16 How do today's products do this?, "How to show your connector's screen in your app"](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/how-todays-tools-realize-it/#how-to-show-your-connectors-screen-in-your-app), [MCP Apps field guide F1, Testing a page](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/field-guide-mcp-apps/#f1-testing-a-page).

**New words:** **unit and integration tests**, tests of one function, and tests that call the server over MCP, all in the Workers runtime; **eval**, a set of realistic requests with the tool and widget the model should choose; **structured log and trace**, machine-readable records of each tool call, and the path of one request through the server; **architecture check**, a script in CI that fails any change crossing one of the boundaries in `ARCHITECTURE.md`; **environments**, separate staging and production, each with its own data and secrets; **rollback**, returning production to the last good release in one step; **cross-client test plan**, the same checks run in claude.ai, Claude Desktop and ChatGPT before a release.

**By the end of this class, you can:**

- test the server in the Workers runtime, run an eval set of 30 realistic requests, and add structured logs and traces
- write down the server's boundaries in `ARCHITECTURE.md` and block any change that crosses one
- release through staging and production with a CI pipeline, a rollback plan and a cross-client test plan, and defend one tenant-isolation decision

**Have open:** your Claude project (a new thread for each step), GitHub Desktop, a terminal for secrets, the MCP Inspector, claude.ai or Claude Desktop and the Neon console.

**What you'll make** (some of it is finished at home):

*Step 17: Testing, Evals and Observability*

A test suite (unit, integration and isolation tests), an `evals/` folder with 30 prompts and their expected tools and widgets plus a results table per client, structured logging and tracing for every tool call, an `ARCHITECTURE.md` with the server's boundaries and a check that enforces them, a CI workflow that runs the tests and the check, and a short `OBSERVABILITY.md` on where to look when something breaks.

*Step 18: Deploying and Testing on claude.ai, Claude Desktop and ChatGPT*

A production deployment of the sales server on a custom domain, staging and production environments, a CI/CD pipeline that tests before it deploys, a release checklist with rollback steps, and a cross-client test plan.

## The plan for the 3 hours

| Start | Do | Where | Done when |
| --- | --- | --- | --- |
| 0:00 | Recall, then the concept talk: specify, generate, verify | — | — |
| 0:15 | Step 17: copy, plan, the tests and the eval set | Step 17, instructions 1 to 4 | Tests pass in the Workers runtime; 30 eval prompts written |
| 1:25 | The architecture and a deliberate boundary break | Step 17, instruction 6 | The check fails on your driver import |
| 1:55 | AI-free challenge | Below | You named the request, tool, company and cause |
| 2:15 | Step 18: copy, plan, the environments | Step 18, instructions 1 to 3 | Staging and production are separate |
| 2:40 | Defence rehearsal | SUBMITTING, section 10 | You can trace one request in the logs |
| 2:50 | Check and commit | Done today when | Pushed |

The times are a plan, not a rule: if a block runs over, finish its checks and move the next block home.

## Today, step by step

### Step 17: Testing, Evals and Observability

Today: instructions 1, 2, 3, 4 and 6, in this order. The [step itself](../../step-17-testing-and-observability/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** Stockroom ships changes every week and can't afford a reworded tool description that silently breaks a customer's workflow. It wants tests, evals and logs that catch it first.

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

**6. Write down the architecture and check it on every change.**

```text
Help me write ARCHITECTURE.md for this server. Ask me, one at a time, which module alone may open a database transaction and set the tenant, which may build KV keys and Durable Object names, which may read secrets from env, and which folders may import which. Propose rules from what the code does today, for example: only the tenant module opens a transaction or calls set_config; tools, resources and widgets never import the database driver; KV keys and Durable Object names are built only by the tenant helpers; no tool input schema has an orgId or userId field. I decide each rule. Then write scripts/check-architecture.sh, which searches the source for each rule that a search can check and fails, naming the rule, file and line, when it finds the thing outside the files the rule allows. It must fail, not pass, if a folder is missing or a search fails, and its top comment must say what it cannot catch. Run it and show me the output. If it fails on code I have not changed, stop and help me decide whether the rule or the code is wrong. Then, on purpose, add a direct import of the database driver to one tool without committing it, run the check to show it fails, and undo that edit.
```

Write the failure the check printed in `NOTES.md`. If it did not fail, the check does not enforce that rule yet. `ARCHITECTURE.md` and the check are yours: an agent may propose a change to a rule, but never change a rule and the code it governs in one commit.

### Step 18: Deploying and Testing on claude.ai, Claude Desktop and ChatGPT

Today: instructions 1 to 3, in this order. The [step itself](../../step-18-deploy-and-test/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** Stockroom is going live with paying customers. It needs staging and production, safe releases with a rollback, and proof that everything works in each AI app its customers use.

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

### 🧠 AI-free challenge (20 minutes, every AI app closed)

The instructor gives you an incident: an excerpt of logs and a trace. Find the request, the tool, the company and the cause.

### 🎙️ Defence rehearsal

In pairs, take turns: show it working, follow one tool from its input schema through the tenant context to the data and back, explain one tenant-isolation decision, and name one change you made to what Claude proposed ([SUBMITTING, section 10](../../SUBMITTING.md#10-defend-your-project)). Your partner asks one question a grader would. You record the real defence at home, in one take.

## Done today when

Tick each box before you leave. A box you can't tick is the first thing you do at home.

- [ ] Tests and the cross-tenant suite pass in the Workers runtime
- [ ] `ARCHITECTURE.md` lists the boundaries, and the check caught your deliberate driver import
- [ ] Staging and production share no tenant data or settings
- [ ] The work-checker skill has checked each step you worked on (`Use the work-checker skill to check my step NN before I commit.`)
- [ ] Today's work committed and pushed in GitHub Desktop

**Commit before you leave.** Ask the work-checker skill, in your step's thread, to check each step you worked on; anything it lists that you finish at home is fine. Then review **Changes** in GitHub Desktop, make one commit for today's work, naming the steps in its summary, and push. You tag a step `step-NN-done` when it is finished, usually at home.

## Home work after class 12

Plan about 7 to 10 hours, plus defence 5. This is a heavy week: finish the build first, because the next step starts from a copy of it; the second AI's review and the defence may move into next week. Short of time? See [what to cut first](../semester-edition.md#your-home-work-budget). Each prompt below is exact: copy it as it is.

**1. Finish the work.** Step 17: instruction 5 (observability), the rest of instruction 6 (the architecture check), instruction 7 (CI and deploy), instruction 8 (verification and `VERIFICATION.md`), the manual eval pass in both clients, screenshots, tag `step-17-done` and push. Step 18: instruction 4 (CI/CD), instruction 5 (the cross-client test plan), instruction 6 (the release), a second AI's review, **the defence**, screenshots, tag `step-18-done` and push.

**2. Practice questions,** on their own pages: [step 17](https://panaversity.github.io/learn-mcp/practice/step-17.html) and [step 18](https://panaversity.github.io/learn-mcp/practice/step-18.html). Answer each one on your own first, then read the answer and the reasons. At the end, copy the `Practice:` line into the step's `NOTES.md`.

Or answer them in the **chat tab** of Claude Desktop with the practice-questions skill, when you want to ask about an answer. Each is shown one at a time; answer it on your own first, then Claude tells you if you were right, explains why, and answers your questions. At the end it gives you each step's `Practice:` line for its `NOTES.md`, which step 22's scorer reads.

```text
Practice questions for class 12.
```

Want more? The book's own lesson quizzes for the same steps:

```text
Use the practice-questions skill for the book's questions for step 17.
Use the practice-questions skill for the book's questions for step 18.
```

**3. Your notes and reflection.** Fill in each step's `NOTES.md` ([the layout](../notes-template.md)): the live `/mcp` URL first, your route and your hours, what the step asks for in it, and your reflection last: what you learned, what was hard and how you got past it, and what you will learn next on your own.

**4. Check each step before you commit it,** in that step's thread in your Claude project. Fix what it lists, then commit, tag the finished step `step-NN-done` and push in GitHub Desktop:

```text
Use the work-checker skill to check my step 17 before I commit.
Use the work-checker skill to check my step 18 before I commit.
```

**5. Read for the next class:** the lessons under **Before class** on [class 13](class-13.md)'s page.

**6. Submit milestone 5,** last, once everything above is committed, tagged and pushed: update the [form](https://forms.gle/u1m8F7UjDJxk3J9M6) with your fork's URL, `18` as the last step you completed and step 18's live `/mcp` URL, and your defence video's link ([SUBMITTING, section 8](../../SUBMITTING.md#8-submit-your-work)).

**Claude plan:** Claude Pro (Claude Code). The automated eval calls the Claude API, which costs a little per run. A custom domain must be bought from a registrar. **Free route:** with no API credits, run all 30 eval prompts by hand in both clients, record first-pass and final results, still write the `npm run evals` script, and give the reason in `NOTES.md`. The checklist doesn't require a custom domain, so you may keep the `workers.dev` URL and say so in `NOTES.md`.

---

← [Class 11](class-11.md) · [All classes](README.md) · [Class 13](class-13.md) →
