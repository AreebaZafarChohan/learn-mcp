# Class 10: Durable jobs, Tasks and Events

**Steps:** [Step 13](../../step-13-cloudflare-workflows/README.md), [Step 14](../../step-14-tasks/README.md), [Step 15](../../step-15-events/README.md) · **3 hours** · [week by week](README.md) · [the semester timetable](../semester-edition.md)

**The job.** Year-end reports take minutes and wait for a manager's approval, Stockroom wants its long jobs to appear as standard MCP tasks, and managers want to hear when something happens instead of asking every hour. You build the report as a Cloudflare Workflow, put the Tasks extension on top of it, and add events with a fallback tool. This class carries the most new ideas, so it may run over two meetings, and it ends milestone 4. The checking you learn: demote the approver between approval and publish, and prove the report is not published.

> This page is your workspace for the class: start here, work down it, and tick the boxes at the end. Every prompt you need today is below, copied from the steps; the step READMEs stay the reference for the reading, the full checklists and anything this page doesn't cover.

**Before class: read in the book** (at home, so class time goes on building). Read the starred lesson at least; the rest are each step's *Learn first* lessons.

⭐ **If you read only one:** [20.14 How does a program sign in with no person?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/machines-with-no-person/), because class 10 runs long jobs after the request has gone, and this lesson covers the identity they run under and the Tasks extension.

