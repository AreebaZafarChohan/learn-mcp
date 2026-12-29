# Class 8: Screens in the chat and skills from the server

**Steps:** [Step 09](../../step-09-generative-ui-mcp-apps/README.md), [Step 10](../../step-10-skills-over-mcp/README.md) · **3 hours** · [week by week](README.md) · [the semester timetable](../semester-edition.md)

**The job.** Stockroom's customers find long text tables hard to read in a chat, and every customer sells a little differently. In step 09 your tools return real screens: React widgets that render inside Claude and ChatGPT, with the model choosing which one fits. In step 10 the server ships know-how as well as tools: a shared sales-review playbook and a playbook built for each company. This class ends milestone 3. The checking you learn: test every widget in both clients, and prove a company's playbook is never listed to another company.

> This page is your workspace for the class: start here, work down it, and tick the boxes at the end. Every prompt you need today is below, copied from the steps; the step READMEs stay the reference for the reading, the full checklists and anything this page doesn't cover.

**Before class: read in the book** (at home, so class time goes on building). Read the starred lesson at least; the rest are each step's *Learn first* lessons.

⭐ **If you read only one:** [20.3 How does a tool get a screen?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/how-an-mcp-app-works/), because class 8 returns React widgets from tools, and this lesson shows how a tool and its `ui://` resource fit together.

