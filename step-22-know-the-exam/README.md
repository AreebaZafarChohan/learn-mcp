# Step 22: Know the Exam

> 🧑‍🏫 **Don't read this page like a book.** Open the bootcamp's folder in Claude Code or OpenCode and say `hi`. Your agent starts your next unfinished step by itself (or type `Teach me step 22` for this one) and takes you through it, one piece at a time ([how it works](../README.md#how-to-use-this-bootcamp-the-ai-teaches-you)).

The first of three exam-preparation steps, which come after the capstone. Building the server was the foundation, but an exam also needs a second skill: reading a short scenario about someone else's server, pipeline or coding session and choosing the *best* next step, fast, with no AI and no code open. In this step you learn the exams this bootcamp prepares you for (Panaversity's PCDV-F Exam 3, the Connector Exam, and Anthropic's CCDV-F), map the official exam guide's 24 objectives to evidence in your own fork, build a small TypeScript scorer that turns the practice questions in every step into a score for each exam domain, learn the five patterns behind the right answers, and sit the book's [PCDV-F Connector sample exam](https://agentfactory.panaversity.org/appendices/exams/developer-foundations/connector-sample-exam/) once to find out where you stand. Step 23 revises what this step finds, and step 24 takes you to the readiness gate and a booking decision.

> 🏬 **Stockroom's ask:** Stockroom will pay for one exam attempt for its FDE, so it wants you to book only when you are ready. Before you revise anything, it wants the facts: what the exam tests, what your fork already proves, and a measured starting score in every domain.

> 🎓 **In a class?** This step is part of **class 15 of 15**, with steps 23 and 24. Open the [class 15 workspace](../docs/classes/class-15.md) for the day's plan and prompts. In class: instructions 1 to 4 and 7, then sitting 1 of the Connector sample exam (instruction 8), timed, without AI. At home: the rest of the step. Class learners submit **milestone 7 (exam ready)** after class 15. Studying on your own, or in the hackathon? Follow the step as written and submit once at the end ([semester edition](../docs/semester-edition.md)).

> ⏱️ **About 8 to 10 hours**, including two hours for the sample exam and up to five hours if you still have to answer most of the practice questions in steps 1 to 21. Good places to pause: after instruction 3, after instruction 5, and before instruction 8. Sit the sample exam in one sitting, against the clock.

> 🧭 **No live server, no new Worker.** Steps 22 to 24 add no code to your MCP server and deploy nothing. They are graded pass or fail on the evidence in their `work/` folders (see [SUBMITTING.md](../SUBMITTING.md#9-how-each-step-is-graded)), they are not part of the hackathon judging, and you may do them after you submit steps 1 to 21.

## Learn first

Read these before you start:

- [The FDE 2027 Master Plan: Exam 3, PCDV-F Connectors](https://agentfactory.panaversity.org/fde-2027-master-plan/#exam-3-pcdv-f-connectors). What the Connector Exam tests (chapters 12 to 20), who can take it, and what comes after it. Read [Exam 4, PCDV-F Full](https://agentfactory.panaversity.org/fde-2027-master-plan/#exam-4-pcdv-f-full) too: it adds chapters 21 to 31, which [Part II](https://github.com/panaversity/learn-self-improving-workers) of this bootcamp covers, and it is the one that prepares you for CCDV-F.
- [Developer foundations exams](https://agentfactory.panaversity.org/appendices/exams/developer-foundations/), the book's page for the PCDV-F sample exams, and on it the [PCDV-F Connector sample exam](https://agentfactory.panaversity.org/appendices/exams/developer-foundations/connector-sample-exam/). 70 questions on chapters 12 to 20 in 120 minutes, in the CCDV-F guide's eight domains, with a score for each domain and the book lesson behind every question you miss. You sit it for the first time here.
- [12.3 Permissions, and plan before you act](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/permissions-and-plan/) and [12.5 Context, sessions and choosing the effort](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/context-sessions-effort/). Domain 3 (Claude Code) asks about these more than this bootcamp's steps do.
- [16.2 Choosing the right piece](https://agentfactory.panaversity.org/building-ai-workers/skills-and-plugins/choosing-the-right-piece/). Skill, plugin, hook, subagent or command: the choice the guide's objective 3.2 tests.

**Official docs.** Keep these open while you work:

- Anthropic's [Claude Certified Developer: Foundations exam guide, version 1.1](https://cc.sj-cdn.net/instructor/6nizmqk8tpzpfjvt6qmmav7rh/public/1794946771/Claude_Certified_Developer_-_Foundations_Exam_Guide_Updated_Dec_7.pdf) (effective 7 December 2026). Read its exam details, its blueprint (eight domains, 24 objectives), section 6 "How to Prepare" and its three sample questions with their answers.
- This bootcamp's [CCDV-F skills map](../docs/ccdv-f-skills-map.md). Which objectives the bootcamp practises, in which steps, and what is left to study.
- [Vitest](https://vitest.dev/guide/) and [Zod](https://zod.dev/). For the scorer you build in instruction 4.

## Why this step matters

The exam doesn't ask you to build a server. It shows you someone else's server at the moment something goes wrong, and asks what they should do next. Three of the four choices are tempting, because each sounds like good practice: retry it, tell the model in the prompt, give it more access, switch to a bigger model. The right answer is usually the one that fixes the cause, in the place where it is enforced or read, and no more. You have made that choice many times in this bootcamp on Stockroom's server. This step teaches you to recognise it in a stranger's story.

It also makes your preparation honest. A score is evidence, like a passing test. Before you revise, you measure where you are, from two sources: the 315 practice questions in steps 1 to 21, scored by your own tool, and the book's sample exam. Revising on a feeling wastes time on what you already know.

## What you will learn

- What the Connector Exam and CCDV-F each test, how long they take, how they are scored, and how to register.
- Which of the guide's 24 objectives your fork already proves, which it proves only partly, and which you must study for Part II.
- How the exam's questions are built, and the five patterns behind the right answers.
- How to turn many small practice scores into a score for each domain, with a tool you wrote and tested.
- How to read a sample exam's results by domain, and find your weakest domains from evidence.

## What you will build

All in `step-22-know-the-exam/`:

- `work/exam-facts.md`: the facts of the Connector Exam and CCDV-F in your own words, checked against the guide and the FDE plan
- `work/blueprint.md`: the guide's 24 objectives, each with the step and file in your fork that shows it, or what you will study instead
- `work/practice-answers.md`: your answers to the practice questions in steps 1 to 21, one line per step
- `scorer/`: a small TypeScript command-line tool, with tests, that marks `practice-answers.md` against the answer keys in the step READMEs and prints a score for each domain and objective
- `work/practice-scores.md`: the scorer's output, which steps 23 and 24 add to
- `work/practice-as-the-guide-asks.md`: the guide's "How to Prepare" list, each item with your evidence, or what is left for Part II
- `work/patterns.md`: the five patterns, each with a moment from your own bootcamp work
- `work/sitting-1.png` and `work/missed.md`: the results page of your first sample exam, and the book lesson and domain of every question you missed (never the questions themselves)
- `work/baseline.md`: your starting point in every domain, and your two weakest domains
- `NOTES.md`: your sample exam score by domain, and your two weakest domains

## Key concepts

- **Scenario question:** a short situation, a question about it and four choices, of which one is right.
- **Distractor:** a wrong choice written to look right, usually because it fixes the symptom, trusts the wrong thing, or goes too far.
- **Blueprint:** the guide's list of domains and objectives, with the weight of each domain on the exam.
- **Domain score:** your percentage correct in one of the eight domains; the sample exam and the CCDV-F score report both show it.
- **Baseline:** your measured starting score in each domain, taken before you revise, so you can tell later whether revision worked.
- **Scaled score:** the CCDV-F result, from 100 to 1,000; 720 passes. It can't be worked out from a sample exam's percentage, which is why step 24 uses the sample exam's readiness gate instead.

## Outline

1. Sync your fork and start a thread.
2. Know the exams.
3. Map the blueprint to your fork.
4. Build the practice scorer.
5. Answer and score the practice questions.
6. Check the practice the guide asks for.
7. Learn how the questions think.
8. Sit the Connector sample exam.
9. Find your starting point.

## Prerequisites

- [Step 21](../step-21-capstone-mcp-app/), or at least steps 1 to 18 (the exam covers every chapter the steps draw on)
- The tools in the [main README](../README.md#prerequisites); a free account on the book's site, so your sample exam attempts are saved

## Build it with Claude Code

> 🧭 **Work with the [Panaversity AI Method](../docs/panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then check and commit as each instruction says.

Claude helps you prepare and builds the scorer with you, but it never sees a sample exam or a mock question. During the sitting, close every AI app, and never copy a sample exam question into an AI chat, now or later: record only the book lesson and the domain. Where an instruction says **without AI**, do it on your own.

**1. Sync your fork in GitHub Desktop, pull, and start a new thread for this step in your bootcamp's Claude project.**

```text
Create step-22-know-the-exam/work/ and an empty NOTES.md in step-22-know-the-exam/. This step adds no code to my MCP server and deploys nothing. Don't copy any earlier step. Don't edit any README.md.
```

**2. Know the exams.** Read the FDE plan's Exam 3 and Exam 4 sections, the Connector sample exam page, and the guide's exam details, retake policy and registration sections. Then, **without AI**, write `work/exam-facts.md`: a table with one row each for the Connector sample exam, PCDV-F Exam 3 and CCDV-F, and columns for what it tests, the number of questions, the time, the time per question, and how it is passed; for CCDV-F, also how many items are unscored, the fee, the retake waits and limit, how long the credential lasts, and how to register; and which exams you will take, in what order. Then check it:

```text
Read my step-22-know-the-exam/work/exam-facts.md. Check every figure against the CCDV-F exam guide v1.1 (I will paste its exam details, retake and registration sections) and the FDE 2027 Master Plan's Exam 3 and Exam 4 sections (https://agentfactory.panaversity.org/fde-2027-master-plan/). List anything I got wrong or left out, quoting the line it comes from. Don't edit the file: I will fix it myself.
```

Fix it yourself, and check each correction against the source.

**3. Map the blueprint to your fork.**

```text
Build step-22-know-the-exam/work/blueprint.md: one row for each of the 24 objectives in the CCDV-F guide v1.1 (I will paste its blueprint), with the domain and its weight, then columns "Evidence in my fork" (the step folder and file that shows it, from docs/ccdv-f-skills-map.md and my own step folders), "Live or read" (whether I built it or only read about it) and "If none: what I will study". Open every file you name to be sure it exists and shows what you claim; where nothing in my fork shows an objective, say so plainly and name the book chapter or Part II step that covers it. Don't invent evidence.
```

Check five rows yourself by opening the files. The guide is wider than this bootcamp: objectives such as 1.2 (Agent SDK) or 5.1 (generation mechanics) are honestly "Part II".

**4. Build the practice scorer.** Plan first, in plan mode:

```text
In step-22-know-the-exam/scorer/, build a small TypeScript command-line tool that marks my practice answers. Inputs: ../work/practice-answers.md, with one line per step such as "05: 1 B, 2 D, 3 A, ..." (a missing number means unanswered), and the "### Answers" section of every step README from step-01 to step-21, where each answer starts "**N. K.**" and names "Domain d" and an objective such as "(8.1 ...)". Output: ../work/practice-scores.md with a table by step, a table by domain (answered, right, percent, and the guide's weight), and a table by objective, plus a list of every missed question as "step, number, objective, book link" (never the question text). Use TypeScript strict mode, Zod 4 to parse and validate each answer line (reject a letter outside A to D or a number outside 1 to 15 with a clear message naming the line), no other dependencies beyond Vitest and tsx, and a package.json with "score" and "test" scripts. Write the Vitest tests first, from a small fixture README and answer file: a right answer, a wrong one, an unanswered one, a malformed line. Show me the plan before you write code.
```

Then run `npm test` and `npm run score` yourself. Mark one step by hand and check the tool agrees with you. A tool that miscounts would mislead every later decision.

**5. Answer and score the practice questions.** Every step from 1 to 21 ends with fifteen practice questions. If you wrote your answers in a step's `NOTES.md` when you did it, copy them into `work/practice-answers.md`. For every step you haven't answered, answer now, **without AI and without opening the answers**, in sittings of two steps (thirty questions, about an hour), and write the line before you open anything. Then run the scorer. In `NOTES.md`, write your three lowest domains and the objectives behind most of your misses.

**6. Check the practice the guide asks for.** The guide's section 6, "How to Prepare", asks you to build a tool-using Claude agent or workflow with custom tools or an MCP server, structured outputs, prompt caching, an evaluation against a golden set and deterministic guardrails, and to practise eight Foundations competencies. Make `work/practice-as-the-guide-asks.md`, **without AI**: one row for each element and each competency, the step and file where you did it (your MCP server, step 17's eval script, step 16's guardrails), whether you did it **live** or only **read** about it, and, for each gap, the Part II step or book chapter that covers it. Expect gaps: the Agent SDK, prompt caching, streaming and LLM-as-judge calibration are mostly Part II. Step 23 closes one gap by building it.

**7. Learn how the questions think.** Read the guide's three sample questions and their answers. Then, **without AI**, write `work/patterns.md`: for each of the five patterns below, one sentence on what it means and one moment from your own bootcamp work where you did it, with the step and file.

- **Fix the cause, not the symptom.** A retry, a bigger model or a longer timeout hides a defect that a change in the right place removes.
- **Put the fix where it is read.** The model reads tool names, descriptions, schemas and errors, so that is where tool-choice fixes go, not in a far-away system prompt.
- **Enforce in code what must always hold.** Row-level security, scopes, hooks and validation hold whatever the model is told; a sentence in a prompt does not.
- **Measure before and after.** An eval set, a test or a trace decides whether a change worked, not one good-looking run.
- **Least privilege, and identity from a trusted source.** The tenant, the user and their rights come from the verified token and the database, never from tool input, a widget or the model.

**8. Sitting 1 of the Connector sample exam.** On a day you can give it two quiet hours, close every AI app, sign in on the book's site and sit the [PCDV-F Connector sample exam](https://agentfactory.panaversity.org/appendices/exams/developer-foundations/connector-sample-exam/) in one sitting, against its 120-minute clock. Pace yourself: at question 35, about 60 minutes should have passed. Flag a question you are unsure of and come back to it at the end, rather than stalling. Save the results page as `work/sitting-1.png` and copy your score in each domain into `NOTES.md`. The results page names the lesson behind each question you missed: list those in `work/missed.md`, with the domain of each, but not the questions themselves. The book's practice target is 51 of 70 (73 percent): a study guide, not a pass mark. If you took the optional early sitting at the end of [step 10](../step-10-skills-over-mcp/#check-your-progress-the-connector-sample-exam), put its domain scores beside today's in `NOTES.md`: which domains did steps 11 to 21 move, and which didn't they? (That early sitting doesn't count toward step 24's readiness gate, which uses the sittings from this step on.)

**9. Find your starting point.**

```text
Read step-22-know-the-exam/work/practice-scores.md and the sitting 1 domain scores in step-22-know-the-exam/NOTES.md. Build work/baseline.md: one row per domain with the guide's weight, my practice-question percentage, my sitting 1 percentage, and the number of questions behind each (say "too few to judge" under five). Quote only figures that appear in those files, and don't choose my weakest domains: leave a heading "My two weakest domains" for me.
```

Under that heading, in your own words, name your **two weakest domains** and say why, where the sources disagree. A heavily weighted domain that is a little weak (Domain 2 is 20 percent) can matter more than a light one that is very weak. Step 23 starts from this file. Then review every changed file in GitHub Desktop, commit, tag and push.

## Testing targets

- The scorer's tests pass, and its result for one step matches your hand marking
- The sample exam results page, saved as `work/sitting-1.png`

## Talk it through with your teacher

Do this when the work is done, before you commit. Your agent is your teacher here: it asks, and you answer in your own words. If it doesn't start by itself, paste this:

```text
Be my teacher for this step. Ask me to explain what makes one option the best when two look right. Then ask me which domain was my weakest and what in my own fork proves that I have done that work. Don't open the sample exam or the mocks. Ask one question at a time and wait for my answer. When I'm wrong, say so plainly and give me a hint, not the answer. At the end, tell me what I understand well and one thing to go back to. Don't change any files.
```

## Practice questions

> 🖥️ **[Answer these questions on their own page](https://panaversity.github.io/learn-mcp/practice/step-22.html)**: a case stays on the screen beside its questions, and you see the answer and the reasons after each one.

> 📝 **Practice in the CCDV-F 1.1 style.** Ten questions, written like the exam's: each has four options and one right answer. The first five are on one case: read it, and look for the fact or the constraint that decides each question. The other five stand alone. Answer them on your own, without AI and without your code open, in about two minutes each. Write your answers on one line in this step's `NOTES.md` (for example `Practice: 1 B, 2 D, 3 A, …`) before you open the answers, then mark them. They were written for this bootcamp, so they are not the exam's own questions, and they aren't graded: they add nothing to this step's submission checklist. These questions were renewed on 27 December 2026, so if you answered them before that day, answer them again. If you miss one, read the book section its answer names. Add your score to `step-22-know-the-exam/work/practice-scores.md` with the others. Once you have answered on your own, you can also practise with the [practice-questions skill](../docs/practice-questions.md): ask it for `practice questions for step 22` and it asks one question at a time, marks your answer from the key and explains it, offers this step's book quiz questions, and can write new questions on the step's topics. In a class, practice questions are home work.

#### Case 1: Yarn orders by mail

> Faisalabad Yarn, a small mill in Pakistan, gets about 300 orders a day by mail. You build a job for it with Claude Code. The job sends each mail to the Claude API, checks the reply against a schema, and writes the orders into a list for the clerk.
>
> Buyers often send a second mail that changes the first, such as "Make it 40 cones, not 60." One mail in ten names no shade, and only the buyer knows which shade was meant. The clerk can phone the buyers.
>
> The project folder also holds `samples/`, with old order forms that the mill scanned for you. The mill has thrown the paper away. The scans are too large for the repository, so git ignores them, and there is no other copy.
>
> On every pull request, a script runs `claude -p --bare`, which reviews the change and writes a comment.
>
> **Constraints**
>
> 1. The mail closes at 06:30, and the list must be ready at 08:00.
> 2. At least 195 of your 200 test mails must come out right.
> 3. The mill pays for the API. It wants the lowest cost that keeps the other rules.

**1.** Today Claude Code will rename a field in twelve files of the project, and tidy up the folders. Which permission setting fits? *Choose one.*

- **A.** Bypass all approvals, on a branch that you make for this work
- **B.** Ask before every edit, move, deletion and other command
- **C.** Accept edits, moves and deletions, and ask before other commands
- **D.** Let a safety check pass most steps, and ask only about risky ones

**2.** The review misses code that mixes up kilograms and pounds. You write a rule: "Every weight is in kilograms." Where must it go, so that the review follows it? *Choose one.*

- **A.** In the `CLAUDE.md` of the repository
- **B.** In the prompt that the script sends
- **C.** In a hook in the project's settings
- **D.** In a skill in the `.claude/skills/` folder

**3.** One call after another takes too long, so you want to send several at a time. How should the job send the mails? *Choose one.*

- **A.** Side by side for the long mails, in turn for the short ones
- **B.** In groups of twenty, in the order in which the mails came in
- **C.** Side by side for different buyers, in turn for the same buyer
- **D.** Side by side for all the mails, with a limit on open calls

**4.** The schema refuses a reply, because the field `shade` is empty. What should the job do with this mail? *Choose one.*

- **A.** Fill in the shade that this buyer ordered the last time
- **B.** Put it on the clerk's list, marked as an order without a shade
- **C.** Stop the run, and report the mail before any list is made
- **D.** Send it to the model again, together with the schema's error

**5.** You try four setups on your test mails, and measure a full morning's run with each. These are your own results.

```text
setup                         right   time      cost in dollars
small model, low effort       188     15 min    1
small model, high effort      196     50 min    3
middle model, normal effort   198     30 min    7
strong model, high effort     200     110 min   25
```

Which setup should the job use? *Choose one.*

- **A.** The small model with high effort
- **B.** The small model with low effort
- **C.** The middle model with normal effort
- **D.** The strong model with high effort

#### Single questions

**6.** Two hours into a session, Claude Code repeats a mistake you corrected at the start and edits a file as if an old version were current. What is the best move? *Choose one.*

- **A.** Correct it again, and add the rule to `CLAUDE.md`
- **B.** Write a short handover, and start a new session from it
- **C.** Raise the effort level, so that it thinks for longer
- **D.** Paste the rules file into the chat as the newest message

**7.** A skill pays suppliers. Someone asks, "Remind me how the payment run works", and the agent starts the skill and pays them. The skill must stay available, but this must never happen again. What should change? *Choose one.*

- **A.** Give the skill a name that doesn't sound like a question
- **B.** Change its settings so that only a person can start it
- **C.** Add a second skill that explains the payment run
- **D.** Write "only when asked to pay" in its description

**8.** A team works in nine repositories. Every developer needs the same four skills, one connector and one hook in each of them, and the set changes about once a month. How should the team share it? *Choose one.*

- **A.** As one plugin with a version, installed by each developer
- **B.** As files in the `.claude/` folder of each repository
- **C.** As a section in the `AGENTS.md` of each repository
- **D.** As skills that each developer enables for the account

**9.** A plugin's business rule for overdue invoices changes, so the same invoice can now land in a different pile. Which version change fits? *Choose one.*

- **A.** A patch, such as 1.2.0 to 1.2.1, for a change to one rule
- **B.** No new version, because no file was added or removed
- **C.** A minor version, such as 1.2.0 to 1.3.0, for a new rule
- **D.** A major version, such as 1.2.0 to 2.0.0, for a new result

**10.** A plugin from an unknown author promises to look up invoices faster. It has two skills, and a hook that runs when a session starts. What should a developer do before the first use? *Choose one.*

- **A.** Install it in a test project, and watch it there for a week
- **B.** Check how many people use it, and how old it is
- **C.** Read the hook and its scripts, with the agent's help
- **D.** Install it for one project only, not for all of them

### Answers

<details>
<summary>Open the answers only after you have answered all ten</summary>

**1. B.** Tidying up means moving and deleting files, and git can't bring the scans back. So each of these steps should wait for your yes. It is better still to copy the scans to a safe place first. (A) puts the code at little risk, but a branch doesn't hold files that git ignores. (C) is the usual choice for routine work under git. Here part of the folder is not under git. (D) suits a longer task that you watch loosely. The check can't know that these scans have no other copy. *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [12.3 Permissions, and plan before you act, "How do I read a plan?"](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/permissions-and-plan/#how-do-i-read-a-plan)

**2. B.** With `--bare`, a run skips the project's `CLAUDE.md`, skills and hooks. The prompt is the one place in this list that it reads. (A) is the usual place for a project's rules, and your own sessions read it there. A bare run doesn't. (C) is skipped too. A hook is also for a check that code can make. (D) is skipped by a bare run as well, and a skill is for steps, not for one short rule. *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [12.8 How today's tools realize it, "The details, tool by tool"](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/both-ai-vendors/#the-details-tool-by-tool)

**3. C.** Calls can overlap only when neither needs the other's answer. A mail that changes an order needs the order from the same buyer's first mail. (A) sorts the mails by length, which says nothing about which mail needs which. (B) still puts two mails from one buyer into the same group, where they run together. (D) is right when every mail stands alone. Here a change could be read before the order that it changes. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [14.8 Async and await, "What does `await` do?"](https://agentfactory.panaversity.org/building-ai-workers/structuring-programs/async-and-await/#what-does-await-do)

**4. B.** The shade isn't in the mail, so no second call can find it. The clerk can phone the buyer, and the other orders go on. (A) turns a missing fact into a guess, and the mill might spin the wrong yarn. (C) is right when one bad row makes the whole result wrong. Here it would leave the clerk with no list at 08:00. (D) is a good repair when the model has read the mail badly. Here it would push the model to invent a shade. *Domain 6, Prompt and Context Engineering (6.3 Structured Output and Defensive Parsing). Read:* [14.6 Errors as design](https://agentfactory.panaversity.org/building-ai-workers/structuring-programs/errors-as-design/)

**5. A.** It passes 195, it ends within the 90 minutes, and it costs less than the others that pass (constraints 1 to 3). (B) costs least, but 188 is below the 195 that the job needs. (C) is faster and a little better, and it would be right if the time were shorter. Here it costs more than twice as much for nothing that the rules ask. (D) makes no mistakes, but it needs 110 minutes, and the job has 90. *Domain 5, Model Selection and Optimization (5.2 Model Tier Selection and Release Planning). Read:* [12.5 Context, sessions and choosing the effort](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/context-sessions-effort/)

**6. B.** The context is full of old versions and corrections. A new session starts clean, with the goal, the decisions and the next step from the handover. (A) is good for a rule that every later session needs. This session still holds the old file and the old mistake. (C) is right for a hard problem with a clean context. More thinking over old facts doesn't remove them. (D) puts the rule in front for a while. It also makes the full context longer. *Domain 6, Prompt and Context Engineering (6.1 Context Management for Long-Running Sessions). Read:* [12.5 Context, sessions and choosing the effort, "What can I do about it?"](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/context-sessions-effort/#what-can-i-do-about-it)

**7. B.** A setting takes the choice away from the agent, so a question can't start a payment. (A) makes a wrong match less likely, but the agent still reads the description and may start it. (C) gives such questions a better match. The agent can still choose the wrong one of the two. (D) is right for a skill that does no harm when it starts by mistake. Here it leaves the decision with the model. *Domain 3, Claude Code (3.2 Claude Code Customization and Extension). Read:* [16.4 Who starts a skill: you or the agent](https://agentfactory.panaversity.org/building-ai-workers/skills-and-plugins/commands-and-who-may-start-them/)

**8. A.** One install brings all six pieces, and a new version reaches everybody in the same way. (B) is the simplest way for one repository, and it needs no plugin. With nine, each change has to be made nine times. (C) is right for short rules that hold in every session. It can't carry a hook or a connector. (D) can bring the four skills to a person. The connector and the hook would be missing. *Domain 3, Claude Code (3.2 Claude Code Customization and Extension). Read:* [16.5 What a plugin bundles](https://agentfactory.panaversity.org/building-ai-workers/skills-and-plugins/what-a-plugin-bundles/)

**9. D.** People rely on the pile in which an invoice lands, and that has changed. The new number tells them to read the changelog first. (A) is right for a repair that brings back the promised result. Here the promise itself is new. (B) leaves users with no sign that anything has changed, and some may keep the old rule. (C) is right when something is added and all old results stay the same. *Domain 2, Applications and Integration (2.3 Configuration and SDLC Integration). Read:* [16.6 Shipping a version](https://agentfactory.panaversity.org/building-ai-workers/skills-and-plugins/shipping-a-version/)

**10. C.** A hook is a program that runs with the developer's rights, so its code has to be read before it runs. The agent can list what each part does, and the developer checks it. (A) is a good second step. The hook has already run by then, and the test project is on the same computer. (B) says something about its quality. Popular plugins can hold harmful code too. (D) is good for keeping projects tidy. In that project, the hook still has all the developer's rights. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [16.9 Installing is a trust decision, "How do I read a plugin before I install it?"](https://agentfactory.panaversity.org/building-ai-workers/skills-and-plugins/installing-is-a-trust-decision/#how-do-i-read-a-plugin-before-i-install-it)

</details>

## Submission checklist

Submit through your **fork**, following [SUBMITTING.md](../SUBMITTING.md). ⛔ Do not open a pull request to the bootcamp repo.

- [ ] `work/exam-facts.md`, written without AI and checked against the guide and the FDE plan
- [ ] `work/blueprint.md`: all 24 objectives, every named file opened and real, and every gap named honestly
- [ ] `scorer/` with passing tests, and `work/practice-answers.md` and `work/practice-scores.md` covering all 21 steps
- [ ] **Checked:** the scorer's result for one step matches your hand marking
- [ ] `work/practice-as-the-guide-asks.md` and `work/patterns.md`, written without AI, each pattern with a real step and file from your work
- [ ] `work/sitting-1.png` and `work/missed.md` (lessons and domains only, no questions)
- [ ] `work/baseline.md`, with your two weakest domains named and explained
- [ ] No sample exam question appears in any file you wrote or in any prompt
- [ ] `NOTES.md`: your sample exam score by domain, your two weakest domains, and how many hours the step took you
- [ ] **[Reflection](../docs/take-charge-of-your-own-learning.md#after-each-step-reflect):** `NOTES.md` ends with three lines in your own words: what you learned, what was hard and how you got past it, and what you will learn next on your own
- [ ] Tagged `step-22-done` and pushed (in GitHub Desktop: **History**, right-click the commit, **Create Tag…**, then **Push origin**)

## References

- Anthropic's [CCDV-F exam guide, version 1.1](https://cc.sj-cdn.net/instructor/6nizmqk8tpzpfjvt6qmmav7rh/public/1794946771/Claude_Certified_Developer_-_Foundations_Exam_Guide_Updated_Dec_7.pdf)
- The book's [Developer foundations exams](https://agentfactory.panaversity.org/appendices/exams/developer-foundations/) and its [PCDV-F Connector sample exam](https://agentfactory.panaversity.org/appendices/exams/developer-foundations/connector-sample-exam/)
- [The FDE 2027 Master Plan](https://agentfactory.panaversity.org/fde-2027-master-plan/)
- This bootcamp's [CCDV-F skills map](../docs/ccdv-f-skills-map.md)

---

← [Step 21: Capstone: A Complete MCP App for a Real Client](../step-21-capstone-mcp-app/) · [Roadmap](../README.md#roadmap) · [Step 23: Revise Your Weak Domains](../step-23-revise-weak-domains/) →
