# Build and Sell MCP Apps: Student Guide

This guide is for students who take the bootcamp [Build and Sell MCP Apps: The CCDV-F Bootcamp Part I](../README.md) in a class with an instructor. It is the page for **the start of the semester**: it sets you up and explains how the bootcamp and the classes work. Every week after that, you work from the weekly page, [Your class, week by week](classes/README.md), and the class's own workspace. Two pages, two jobs: this guide once at the start, the weekly page every week. You learn by building: in every class you add something real to one remote MCP server for Stockroom, the bootcamp's client, deploy it, and prove it works in Claude and ChatGPT.

## Competence first; the certificate follows

> [!IMPORTANT]
> **This class's greatest achievement: preparation for the CCDV-F certification is a consequence of developing professional competence, rather than a substitute for it.**

Many developer courses teach you to get code out of an AI. This bootcamp teaches you to **direct, check and govern** the code an AI writes for you: plan before it builds, test what it built against what the server really returns, keep every company's data apart, and commit only what you have read. That is the skill clients pay a Forward Deployed Engineer for, and it is exactly what the exam's scenarios test.

The exam practice is still extensive. Every step ends with **scenario-based multiple-choice questions** in the CCDV-F 1.1 style (fifteen in each of steps 1 to 21, ten in each of steps 22 to 24), 345 in all, each with an explanation of why every wrong choice is wrong. Class 15 adds the book's Connector sample exam and the bootcamp's two full 70-question mocks. You prepare for the exam by building the server, and the questions show you whether you can explain what you built.

**Which exam?** This bootcamp prepares you for **PCDV-F Exam 3, the Connector Exam** (Panaversity), which covers chapters 12 to 20 of the book. Anthropic's **CCDV-F** also tests what [Part II](https://github.com/panaversity/learn-self-improving-workers) teaches, so book it after Part II. Class 15 explains both.

## Where you are heading: four levels

The 15 classes take you through the README's four completion levels, so you can show something useful long before the end. They are this bootcamp's own markers of progress, not extra certifications.

| Level | Reached after | What you can show |
| --- | --- | --- |
| 1. Foundation | Class 3 (steps 1 to 4) | A signed-in remote MCP server with companies and roles, working in Claude and ChatGPT |
| 2. Professional | Class 8 (steps 1 to 10) | A multi-tenant server with forced row-level security, cited search, MCP Apps widgets and skills |
| 3. Advanced | Class 14 (steps 1 to 21) | A tested, deployed, chargeable MCP app and a complete capstone for a client |
| 4. Exam ready | Class 15 (steps 1 to 24) | All of Advanced, plus a measured score in every exam domain and the readiness gate met. With an honest plan to meet the gate but not yet met, the steps pass and you have **finished exam prep**: you are exam ready on the day the gate is met |

**Track your own progress.** Copy this list into your Step 00 `NOTES.md` and tick each class when its steps are tagged and pushed. A ticked class is your own record: a level is reached only when its steps have passed.

```text
- [ ] Class 1: Get set up and ship your first MCP server
- [ ] Class 2: Tools the model calls correctly
- [ ] Class 3: Sign-in, companies and roles (defence)
      Level 1 reached: Foundation
- [ ] Class 4: A real business database
- [ ] Class 5: Production data and row-level security
- [ ] Class 6: Many companies, one server
- [ ] Class 7: Search by meaning that cites or abstains (defence)
- [ ] Class 8: Screens in the chat and skills from the server (defence)
      Level 2 reached: Professional
- [ ] Class 9: Per-user state and background imports
- [ ] Class 10: Durable jobs, Tasks and Events (defence)
- [ ] Class 11: Harden the server
- [ ] Class 12: Test, evaluate, observe and release (defence)
- [ ] Class 13: An intent-driven dashboard you can charge for
- [ ] Class 14: Capstone: a complete MCP app for a client (defence)
      Level 3 reached: Advanced
- [ ] Class 15: Get exam-ready
      Exam prep finished (steps 22 to 24 passed)
      Level 4 reached: Exam ready (readiness gate met)
```