- **Step 09:** [20.1 What is an MCP extension?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/what-an-mcp-extension-is/), [20.2 When does a screen beat text?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/when-a-screen-beats-text/), [20.3 How does a tool get a screen?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/how-an-mcp-app-works/), [20.6 What can the page reach?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/the-sandbox/), [20.9 What if the AI app shows no screens?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/a-text-answer-behind-every-screen/).
- **Step 10:** [16.1 From a prompt you repeat to a skill](https://agentfactory.panaversity.org/building-ai-workers/skills-and-plugins/from-a-prompt-to-a-skill/), [20.11 How does a skill travel with the connector?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/skills-that-travel-with-the-server/), [20.12 Who approves a skill from a server?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/approving-a-skill-from-a-server/). Optional: [16.9 Installing is a trust decision](https://agentfactory.panaversity.org/building-ai-workers/skills-and-plugins/installing-is-a-trust-decision/).

**New words:** **MCP App**, an interactive screen, built as a web page, that a tool returns and the AI app shows in the chat; **UI resource (`ui://`)**, the bundled widget the server publishes, linked to the tool that fills it; **sandbox**, the locked frame the widget runs in, which can't reach the page around it; **skill**, packaged instructions that teach the model how to use the server's tools for a task; **Skills over MCP**, the extension that lets a server serve skills, so users install nothing; **per-company skill**, a skill the server builds for one company from its own settings, listed only to that company; **private caching**, marking a result that depends on the caller so no shared cache serves it to someone else.

**By the end of this class, you can:**

- return React widgets (an orders table, a sales chart, an order form) that render in Claude and ChatGPT and show only the signed-in company's data
- let the model choose the widget from the user's request, with a text answer behind every screen
- serve a shared skill and a per-company playbook from your signed-in server, and defend which belongs in a tool and which in a skill

**Have open:** your Claude project (a new thread for each step), GitHub Desktop, a terminal for secrets, the MCP Inspector, claude.ai or Claude Desktop and the Neon console.

**What you'll make** (some of it is finished at home):

*Step 09: Generative UI with MCP Apps*

Sales widgets for the step 8 server, each showing only the signed-in company's data: an orders table, a sales chart and an order-entry form. The model picks whichever fits the request.

*Step 10: Skills over MCP*

A shared `monthly-sales-review` skill that guides the model through querying Neon, choosing the right widgets and writing a summary, plus a `company-playbook` skill that the server builds for each company from its settings in Neon (its sales targets, product terms and sign-off steps). A company admin edits those settings through an admin-only `update_company_playbook` tool, and each company sees only its own playbook.

## The plan for the 3 hours

| Start | Do | Where | Done when |
| --- | --- | --- | --- |
| 0:00 | Recall, then the concept talk: a tool with a screen; skills from the server | — | — |
| 0:15 | Copy, plan, the widget build and the first widget | Step 09, instructions 1 to 4 | A React widget renders in Claude |
| 1:05 | Client role-play | Below | One change from what you saw |
| 1:15 | More widgets, and let the model choose | Step 09, instructions 5 and 6 | Claude picks the right widget |
| 1:55 | AI-free challenge | Below | Your change shows in Claude |
| 2:15 | Step 10: copy, client support and the plan | Step 10, instructions 1 and 2 | Plan approved |
| 2:40 | Short defence rehearsal | SUBMITTING, section 10 | You can trace one widget's tool call |
| 2:50 | Check and commit | Done today when | Pushed |

The times are a plan, not a rule: if a block runs over, finish its checks and move the next block home.

## Today, step by step

### Step 09: Generative UI with MCP Apps

Today: instructions 1 to 6, in this order. The [step itself](../../step-09-generative-ui-mcp-apps/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** Customers' staff find long text tables hard to read in a chat. Stockroom wants real screens (an orders table, a sales chart, an order form) that appear in Claude and ChatGPT when someone asks.

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 8 code into `step-09-generative-ui-mcp-apps/`.**

```text
Copy my step-08 code into step-09-generative-ui-mcp-apps/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-09 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Switch to plan mode and plan the widgets.**

```text
Use the build-mcp-app skill. Plan how to add MCP Apps widgets to this server using React and the standard @modelcontextprotocol/ext-apps APIs only, with nothing Claude-specific or ChatGPT-specific, so it works in both. Propose the build setup for bundling widgets.
```

**3. Set up the widget build.**

```text
Set up a React widget build that outputs self-contained bundles the server can serve as ui:// resources. Add a script that builds the widgets before deploying.
```

**4. Build the first widget.**

```text
Build an OrdersTable widget and link it to list_orders, so the table renders in the chat with the tool's result. Follow the skill's guidance on payload size and theming.
```

**5. Add more widgets.**

```text
Add a SalesChart widget for get_sales_summary and an OrderForm widget that calls create_order from inside the widget. Show how the widget calls the tool back through the host.
```

**6. Let the model choose.**

```text
Improve the tool and widget descriptions so the model picks the table, chart or form based on what the user asks. Give me prompts that should each produce a different widget.
```

### Step 10: Skills over MCP

Today: instructions 1 and 2, in this order. The [step itself](../../step-10-skills-over-mcp/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** Every Stockroom customer sells a little differently. Stockroom wants one shared sales-review playbook for everyone, plus each customer's own targets, terms and sign-off rules, served only to that customer.

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 9 code into `step-10-skills-over-mcp/`.**

```text
Copy my step-09 code into step-10-skills-over-mcp/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-10 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Check the extension's current client support (see the note at the top of this page), then plan.**

```text
Read the Skills over MCP extension docs linked in this step and summarize how a server provides skills to a client: skills/list, skills/get, reading skill files with resources/read, and how the client approves a skill before loading it. Then plan how to add a shared monthly-sales-review skill and a per-company company-playbook skill to this server.
```

### 🎭 Client role-play (10 minutes)

Your buddy plays a sales rep who has never seen your widgets; watch in silence while they use your widgets in Claude for one real task, note every hesitation, then change one thing.

### 🧠 AI-free challenge (20 minutes, every AI app closed)

Change one thing in one of your widgets yourself (a label, or what it shows when there is no data), rebuild it and show it in Claude.

### 🎙️ Defence rehearsal

In pairs, take turns: show it working, follow one tool from its input schema through the tenant context to the data and back, explain one tenant-isolation decision, and name one change you made to what Claude proposed ([SUBMITTING, section 10](../../SUBMITTING.md#10-defend-your-project)). Your partner asks one question a grader would. You record the real defence at home, in one take.

## Done today when

Tick each box before you leave. A box you can't tick is the first thing you do at home.

- [ ] Widgets show only the signed-in company's data, and every tool a widget calls re-checks the company
- [ ] Claude chooses a widget from your intent
- [ ] You changed a widget yourself, without AI
- [ ] Step 10's plan names the extension's client support today
- [ ] The work-checker skill has checked each step you worked on (`Use the work-checker skill to check my step NN before I commit.`)
- [ ] Today's work committed and pushed in GitHub Desktop

**Commit before you leave.** Ask the work-checker skill, in your step's thread, to check each step you worked on; anything it lists that you finish at home is fine. Then review **Changes** in GitHub Desktop, make one commit for today's work, naming the steps in its summary, and push. You tag a step `step-NN-done` when it is finished, usually at home.

## Home work after class 8

Plan about 7 to 9 hours, plus defence 3. This is a heavy week: finish the build first, because the next step starts from a copy of it; the second AI's review and the defence may move into next week. Short of time? See [what to cut first](../semester-edition.md#your-home-work-budget). Each prompt below is exact: copy it as it is.

**1. Finish the work.** Step 09: instruction 7 (the portability test in ChatGPT), screenshots, tag `step-09-done` and push. Step 10: instructions 3 to 7 (write the skill, serve it, the per-company skill, tools versus skills, the tests), a second AI's review, **the defence**, screenshots, tag `step-10-done` and push. Optional and ungraded: once step 10 is done, a first timed sitting of the book's Connector sample exam (the step's *Check your progress* section), on your own.

**2. Practice questions,** on their own pages: [step 9](https://panaversity.github.io/learn-mcp/practice/step-09.html) and [step 10](https://panaversity.github.io/learn-mcp/practice/step-10.html). Answer each one on your own first, then read the answer and the reasons. At the end, copy the `Practice:` line into the step's `NOTES.md`.

Or answer them in the **chat tab** of Claude Desktop with the practice-questions skill, when you want to ask about an answer. Each is shown one at a time; answer it on your own first, then Claude tells you if you were right, explains why, and answers your questions. At the end it gives you each step's `Practice:` line for its `NOTES.md`, which step 22's scorer reads.

```text
Practice questions for class 8.
```

Want more? The book's own lesson quizzes for the same steps:

```text
Use the practice-questions skill for the book's questions for step 09.
Use the practice-questions skill for the book's questions for step 10.
```

**3. Your notes and reflection.** Fill in each step's `NOTES.md` ([the layout](../notes-template.md)): the live `/mcp` URL first, your route and your hours, what the step asks for in it, and your reflection last: what you learned, what was hard and how you got past it, and what you will learn next on your own.

**4. Check each step before you commit it,** in that step's thread in your Claude project. Fix what it lists, then commit, tag the finished step `step-NN-done` and push in GitHub Desktop:

```text
Use the work-checker skill to check my step 09 before I commit.
Use the work-checker skill to check my step 10 before I commit.
```

**5. Read for the next class:** the lessons under **Before class** on [class 9](class-09.md)'s page.

**6. Submit milestone 3,** last, once everything above is committed, tagged and pushed: update the [form](https://forms.gle/u1m8F7UjDJxk3J9M6) with your fork's URL, `10` as the last step you completed and step 10's live `/mcp` URL, and your defence video's link ([SUBMITTING, section 8](../../SUBMITTING.md#8-submit-your-work)).

**Claude plan:** Claude Pro (Claude Code). **Free route:** one prompt per widget, with the host theme through CSS variables and no external requests; test skills in the MCP Inspector (`skills/list`, `skills/get`) where a client doesn't support the extension yet.

---

← [Class 7](class-07.md) · [All classes](README.md) · [Class 9](class-09.md) →
