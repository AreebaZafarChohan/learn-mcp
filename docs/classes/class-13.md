# Class 13: An intent-driven dashboard you can charge for

**Steps:** [Step 19](../../step-19-generative-ui-dashboard/README.md), [Step 20](../../step-20-billing-and-distribution/README.md) · **3 hours** · [week by week](README.md) · [the semester timetable](../semester-edition.md)

**The job.** Stockroom's customers' managers don't want to learn a dashboard: they want to ask "how did we do last quarter?" and get the right screen. That is the feature Stockroom will sell on, so you also make it chargeable. In step 19 the model composes a screen from approved parts. In step 20 you add plans and payment with Stripe in test mode, usage limits on every call, and the materials for Claude's and ChatGPT's directories. The checking you learn: try to trick your own billing (a non-admin upgrade, another company's session, a duplicate event, a burst of calls) and prove each attempt fails.

> This page is your workspace for the class: start here, work down it, and tick the boxes at the end. Every prompt you need today is below, copied from the steps; the step READMEs stay the reference for the reading, the full checklists and anything this page doesn't cover.

**Before class: read in the book** (at home, so class time goes on building). Read the starred lesson at least; the rest are each step's *Learn first* lessons.

⭐ **If you read only one:** [20.10 Should the AI design the screen?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/screens-the-ai-designs/), because class 13 builds a dashboard composed from approved parts, and this lesson explains the three kinds of screen.