- **Step 13:** [17.4 What if a different copy answers the next call?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/stateless-servers/), [14.8 Async and await](https://agentfactory.panaversity.org/building-ai-workers/structuring-programs/async-and-await/), [20.14 How does a program sign in with no person?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/machines-with-no-person/). Optional: [17.3 What should a tool say when it fails?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/errors-that-say-what-to-do-next/).
- **Step 14:** [20.14 How does a program sign in with no person?, section "What is the Tasks extension?"](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/machines-with-no-person/#what-is-the-tasks-extension), [14.8 Async and await](https://agentfactory.panaversity.org/building-ai-workers/structuring-programs/async-and-await/), [20.1 What is an MCP extension?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/what-an-mcp-extension-is/).
- **Step 15:** [Field guide: change notifications (`subscriptions/listen`, `listChanged`)](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#change-notifications), [20.14 How does a program sign in with no person?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/machines-with-no-person/), [17.7 What if a record tells the AI what to do?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/untrusted-output/), [20.1 What is an MCP extension?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/what-an-mcp-extension-is/).

**New words:** **Workflow**, a job of ordered, durable steps that survives a crash and picks up where it left off; **`step.do`, `step.sleep`, `step.waitForEvent`**, a saved step, a wait, and a wait for an outside event such as an approval; **task**, the MCP Tasks extension's standard handle for long work the client can track, fetch and cancel; **fallback tools**, plain tools that do the same job for clients without an extension; **event**, a message the server sends when something happens, such as `order.created`; **subscription**, a client's request to hear about events, kept per company; **event ID**, a unique ID on each event, so a client that gets it twice can ignore the copy.

**By the end of this class, you can:**

- run a multi-step sales report as a Cloudflare Workflow that waits for a manager's approval and survives a crash
- expose it as an MCP task with progress and cancellation, keeping plain tools as the fallback
- send events through a queue so a slow client never blocks a write, and refuse every task, run or event that belongs to another company

**Have open:** your Claude project (a new thread for each step), GitHub Desktop, a terminal for secrets, the MCP Inspector, claude.ai or Claude Desktop and the Neon console.

**What you'll make** (some of it is finished at home):

*Step 13: Durable Jobs with Cloudflare Workflows*

A `generate_sales_report` Workflow that reads a year of Neon sales data in pages, computes the summaries and saves the finished report to Neon. Three tools drive it: `start_sales_report` (returns a run ID), `get_report_status` (shows the current step and, when done, the report) and `approve_report` (sends the approval event that a final "publish" step waits for).

*Step 14: Long-Running Work with Tasks*

The step 13 `generate_sales_report` Workflow, now exposed as an MCP task: starting it returns a task handle (the Workflow instance ID, checked against the caller's company), the client reads progress and the finished report through `tasks/get`, cancelling the task terminates the Workflow run, and a `TaskStatus` widget shows progress and then the report. `start_sales_report` and `get_report_status` stay as the fallback for clients without Tasks support.

*Step 15: Events*

Two events on the sales server: `order.created` (order ID, total and customer name, never full personal data) and `sales.threshold_reached` (month, total and threshold). Clients subscribe per company; subscriptions and the last threshold sent live in each user's `UserState` Durable Object; events go out through a Queue so a slow client never blocks `create_order`; and every event has an ID so a client that receives it twice can ignore the copy. A `list_recent_events` tool returns the same events for clients that don't support the extension yet.

## The plan for the 3 hours

| Start | Do | Where | Done when |
| --- | --- | --- | --- |
| 0:00 | Recall, then the concept talk: a durable job, a task, an event | — | — |
| 0:15 | Step 13: copy, plan, the Workflow and the tools | Step 13, instructions 1 to 4 | A report run starts and reports its status |
| 1:05 | Client role-play, then the approval | Step 13, instruction 5 | Who approves, and what happens if they leave, is decided |
| 1:40 | AI-free challenge | Below | You named the failed step and what a retry repeats |
| 2:00 | Step 14: copy, client support and plan, the task, progress and cancellation | Step 14, instructions 1 to 4 | A task reports progress and can be cancelled |
| 2:40 | Defence rehearsal | SUBMITTING, section 10 | You can explain the tenant envelope |
| 2:50 | Check and commit | Done today when | Pushed |

The times are a plan, not a rule: if a block runs over, finish its checks and move the next block home.

## Today, step by step

### Step 13: Durable Jobs with Cloudflare Workflows

Today: instructions 1 to 5, in this order. The [step itself](../../step-13-cloudflare-workflows/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** Year-end sales reports take minutes to build and wait for a manager's approval before they are published. Stockroom wants these jobs to survive crashes and let the model check on them.

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 12 code into `step-13-cloudflare-workflows/`.**

```text
Copy my step-12 code into step-13-cloudflare-workflows/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-13 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Switch to plan mode and plan the Workflow.**

```text
Read the Cloudflare Workflows docs (https://developers.cloudflare.com/workflows/) and explain durable execution, steps, retries, step.sleep and step.waitForEvent in plain words. Then plan a generate_sales_report Workflow for this server: its steps, what each step saves, and the tools that start it and check on it. Show me the plan before writing code.
```

**3. Write the Workflow.**

```text
Create the generate_sales_report Workflow class, declare it with exports.workflow and bind it with bindings.workflow in cloudflare.config.ts. Split the work into named steps: read a year of orders from Neon in pages, compute totals by month, product and customer, and save the report to a reports table in Neon owned by the user. Make each step safe to retry, and explain why each one is idempotent.
```

**4. Drive it from tools.**

```text
Add start_sales_report, which creates a Workflow instance for the signed-in user and returns its run ID right away, and get_report_status, which returns the current step, any error and, when finished, a short summary of the report. Pass the step 7 tenant envelope as the Workflow's params, run every step's queries through the tenant router, and make sure a user can only see their own company's runs. Set the right tool annotations.
```

**5. Wait for approval.**

```text
Add a final publish step that waits for an approval event with step.waitForEvent and a sensible timeout. Add an approve_report tool that sends that event to the user's run, and only for an admin of the company (the role from step 4). Right before publishing, re-check in the database that the approver is still an admin of that company and the run's starter is still a member; if either has lost the right, end the run as refused with a clear reason. Explain what happens to the instance while it waits.
```

### Step 14: Long-Running Work with Tasks

Today: instructions 1 to 4, in this order. The [step itself](../../step-14-tasks/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** Stockroom wants its long jobs to appear as standard MCP tasks, so Claude can track progress and fetch the result without Stockroom's own status tools.

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 13 code into `step-14-tasks/`.**

```text
Copy my step-13 code into step-14-tasks/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-14 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Check the Tasks extension's current client support, then plan.**

```text
Read the MCP Tasks extension docs linked in this step and explain the task lifecycle. Then plan how to expose the generate_sales_report Workflow from step 13 through the Tasks extension: how a task handle maps to a Workflow instance, how status and results are read, and how the step 13 status tools stay as a fallback.
```

**3. Turn the Workflow into a task.**

```text
Make generate_sales_report task-based: starting it creates a Workflow instance and returns a task handle right away, and tasks/get reads the instance's status. Keep start_sales_report and get_report_status working for clients without Tasks support.
```

**4. Add progress and cancellation.**

```text
Report progress from the Workflow's steps, support cancellation by terminating the Workflow instance, and return the saved report as the task's result. When a report would cover more than a year of orders, move the task to input_required with an elicitation form that states the size and asks the user to confirm, have the Workflow wait for the answer (step.waitForEvent), and continue or cancel when the client sends it with tasks/update. Check that the answer comes from the same company and user who started the task, and that this user is still a member of that company when the answer arrives (a task whose user was removed while it waited is cancelled with a clear reason).
```

### 🎭 Client role-play (10 minutes)

Your buddy plays an admin at one of Stockroom's customers; agree who may approve a year-end report and what happens if the approver leaves mid-run, before you build the approval.

### 🧠 AI-free challenge (20 minutes, every AI app closed)

The instructor shows a failed Workflow run. Say which step failed, why, and what the retry will and won't repeat.

### 🎙️ Defence rehearsal

In pairs, take turns: show it working, follow one tool from its input schema through the tenant context to the data and back, explain one tenant-isolation decision, and name one change you made to what Claude proposed ([SUBMITTING, section 10](../../SUBMITTING.md#10-defend-your-project)). Your partner asks one question a grader would. You record the real defence at home, in one take.

## Done today when

Tick each box before you leave. A box you can't tick is the first thing you do at home.

- [ ] Every Workflow run carries the tenant envelope, and the approval re-checks the approver's current role
- [ ] A task reports progress and can be cancelled
- [ ] You read a failed run without AI
- [ ] The work-checker skill has checked each step you worked on (`Use the work-checker skill to check my step NN before I commit.`)
- [ ] Today's work committed and pushed in GitHub Desktop

**Commit before you leave.** Ask the work-checker skill, in your step's thread, to check each step you worked on; anything it lists that you finish at home is fine. Then review **Changes** in GitHub Desktop, make one commit for today's work, naming the steps in its summary, and push. You tag a step `step-NN-done` when it is finished, usually at home.

## Home work after class 10

Plan about 8 to 12 hours, plus defence 4. This is a heavy week: finish the build first, because the next step starts from a copy of it; the second AI's review and the defence may move into next week. Short of time? See [what to cut first](../semester-edition.md#your-home-work-budget). Each prompt below is exact: copy it as it is.

**1. Finish the work.** Step 13: instruction 6 (deploy and test, with the demotion test), screenshots, tag `step-13-done` and push. Step 14: instruction 5 (show it in the UI), instruction 6 (test it, with the removal test), screenshots, tag `step-14-done` and push. Step 15: all of step 15 (instructions 1 to 6), a second AI's review, **the defence**, screenshots, tag `step-15-done` and push.

**2. Practice questions,** on their own pages: [step 13](https://panaversity.github.io/learn-mcp/practice/step-13.html), [step 14](https://panaversity.github.io/learn-mcp/practice/step-14.html) and [step 15](https://panaversity.github.io/learn-mcp/practice/step-15.html). Answer each one on your own first, then read the answer and the reasons. At the end, copy the `Practice:` line into the step's `NOTES.md`.

Or answer them in the **chat tab** of Claude Desktop with the practice-questions skill, when you want to ask about an answer. Each is shown one at a time; answer it on your own first, then Claude tells you if you were right, explains why, and answers your questions. At the end it gives you each step's `Practice:` line for its `NOTES.md`, which step 22's scorer reads.

```text
Practice questions for class 10.
```

Want more? The book's own lesson quizzes for the same steps:

```text
Use the practice-questions skill for the book's questions for step 13.
Use the practice-questions skill for the book's questions for step 14.
Use the practice-questions skill for the book's questions for step 15.
```

**3. Your notes and reflection.** Fill in each step's `NOTES.md` ([the layout](../notes-template.md)): the live `/mcp` URL first, your route and your hours, what the step asks for in it, and your reflection last: what you learned, what was hard and how you got past it, and what you will learn next on your own.

**4. Check each step before you commit it,** in that step's thread in your Claude project. Fix what it lists, then commit, tag the finished step `step-NN-done` and push in GitHub Desktop:

```text
Use the work-checker skill to check my step 13 before I commit.
Use the work-checker skill to check my step 14 before I commit.
Use the work-checker skill to check my step 15 before I commit.
```

**5. Read for the next class:** the lessons under **Before class** on [class 11](class-11.md)'s page.

**6. Submit milestone 4,** last, once everything above is committed, tagged and pushed: update the [form](https://forms.gle/u1m8F7UjDJxk3J9M6) with your fork's URL, `15` as the last step you completed and step 15's live `/mcp` URL, and your defence video's link ([SUBMITTING, section 8](../../SUBMITTING.md#8-submit-your-work)).

**Claude plan:** Claude Pro (Claude Code). Workflows are included in Cloudflare's free plan, and a waiting run uses no CPU. Tasks is generally available in Claude for Pro and higher plans; check the client support matrix for ChatGPT, and for Events in both. **Free route:** test task and event delivery in the MCP Inspector where your client doesn't support the extension, and the fallback tools in both clients.

---

← [Class 9](class-09.md) · [All classes](README.md) · [Class 11](class-11.md) →