> [!IMPORTANT]
> **🧑‍🏫 The AI teaches this bootcamp. You don't read it like a book.** Open the bootcamp's folder in Claude Code or OpenCode and say `hi`: your agent starts teaching by itself, from Step 00. It reads the step pages, gives you directions, asks you questions and checks your work ([how to use this bootcamp](../README.md#how-to-use-this-bootcamp-the-ai-teaches-you)). In class your instructor teaches beside it. At home, your agent is your teacher.

## Start here: at the start of the semester

Read this section once, before class 1. After that, your weekly page is [Your class, week by week](classes/README.md).

1. **Before class 1:** work through the checklist in [What you need](#what-you-need): a laptop you can install developer tools on, the accounts, and a decision about Claude Pro. Without Pro, read [The free route, step by step](#the-free-route-step-by-step). Then try [Step 00's seven checks](../step-00-readiness-check) on your own: each has a short test, and the ones you pass need no reading.
2. **Add the two bootcamp skills to your Claude account** in class 1 ([Step 00, instruction 2](../step-00-readiness-check/README.md#build-it-with-claude-code)): **work-checker** checks a step before you commit it, and **practice-questions** asks you practice questions one at a time, after you answer on your own ([Your two bootcamp skills](../README.md#your-two-bootcamp-skills)).
3. **Read [How every class works](#how-every-class-works)**, the one section that explains the rhythm of every class, and [Grading and submission](#grading-and-submission): in a class you submit after each milestone.
4. **Every week, open [Your class, week by week](classes/README.md)** and the class's workspace. Before class, do the workspace's reading (if you are short of time, the lesson marked **If you read only one** first). In class, work down the workspace. After class, do its **Home work** section.
5. **When you are stuck,** follow the steps in [If you get stuck or fall behind](#if-you-get-stuck-or-fall-behind): ask Claude in your thread, then your study buddy, then the instructor.

**Every class, in one line:** read at home, then in class work down the class's workspace: plan the step with Claude, build it, check it in the MCP Inspector and in Claude, let a classmate try to break it, check it with the work-checker skill, and commit and push before you leave. At home, finish the step, test it in ChatGPT, answer the practice questions on your own first (then with the practice-questions skill), and write your reflection in `NOTES.md`.

**Contents**

- [Part 1: The bootcamp and how classes work](#part-1-the-bootcamp-and-how-classes-work)
- [How every class works](#how-every-class-works)
- [Part 2: The 15 classes](#part-2-the-15-classes)
  - [Class 1: Get set up and ship your first MCP server](#class-1-get-set-up-and-ship-your-first-mcp-server)
  - [Class 2: Tools the model calls correctly](#class-2-tools-the-model-calls-correctly)
  - [Class 3: Sign-in, companies and roles](#class-3-sign-in-companies-and-roles)
  - [Class 4: A real business database](#class-4-a-real-business-database)
  - [Class 5: Production data and row-level security](#class-5-production-data-and-row-level-security)
  - [Class 6: Many companies, one server](#class-6-many-companies-one-server)
  - [Class 7: Search by meaning that cites or abstains](#class-7-search-by-meaning-that-cites-or-abstains)
  - [Class 8: Screens in the chat and skills from the server](#class-8-screens-in-the-chat-and-skills-from-the-server)
  - [Class 9: Per-user state and background imports](#class-9-per-user-state-and-background-imports)
  - [Class 10: Durable jobs, Tasks and Events](#class-10-durable-jobs-tasks-and-events)
  - [Class 11: Harden the server](#class-11-harden-the-server)
  - [Class 12: Test, evaluate, observe and release](#class-12-test-evaluate-observe-and-release)
  - [Class 13: An intent-driven dashboard you can charge for](#class-13-an-intent-driven-dashboard-you-can-charge-for)
  - [Class 14: Capstone: a complete MCP app for a client](#class-14-capstone-a-complete-mcp-app-for-a-client)
  - [Class 15: Get exam-ready](#class-15-get-exam-ready)
- [Part 3: Grading, help and rules](#part-3-grading-help-and-rules)
  - [Grading and submission](#grading-and-submission)
  - [If you get stuck or fall behind](#if-you-get-stuck-or-fall-behind)
  - [Rules](#rules)
  - [What you need](#what-you-need)

# Part 1: The bootcamp and how classes work

## The big idea: outcome as a service

Clients don't pay for software. They pay for work that is done, and done right. In a [short keynote](https://www.facebook.com/share/v/1FLUJtzSXp/) in December 2026, the innovation strategist Shawn Kanungo put it this way: "SaaS is dead," and "long live outcome as a service." It is one speaker's view, not proof, but it is the economic theme of *The AI Agent Factory* and of this bootcamp. The book's [outcome as a service](https://agentfactory.panaversity.org/from-skills-to-income/sell-the-work-not-the-software/#outcome-as-a-service-the-theme-of-this-book) section makes the full case.

> **AI Workers are the means. Trusted outcomes are the value. Human accountability is the foundation.**

In this bootcamp you build the rails that outcomes run on: a headless MCP server that Claude and ChatGPT use for the user, with an MCP App screen only where a person needs to see or decide something. Stockroom sells sales questions answered and orders handled, not another tool to click through. Programming isn't over: Claude writes most of the code, and you specify it, shape its architecture and check it.

## What a bootcamp is

A bootcamp is a hands-on training program in which you learn a practical skill by doing real work, step by step, instead of listening to lectures. A course teaches you *about* a subject; a bootcamp makes you *able to do* it, and asks you to prove it with work you built.

This bootcamp, **Build and Sell MCP Apps**, teaches developers to build **remote MCP servers**: programs on the internet that give AI apps such as Claude and ChatGPT tools, data, screens and know-how, for many client companies at once. Here is how it works:

- **Steps, not lectures.** It has 25 steps: Step 00 (a readiness check), steps 1 to 21 (the build) and steps 22 to 24 (exam preparation). Each step is one folder in the bootcamp's GitHub repository, with what to read, what to build, the prompts to give Claude, practice questions and a submission checklist.
- **One server that grows.** Every step from 1 to 21 adds to the same server: it starts as one tool, becomes account notes, grows into each company's sales data on Neon, and ends as a dashboard that Stockroom charges for. Each step deploys as its own Worker, so earlier steps stay live while they are graded.
- **A client to work for.** Every step is a job for Stockroom, a made-up startup, and you are its Forward Deployed Engineer (FDE).
- **Your own copy.** You make your own copy of the bootcamp on GitHub, called a *fork*, and commit your code to it. There is no starter or solution code: you write every line with Claude. The fork becomes a portfolio you can show clients and employers.
- **A book beside it.** The bootcamp is the hands-on companion to chapters 12 to 20 of [The AI Agent Factory](https://agentfactory.panaversity.org/). The book explains; the bootcamp is where you build.
- **Proof, not attendance.** Each step is graded on the code you commit, the server you deployed and screenshots from both clients. You record short defences of your code at six milestones, build a capstone, and prepare for **PCDV-F** (Panaversity) and Anthropic's **CCDV-F**.

Why a bootcamp, and not just the book? Reading about MCP gives you the words, but not the skill of building a server a client can trust. You learn that only by building, breaking and fixing one.

## How you learn: Read, Build, Defend

This bootcamp is taught with the **Panaversity AI Learning Framework (PALF): Read, Build, Defend**:

- **Read** the book at home, before class, for understanding.
- **Build** the step in class and at home, in your own fork, for skill.
- **Defend** your work, through project defences, AI-free challenges and grading against a public rubric, for proof. Defend doesn't mean you wrote, or can recite, every line: it means you understand what you submit, checked it and take responsibility for it ([What Defend means](ai-learning-framework.md#what-defend-means)).

That is why the classes follow the steps, not the book's chapters. The reading moves home, and class time goes to building, where the instructor helps most. Come to class having read, or you will spend it catching up instead of building. [The Panaversity AI Learning Framework](ai-learning-framework.md) explains each stage for this bootcamp.

## Our philosophy: learn by doing

You can't learn to drive by reading about driving; you learn by driving. Building with AI is the same: the book gives you the concepts, but the skill of directing an AI to write a server, and judging whether what it wrote is right, comes only from doing it.

So this class is built on doing:

- **Every class ships something.** You add a real feature to your server in every class, deploy it and see it work in Claude. Nobody leaves with only notes.
- **The book prepares; the class builds.** The book's lessons are read at home. Class time goes to building, with the instructor beside you.
- **Checking is the skill we teach.** Claude can write code that looks right and say it works when it doesn't. The instructor's job in class is to teach you how to check it: read the plan before you approve it, call the server in the MCP Inspector, run the tests, and try to reach another company's data.
- **Mistakes are part of the lesson.** You plant bugs on purpose (step 6), build a bad version of your tools to watch the model pick wrong (step 2), break an architecture rule to see the check stop it (step 17), and diagnose faults on your own server without AI (step 23).
- **You make the decisions.** Claude proposes; you decide, and you must be able to explain why. Each milestone ends with a recorded defence of your own code.
- **Help fades as skill grows.** You first watch the instructor run the prompts, then run them yourself, then challenge and adapt them, and finish working from a brief on your own. The aim is a self-directed learner who can build the next server for a client without a bootcamp.

## Your client: Stockroom

Every class is work for one client, so every feature has a business reason. **Stockroom** is a made-up startup that sells AI-native back-office software to small distributors and retailers, and it has hired you as its Forward Deployed Engineer. Its customers are companies, each with its own staff and data, so everything you build serves many companies at once and keeps them apart.

Each step opens with **🏬 Stockroom's ask**: what the client needs from the step, and why. Read it first, because it is the reason behind every decision you make in the step.

**What you build for Stockroom, class by class:**

| Classes | The work for Stockroom |
| --- | --- |
| 1 to 3 | The first remote MCP server, account notes for sales reps with tools the model calls correctly, then sign-in, companies and roles |
| 4 to 7 | Each customer's sales data on Neon: a schema in third normal form, production tools with row-level security, the multi-tenant architecture, and search by meaning that cites its source or says it doesn't know |
| 8 | Screens in the chat (React widgets through MCP Apps) and know-how shipped as skills, one shared and one per company |
| 9 and 10 | Per-user drafts and rate limits, bulk imports in the background, a year-end report that waits for approval, standard MCP tasks and events |
| 11 and 12 | What the retailer's security team and Stockroom's go-live need: hardening, tests, evals, logs, an architecture check, staging, production and a rollback |
| 13 | The dashboard Stockroom sells: the model composes the right screen from approved parts, with plans and payments through Stripe in test mode |
| 14 | The capstone: Stockroom's next product, an inventory and purchasing app, built from a brief (or a client of your own) |
| 15 | Exam preparation. Stockroom will pay for one attempt, so it wants you to book only when your scores say you are ready |

**Multi-tenancy runs through everything.** From class 3 every user belongs to a company, and from class 6 every step keeps a cross-tenant test suite passing. Any way for one company to reach another's data fails a step outright, however good the rest is.

## How you work: your own fork, on your own computer

You work in your own copy of the bootcamp, on your own computer, with two apps side by side: **Claude Desktop**, where Claude writes and runs the code in a Claude project, and **GitHub Desktop**, where you read every change and keep it. Claude never commits or pushes; you do. Class 1 sets this up together, following [Step 00](../step-00-readiness-check) and the README's [How we work](../README.md#how-we-work-local-first-human-in-the-loop).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/class-fork-and-step-loop-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="../assets/class-fork-and-step-loop-light.png">
  <img src="../assets/class-fork-and-step-loop-light.png" alt="Set up once, in class 1: the bootcamp, your fork on GitHub, your folder on your computer, and a Claude project on that folder. Then, for every step: sync, copy the previous step and plan with Claude, build and check it in the MCP Inspector and the tests, deploy and test it in Claude and ChatGPT, read the diff and commit and push it yourself in GitHub Desktop, and tag the step." width="100%">
</picture>

The top row is set up once, in class 1. The bottom row repeats for every step, and the commit is always your own.

**Set up once:**

1. **Fork the bootcamp.** Signed in to GitHub, open [panaversity/learn-mcp](https://github.com/panaversity/learn-mcp), click **Fork**, keep your own account as the owner and the name `learn-mcp`, and click **Create fork**.
2. **Clone your fork to your computer.** In GitHub Desktop, choose **File → Clone Repository**, pick `<your-username>/learn-mcp` (yours, not panaversity's), and click **Clone**. If asked how you'll use the fork, choose **For my own purposes**.
3. **Create a Claude project on that folder.** In Claude Desktop, create a project, add your local `learn-mcp` folder (the repo root) and your GitHub fork, and write the project instructions: *Work in my local clone of learn-mcp. Read AGENTS.md first. Never commit or push: I review, commit and push in GitHub Desktop.*
4. **Add the bootcamp's skills to your Claude account,** so that you have them in every chat and thread, not only where Claude loads them from the repo: install Anthropic's `mcp-server-dev` plugin under **Customize → Plugins**, or upload the skills under **Customize → Skills** ([Built-in skills](../README.md#built-in-skills)).
5. **Give Claude the least access it needs.** Let routine commands (`npm install`, `npm test`, `npm run dev`) run, and approve anything else yourself. Always refuse a `git push`, and any `cf deploy` or `cf workers secrets` command (or the older `wrangler deploy`) the step's prompt didn't ask for. Use Cloudflare, Neon and Stripe accounts made for the bootcamp.

**Then, for every step:**

1. **Sync.** On your fork's GitHub page click **Sync fork → Update branch**, then **Fetch origin** and **Pull origin** in GitHub Desktop.
2. **Start a new thread** for the step in your Claude project, and type `Teach me step 05` (with your step's number). Claude reads the page for you and starts the lesson. From step 2, the first prompt copies the previous step's code into the new folder, with its own Worker name, KV namespace, D1 database, Neon branch and Hyperdrive config, as [Copying a step](../AGENTS.md#copying-a-step) says. Read Claude's plan before you let it start.
3. **Build it, prompt by prompt, with Claude as your teacher.** Claude explains each prompt before it runs it, and asks you questions. You can also paste a prompt yourself. Read what Claude proposes before you approve it.
4. **Check it yourself.** Run the typecheck and the tests, call the server in the MCP Inspector, and from step 7 run the cross-tenant suite. Claude saying "it works" is not a check.
5. **Deploy and test in both clients.** Deploy as `learn-mcp-step-NN`, connect it in Claude and ChatGPT, and save `claude.png` and `chatgpt.png` in the step folder. Put the live `/mcp` URL at the top of `NOTES.md`.
6. **Read the diff, commit, tag and push.** In GitHub Desktop read every changed file, commit, then in **History** right-click the commit, choose **Create Tag…**, name it `step-NN-done`, and click **Push origin**.

Your work stays in your own fork. Never open a pull request to the bootcamp's repository; you submit through the form in [SUBMITTING.md](../SUBMITTING.md#8-submit-your-work).

## How every class works

- **Each class has a workspace.** [Your class, week by week](classes/README.md) links all fifteen. A workspace is one page you work down: the reading, the job, the new words, a time plan for the 3 hours, today's instructions and prompts copied word for word from the steps, the boxes to tick before you leave, and the home work with its exact prompts. The step READMEs stay the reference.
- **Read the book at home, before class.** Each workspace starts with **Before class: read in the book**: the one lesson to read if you read only one, then the steps' other Learn first lessons.
- **Class opens with a recall and a short concept talk.** The instructor asks what you remember from last class, then spends 10 to 15 minutes on the new words and big ideas, with a Stockroom example. If you didn't read, a few **book catch-up** slides give you the minimum, but they are not enough to build the step well: read before you come.
- **In class, you build.** You plan the step with Claude in your own thread, read the plan, build it, and check it in the MCP Inspector and in Claude. The instructor shows how to check: read the schema and the SQL yourself, call the server directly, plant a bug and see a test catch it, and act as another company.
- **Peer check: try to break a classmate's server.** You swap seats: call your classmate's deployed server in the Inspector, try a wrong input, try to reach another company's data, and read their diff. Tell them what you found before they commit.
- **Every class ends with a check and a commit.** Before you leave, ask the work-checker skill in the step's thread to check the step (`Use the work-checker skill to check my step NN before I commit.`), read its four-part summary, then commit and push in GitHub Desktop. If you need more time, agree a completion plan with your instructor. Each finished step is tagged `step-NN-done`.
- **The rest is done at home,** from the workspace's **Home work** section: what the class didn't finish, the ChatGPT test and screenshots, the step's practice questions, the reflection in `NOTES.md`, a check of the finished step before you tag it, and the reading for the next class. Class time isn't spent on practice questions.
- **Practice questions: answer first, then the skill.** Answer each step's questions on your own, then ask the practice-questions skill in the chat tab (`Practice questions for class N.`): it asks one question at a time, gives the verdict from the key after you answer, and explains it. It can also give you the book's own quiz questions for the step, and write new ones on the step's topics.
- **In a class, you submit after each milestone,** after classes 3, 7, 8, 10, 12, 14 and 15 ([Grading and submission](#grading-and-submission)).
- **Help fades as your skill grows.** In classes 1 to 4 the instructor runs the first prompt of each step and reviews the plan with you on the projector. In classes 5 to 10 you run the prompts and the instructor reviews your plans. In classes 11 to 13 you challenge and adapt the prompts, and in classes 14 and 15 you work on your own, from a brief.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/class-rhythm-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="../assets/class-rhythm-light.png">
  <img src="../assets/class-rhythm-light.png" alt="One class: read the Learn first lessons at home; in class, plan the step with Claude, build it, check it in the MCP Inspector and in Claude, and let a classmate try to break it; the class ends with a check, a commit and a push, or an agreed completion plan; after class, finish the step, test it in ChatGPT, answer the practice questions (on your own first, then with the skill) and write the reflection. The instructor's help fades: shown prompts in classes 1 to 4, your own runs in 5 to 10, adapted prompts in 11 to 13, on your own in 14 and 15." width="100%">
</picture>

**ChatGPT is required, and usually done at home.** Unlike the first bootcamp, working in ChatGPT is worth 2 of each step's 10 points, because client apps must work in both. Class time tests in Claude; you connect the same server in ChatGPT at home. For an extension a client doesn't support yet, record the support status in `NOTES.md` and show the fallback working.

**Work in each class.** Each class is 3 hours; most of the work is at home. These are the bootcamp's own estimates for a learner working with Claude Code, including the reading, in class and at home together. Nobody has measured them in class yet, so record your own hours in `NOTES.md`.

| Class | Steps | Total work | Submit after it |
| --- | --- | --- | --- |
| 1 | 00, 01 | 5 to 7 hours |  |
| 2 | 02, 03 | 7 to 9 hours |  |
| 3 | 04 | 6 to 8 hours, plus the defence | Milestone 1 |
| 4 | 05 | 7 to 9 hours |  |
| 5 | 06 | 7 to 9 hours |  |
| 6 | 07 | 8 to 10 hours |  |
| 7 | 08 | 6 to 8 hours, plus the defence | Milestone 2 |
| 8 | 09, 10 | 10 to 12 hours, plus the defence | Milestone 3 |
| 9 | 11, 12 | 7 to 9 hours |  |
| 10 | 13, 14, 15 | 11 to 15 hours, plus the defence | Milestone 4 |
| 11 | 16 | 6 to 7 hours |  |
| 12 | 17, 18 | 10 to 13 hours, plus the defence | Milestone 5 |
| 13 | 19, 20 | 13 to 18 hours |  |
| 14 | 21 | 22 to 32 hours, plus the defence and a demo video | Milestone 6 |
| 15 | 22, 23, 24 | 28 to 34 hours, over at least two weeks | Milestone 7 (exam ready) |

Classes 14 and 15 carry the most work, and each takes more than a week. Class 1 has the most new tools to install; class 10 has the most new ideas.

**One class a week.** In a semester of about 15 weeks you have one 3-hour class a week, and about 5 to 8 hours of home work a week for classes 1 to 13, heavier after classes 8, 10, 12 and 13 ([your home work budget](semester-edition.md#your-home-work-budget) says how to smooth those weeks and what to cut first). The capstone (class 14) and the exam steps (class 15) run on for two to three weeks after their class. The [semester edition](semester-edition.md) has the full timetable, the quarter version and the route for studying on your own.

### Client role-plays and AI-free challenges

Two short activities run through the classes. Neither is graded; each leaves a short, honest note in your `NOTES.md`.

- **Client role-plays (classes 2, 4, 6, 8, 10 and 13, 10 minutes).** A Forward Deployed Engineer's first job is finding out what the client really needs, and real clients are rarely as clear as Stockroom's asks. Your buddy plays a client with a card from the instructor that you don't see; you ask questions until you know what they need, then swap roles with a different card. Afterwards your buddy tells you, without marks, whether you found the real need, asked open questions, held back technical answers, and said the need back to confirm it. Write three lines in `NOTES.md` under **Client role-play**: what the client said, what you learned, what you changed.
- **AI-free challenges (classes 3, 7, 8, 10, 12 and 14, 20 minutes).** At each milestone, with every AI app closed, you reason about your own server: trace a call, diagnose a failing test, read a failed run, investigate an incident, or size a change request. The point is to know you can still think when the coding agent is wrong or unavailable. Write one line in `NOTES.md` under **AI-free challenge**: what you found, and what you couldn't.

### The business-value sheet

An FDE sells the work, not the software, so in class 13 (for Stockroom's plans, in step 20's `NOTES.md`) and in the capstone (for your client, in `CLIENT.md`) you add one table that says what the product is worth to the client. The numbers below are illustrative, not measured: replace each with the client's own figure and mark it *measured*, *from the client* or *assumed*.

| Line | Example | Where it comes from |
| --- | --- | --- |
| People who use it | 10 | Who and how many, from the client |
| Hours saved per person per week | 3 | From watching the work, not guessed |
| Cost of an hour of their time | $20 | From the client |
| Value of time saved per month | $2,600 | 10 × 3 × $20 × 4.33 weeks |
| Running cost per month | $200 | Cloudflare, Neon, Workers AI, Stripe fees, your support time |
| Net value per month | $2,400 | Value minus running cost |

Two honest caveats belong under the table: time saved is not cash saved unless the client uses that time, and the running cost includes your own support time.

**In the capstone, add a customer adoption plan under it.** A product can pass every acceptance test and still go unused, so add five lines to `CLIENT.md`:

| Line | What you write |
| --- | --- |
| First users | Who uses it first, and why them |
| Onboarding | How they learn it: a 15-minute demo, a one-page guide |
| Success measure | The number from the value sheet the client will watch |
| Support | Who answers questions and fixes failures, and how fast |
| 30-day review | When you meet the client again, and what you will look at |

### Claude Pro, or the free route

The bootcamp is built for **Claude Pro or higher**, because Claude Code in a Claude project, working on your own folder, needs a paid plan. Everything else fits free plans: Cloudflare, Neon, GitHub, Stripe in test mode, and the free plans of claude.ai and ChatGPT for testing (check first that your ChatGPT plan can add a custom MCP server). Two small costs are optional: step 17's automated eval calls the Claude API, and step 23's guide gap costs a few cents. A custom domain in step 18 costs money but isn't required. The README's [What it costs](../README.md#what-it-costs) and [Costs and cleanup](costs-and-cleanup.md) list every service.

### The free route, step by step

If you can't pay for Claude Pro, you can still do every class for $0 of new spending. The first student to complete this bootcamp did exactly that, and wrote down how: **[The Quratulain Zero-Cost AI Workflow](quratulain-zero-cost-ai-workflow.md)**. Read it before class 1. In short:

1. **Use a free AI agent instead of Claude Code.** [OpenCode](https://opencode.ai/docs/) with its free models, or Codex on ChatGPT's free plan, working in your local clone. Set it to ask before running commands and editing files, and give it the same rule: never commit or push. You still fork, clone and use GitHub Desktop exactly as everyone else does.
2. **Never take the free model's word for it.** Free models make more mistakes and often say "done" when it isn't. Your proof is the typecheck, the tests, the MCP Inspector and the cross-tenant suite, never the model's report.
3. **Work in small pieces.** One tool, one widget or one migration per prompt, with a typecheck and a test after each. Keep `NOTES.md` current, because it is how you rebuild context in a new session.
4. **Test in the free plans of claude.ai and ChatGPT.** If your ChatGPT plan can't add a custom MCP server, don't buy one for this: during class, your instructor connects your server in the class's ChatGPT account, which only the instructor signs in to, and tests it with test data. Take `chatgpt.png` there and say so in `NOTES.md`. Claude's Free plan allows only one custom connector, so remove the previous step's connector before you add the next.
5. **Stay inside the free limits.** Delete a graded step's D1 database and Neon branch when you need room (10 of each), and use a stand-in embedder in CI so step 8's searches don't spend the Workers AI daily allowance.
6. **Write down what you couldn't do for free,** and the substitute you used, in that step's `NOTES.md`. Graders accept an honest substitute; they fail a pretend one.

**What you do differently in each class.** Classes not listed need nothing beyond the points above.

| Class | Paid or limited, beyond Claude Code | What you do on the free route |
| --- | --- | --- |
| 1 | Claude Code in a Claude project (Claude Pro or higher); a ChatGPT plan that can add a custom MCP server | Set up OpenCode (or Codex on ChatGPT's free plan) instead of the Claude project, as the Quratulain Zero-Cost AI Workflow describes, and test in the free plans of claude.ai and ChatGPT. |
| 2 | Workers KV is on Cloudflare's free plan | Your free agent and the free plans of claude.ai and ChatGPT. On free claude.ai, remove step 01's connector before you add step 02's. |
| 3 | D1 is on Cloudflare's free plan (10 databases per account; delete a graded step's database when you need room). The optional single sign-on needs a free test identity provider, such as an Okta developer account | This is the hardest step for free models; split it into the four parts the Quratulain Zero-Cost AI Workflow names, and finish each before the next. |
| 4 | Neon's Free plan (10 branches per project: delete a graded step's branch when you need room) and D1 on Cloudflare's free plan | Draw the ER diagram in `NOTES.md` before any SQL, and check every key the free model writes. |
| 5 | Neon's Free plan and Hyperdrive on Cloudflare's free plan | Plant and remove the three bugs exactly as the step says, and write the proof in `NOTES.md`; it is the evidence that your free model's code is safe. |
| 6 | A second Neon database for the dedicated company fits Neon's Free plan | Test that company A's tools against company B's data return the same "not found" as a missing row. |
| 7 | Workers AI's daily free allowance covers small documents | Run the question set in CI with a deterministic stand-in embedder, and save the free allowance for real runs. |
| 8 | Nothing | One prompt per widget, with the host theme through CSS variables and no external requests; test skills in the MCP Inspector (`skills/list`, `skills/get`) where a client doesn't support the extension yet. |
| 9 | Durable Objects and Queues are included in Cloudflare's free plan | Prove idempotency with a test that delivers the same batch twice. |
| 10 | Workflows are included in Cloudflare's free plan, and a waiting run uses no CPU. Tasks is generally available in Claude for Pro and higher plans; check the client support matrix for ChatGPT, and for Events in both | Test task and event delivery in the MCP Inspector where your client doesn't support the extension, and the fallback tools in both clients. |
| 11 | Nothing | Keep the sealed confirmation in every later step, because a free model refactoring may "simplify" it away. |
| 12 | The automated eval calls the Claude API, which costs a little per run. A custom domain must be bought from a registrar | With no API credits, run all 30 eval prompts by hand in both clients, record first-pass and final results, still write the `npm run evals` script, and give the reason in `NOTES.md`. The checklist doesn't require a custom domain, so you may keep the `workers.dev` URL and say so in `NOTES.md`. |
| 13 | Stripe in test mode is free; never use live keys. You don't have to submit to the directories | Prove the usage limit with a local test of concurrent calls (for example 20 calls at once against a limit of 10). |
| 14 | Whatever your chosen extras need (most fit the free plans) | Name every paid feature you leave out and its free substitute in `NOTES.md`, as Quratulain did when she replaced a live broker connection with a CSV import. |
| 15 | Step 23's guide gap calls the Claude API (a few cents) | Build the scorer and run the drills with your free agent; write the guide gap's code, mark it *not run*, and explain from the docs what the output would show. |

**What it costs you.** Time, not points. Quratulain's own estimate is 30 to 40 percent more rounds on the hard steps. Every step is graded the same way on the free route, and every step can still score 10 of 10.

## Exam-style practice: scenario-based MCQs

The exams this bootcamp prepares for are 70 multiple-choice questions in 120 minutes: about 1 minute 43 seconds a question. Almost every question is a **scenario**: a short situation from building or running a server, a question about it, and four choices with one right answer. Every wrong choice sounds reasonable, so the skill being tested is judgment: picking the best answer for that situation, not recalling a definition.

An example, from Step 02's practice questions:

> A notes server has a `delete_note` tool. Claude shows no confirmation before calling it, and a user deletes the wrong note. The tool works as written. Which change helps the host protect users from this mistake? *Choose one.*
>
> - **A.** Rename the tool to `remove_note`, because hosts look for the word "delete" to decide what to block
> - **B.** Set the annotations `destructiveHint: true` and `readOnlyHint: false`, so the host can ask before calling it
> - **C.** Add a sentence to the description asking the model to be careful before it deletes anything
> - **D.** Return the deleted note's full text in the result, so the user can see afterwards what was removed

<details>
<summary>Answer</summary>

**B**. Annotations tell the host about side effects, and hosts use them for confirmation prompts. (A) relies on a word match that hosts don't use, (C) is a request the model may ignore, and (D) shows the damage only after it's done. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [17.2 How does the model pick the right tool?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/a-tool-is-its-description/)

</details>

The Connector Exam spreads its 70 questions over the CCDV-F 1.1 guide's eight domains:

| Domain | Questions |
| --- | --- |
| 1. Agents and Workflows | 2 |
| 2. Applications and Integration | 16 |
| 3. Claude Code | 9 |
| 4. Eval, Testing, and Debugging | 10 |
| 5. Model Selection and Optimization | 2 |
| 6. Prompt and Context Engineering | 5 |
| 7. Security and Safety | 13 |
| 8. Tools and MCP | 13 |

**Every step has practice questions: do them at home.** Steps 1 to 21 each end with fifteen scenario questions in this style, and steps 22 to 24 with ten, 345 in all. After finishing a step's build, answer them all on your own, in about two minutes each, before you see any answer. Then open the answers at the end of the section. Each answer says why every wrong choice is wrong, which domain and objective it tests, and which book lesson to re-read for a miss. The practice questions aren't graded, but class 15's scorer reads your answers, so keep them in each step's `NOTES.md`.

**Practice questions are home work.** No class time goes on them. Answer on your own first, then use the practice-questions skill in the chat tab (`Practice questions for class N.`, or `for step NN`): it asks one question at a time, marks your answer from the key, explains why it is right or wrong, and writes your `Practice:` line for `NOTES.md`. It can also give you the book's own quiz questions for a step, and write new questions or a new timed mock on the exam's topics. The timed sittings come later: an optional first look at the book's Connector sample exam after class 8, then in class 15 the sample exam's readiness gate and the bootcamp's two 70-question mocks, Mock A and Mock B, which you sit timed, in the skill or on paper.

**One rule:** never paste a sample exam or mock question into an AI chat. The skill never opens the book's sample exam, and it runs Mock A and Mock B only as timed sittings, with no help until the end. The point is to find out what you know.

# Part 2: The 15 classes

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/class-milestones-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="../assets/class-milestones-light.png">
  <img src="../assets/class-milestones-light.png" alt="The 15 classes in seven milestones: classes 1 to 3, 4 to 7, 8, 9 and 10, 11 and 12, 13 and 14, then 15. Classes 3, 7, 8, 10, 12 and 14 end with a project defence. Class 15 is exam preparation, over at least two weeks." width="100%">
</picture>

Each class below is a short entry: its steps, its job, what happens in class and at home, and when you submit. Everything you need for the class itself (the reading, the new words, the time plan, today's prompts word for word and the home work) is in its **workspace**, linked from each entry and from [Your class, week by week](classes/README.md). Every class uses Claude Pro (Claude Code in your project), or the free route.

## Milestone 1: A remote MCP server

### Class 1: Get set up and ship your first MCP server

**Steps:** [Step 00: Are You Ready? Readiness Check](../step-00-readiness-check) and [Step 01: Hello World: A Minimal Remote MCP Server on Cloudflare](../step-01-hello-world)

**Workspace:** [Class 1 workspace](classes/class-01.md): the reading, the time plan, today's prompts and the home work.

**The job:** The class starts with the tools everything else runs on. You install them, create the accounts, fork the bootcamp, clone your fork with GitHub Desktop, and create the Claude project that every later step works in, with the rule that Claude never commits or pushes. The checking you learn: the Inspector shows what your server really returns, whatever Claude says it does, and nothing reaches GitHub until you have read the diff.

**In class:** Step 00: instructions 1 and 2 (set up, and the two skills). Step 01: instructions 1 to 7, as far as connecting in Claude.

**At home:** Step 00: the seven checks, instructions 3 to 5. Step 01: the ChatGPT half of instruction 7, the screenshots, instruction 8.

**Claude plan:** Claude Pro or higher, for Claude Code in a Claude project. Free accounts at Cloudflare and Neon (Neon is first used in class 4). Check that your ChatGPT plan can add a custom MCP server. **Free route:** set up OpenCode (or Codex on ChatGPT's free plan) instead of the Claude project, as the Quratulain Zero-Cost AI Workflow describes, and test in the free plans of claude.ai and ChatGPT.

### Class 2: Tools the model calls correctly

**Steps:** [Step 02: Designing Good Tools](../step-02-tool-design) and [Step 03: Resources and Prompts: The Other Two MCP Primitives](../step-03-resources-and-prompts)

**Workspace:** [Class 2 workspace](classes/class-02.md): the reading, the time plan, today's prompts and the home work.

**The job:** Stockroom's first feature is account notes for sales reps, and a wrong tool call in front of a customer's staff costs trust. You copy step 1 as the bootcamp's copying rules say, build the notes toolset in Workers KV, and add structured output, annotations and useful errors. The checking you learn: read every schema and description yourself, and judge a tool by what the model actually calls in Claude and ChatGPT, not by what the code looks like.

**In class:** Step 02: instructions 1 to 7, with the selection test in Claude. Step 03: instructions 1 and 2.

**At home:** Step 02: the ChatGPT test. Step 03: instructions 3 to 6.

**Claude plan:** Claude Pro (Claude Code). Workers KV is on Cloudflare's free plan. **Free route:** your free agent and the free plans of claude.ai and ChatGPT. On free claude.ai, remove step 01's connector before you add step 02's.

### Class 3: Sign-in, companies and roles

**Steps:** [Step 04: Adding Authorization with Better Auth and D1](../step-04-auth)

**Workspace:** [Class 3 workspace](classes/class-03.md): the reading, the time plan, today's prompts and the home work.

**The job:** Stockroom sells to companies, so their staff must sign in and see only their own notes, and admins need more rights than members. You add Better Auth with D1, protect the MCP endpoint, give every user a company and a role, and make the notes per user and per company. The checking you learn: sign in as two different people and prove that neither sees the other's notes, and find where the company comes from in the code.

**In class:** Instructions 1 to 7, as far as signing in from Claude; an AI-free challenge and a defence rehearsal.

**At home:** Signing in from ChatGPT, instructions 8 and 9, a second AI's review, **defence 1**.

**Submit after this class:** Milestone 1, through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6) (in a class only; on your own or in the hackathon you submit once, at the end).

**Claude plan:** Claude Pro (Claude Code). D1 is on Cloudflare's free plan (10 databases per account; delete a graded step's database when you need room). The optional single sign-on needs a free test identity provider, such as an Okta developer account. **Free route:** this is the hardest step for free models; split it into the four parts the Quratulain Zero-Cost AI Workflow names, and finish each before the next.


## Milestone 2: Multi-tenant business data and retrieval

### Class 4: A real business database

**Steps:** [Step 05: Relational Databases and Normal Forms with Neon](../step-05-relational-databases)

**Workspace:** [Class 4 workspace](classes/class-04.md): the reading, the time plan, today's prompts and the home work.

**The job:** Stockroom's customers want to ask about their sales, and their history arrives as a messy spreadsheet. You make the Neon branches yourself, connect the server, load the flat spreadsheet, and normalize it step by step to third normal form, writing down why each table exists. The checking you learn: run every migration on a fresh branch, and check every foreign key and every `org_id` yourself.

**In class:** Instructions 1 to 5.

**At home:** Instructions 6 and 7, the walkthrough and the ER diagram.

**Claude plan:** Claude Pro (Claude Code). Neon's Free plan (10 branches per project: delete a graded step's branch when you need room) and D1 on Cloudflare's free plan. **Free route:** draw the ER diagram in `NOTES.md` before any SQL, and check every key the free model writes.

### Class 5: Production data and row-level security

**Steps:** [Step 06: Production Data Tools on Neon: Hyperdrive, Writes and Row-Level Security](../step-06-neon-production)

**Workspace:** [Class 5 workspace](classes/class-05.md): the reading, the time plan, today's prompts and the home work.

**The job:** Stockroom's first paying customers will page through thousands of orders and record new ones, and must never see another customer's rows, even if one of your queries has a bug. You move the connection to Hyperdrive and a least-privilege role, build list and summary tools that fit the model's context, and a write tool that runs in a transaction. The checking you learn: plant a bug on purpose and confirm a test catches it; a test that has never failed has proved nothing.

**In class:** Instructions 1 to 5, and instruction 6 started together.

**At home:** The rest of instruction 6, and instruction 7.

**Claude plan:** Claude Pro (Claude Code). Neon's Free plan and Hyperdrive on Cloudflare's free plan. **Free route:** plant and remove the three bugs exactly as the step says, and write the proof in `NOTES.md`; it is the evidence that your free model's code is safe.

### Class 6: Many companies, one server

**Steps:** [Step 07: Multi-Tenant MCP Servers and Databases](../step-07-multi-tenancy)

**Workspace:** [Class 6 workspace](classes/class-06.md): the reading, the time plan, today's prompts and the home work.

**The job:** Stockroom is signing many small distributors on a shared plan and one large retailer that insists on its own database. You write the tenancy decision record first, then make the tenant context the architecture of the server: resolved once per request, checked against the database every time, and carried by helpers that every later step reuses. The checking you learn: a cross-tenant suite that acts as each company against every tool, so a leak fails the build, not the client.

**In class:** Instructions 1 to 4.

**At home:** Instructions 5 to 8.

**Claude plan:** Claude Pro (Claude Code). A second Neon database for the dedicated company fits Neon's Free plan. **Free route:** test that company A's tools against company B's data return the same "not found" as a missing row.

### Class 7: Search by meaning that cites or abstains

**Steps:** [Step 08: Search by Meaning with pgvector: Answers That Cite or Abstain](../step-08-semantic-search-pgvector)

**Workspace:** [Class 7 workspace](classes/class-07.md): the reading, the time plan, today's prompts and the home work.

**The job:** Stockroom's customers ask questions their tables can't answer: discount rules, returns, credit terms. You add pgvector to the same Neon database, embed two companies' policies with `bge-m3`, and build a search that cites the document and line or says it doesn't know. The checking you learn: a search is measured, not admired; pick the threshold from the question set's numbers and prove one company's search never returns another's policy.

**In class:** Instructions 1 to 5; an AI-free challenge and a defence rehearsal.

**At home:** Instructions 6 to 8, a second AI's review, **defence 2**.

**Submit after this class:** Milestone 2, through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6) (in a class only; on your own or in the hackathon you submit once, at the end).

**Claude plan:** Claude Pro (Claude Code). Workers AI's daily free allowance covers small documents. **Free route:** run the question set in CI with a deterministic stand-in embedder, and save the free allowance for real runs.


## Milestone 3: Screens and know-how

### Class 8: Screens in the chat and skills from the server

**Steps:** [Step 09: Generative UI with MCP Apps](../step-09-generative-ui-mcp-apps) and [Step 10: Skills over MCP](../step-10-skills-over-mcp)

**Workspace:** [Class 8 workspace](classes/class-08.md): the reading, the time plan, today's prompts and the home work.

**The job:** Stockroom's customers find long text tables hard to read in a chat, and every customer sells a little differently. In step 09 your tools return real screens: React widgets that render inside Claude and ChatGPT, with the model choosing which one fits. The checking you learn: test every widget in both clients, and prove a company's playbook is never listed to another company.

**In class:** Step 09: instructions 1 to 6. Step 10: instructions 1 and 2; an AI-free challenge and a defence rehearsal.

**At home:** Step 09: instruction 7. Step 10: instructions 3 to 7, a second AI's review, **defence 3**.

**Submit after this class:** Milestone 3, through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6) (in a class only; on your own or in the hackathon you submit once, at the end).

**Claude plan:** Claude Pro (Claude Code). **Free route:** one prompt per widget, with the host theme through CSS variables and no external requests; test skills in the MCP Inspector (`skills/list`, `skills/get`) where a client doesn't support the extension yet.


## Milestone 4: State and long work

### Class 9: Per-user state and background imports

**Steps:** [Step 11: Per-User State with Durable Objects](../step-11-durable-objects) and [Step 12: Background Work with Queues](../step-12-queues)

**Workspace:** [Class 9 workspace](classes/class-09.md): the reading, the time plan, today's prompts and the home work.

**The job:** Reps build an order over several messages, one customer's script once hammered the write tools, and new customers arrive with years of orders in a CSV file. In step 11 a Durable Object per user holds a draft order and an exact rate limit. The checking you learn: send the same message twice and prove nothing is written twice, and remove a user mid-import to prove the rest is refused.

**In class:** Step 11: instructions 1 to 5. Step 12: instructions 1 to 4.

**At home:** Step 11: instructions 6 and 7. Step 12: instructions 5 to 7.

**Claude plan:** Claude Pro (Claude Code). Durable Objects and Queues are included in Cloudflare's free plan. **Free route:** prove idempotency with a test that delivers the same batch twice.

### Class 10: Durable jobs, Tasks and Events

**Steps:** [Step 13: Durable Jobs with Cloudflare Workflows](../step-13-cloudflare-workflows), [Step 14: Long-Running Work with Tasks](../step-14-tasks) and [Step 15: Events](../step-15-events)

**Workspace:** [Class 10 workspace](classes/class-10.md): the reading, the time plan, today's prompts and the home work.

**The job:** Year-end reports take minutes and wait for a manager's approval, Stockroom wants its long jobs to appear as standard MCP tasks, and managers want to hear when something happens instead of asking every hour. You build the report as a Cloudflare Workflow, put the Tasks extension on top of it, and add events with a fallback tool. The checking you learn: demote the approver between approval and publish, and prove the report is not published.

**In class:** Step 13: instructions 1 to 5. Step 14: instructions 1 to 4; an AI-free challenge and a defence rehearsal.

**At home:** Step 13: instruction 6. Step 14: instructions 5 and 6. All of step 15, a second AI's review, **defence 4**.

**Submit after this class:** Milestone 4, through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6) (in a class only; on your own or in the hackathon you submit once, at the end).

**Claude plan:** Claude Pro (Claude Code). Workflows are included in Cloudflare's free plan, and a waiting run uses no CPU. Tasks is generally available in Claude for Pro and higher plans; check the client support matrix for ChatGPT, and for Events in both. **Free route:** test task and event delivery in the MCP Inspector where your client doesn't support the extension, and the fallback tools in both clients.


## Milestone 5: Production

### Class 11: Harden the server

**Steps:** [Step 16: Security Hardening for MCP Servers](../step-16-security-hardening)

**Workspace:** [Class 11 workspace](classes/class-11.md): the reading, the time plan, today's prompts and the home work.

**The job:** A large retailer's security team sends Stockroom a questionnaire before it will connect anything. You write the threat model first, then harden tokens and permissions, add elicitation confirmations to destructive actions, validate input, handle untrusted text safely, and add an audit log. The checking you learn: attack your own server the way the threat model says someone could, and keep the test that shows the attack failing.

**In class:** Instructions 1 to 4.

**At home:** Instructions 5 to 7.

**Claude plan:** Claude Pro (Claude Code). **Free route:** keep the sealed confirmation in every later step, because a free model refactoring may "simplify" it away.

### Class 12: Test, evaluate, observe and release

**Steps:** [Step 17: Testing, Evals and Observability](../step-17-testing-and-observability) and [Step 18: Deploying and Testing on claude.ai, Claude Desktop and ChatGPT](../step-18-deploy-and-test)

**Workspace:** [Class 12 workspace](classes/class-12.md): the reading, the time plan, today's prompts and the home work.

**The job:** Stockroom ships changes every week and is going live with paying customers. In step 17 you add tests that run the Worker the way Cloudflare does, an eval set that checks the model picks the right tool in each client, logs and traces, and an architecture check, because from here on coding agents write most of your changes. The checking you learn: break a boundary on purpose and see the check stop it; run the cross-client plan before every release.

**In class:** Step 17: instructions 1 to 4 and 6. Step 18: instructions 1 to 3; an AI-free challenge and a defence rehearsal.

**At home:** Step 17: instructions 5 to 8 and the manual eval pass. Step 18: instructions 4 to 6, a second AI's review, **defence 5**.

**Submit after this class:** Milestone 5, through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6) (in a class only; on your own or in the hackathon you submit once, at the end).

**Claude plan:** Claude Pro (Claude Code). The automated eval calls the Claude API, which costs a little per run. A custom domain must be bought from a registrar. **Free route:** with no API credits, run all 30 eval prompts by hand in both clients, record first-pass and final results, still write the `npm run evals` script, and give the reason in `NOTES.md`. The checklist doesn't require a custom domain, so you may keep the `workers.dev` URL and say so in `NOTES.md`.


## Milestone 6: A product

### Class 13: An intent-driven dashboard you can charge for

**Steps:** [Step 19: Generative UI: An Intent-Driven Sales Dashboard](../step-19-generative-ui-dashboard) and [Step 20: Billing and Distribution: Charging for Your Server and Listing It](../step-20-billing-and-distribution)

**Workspace:** [Class 13 workspace](classes/class-13.md): the reading, the time plan, today's prompts and the home work.

**The job:** Stockroom's customers' managers don't want to learn a dashboard: they want to ask "how did we do last quarter?" and get the right screen. That is the feature Stockroom will sell on, so you also make it chargeable. The checking you learn: try to trick your own billing (a non-admin upgrade, another company's session, a duplicate event, a burst of calls) and prove each attempt fails.

**In class:** Step 19: instructions 1 to 4. Step 20: instructions 1 to 3.

**At home:** Step 19: instructions 5 and 6. Step 20: the business-value sheet and instructions 4 to 7; then, if there is time, read step 21's brief and choose your client (it can wait for class 14).

**Claude plan:** Claude Pro (Claude Code). Stripe in test mode is free; never use live keys. You don't have to submit to the directories. **Free route:** prove the usage limit with a local test of concurrent calls (for example 20 calls at once against a limit of 10).

### Class 14: Capstone: a complete MCP app for a client

**Steps:** [Step 21: Capstone: A Complete MCP App for a Real Client](../step-21-capstone-mcp-app)

**Workspace:** [Class 14 workspace](classes/class-14.md): the reading, the time plan, today's prompts and the home work.

**The job:** This time you don't extend the sales server. You start Stockroom's next product, an AI-native inventory and purchasing app, from a brief instead of ready-made prompts, or you bring a client of your own. The checking you learn: the client's acceptance tests and the cross-tenant suite decide when it is done, not Claude.

**In class:** Instructions 1 to 4 started: the design challenged in groups, and an AI-free challenge.

**At home:** The rest of instruction 4, instructions 5 to 9, the demo video, the required reading, **defence 6**.

**Submit after this class:** Milestone 6, through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6) (in a class only; on your own or in the hackathon you submit once, at the end).

**Claude plan:** Claude Pro (Claude Code), plus whatever your extras need (most fit the free plans). **Free route:** name every paid feature you leave out and its free substitute in `NOTES.md`, as Quratulain did when she replaced a live broker connection with a CSV import.


## Milestone 7: Exam ready

### Class 15: Get exam-ready

**Steps:** [Step 22: Know the Exam](../step-22-know-the-exam), [Step 23: Revise Your Weak Domains](../step-23-revise-weak-domains) and [Step 24: Timed Practice and Booking](../step-24-timed-practice)

**Workspace:** [Class 15 workspace](classes/class-15.md): the reading, the time plan, today's prompts and the home work.

**The job:** Building the server was the foundation; the exam also needs you to read a short scenario about someone else's server and choose the best next step, fast, with no AI. In class you learn the exams and how their questions think, map the blueprint to your fork, build the scorer, and sit the book's Connector sample exam for the first time. The checking you learn: a score is evidence like a passing test, so every score in `trend.md` matches its screenshot or the scorer's output.

**In class:** Step 22: instructions 1 to 4 and 7, then sitting 1 of the Connector sample exam (instruction 8), timed, without AI.

**At home:** The rest of step 22, all of step 23, and all of step 24: the sittings, Mock A and Mock B (in the skill's timed mode or on paper), the booking decision.

**Submit after this class:** Milestone 7 (exam ready), through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6) (in a class only; on your own or in the hackathon you submit once, at the end).

**Claude plan:** Claude Pro (Claude Code) for the scorer and the drills. The guide gap in step 23 needs a Claude API key and costs a few cents. **Free route:** build the scorer and run the drills with your free agent; write the guide gap's code, mark it *not run*, and explain from the docs what the output would show.

# Part 3: Grading, help and rules

## Grading and submission

Each step from 1 to 20 is graded out of 10 and passes at 7 (the capstone, step 21, is out of 20; see below). A grader reviews your fork at the step's tag, the screenshots in the step's folder and the step's live server, against [SUBMITTING.md, section 9](../SUBMITTING.md#9-how-each-step-is-graded):

| Criterion | Points | What the grader checks |
| --- | --- | --- |
| Works in Claude | 2 | The step's tools (and widgets, from step 9) work in claude.ai or Claude Desktop, as `claude.png` shows |
| Works in ChatGPT | 2 | The same in ChatGPT as a custom MCP server, as `chatgpt.png` shows; for an unsupported extension, the support status is recorded and the fallback works |
| Builds what the step asks | 2 | Everything in the step's What you will build and Submission checklist is there, inside the remote MCP server |
| Design and code quality | 1 | Clear tool names, descriptions and schemas, correct annotations, recoverable errors, no state in the Worker's memory, readable code |
| Security and tenant isolation | 2 | No secrets in git, inputs validated, every data access scoped to the signed-in user and their company, and from step 7 the cross-tenant suite passes |
| NOTES.md | 1 | What you built, the choices you made and how to run it, in your own words, plus the three reflection lines |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../assets/class-step-score-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="../assets/class-step-score-light.png">
  <img src="../assets/class-step-score-light.png" alt="A step is graded out of 10 and passes at 7: Works in Claude 2 points, Works in ChatGPT 2, Builds what the step asks 2, Design and code quality 1, Security and tenant isolation 2, NOTES.md 1." width="100%">
</picture>

**Project defences (classes 3, 7, 8, 10, 12 and 14).** Steps 4, 8, 10, 15, 18 and 21 end a milestone, and each needs a recorded defence: a screen recording, with your voice, of up to five minutes (ten for the capstone). Show it working, follow one tool end to end through auth and tenant context to the data, explain one tenant-isolation decision and the test that proves it, and one change you made to what Claude proposed. Talk, don't read: a script written by an AI and read aloud doesn't count. The defence is pass or fail, and a failed defence can be re-recorded once ([SUBMITTING.md, section 10](../SUBMITTING.md#10-defend-your-project)).

**Automatic fail for a step:** any way for one company to reach another company's data (or, from step 20, its plan or usage), a committed secret that wasn't rotated, a server that can't be reached at the URL you gave, or code copied from another student.

**The capstone (class 14)** is graded out of 20 and passes at 14, with at least 7 of the first 10. It also needs its defence, a three-minute demo video, and a paragraph in `NOTES.md` on the required reading, [Sell the work, not the software](https://agentfactory.panaversity.org/from-skills-to-income/sell-the-work-not-the-software/).

**Exam preparation (class 15)** is pass or fail on the evidence in each step's `work/` folder. Meeting the readiness gate isn't required to pass; an honest plan to meet it is. Copying a sample exam or mock question into your files or into an AI chat fails the step (sitting a mock in the practice-questions skill's timed mode is allowed), and so does an invented score.

**Class rules.** Your instructor sets these for the class; `SUBMITTING.md` doesn't.

- **Keep each step live until it is graded.** Earlier steps are graded from their live servers, so keep each step's Worker, D1 database and Neon branch until its grade is back, and until any resubmission is graded. If you reach a free limit first (10 D1 databases, 10 Neon branches), tell your instructor, who grades your oldest ungraded step first, before you delete anything.
- **Resubmitting.** A failed step can be resubmitted at most twice: fix it, tag the fixed commit `step-NN-done-v2` (then `-v3`), push, and tell your instructor. Tags never move.
- **Appeals.** If you think a grade is wrong, ask for a second grader within 7 days of getting it. The second grade is final.

**Submitting.** In a class, you submit **after each milestone**: after classes 3, 7, 8, 10, 12, 14 and 15, update your response to the [submission form](https://forms.gle/u1m8F7UjDJxk3J9M6) with your fork's URL, the last step you completed, its live `/mcp` URL and your latest defence link. Each step is still tagged `step-NN-done` and graded on its own. If you study on your own or in the hackathon, you submit **once**, at the end. Everything else is judged from your fork: code, tags, `NOTES.md` and screenshots ([SUBMITTING.md, section 8](../SUBMITTING.md#8-submit-your-work)).

## If you get stuck or fall behind

- **Three before me:** ask Claude in your thread, then your study buddy, then the instructor.
- **Study buddies.** You have a buddy for the whole milestone. You try to break each other's servers in class, and message each other first when stuck at home.
- **Catch-up sessions** follow classes 3, 7, 8, 10, 12 and 14: open help time with no new material, for finishing steps, fixing a failed check or rehearsing a defence.
- **Before each new milestone,** check you can do four things on your last step: plan it with Claude and change the plan where it's wrong, prove it works with the Inspector and the tests, show that one company can't reach another's data, and commit and push the checked work yourself. If you can't yet, do one more guided step at the catch-up session.

Finish an unfinished step before the next class: each step starts from a copy of the last one, so a broken step breaks the next. If you are two steps behind, come to the catch-up session after the milestone and agree a plan with the instructor. Don't skip the checks to catch up: a late, tested step is worth more than an on-time, untested one.

**How to ask Claude for help.** When you are stuck, paste this into your thread and fill in the brackets. It asks Claude to teach you, not to do the work for you:

```text
I am working through the Build and Sell MCP Apps bootcamp.

My class and step: [for example, class 5, step 06]
What I am trying to do: [describe the task]
What I have already tried: [what you did]
What happened: [the error message, the test output, or what the Inspector returned]

Help me understand the problem and guide me through fixing it, one step at a time. Explain the cause before you change any code, and don't change files I didn't ask about. Don't commit or push.
```

**Go straight to your instructor, not Claude,** if you think a key, token or connection string has been exposed, if your accounts or setup still fail after a second try, or if something touches grading or the exam rules. A prompt or link in the bootcamp that doesn't work goes in an [issue](https://github.com/panaversity/learn-mcp/issues), with no secrets in it.

## Rules

- **You keep the code, not Claude.** Claude never commits or pushes; you read every change and commit it yourself.
- **No secrets in git.** Keys go in `.dev.vars` (never committed) and Worker secrets (`cf workers secrets update`). If you commit one, rotate it first, then clean it up.
- **Bootcamp accounts only.** Use Cloudflare, Neon and Stripe (test mode) accounts made for the bootcamp, never a client's or an employer's.
- **Never paste a sample exam or mock question into an AI.** Sit the mocks on paper or in the practice-questions skill's timed mode.
- **Never open a pull request** to the bootcamp's repository. Your work stays in your fork; questions go in an issue.

## What you need

A Mac, Windows or Linux laptop you can install developer tools on, with its charger; an email address; and accounts at GitHub, Claude (Pro, or the free route), Cloudflare, Neon and ChatGPT. You should already know how to work with AI agents and check their work (the book's PCAO-F material, or the first bootcamp).

**Before class 1:**

- [ ] Check you can install apps and run a terminal on your laptop (on a work laptop, ask IT first)
- [ ] Know the password of the email address you will use for all the accounts, and check you can open it on your laptop
- [ ] Read the README's [Your client: Stockroom](../README.md#your-client-stockroom) and [How we work](../README.md#how-we-work-local-first-human-in-the-loop)
- [ ] Try Step 00's seven checks, and note which you didn't pass
- [ ] Decide whether you will buy Claude Pro or take the free route, and tell your instructor
- [ ] Check that your ChatGPT plan can [add a custom MCP server](https://developers.openai.com/api/docs/guides/custom-mcp-server)

The bootcamp: [github.com/panaversity/learn-mcp](https://github.com/panaversity/learn-mcp).