- **Step 19:** [20.10 Should the AI design the screen?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/screens-the-ai-designs/), [20.15 How do the pieces fit together?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/how-the-pieces-fit/), [20.4 Who does a click act as?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/who-a-click-acts-as/), [20.7 What if the data holds page code?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/untrusted-text-on-the-screen/), [Lab 20b, a full interactive app](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/lab-review-workspace/).
- **Step 20:** [17.9 How do you charge for a connector?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/charging-for-a-connector/), [20.15 How do the pieces fit together?, "Where does the check of who has paid go?"](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/how-the-pieces-fit/#where-does-the-check-of-who-has-paid-go), [17.5 When is a connector worth writing?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/built-in-custom-skill-or-connector/), [20.16 How do today's products do this?, "Product reference"](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/how-todays-tools-realize-it/#product-reference), [MCP Apps field guide F2, The interactive-connector checklist](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/field-guide-mcp-apps/#f2-the-interactive-connector-checklist).

**New words:** **intent over navigation**, the user says what they want, and the model chooses and fills the screen; **approved parts**, a library of small widgets the model composes a screen from, each part checked by the server; **plan check on every call**, every tool call checked against the company's plan and usage before it runs; **usage metering**, counting each company's calls, here in a Durable Object named from the company; **webhook**, a call Stripe makes to your server when a payment changes, verified by its signature; **directory review**, what Claude's and ChatGPT's directories check before they list a server.

**By the end of this class, you can:**

- build a dashboard where the model composes the screen from approved widgets and fills it with live Neon data, scoped to the caller's company
- add Stripe plans in test mode, verify webhooks, and check every call against the company's plan and usage
- prove the billing can't be tricked, and prepare the directory submissions for Claude and ChatGPT

**Have open:** your Claude project (a new thread for each step), GitHub Desktop, a terminal for secrets, the MCP Inspector, claude.ai or Claude Desktop, the Neon console and Stripe's dashboard in test mode.

**What you'll make** (some of it is finished at home):

*Step 19: Generative UI: An Intent-Driven Sales Dashboard*

A complete, deployed sales-insights server where the dashboard is generated from the user's intent.

*Step 20: Billing and Distribution: Charging for Your Server and Listing It*

Three plans stored in Neon, a Stripe Checkout link and webhook handler that update the company's plan, per-plan monthly limits counted per company in a Durable Object named from the company ID and checked on every tool call, a `get_my_plan` tool and widget that show usage and an upgrade link that opens Stripe outside the chat, and a `DISTRIBUTION.md` with the completed directory checklist and the submission materials for Claude and ChatGPT.

## The plan for the 3 hours

| Start | Do | Where | Done when |
| --- | --- | --- | --- |
| 0:00 | Recall, then the concept talk: screens the model composes from approved parts | — | — |
| 0:15 | Step 19: copy, design the dashboard, the widget library | Step 19, instructions 1 to 3 | The approved widgets render |
| 1:05 | Intents to the UI | Step 19, instruction 4 | Two intents give two different dashboards |
| 1:45 | Step 20: copy and design the plans | Step 20, instructions 1 and 2 | Three plans with limits and prices |
| 2:10 | Client role-play | Below | You answered the owner's objections |
| 2:20 | Stripe in test mode | Step 20, instruction 3 | A test-mode checkout opens |
| 2:50 | Check and commit | Done today when | Pushed |

The times are a plan, not a rule: if a block runs over, finish its checks and move the next block home.

## Today, step by step

### Step 19: Generative UI: An Intent-Driven Sales Dashboard

Today: instructions 1 to 4, in this order. The [step itself](../../step-19-generative-ui-dashboard/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** Stockroom's customers' managers don't want to learn a dashboard. They want to ask "how did we do last quarter?" and get the right screen. This is the feature Stockroom will sell on.

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 18 code into `step-19-generative-ui-dashboard/`.**

```text
Copy my step-18 code into step-19-generative-ui-dashboard/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-19 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Switch to plan mode and design the dashboard.**

```text
Design the dashboard: an intent-driven sales dashboard where the user asks in plain language and the model chooses and fills the right widgets with live Neon data. Map ten example intents to the tools, skills and widgets each one needs.
```

**3. Build the widget library.**

```text
Refactor the widgets into a small composable library (KPI card, table, chart, form, report) with consistent props and theming, and descriptions that help the model pick between them.
```

**4. Wire intents to the UI.**

```text
Update the tools and the monthly-sales-review skill so each example intent produces the right combination of widgets. Add any missing tools.
```

### Step 20: Billing and Distribution: Charging for Your Server and Listing It

Today: instructions 1 to 3, in this order. The [step itself](../../step-20-billing-and-distribution/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** Stockroom needs revenue: a plan for each customer company, usage limits that protect its costs, and listings in Claude's and ChatGPT's directories so new customers can find it.

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 19 code into `step-20-billing-and-distribution/`.**

```text
Copy my step-19 code into step-20-billing-and-distribution/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-20 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Switch to plan mode and design the plans.**

```text
Read book lesson 17.9 and the "Where does the check of who has paid go?" section of lesson 20.15 (both linked in this step). Propose three plans for this sales server with monthly limits that cover my Cloudflare and Neon costs, and plan how the server checks the plan on every tool call, where usage is counted, and how payment happens outside the chat.
```

**3. Add Stripe.**

```text
Using Stripe in test mode, create the products and prices, add a Checkout link per plan, and add a webhook endpoint to the Worker that verifies Stripe's signature and updates the company's plan in Neon. Create each Checkout session on the server for the signed-in company, only for its owner or admin, and record the session ID against that company in Neon; when the webhook arrives, find the company from that stored record, never from metadata or anything the client sent. The webhook comes with no signed-in user, so forced row-level security hides that record: find the company through one narrow lookup that returns only the company for that session ID, then set the tenant with the step 6 helper before you change the plan. Process each Stripe event once (store its event ID) and ignore an event older than the plan change you already applied. List the cf workers secrets update commands for the Stripe keys; I run them in my own terminal and paste each key at its prompt.
```

### 🎭 Client role-play (10 minutes)

Your buddy plays the owner of one of Stockroom's customers; present your three plans and their prices, and answer the owner's objections.

## Done today when

Tick each box before you leave. A box you can't tick is the first thing you do at home.

- [ ] Every dashboard intent and widget is scoped to the caller's company
- [ ] Two different intents produce two different dashboards in Claude
- [ ] Stripe runs in test mode only
- [ ] The work-checker skill has checked each step you worked on (`Use the work-checker skill to check my step NN before I commit.`)
- [ ] Today's work committed and pushed in GitHub Desktop

**Commit before you leave.** Ask the work-checker skill, in your step's thread, to check each step you worked on; anything it lists that you finish at home is fine. Then review **Changes** in GitHub Desktop, make one commit for today's work, naming the steps in its summary, and push. You tag a step `step-NN-done` when it is finished, usually at home.

## Home work after class 13

Plan about 10 to 15 hours. This is the heaviest week: finish step 20 before anything else; step 21's brief and your client can wait for class 14. Short of time? See [what to cut first](../semester-edition.md#your-home-work-budget). Each prompt below is exact: copy it as it is.

**1. Finish the work.** Step 19: instruction 5 (evaluate) and instruction 6 (reflect and polish) in both clients, screenshots, tag `step-19-done` and push. Step 20: the [business-value sheet](../student-guide.md#the-business-value-sheet) in `NOTES.md`, instruction 4 (the plan on every call), instruction 5 (the billing tests), instruction 6 (the directory materials), instruction 7 (deploy and test), screenshots, tag `step-20-done` and push; then, if there is time, read step 21's brief and choose your client (it can wait for class 14).

**2. Practice questions,** on their own pages: [step 19](https://panaversity.github.io/learn-mcp/practice/step-19.html) and [step 20](https://panaversity.github.io/learn-mcp/practice/step-20.html). Answer each one on your own first, then read the answer and the reasons. At the end, copy the `Practice:` line into the step's `NOTES.md`.

Or answer them in the **chat tab** of Claude Desktop with the practice-questions skill, when you want to ask about an answer. Each is shown one at a time; answer it on your own first, then Claude tells you if you were right, explains why, and answers your questions. At the end it gives you each step's `Practice:` line for its `NOTES.md`, which step 22's scorer reads.

```text
Practice questions for class 13.
```

Want more? The book's own lesson quizzes for the same steps:

```text
Use the practice-questions skill for the book's questions for step 19.
Use the practice-questions skill for the book's questions for step 20.
```

**3. Your notes and reflection.** Fill in each step's `NOTES.md` ([the layout](../notes-template.md)): the live `/mcp` URL first, your route and your hours, what the step asks for in it, and your reflection last: what you learned, what was hard and how you got past it, and what you will learn next on your own.

**4. Check each step before you commit it,** in that step's thread in your Claude project. Fix what it lists, then commit, tag the finished step `step-NN-done` and push in GitHub Desktop:

```text
Use the work-checker skill to check my step 19 before I commit.
Use the work-checker skill to check my step 20 before I commit.
```

**5. Read for the next class:** the lessons under **Before class** on [class 14](class-14.md)'s page.

**Claude plan:** Claude Pro (Claude Code). Stripe in test mode is free; never use live keys. You don't have to submit to the directories. **Free route:** prove the usage limit with a local test of concurrent calls (for example 20 calls at once against a limit of 10).

---

← [Class 12](class-12.md) · [All classes](README.md) · [Class 14](class-14.md) →
