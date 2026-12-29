# Step 14: Long-Running Work with Tasks

> 🧑‍🏫 **Don't read this page like a book.** Open the bootcamp's folder in Claude Code or OpenCode and say `hi`. Your agent starts your next unfinished step by itself (or type `Teach me step 14` for this one) and takes you through it, one piece at a time ([how it works](../README.md#how-to-use-this-bootcamp-the-ai-teaches-you)).

Handle work that takes longer than a single request, such as reports, imports and batch jobs, using the MCP Tasks extension so the client can start, track and retrieve results later. The work itself keeps running on the Cloudflare Workflow you built in step 13, and Tasks becomes the standard MCP face for it.

> 🏬 **Stockroom's ask:** Stockroom wants its long jobs to appear as standard MCP tasks, so Claude can track progress and fetch the result without Stockroom's own status tools.

> 🎓 **In a class?** This step is part of **class 10 of 15**, with steps 13 and 15. Open the [class 10 workspace](../docs/classes/class-10.md) for the day's plan and prompts. In class: instructions 1 to 4; an AI-free challenge and a defence rehearsal. At home: instructions 5 and 6. Class learners submit **milestone 4** after class 10. Studying on your own, or in the hackathon? Follow the step as written and submit once at the end ([semester edition](../docs/semester-edition.md)).

> **Note:** Tasks (`io.modelcontextprotocol/tasks`) is a Beta extension on its way into the core spec. Anthropic announced on November 24, 2026 that Tasks is generally available in Claude and Claude Code for Pro, Max and Ultra plans, and still rolling out to Team and Enterprise. Check the [client support matrix](https://modelcontextprotocol.io/extensions/client-matrix) for ChatGPT and other clients, and keep the step 13 tools as the fallback.

## Learn first

This bootcamp is the hands-on companion to [The AI Agent Factory](https://agentfactory.panaversity.org/). Study these lessons from the book **before** you start building this step:

> **Note:** The book covers the Tasks extension in one section of lesson 20.14 and as an optional lab task, not in a full lesson yet. Use the [MCP Tasks docs](https://modelcontextprotocol.io/extensions/tasks/overview) to fill the gaps.

- [20.14 How does a program sign in with no person?, section "What is the Tasks extension?"](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/machines-with-no-person/#what-is-the-tasks-extension). Task handles, `tasks/get` and `input_required`.
- [14.8 Async and await](https://agentfactory.panaversity.org/building-ai-workers/structuring-programs/async-and-await/). Waiting on long work.
- [20.1 What is an MCP extension?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/what-an-mcp-extension-is/). Tasks is in beta, and how fallbacks work.

**Official docs.** Keep these open while you build:

- [MCP: Tasks](https://modelcontextprotocol.io/extensions/tasks/overview). Task handles, `tasks/get` and the task lifecycle.
- [Extensions client support matrix](https://modelcontextprotocol.io/extensions/client-matrix). Current Claude and ChatGPT support.
- [Cloudflare Workflows](https://developers.cloudflare.com/workflows/). The engine behind each task.

## Why this step matters

Real business operations don't always finish in seconds. In step 13 the model had to call your own status tool to check on a job. Tasks is the standard way to do the same thing, so hosts that support it can track the job, show its progress and fetch the result without custom tools.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/diagram-tasks-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="../assets/diagram-tasks-light.png">
  <img src="../assets/diagram-tasks-light.png" alt="Claude starts generate_sales_report and gets a task handle at once. A Cloudflare Workflow runs the job while Claude keeps working. The task moves to input_required, an elicitation form asks the user to confirm an 18-month report, the answer returns through tasks/update, the Workflow resumes, and Claude receives the finished report." width="100%">
</picture>

## Why this technology in an MCP server: The MCP Tasks extension

- **What it is.** Tasks is the MCP extension for long-running work: a call returns a task handle right away, and the client checks it with `tasks/get` until the result is ready.
- **Why an MCP server uses it.** In step 13 the model had to use your own status tools. Tasks is the standard way to do the same thing, so any host that supports it can track progress and fetch results from any server without custom tools.
- **What it solves.** Every server inventing its own start-and-check tools, and long calls that time out or block the conversation.
- **Alternatives.** Custom status tools (kept as the fallback for clients without Tasks support) or progress notifications on a long-held request, which still times out.

**In the Agent Factory Stack.** Tasks put an MCP protocol face on the step 13 Workflow, so one capability spans two layers of the stack. See [Cloudflare services, one at a time](../docs/agent-factory-stack.md#cloudflare-services-one-at-a-time) in the stack guide.

## What you will learn

- Understand the task lifecycle: create, poll or notify, complete, retrieve the result
- Turn a slow tool into a task-based tool
- Back each task with the Cloudflare Workflow instance from step 13, so a task handle maps to a Workflow run
- Keep step 13's status tools as the fallback for clients that don't support Tasks yet
- Report progress and handle cancellation
- Pause a task for the user's answer (the `input_required` status, answered with `tasks/update`), using an elicitation form, for example to confirm a very large report before it runs
- Show task status and results with an MCP Apps widget

## What you will build

The step 13 `generate_sales_report` Workflow, now exposed as an MCP task: starting it returns a task handle (the Workflow instance ID, checked against the caller's company), the client reads progress and the finished report through `tasks/get`, cancelling the task terminates the Workflow run, and a `TaskStatus` widget shows progress and then the report. `start_sales_report` and `get_report_status` stay as the fallback for clients without Tasks support.

## Key concepts

- **Task handle**: An ID the client keeps for work that outlives a request, and checks with `tasks/get`.
- **Task lifecycle**: Working, input required, completed, failed or cancelled, each mapped from the Workflow instance's status.
- **Handle to Workflow run**: Each task ID is one Workflow instance, so any copy of the stateless Worker can answer for it.
- **Ownership check**: Every `tasks/get` and cancel verifies the task belongs to the caller's company, so a guessed ID reveals nothing.
- **Progress and cancellation**: Keeping the user informed and in control.
- **Fallback tools**: Plain start and status tools for clients that don't support Tasks yet.

## Outline

1. Why synchronous tools fall short
2. The Tasks extension
3. Implementing a task on Cloudflare
4. Progress, cancellation and errors
5. A task-status widget

## Prerequisites

- [Step 13](../step-13-cloudflare-workflows/)
- The tools and accounts listed in the [main README](../README.md#prerequisites)

## Build it with Claude Code

> 🧭 **Work with the [Panaversity AI Method](../docs/panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../docs/panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

Every step is built with **Claude in a thread of your bootcamp's Claude project**, working on your local clone (see [How we work](../README.md#how-we-work-local-first-human-in-the-loop)). Follow the instructions in order and paste each prompt into the thread. Read what Claude proposes before you approve it, because understanding the code is the point. Claude never commits or pushes: you review the changes, then commit and push them in GitHub Desktop. The prompts use Anthropic's `build-mcp-server` and `build-mcp-app` skills (see [Built-in skills](../README.md#built-in-skills)).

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

**5. Show it in the UI.**

```text
Add a TaskStatus widget that shows progress and then the finished report.
```

**6. Test it.**

```text
Add tests that a task ID from another company is refused and that cancelling a task terminates its Workflow run. Then deploy and give me a test plan for starting, watching, cancelling and retrieving a report in each client.
```

## Testing targets

- claude.ai and Claude Desktop (primary)
- ChatGPT (custom MCP server)

## Talk it through with your teacher

Do this when the work is done, before you commit. Your agent is your teacher here: it asks, and you answer in your own words. If it doesn't start by itself, paste this:

```text
Be my teacher for this step. Ask me to explain a task handle to somebody who only knows normal tool calls. Then play a user from another company who has found a task ID, and ask me what you would get. Ask one question at a time and wait for my answer. When I'm wrong, say so plainly and give me a hint, not the answer. At the end, tell me what I understand well and one thing to go back to. Don't change any files.
```

## Practice questions

> 🖥️ **[Answer these questions on their own page](https://panaversity.github.io/learn-mcp/practice/step-14.html)**: a case stays on the screen beside its questions, and you see the answer and the reasons after each one.

> 📝 **Practice in the CCDV-F 1.1 style.** Fifteen questions, written like the exam's: each has four options and one right answer. The first eight are on two cases about Stockroom's customers, four on each: read the case, and look for the fact or the constraint that decides each question. The other seven stand alone. Answer them on your own, without AI and without your code open, in about two minutes each. Write your answers on one line in this step's `NOTES.md` (for example `Practice: 1 B, 2 D, 3 A, …`) before you open the answers, then mark them. They were written for this bootcamp, so they are not the exam's own questions, and they aren't graded: they add nothing to this step's submission checklist. These questions were renewed on 27 December 2026, so if you answered them before that day, answer them again before you run step 22's scorer. If you miss one, read the book section its answer names. [Step 22](../step-22-know-the-exam/) brings your scores together by exam domain. Once you have answered on your own, you can also practise with the [practice-questions skill](../docs/practice-questions.md): ask it for `practice questions for step 14` and it asks one question at a time, marks your answer from the key and explains it, offers this step's book quiz questions, and can write new questions on the step's topics. In a class, practice questions are home work.

#### Case 1: Before the boats come in

> Dakar Fish Wholesale, in Senegal, buys fish from 60 boats and sells it to restaurants. Two of its jobs run as tasks on Stockroom's server.
>
> `make_buying_plan` works out how much of each fish to buy, and at what price. It takes up to an hour. There is one plan each night. The night buyer starts it at three from Claude, which supports Tasks, and goes home. The morning buyer comes at five and goes on with it. She uses an app that doesn't support Tasks.
>
> `send_orders` then sends the orders of the plan to the boats, one after another. This takes ten minutes.
>
> **Constraints**
>
> 1. At five there must be a plan with every fish in it. The morning buyer can change any price in it within seconds.
> 2. Until six, a boat lets an order be withdrawn. When the buyers stop a plan, they make a new one and order everything again.
> 3. The buyers share all their work. The drivers have accounts in the same company, but they may not see what the fish costs.

**1.** At twenty past five, the buyer cancels `send_orders` after 22 of the 60 orders have gone out. What should the server do? *Choose one.*

- **A.** Stop the run, and show the task as failed at order 23
- **B.** Let the run finish, and then show it as completed
- **C.** Stop the run, and list the 22 orders that stand
- **D.** Stop the run, and withdraw the 22 orders sent

**2.** Someone asks about a plan that is still being made. Which check should the server make before it answers? *Choose one.*

- **A.** The caller has a valid token and knows the plan's ID
- **B.** The caller is now a member of the plan's company
- **C.** The caller is the person who started this plan
- **D.** The caller is now a buyer in the plan's company

**3.** It is twenty to four. The job finds that tonight's price for red mullet is missing. What should it do? *Choose one.*

- **A.** Take the last known price, and mark it in the plan
- **B.** Leave red mullet out, and say so in the plan
- **C.** Fail, with a reason that names the missing price
- **D.** Move to `input_required`, and ask for the price

**4.** The team keeps `get_plan_status` as a plain tool beside the task. What should it take as its input? *Choose one.*

- **A.** Nothing: it returns the plan of this night
- **B.** The task ID that the start of the plan returned
- **C.** The name of the buyer who started the plan
- **D.** The company's ID and the date of the plan

#### Case 2: Catalogues made to order

> Brno Optical, in the Czech Republic, sells glasses frames to 140 shops. Its sellers ask Claude for a catalogue made for one shop, and `build_catalogue` runs as a task. Claude supports Tasks and shows forms.
>
> The job first picks the frames that suit the shop. This takes five minutes and costs nothing. Next, it makes a picture of each frame, which is free too. Some frames get no usable picture, and they are left out. At the end, an outside service designs the pages and returns a PDF.
>
> The frames and their prices change once a week, on Friday at six in the evening.
>
> **Constraints**
>
> 1. The outside service charges for each frame that it gets, and gives no money back. One catalogue costs between 10 and 90 euros.
> 2. From 40 euros, the head of sales has to agree before any money is spent. The server must be able to prove that she did.
> 3. The head of sales travels, and often answers only after two or three days.
> 4. No catalogue may be finished with last week's prices.

**5.** A seller had a catalogue made on Tuesday. On Wednesday she asks for the same shop's catalogue again, in a new chat. What should `build_catalogue` return? *Choose one.*

- **A.** A form that asks whether to make it a second time
- **B.** The handle of the task that finished on Tuesday
- **C.** An error, because this catalogue has been made
- **D.** The handle of a new task, with a run of its own

**6.** At which point should a run stop to get a yes for the money? *Choose one.*

- **A.** After the frames are picked, before the first picture
- **B.** After the pictures are made, before the last step
- **C.** During the run, as soon as the cost gets to 40 euros
- **D.** Before the run starts, in the call that creates the task

**7.** A run is waiting for a yes. How long should it wait? *Choose one.*

- **A.** Until shortly before six on Friday, then go on without it
- **B.** For 24 hours from the question, then cancel with a reason
- **C.** Until the answer comes, for as many days as that takes
- **D.** Until shortly before six on Friday, then cancel with a reason

**8.** A catalogue will cost 70 euros. How should the server get the yes? *Choose one.*

- **A.** The task stays `working` until the head of sales calls an approval tool
- **B.** The task moves to `input_required`, and a form asks the seller to agree
- **C.** The task moves to `input_required`, and the seller types in who has agreed
- **D.** The task takes a `confirmed` input, which the model sets after it has asked her

#### Single questions

**9.** A report takes eight minutes, and the client supports Tasks. When may the server answer the call with a task handle? *Choose one.*

- **A.** When the first page is ready, so that there is something to show
- **B.** When the Workflow run exists, so that `tasks/get` can find it
- **C.** Before the run is created, so that the user waits the least
- **D.** When the report is saved, so that the result is there at once

**10.** A learner wants to try their deployed step 14 server from Claude Code. The server answers at `https://learn-mcp-step-14.example.workers.dev/mcp`. Which command, followed by this address, adds it? *Choose one.*

- **A.** `claude mcp serve stockroom`
- **B.** `claude mcp add --transport stdio stockroom`
- **C.** `claude mcp add-json stockroom`
- **D.** `claude mcp add --transport http stockroom`

**11.** A client calls `tasks/get` with a task ID that belongs to another company. The server refuses the call and logs it. What should the answer say? *Choose one.*

- **A.** The same as for a task ID that doesn't exist
- **B.** That the task is running, without its result
- **C.** That the task belongs to a different company
- **D.** That the caller's role is too low for this task

**12.** In December 2026, ChatGPT doesn't support Tasks yet. A user there asks for the year-end report. What should happen? *Choose one.*

- **A.** The server should return a task handle, which ChatGPT polls on its own
- **B.** The server should queue the report and email it to the user when it is done
- **C.** The plain `start_sales_report` and `get_report_status` tools still do the job
- **D.** The server should return a `resource_link` to a report that fills in later

**13.** `tasks/get` reads a task's status from a variable in the Worker. Two calls for the same task get two answers: `working`, and `unknown task`. What should the developer change? *Choose one.*

- **A.** Read the status from the task's own Workflow run
- **B.** Let the client ask again when it gets `unknown task`
- **C.** Give the task a longer lifetime before it is removed
- **D.** Write each new status to Workers KV, and read it there

**14.** A developer stops halfway through wiring Tasks to the Workflow. The next morning they want to go on with the same plan and history. A colleague has merged a change into the branch overnight. What should they do in Claude Code? *Choose one.*

- **A.** Start a new session, and let it read `CLAUDE.md` and the last diff
- **B.** Start a new session, and give it a short summary of the plan
- **C.** Resume the old session, and first check its plan with the files
- **D.** Resume the old session, and let it go on with the next step

**15.** Clients check the status of an eight-minute report ten times a second, and the checks now slow the server down. All clients are honest and follow what the server tells them. What should the server do? *Choose one.*

- **A.** Hold each check open until the status has changed
- **B.** Refuse a client's checks after the first hundred
- **C.** Send a suggested interval for the checks with the task
- **D.** Answer the checks from a copy that is made every hour

### Answers

<details>
<summary>Open the answers only after you have answered all fifteen</summary>

**1. D.** The buyers will order everything again from a new plan (constraint 2). Any of the 22 orders that stays would be bought twice, and until six the boats still let them go. (A) reports a fault. Nothing broke: a person cancelled the task, and the 22 orders would still stand. (B) sends 38 more orders after the buyer has said stop. (C) is right when an order is binding as soon as the boat gets it. Here those 22 boats would soon have two orders. *Domain 2, Applications and Integration (2.4 Integration Resilience). Read:* [Tasks](https://modelcontextprotocol.io/extensions/tasks/overview#how-tasks-work)

**2. D.** The buyers carry on each other's work, and the drivers must not see the prices (constraint 3). So the company and the role decide, not the person. (A) treats an ID as a permission. An ID can be copied or passed on. (B) is enough when the whole company may see the result. It would also let the drivers read the prices. (C) is the usual rule for a private job. Here it would shut out the morning buyer, who needs the plan at five. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [18.7 What may each person do?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/permission-per-tool/)

**3. A.** Nobody is there to answer until five, and the plan must then be whole. A marked price can be put right within seconds (constraint 1). (B) gives a plan that is on time but not complete. (C) is honest, but at five there would be no plan at all. (D) is the standard way to get a missing fact from a person. But the night buyer has gone home, so the task would still be waiting at five. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [Tasks](https://modelcontextprotocol.io/extensions/tasks/overview#task-lifecycle)

**4. A.** There is one plan each night, and the server knows the company from the token. The morning buyer has no ID, because someone else started the plan in another app. (B) is the normal input for a status tool, when the same person starts the job and follows it. The morning buyer has never seen this ID. (C) asks for something that isn't needed to find the only plan, and that she may not know. (D) lets the model name the company. That comes only from the verified token. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [17.2 How does the model pick the right tool?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/a-tool-is-its-description/)

**5. B.** Nothing changes before Friday evening, so a second run would give the same PDF and cost the same money again (constraint 1). (A) protects the money, but there is nothing to decide: a second run can't bring anything new. (C) stops the second payment, but it leaves her without the catalogue that she asked for. (D) is right when the data may have changed since the last run. Here it buys the same pages twice. *Domain 2, Applications and Integration (2.4 Integration Resilience). Read:* [Rules of Workflows](https://developers.cloudflare.com/workflows/build/rules-of-workflows/#instance-ids-are-unique)

**6. B.** The price depends on how many frames are left, and that is known only when the pictures are made. Up to then nothing has been spent. (A) is right when each picture costs money. Here the pictures are free, and it is not yet known how many frames will be left to pay for. (C) has already spent close to 40 euros without a yes (constraint 2), and the service gives none back. (D) is the best moment when the cost is known from the request. Here nobody could say yet what the yes is for. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [Tasks](https://modelcontextprotocol.io/extensions/tasks/overview#how-tasks-work)

**7. D.** The run picked its frames at this week's prices, so an answer after Friday evening is no use (constraint 4). Until then, a late answer is normal (constraint 3). (A) spends the money although nobody has agreed. (B) is a tidy limit when people answer the same day. Here it would cancel many runs a day or two before their answer. (C) costs almost nothing, since a waiting run does no work. But a yes on Monday would produce last week's prices. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [Events and parameters](https://developers.cloudflare.com/workflows/build/events-and-parameters/#wait-for-events)

**8. A.** The yes has to come from the head of sales, and the server has to be able to prove it (constraint 2). Her own sign-in on the approval tool does that. (B) is the standard way when the person who started the task may decide. The seller may not. (C) records what the seller claims. The server can't tell whether the head of sales agreed. (D) lets the model say yes. Nothing shows that a person did. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [18.7 What may each person do?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/permission-per-tool/)

**9. B.** The client may ask for the status right after it gets the handle, so the run has to exist by then. (A) shows something early, but the call stays open for all the work before it. Progress belongs in the status. (C) is the quickest answer. But if the run can't be created, the client holds a handle to nothing. (D) is right for work of a few seconds, which needs no task. Here the call would be open for eight minutes. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [Tasks](https://modelcontextprotocol.io/extensions/tasks/overview#for-mcp-servers)

**10. D.** The server is remote and answers over HTTP, so Claude Code needs its name, this transport and its address. (A) turns things round: `claude mcp serve` lets another app use Claude Code as a server. (B) is right for a server that runs on the learner's computer. Claude Code then expects a command to start, not a web address. (C) is handy when a server's docs give its settings as JSON. It expects that JSON after the name, and a bare address isn't JSON. *Domain 3, Claude Code (3.2 Claude Code Customization and Extension). Read:* [17.1 How does an AI app ask a connector for help?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/mcp-in-one-picture/)

**11. A.** The caller learns nothing, not even that this ID is real. The log keeps the true reason for the developers. (B) seems harmless, but it tells a stranger that the other company has a task at work. (C) is honest and helps an honest caller. It also shows a stranger that the ID is real and worth trying again. (D) is a good answer inside one company, where the user can ask an admin for the right. Here it is untrue, because no role in the caller's company would help. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [18.12 What can still leak after the token is checked?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/what-else-carries-the-company/)

**12. C.** Keep step 13's plain tools as the fallback for clients without the extension. (A) assumes the client polls a task it doesn't support, (B) moves the result out of the chat, where the model can't check or use it, and (D) gives a link with no way to know when the report is ready. *Domain 2, Applications and Integration (2.2 Application Boundary and Surface Behavior). Read:* [20.1 What is an MCP extension?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/what-an-mcp-extension-is/)

**13. A.** Two copies of the Worker answered, and only one had the variable. Every copy can read the Workflow run, and the run knows its own status. (B) may reach the right copy the next time, but it is luck, and the variable is lost when that copy stops. (C) helps when a finished task disappears too soon. This one is still working. (D) can be read by every copy, but it is a second record of the status, and it can be up to a minute old. *Domain 4, Eval, Testing, and Debugging (4.2 Failure-Mode Diagnosis). Read:* [17.4 What if a different copy answers the next call?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/stateless-servers/)

**14. C.** The old session still has the plan and the reasons for it, and the check finds what the colleague changed. (A) shows the present code, but not why yesterday's choices were made. It is right when the old plan is no longer wanted. (B) is a good way out of a long session that has lost its way. Here the history is still useful, and a short summary leaves most of it out. (D) is fine when nothing has changed since yesterday. Here the next step may build on code that is no longer there. *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [12.5 Context, sessions and choosing the effort](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/context-sessions-effort/)

**15. C.** A task can carry a suggested interval, and these clients follow it. A check every few seconds is often enough for a report of eight minutes. (A) means fewer calls, but each one stays open for minutes. That is what tasks are there to avoid. (B) is right against a client that ignores the interval. Here an honest client would never get its report. (D) is light for the server, but the report would be finished long before the client hears of it. *Domain 2, Applications and Integration (2.4 Integration Resilience). Read:* [Tasks](https://modelcontextprotocol.io/extensions/tasks/overview#for-mcp-servers)

</details>

## Submission checklist

Submit through your **fork**, following [SUBMITTING.md](../SUBMITTING.md). ⛔ Do not open a pull request to the bootcamp repo.

- [ ] Your fork is synced with the bootcamp repo
- [ ] All code for this step is in `step-14-tasks/` and pushed to your fork
- [ ] No secrets are committed (`.dev.vars.example` only)
- [ ] The server is deployed to your own Cloudflare account and the `/mcp` URL works
- [ ] Tenant isolation: a task ID from another company is refused by `tasks/get` and by cancel
- [ ] Authority at run time: a test removes the user while the task waits in `input_required`, and the task is cancelled instead of continuing
- [ ] It works in claude.ai or Claude Desktop. If Claude doesn't support this extension yet, the rest of the server still works there and your NOTES.md records the support status from the [client support matrix](https://modelcontextprotocol.io/extensions/client-matrix)
- [ ] It works in ChatGPT (custom MCP server), with the same exception and NOTES.md entry if ChatGPT doesn't support this extension yet
- [ ] Screenshots are committed in this step's folder as `claude.png` and `chatgpt.png` (add more files if you need them, and crop out anything private), showing a report task running and finishing (or a note on client support if it isn't available yet) in **Claude** and **ChatGPT**
- [ ] NOTES.md starts with this step's live `/mcp` URL
- [ ] **[Reflection](../docs/take-charge-of-your-own-learning.md#after-each-step-reflect):** `NOTES.md` ends with three lines in your own words: what you learned, what was hard and how you got past it, and what you will learn next on your own
- [ ] Tagged `step-14-done` and pushed (in GitHub Desktop: **History**, right-click the commit, **Create Tag…**, then **Push origin**)
- [ ] Submitted once through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6), or your response there updated: fork URL, the last step you completed and its live server URL (see [SUBMITTING.md](../SUBMITTING.md#8-submit-your-work))

## References

- [MCP: Tasks](https://modelcontextprotocol.io/extensions/tasks/overview)

---

← [Step 13: Durable Jobs with Cloudflare Workflows](../step-13-cloudflare-workflows/) · [Roadmap](../README.md#roadmap) · [Step 15: Events](../step-15-events/) →
