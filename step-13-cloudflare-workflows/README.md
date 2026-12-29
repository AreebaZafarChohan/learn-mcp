# Step 13: Durable Jobs with Cloudflare Workflows

> 🧑‍🏫 **Don't read this page like a book.** Open the bootcamp's folder in Claude Code or OpenCode and say `hi`. Your agent starts your next unfinished step by itself (or type `Teach me step 13` for this one) and takes you through it, one piece at a time ([how it works](../README.md#how-to-use-this-bootcamp-the-ai-teaches-you)).

Some jobs take minutes, run in several stages, wait for a person, or must survive a crash. Your MCP server handles them with Cloudflare Workflows: the Workflow is defined and bound inside the same Worker that serves `/mcp`, and runs each job as a series of durable steps: each finished step is saved, a failed step is retried, and the job picks up where it left off. An MCP tool starts the job and returns a run ID straight away, and a second tool lets the model check on it. This uses plain tools, so it works in Claude and ChatGPT today, and step 14 puts the standard MCP Tasks extension on top of it.

> 🏬 **Stockroom's ask:** Year-end sales reports take minutes to build and wait for a manager's approval before they are published. Stockroom wants these jobs to survive crashes and let the model check on them.

> 🎓 **In a class?** This step is part of **class 10 of 15**, with steps 14 and 15. Open the [class 10 workspace](../docs/classes/class-10.md) for the day's plan and prompts. In class: instructions 1 to 5. At home: instruction 6. Class learners submit **milestone 4** after class 10. Studying on your own, or in the hackathon? Follow the step as written and submit once at the end ([semester edition](../docs/semester-edition.md)).

## Learn first

This bootcamp is the hands-on companion to [The AI Agent Factory](https://agentfactory.panaversity.org/). Study these lessons from the book **before** you start building this step:

> **Note:** Chapters 12 to 20 of the book, which this bootcamp follows, don't cover durable execution or Cloudflare Workflows. The lessons below give the ideas this step relies on, and the [Cloudflare Workflows docs](https://developers.cloudflare.com/workflows/) teach the feature itself.

- [17.4 What if a different copy answers the next call?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/stateless-servers/). Why a job's progress can't live in the Worker's memory.
- [14.8 Async and await](https://agentfactory.panaversity.org/building-ai-workers/structuring-programs/async-and-await/). Waiting on long work in TypeScript.
- [20.14 How does a program sign in with no person?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/machines-with-no-person/). Long work that a client checks on later, which this step builds by hand and step 14 makes standard.
- *Optional:* [17.3 What should a tool say when it fails?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/errors-that-say-what-to-do-next/). Reporting a failed run so the model knows what to do.

**Optional reading.** Not required, and it adds nothing to the submission checklist:

- [Workflows and events of a travel agency](https://github.com/milenvk/agentic-eda/blob/main/design/02_workflows_and_events.adoc) (Milen Kovachev's design for his O'Reilly early release *Event-Driven Agentic Architecture*; the chapters that build these two workflows are not written yet, and the code is Python on Kafka). Read W4, a manager's approval that escalates after 48 hours, and W5, a compensation saga that repairs a confirmed trip when the hotel sells out. Then ask yourself which steps of your own job would need an undo, and who would decide it.

**Official docs.** Keep these open while you build:

- [Cloudflare Workflows](https://developers.cloudflare.com/workflows/). Steps, retries, sleeping and waiting for events.
- [Workflows limits](https://developers.cloudflare.com/workflows/reference/limits/). Step counts, durations and running instances.
- [Workflows pricing](https://developers.cloudflare.com/workflows/reference/pricing/). What durable jobs cost, including the free plan.

## Why this step matters

Real client work includes jobs that don't fit in one request: a year-end report, a month-end close, an approval that waits for a manager. A Worker request that runs too long gets cut off, and anything kept in memory is lost. Workflows gives these jobs a durable home inside the MCP server's own Worker, with retries and waiting built in and nothing extra to host. From this step on, every long or multi-stage job the server runs is a Workflow. This bootcamp standardizes on Workflows for durable execution, and step 14 builds on it.

## Why this technology in an MCP server: Cloudflare Workflows

- **What it is.** Workflows is Cloudflare's durable execution engine. A job is written as named steps whose results are saved, so it survives crashes and redeploys, retries failed steps, and can sleep or wait for an outside event.
- **Why an MCP server uses it.** Some client jobs are multi-stage and slow, or wait for a person: a year-end report, an approval. A tool starts a Workflow and returns a run ID, and the model checks its status with another tool, so long jobs fit the request-and-reply shape of MCP.
- **What it solves.** Jobs that restart from scratch after a failure, approvals with nowhere to wait, and progress nobody can see.
- **Alternatives.** Chaining queue messages or building a state machine on Durable Object alarms by hand, or other engines such as Temporal and Inngest. This bootcamp standardizes on Workflows because they run inside the same Worker.

**In the Agent Factory Stack.** Workflows are one of the Cloudflare services the stack adds only when a step needs them, and the guide is honest about the lock-in they bring. See [The honest trade-off: lock-in](../docs/agent-factory-stack.md#the-honest-trade-off-lock-in) in the stack guide.

## What you will learn

- Explain durable execution: named steps whose results are saved, so a job survives crashes, retries and redeploys
- Write a Workflow class with `step.do` and bind it to your MCP server's Worker, so the server's tools can start and track it
- Start a Workflow instance from an MCP tool and return its run ID right away
- Let the model check progress and fetch the result with a status tool
- Pause a job with `step.sleep`, and wait for a person's approval with `step.waitForEvent`
- Make each step safe to retry (idempotent), and scope every run to the signed-in user
- Know the limits and pricing that matter (Workflows is included in the Workers free plan)

## What you will build

A `generate_sales_report` Workflow that reads a year of Neon sales data in pages, computes the summaries and saves the finished report to Neon. Three tools drive it: `start_sales_report` (returns a run ID), `get_report_status` (shows the current step and, when done, the report) and `approve_report` (sends the approval event that a final "publish" step waits for).

## Key concepts

- **Durable execution**: Running a job as saved steps, so a crash or redeploy resumes the job instead of restarting it.
- **Workflow instance**: One run of a Workflow, with its own ID and status that any copy of your Worker can look up.
- **Steps (`step.do`)**: A named unit of work whose result is saved. A step that already finished is not run again.
- **Retries and idempotency**: Failed steps are retried, so each step must give the same result if it runs twice.
- **Sleeping and waiting (`step.sleep`, `step.waitForEvent`)**: A paused instance uses no CPU while it waits for a time or an outside event.
- **Workflow, Queue or Durable Object**: A Workflow is one job with ordered steps, waits and a status to check. A Queue (step 12) is many independent pieces of work. A Durable Object (step 11) is small per-user state that must always be consistent.

## Outline

1. Why long jobs don't fit in a tool call
2. Durable execution and the Workflows model
3. Writing the report Workflow
4. Starting it from a tool and checking its status
5. Waiting for approval with `step.waitForEvent`
6. Retries, idempotency and per-user scoping
7. Limits, pricing and watching runs with cf
8. Testing in Claude and ChatGPT

## Prerequisites

- [Step 12](../step-12-queues/)
- The tools and accounts listed in the [main README](../README.md#prerequisites)

## Build it with Claude Code

> 🧭 **Work with the [Panaversity AI Method](../docs/panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../docs/panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

Every step is built with **Claude in a thread of your bootcamp's Claude project**, working on your local clone (see [How we work](../README.md#how-we-work-local-first-human-in-the-loop)). Follow the instructions in order and paste each prompt into the thread. Read what Claude proposes before you approve it, because understanding the code is the point. Claude never commits or pushes: you review the changes, then commit and push them in GitHub Desktop. The prompts use Anthropic's `build-mcp-server` and `build-mcp-app` skills (see [Built-in skills](../README.md#built-in-skills)).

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

**6. Deploy and test.**

```text
Deploy, then give me prompts to try in Claude and ChatGPT that start a report, check on it until it finishes, and approve it. Show me how to watch the runs with cf (npx cf workflows instances list, then get for one run), and how to test that a failed step is retried.
```

## Testing targets

- claude.ai and Claude Desktop (primary)
- ChatGPT (custom MCP server)

## Talk it through with your teacher

Do this when the work is done, before you commit. Your agent is your teacher here: it asks, and you answer in your own words. If it doesn't start by itself, paste this:

```text
Be my teacher for this step. Ask me what happens to my job if the Worker crashes after step two of four. Then ask me why this job needs a Workflow and not a queue, and what changes if the person who started it loses their role before it ends. Ask one question at a time and wait for my answer. When I'm wrong, say so plainly and give me a hint, not the answer. At the end, tell me what I understand well and one thing to go back to. Don't change any files.
```

## Practice questions

> 🖥️ **[Answer these questions on their own page](https://panaversity.github.io/learn-mcp/practice/step-13.html)**: a case stays on the screen beside its questions, and you see the answer and the reasons after each one.

> 📝 **Practice in the CCDV-F 1.1 style.** Fifteen questions, written like the exam's: each has four options and one right answer. The first eight are on two cases about Stockroom's customers, four on each: read the case, and look for the fact or the constraint that decides each question. The other seven stand alone. Answer them on your own, without AI and without your code open, in about two minutes each. Write your answers on one line in this step's `NOTES.md` (for example `Practice: 1 B, 2 D, 3 A, …`) before you open the answers, then mark them. They were written for this bootcamp, so they are not the exam's own questions, and they aren't graded: they add nothing to this step's submission checklist. These questions were renewed on 27 December 2026, so if you answered them before that day, answer them again before you run step 22's scorer. If you miss one, read the book section its answer names. [Step 22](../step-22-know-the-exam/) brings your scores together by exam domain. Once you have answered on your own, you can also practise with the [practice-questions skill](../docs/practice-questions.md): ask it for `practice questions for step 13` and it asks one question at a time, marks your answer from the key and explains it, offers this step's book quiz questions, and can write new questions on the step's topics. In a class, practice questions are home work.

#### Case 1: Timber for the ferry

> Riga Timber, in Latvia, sells sawn wood to builders in Sweden. For each export order, Stockroom's server starts one Workflow run. It reads the order, books a place on a ferry, gives the sales manager time to look at the order, and prints the customs papers.
>
> The ferry company has a booking service. It often takes some minutes to answer. It makes a new booking for every call, and it ignores any number that Stockroom sends along. No program can list the bookings, but the office can see them on the ferry company's website. Places are often gone within an hour. A booking can be cancelled free of charge for two days.
>
> **Constraints**
>
> 1. The customer has signed the order, and the rep has checked it. The manager has until noon the next day to stop it. If she hasn't, it goes out.
> 2. The customs papers must show the address that was given with the ferry booking. For a different address, the office makes a new order.

**1.** Where in the run should the ferry booking come? *Choose one.*

- **A.** Before the wait for the manager, with a cancel step
- **B.** Before the run begins, in the tool that starts the Workflow
- **C.** After the wait for the manager, just before the customs papers
- **D.** In a second run, which begins when the manager has decided

**2.** The run waits for the manager with `step.waitForEvent`. At noon the next day the wait ends, and no event has come. What should the run do? *Choose one.*

- **A.** Ask a second manager to decide
- **B.** Go on, and print the customs papers
- **C.** Remind her, and wait until the next noon
- **D.** End the order, with a reason

**3.** The booking step times out, and the server doesn't know whether the call worked. What should the run do next? *Choose one.*

- **A.** Pause until the office has checked the bookings
- **B.** End here, and let the rep start a new run
- **C.** Call again, with the run ID as the reference
- **D.** Call again, with a longer wait after each try

**4.** The first step saved the order, with the customer's address. During the wait, the customer's address is changed in Neon. Which address should the step for the customs papers use? *Choose one.*

- **A.** The one in Neon, after the office agrees
- **B.** The one that the first step saved
- **C.** The one that is in Neon at that time
- **D.** The one in Neon, with a second booking

#### Case 2: Statements for 900 shops

> Colombo Tea Packers, in Sri Lanka, sends each of its 900 shops a statement every month, by email. The accountant closes the month in Stockroom, by hand, when all the bills are in. That can be any day from the 1st to the 9th. She calls a tool for it, and each closing gets its own number. When she finds a mistake later, she opens the month again, corrects it, and closes it once more.
>
> Stockroom's server sends the statements with a Workflow. It uses an email service that takes up to 100 letters in one call. The service accepts or refuses the 100 as a whole.
>
> **Constraints**
>
> 1. The email service allows Stockroom 50 calls a day.
> 2. The shops compare their statements. Either all of them get one on the same day, or none does.
> 3. The statements go out on the day the month is closed, unless all of them have to wait. After a correction, every shop gets a new one, marked "corrected".

**5.** How should the sending be divided into steps? *Choose one.*

- **A.** One step for each of the 900 shops
- **B.** One step for all 900 shops together
- **C.** One step for each 100 shops
- **D.** One run for each shop, with one step

**6.** Before the first send, a step checks the shops' email addresses. Two of the 900 are not valid. What should the run do? *Choose one.*

- **A.** Send 898 today, and report the two shops in the status
- **B.** Send nothing, and wait for the two corrections
- **C.** Send 898 today, and the last two tomorrow
- **D.** Send all 900, and see which ones come back

**7.** What should start the Workflow each month? *Choose one.*

- **A.** A schedule, at two in the morning on the 1st
- **B.** A schedule on the 1st, and a sleep until the 9th
- **C.** A schedule, at two in the morning on the 10th
- **D.** The tool that the accountant uses for closing

**8.** On June 12 the accountant corrects May, and closes it again. A finished run for May already exists. What should the server do? *Choose one.*

- **A.** Return the run that exists, since May has been sent
- **B.** Start a new run, for the shops whose numbers changed
- **C.** Start a new run, named after the new closing
- **D.** Start a new run, with a random ID

#### Single questions

**9.** A Workflow's `run` method first sends the manager a "started" email, and then calls its first step. For one run, the manager gets the email three times. What should the developer change? *Choose one.*

- **A.** Set a variable after the send, and check it before the next one
- **B.** Put the send in a named step, before the other steps
- **C.** Let the first step make fewer retries when it fails
- **D.** Put the run's ID in the subject, so that copies are easy to see

**10.** `get_report_status` takes a run ID and returns the report. A user passes a run ID that belongs to another company, and gets that company's report. What should the developer add? *Choose one.*

- **A.** A longer, random run ID, which nobody can guess
- **B.** A check that the run and the caller have the same company
- **C.** A limit on how often one user can call the status tool
- **D.** A log line with the user and run ID for each status call

**11.** Four developers on one repo type the same eight-line prompt whenever they copy a step. Only the step number changes. How should they share it in Claude Code? *Choose one.*

- **A.** As a skill in the repo's `.claude/` folder, with the number as input
- **B.** As a section in the repo's `CLAUDE.md`, with a place for the number
- **C.** As a `SessionStart` hook in the repo, which asks for the number
- **D.** As a skill in each developer's home folder, with the number as input

**12.** Claude is about to add a Workflow with five steps, across several files. The learner wants to agree on the approach before any file changes. What should they do in the Code tab? *Choose one.*

- **A.** Choose Accept edits, and read each change in the diff view
- **B.** Choose Manual, and look at each edit when Claude asks for it
- **C.** Choose Plan mode, and let Claude edit once the plan is right
- **D.** Turn on Worktree, and read the finished changes on the branch

**13.** A status tool returns the Workflow's whole saved state, with every page of raw orders in it. People only ask "Is my report ready?" and "What does it say?", and the answers have become slow. What should the tool return? *Choose one.*

- **A.** The saved state in parts of 100 rows, with a cursor for more
- **B.** The last 50 lines of the run's log, with the time of each
- **C.** The whole saved state, with short names for all the fields
- **D.** The status and current step, and the report once it is done

**14.** A run may wait two weeks for an approval before it reads new data and publishes a report. What should `start_sales_report` pass to the Workflow, so that it can act for the right person at the end? *Choose one.*

- **A.** The company, user and request IDs from the verified token
- **B.** The user's access token, for the calls that come later
- **C.** The user's name and role, as they are at the start
- **D.** The database address and password for this company

**15.** A Workflow loads 12 pages of orders in a loop and names each step `load-` plus the time of day. When the engine restarts in the middle of a run, the run loads finished pages again. What should the names be? *Choose one.*

- **A.** `load-` and a random ID that is made for each page
- **B.** `load-` and the page's number, from 1 to 12
- **C.** `load-` and the version of the Worker that runs it
- **D.** `load-` and the number of tries for this page

### Answers

<details>
<summary>Open the answers only after you have answered all fifteen</summary>

**1. A.** A place is gone within an hour, and the manager has until noon the next day. A booking made early can still be cancelled free if she stops the order. (B) makes the tool call wait for minutes, and a call that is cut off leaves a booking that no run knows about. (C) is the usual order, because a step that is hard to undo should come after a person's decision. Here there would be no place left. (D) also comes after her decision, when the places are gone. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [Sleeping and retrying](https://developers.cloudflare.com/workflows/build/sleeping-and-retrying/#register-rollback-handlers)

**2. B.** The order is signed and checked already, so no answer means that it goes out (constraint 1). The event is there to stop an order, not to allow it. (A) adds a decision that the company doesn't ask for. (C) gives her time that the rule doesn't give, and the ferry may leave. (D) is right for a step that needs a yes, such as a payment or a deletion. Here a yes was never needed. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [Events and parameters](https://developers.cloudflare.com/workflows/build/events-and-parameters/#wait-for-events)

**3. A.** The first call may have made a booking, and only a person can see it. The run pauses until the office tells it what the website shows. A Workflow repeats a failed step by itself, so this step must be told not to. (B) moves the problem to the new run, which books a place again. (C) is the best cure when a service knows a number that it has seen before. This one ignores it. (D) is what a step does by itself, and it is fine when a second call does no harm. Here each call can book another place. *Domain 2, Applications and Integration (2.4 Integration Resilience). Read:* [Rules of Workflows](https://developers.cloudflare.com/workflows/build/rules-of-workflows/#ensure-apibinding-calls-are-idempotent)

**4. B.** The booking was made with the saved address, and the papers must match the booking (constraint 2). A saved step result stays the same for the whole run. (A) adds a person's check, but the papers still wouldn't match the booking. (C) is the better habit when a step acts on something that must be up to date, such as a person's role. Here the papers and the booking would differ. (D) pays for two places. A different address needs a new order (constraint 2). *Domain 2, Applications and Integration (2.4 Integration Resilience). Read:* [19.5 Where does each fact belong?, "When is a copy not a copy?"](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/third-normal-form-in-detail/#when-is-a-copy-not-a-copy)

**5. C.** Nine steps make nine calls, which fits the day's limit (constraint 1). If one call fails, only that step runs again. (A) is the finest division, so a retry repeats the least work. But it needs 900 calls, and 50 are allowed. (B) makes all nine calls again when the last one fails, so many shops get the same letter twice. (D) gives each shop its own status, and also needs 900 calls. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [Rules of Workflows](https://developers.cloudflare.com/workflows/build/rules-of-workflows/#make-your-steps-granular)

**6. B.** All the shops get their statement on the same day, or none does (constraint 2). Nothing has gone out yet, so the run can still wait. (A) is good practice when the letters have nothing to do with each other, because two bad rows shouldn't hold up 898 good ones. (C) puts two shops a day behind the others, which the company wants to avoid. (D) loses more than two letters, because the service refuses the whole call that has a bad address in it. *Domain 2, Applications and Integration (2.4 Integration Resilience). Read:* [19.9 What if the last call's company is still set?, "What is a transaction?"](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/one-company-per-transaction/#what-is-a-transaction)

**7. D.** The numbers are ready only when she has closed the month, and the statements go out that same day (constraint 3). No date in the calendar tells the server when that is. (A) is the usual start for a monthly job that runs without a person. On the 1st, some bills may still be missing. (B) waits a fixed time, and it knows no more about the closing than a schedule does. (C) is late enough for the bills, but the statements should have gone out on the day of the closing. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [Trigger Workflows](https://developers.cloudflare.com/workflows/build/trigger-workflows/)

**8. C.** Every shop gets a new statement after a correction (constraint 3). The new closing makes this a different job, and a repeated call for the same closing still finds the same run. (A) protects the shops from a second copy when a call is repeated. But this is a new closing, not a repeated call. (B) sends fewer letters, but the rule asks for a new statement for every shop. (D) sends the corrected statements, but if the call is repeated, nothing stops a third set. *Domain 2, Applications and Integration (2.4 Integration Resilience). Read:* [Rules of Workflows](https://developers.cloudflare.com/workflows/build/rules-of-workflows/#instance-ids-are-unique)

**9. B.** The engine can restart during a run, and code outside the steps then runs again. A finished step is saved, so it isn't repeated. (A) works within one pass through the code, but the variable is empty after a restart. (C) helps when the step itself sends the email, and here the send is outside every step. (D) helps the manager to see that the emails belong together, but three still arrive. *Domain 1, Agents and Workflows (1.3 Agent Pattern Diagnosis). Read:* [Rules of Workflows](https://developers.cloudflare.com/workflows/build/rules-of-workflows/#avoid-doing-side-effects-outside-of-a-stepdo)

**10. B.** The ID says which run is meant, and the check decides whether this caller may see it. (A) makes a lucky guess very unlikely, and it is a good habit. But an ID can also be copied from a chat or a log, and then it opens the report. (C) slows down a script that tries many IDs, and one right ID is enough. (D) helps to find out later who read what. By then, the report has already gone to the other company. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [18.12 What can still leak after the token is checked?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/what-else-carries-the-company/)

**11. A.** Each developer types one short command with the number, and a change to the skill reaches all four through Git. (B) is right for rules that count in every session. These eight lines would be loaded each time, also when nobody copies a step. (C) is right for something that must happen at the start of every session, such as loading the state of the branch. Copying a step is rare. (D) is right for a personal habit. Here four copies would soon differ. *Domain 3, Claude Code (3.2 Claude Code Customization and Extension). Read:* [16.4 Who starts a skill: you or the agent](https://agentfactory.panaversity.org/building-ai-workers/skills-and-plugins/commands-and-who-may-start-them/)

**12. C.** In Plan mode, Claude reads the code and proposes the whole approach, and it edits no source file until the learner agrees. (A) is quick for small changes that are easy to undo. Here the learner would see the approach only after the files have changed. (B) shows each edit before it is made, which suits sensitive files. But the learner sees one edit at a time, not the approach, and the first file changes before the last one is known. (D) keeps the changes apart from other work, and here all of them would be written before the learner has agreed. *These app details were checked against Anthropic's docs in December 2026, and the app's names may change.* *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [12.3 Permissions, and plan before you act](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/permissions-and-plan/)

**13. D.** This answers both questions, and nothing else goes through the model. (A) is right when people want to look through the orders themselves. Here the model would read page after page to find a status. (B) helps a developer who looks for a fault. A user's question needs one line of it, and the report isn't in there. (C) makes the answer a little shorter, but all the raw orders are still in it. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [17.2 How does the model pick the right tool?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/a-tool-is-its-description/)

**14. A.** The IDs stay true for two weeks. Just before it publishes, the step uses them to read the person's role again. (B) puts a secret in the run's saved data, and the token will have run out long before the end. (C) saves a lookup, but the person may have lost this role in the meantime. (D) puts a password in the saved data. The tenant router finds the right database from the company's ID. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [18.12 What can still leak after the token is checked?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/what-else-carries-the-company/)

**15. B.** The Workflow finds a saved result by the step's name, so a page must get the same name each time. (A) is right for the key of a new record. Here the code runs again and makes new IDs, so no saved result is found. (C) stays the same until the next deploy, and it is the same for all 12 pages. (D) is useful in a log, but the number changes with each try, so the name changes too. *Domain 4, Eval, Testing, and Debugging (4.2 Failure-Mode Diagnosis). Read:* [Rules of Workflows](https://developers.cloudflare.com/workflows/build/rules-of-workflows/#name-steps-deterministically)

</details>

## Submission checklist

Submit through your **fork**, following [SUBMITTING.md](../SUBMITTING.md). ⛔ Do not open a pull request to the bootcamp repo.

- [ ] Your fork is synced with the bootcamp repo
- [ ] All code for this step is in `step-13-cloudflare-workflows/` and pushed to your fork
- [ ] No secrets are committed (`.dev.vars.example` only)
- [ ] The server is deployed to your own Cloudflare account and the `/mcp` URL works
- [ ] Tenant isolation: every Workflow run carries the tenant envelope, and status and approval tools refuse another company's runs
- [ ] Authority at run time: a test demotes the approver between approval and publish, and the report is not published
- [ ] It works in claude.ai or Claude Desktop
- [ ] It works in ChatGPT (custom MCP server)
- [ ] Screenshots are committed in this step's folder as `claude.png` and `chatgpt.png` (add more files if you need them, and crop out anything private), showing a report being started, checked until it finishes, and approved in **Claude** and **ChatGPT**
- [ ] NOTES.md starts with this step's live `/mcp` URL
- [ ] **[Reflection](../docs/take-charge-of-your-own-learning.md#after-each-step-reflect):** `NOTES.md` ends with three lines in your own words: what you learned, what was hard and how you got past it, and what you will learn next on your own
- [ ] Tagged `step-13-done` and pushed (in GitHub Desktop: **History**, right-click the commit, **Create Tag…**, then **Push origin**)
- [ ] Submitted once through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6), or your response there updated: fork URL, the last step you completed and its live server URL (see [SUBMITTING.md](../SUBMITTING.md#8-submit-your-work))

## References

- [Cloudflare Workflows](https://developers.cloudflare.com/workflows/)
- [Rules of Workflows](https://developers.cloudflare.com/workflows/build/rules-of-workflows/)
- [Workflows limits](https://developers.cloudflare.com/workflows/reference/limits/)
- [Workflows pricing](https://developers.cloudflare.com/workflows/reference/pricing/)

---

← [Step 12: Background Work with Queues](../step-12-queues/) · [Roadmap](../README.md#roadmap) · [Step 14: Long-Running Work with Tasks](../step-14-tasks/) →
