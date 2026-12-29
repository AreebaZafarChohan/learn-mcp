# Class 15: Get exam-ready

**Steps:** [Step 22](../../step-22-know-the-exam/README.md), [Step 23](../../step-23-revise-weak-domains/README.md), [Step 24](../../step-24-timed-practice/README.md) · **3 hours** · [week by week](README.md) · [the semester timetable](../semester-edition.md)

**The job.** Building the server was the foundation; the exam also needs you to read a short scenario about someone else's server and choose the best next step, fast, with no AI. In class you learn the exams and how their questions think, map the blueprint to your fork, build the scorer, and sit the book's Connector sample exam for the first time. Then the work spreads over at least two weeks at home, because sittings are at least three days apart: fault drills on throwaway branches of your own server, sittings until you meet the readiness gate, and the two mocks. The checking you learn: a score is evidence like a passing test, so every score in `trend.md` matches its screenshot or the scorer's output.

> This page is your workspace for the class: start here, work down it, and tick the boxes at the end. Every prompt you need today is below, copied from the steps; the step READMEs stay the reference for the reading, the full checklists and anything this page doesn't cover.

**Before class: read in the book** (at home, so class time goes on building). Read the starred lesson at least; the rest are each step's *Learn first* lessons.

⭐ **If you read only one:** [Developer foundations exams](https://agentfactory.panaversity.org/appendices/exams/developer-foundations/), because class 15 prepares you for PCDV-F's Connector Exam, and this page lists its sample exams.

- **Step 22:** [The FDE 2027 Master Plan: Exam 3, PCDV-F Connectors](https://agentfactory.panaversity.org/fde-2027-master-plan/#exam-3-pcdv-f-connectors), [Exam 4, PCDV-F Full](https://agentfactory.panaversity.org/fde-2027-master-plan/#exam-4-pcdv-f-full), [Developer foundations exams](https://agentfactory.panaversity.org/appendices/exams/developer-foundations/), [PCDV-F Connector sample exam](https://agentfactory.panaversity.org/appendices/exams/developer-foundations/connector-sample-exam/), [12.3 Permissions, and plan before you act](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/permissions-and-plan/), [12.5 Context, sessions and choosing the effort](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/context-sessions-effort/), [16.2 Choosing the right piece](https://agentfactory.panaversity.org/building-ai-workers/skills-and-plugins/choosing-the-right-piece/).
- **Step 23:** [13.10 When it breaks: reading an error](https://agentfactory.panaversity.org/building-ai-workers/programming-fundamentals/reading-an-error/), [13.11 Tests first: the TDG loop](https://agentfactory.panaversity.org/building-ai-workers/programming-fundamentals/tests-first/), [15.7 Checks that block](https://agentfactory.panaversity.org/building-ai-workers/code-review/checks-that-block/), [16.3 Writing a skill with the expert](https://agentfactory.panaversity.org/building-ai-workers/skills-and-plugins/writing-a-skill-with-the-expert/), [16.4 Who starts a skill: you or the agent](https://agentfactory.panaversity.org/building-ai-workers/skills-and-plugins/commands-and-who-may-start-them/).
- **Step 24:** [PCDV-F Connector sample exam](https://agentfactory.panaversity.org/appendices/exams/developer-foundations/connector-sample-exam/), [The FDE 2027 Master Plan: Exam 3](https://agentfactory.panaversity.org/fde-2027-master-plan/#exam-3-pcdv-f-connectors), [Exam 4](https://agentfactory.panaversity.org/fde-2027-master-plan/#exam-4-pcdv-f-full), [17.6 How do you trust a connector an agent wrote?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/specify-generate-verify/).

**New words:** **domain**, one of the exam guide's eight areas, such as Tools and MCP or Security and Safety; **blueprint**, the guide's 24 objectives, each mapped to evidence in your fork; **sitting**, one timed attempt at an exam, with no AI; **fault drill**, Claude plants one fault on a throwaway branch of your server; you diagnose it without AI from its symptoms; **readiness gate**, two sittings in a row at 85 percent or better, with no domain below 75 percent; **mock**, a fixed 70-question practice exam of questions you have never seen.

**By the end of this class, you can:**

- explain what PCDV-F's Connector Exam and CCDV-F test, map the blueprint to your fork, and score your practice answers by domain with a scorer you built
- raise your weakest domains by breaking and fixing your own server in fault drills
- meet the sample exam's readiness gate, sit two mocks, and decide from the evidence which exam to book and when

**Have open:** your Claude project (a new thread for each step), GitHub Desktop and a terminal. Close every AI app before the timed sitting.

**What you'll make** (some of it is finished at home):

*Step 22: Know the Exam*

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

*Step 23: Revise Your Weak Domains*

All in `step-23-revise-weak-domains/`:

- `work/revision-plan.md`: your weak objectives, each with the lessons, the drills that test it, and your scores before and after
- `work/drills/`: for each drill, the sealed answer Claude wrote when it planted the fault (`drill-NN-answer.md`) and the test you wrote (`drill-NN.test.ts`)
- `work/drills.md`: your drill log: symptom, your diagnosis, time taken, whether you were right, the fix, the test
- `work/guide-gap.md`: one gap from step 22's `practice-as-the-guide-asks.md`, closed by building it, with the evidence
- `work/my-questions.md`: ten exam-style questions you wrote on your weakest domains, with your keys checked against the book
- `work/pace-drill.md`: a timed drill of twenty questions, with your time for each block of five
- `NOTES.md`: what moved, what didn't, and what you will watch for in step 24

*Step 24: Timed Practice and Booking*

All in `step-24-timed-practice/`:

- `work/exam-plan.md`: your plan for exam day, in your own words
- `work/sitting-2.png` (and `sitting-3.png` and so on, if you need more): the results page of each sitting in this step
- `work/trend.md`: every sitting's score overall and in each domain, from sitting 1 on, with what you revised between them, and both mocks
- `work/mock/` and `work/mock-b/`: your answers to each mock (`my-answers.md`) and your `review.md`: the scorer's marking, your score in each domain, and any key you disagree with
- `NOTES.md`: the note for Stockroom, with your booking decision

## The plan for the 3 hours

| Start | Do | Where | Done when |
| --- | --- | --- | --- |
| 0:00 | Recall, then the concept talk: the exam, its domains, and how its questions think | — | — |
| 0:15 | Sync, the exams, the blueprint mapped to your fork | Step 22, instructions 1 to 3 | `work/blueprint.md` started |
| 0:55 | Build the practice scorer | Step 22, instruction 4 | Its tests pass |
| 1:25 | How the questions think, and a fault drill demonstrated on one student's server | Step 22, instruction 7 | — |
| 1:45 | Sitting 1 of the Connector sample exam, timed, every AI app closed | Step 22, instruction 8 | `work/sitting-1.png` saved |
| 2:50 | Check and commit | Done today when | Pushed |

The times are a plan, not a rule: if a block runs over, finish its checks and move the next block home.

## Today, step by step

### Step 22: Know the Exam

Today: instructions 1, 2, 3, 4, 7 and 8, in this order. The [step itself](../../step-22-know-the-exam/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** Stockroom will pay for one exam attempt for its FDE, so it wants you to book only when you are ready. Before you revise anything, it wants the facts: what the exam tests, what your fork already proves, and a measured starting score in every domain.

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

**7. Learn how the questions think.** Read the guide's three sample questions and their answers. Then, **without AI**, write `work/patterns.md`: for each of the five patterns below, one sentence on what it means and one moment from your own bootcamp work where you did it, with the step and file.

- **Fix the cause, not the symptom.** A retry, a bigger model or a longer timeout hides a defect that a change in the right place removes.
- **Put the fix where it is read.** The model reads tool names, descriptions, schemas and errors, so that is where tool-choice fixes go, not in a far-away system prompt.
- **Enforce in code what must always hold.** Row-level security, scopes, hooks and validation hold whatever the model is told; a sentence in a prompt does not.
- **Measure before and after.** An eval set, a test or a trace decides whether a change worked, not one good-looking run.
- **Least privilege, and identity from a trusted source.** The tenant, the user and their rights come from the verified token and the database, never from tool input, a widget or the model.

**8. Sitting 1 of the Connector sample exam.** On a day you can give it two quiet hours, close every AI app, sign in on the book's site and sit the [PCDV-F Connector sample exam](https://agentfactory.panaversity.org/appendices/exams/developer-foundations/connector-sample-exam/) in one sitting, against its 120-minute clock. Pace yourself: at question 35, about 60 minutes should have passed. Flag a question you are unsure of and come back to it at the end, rather than stalling. Save the results page as `work/sitting-1.png` and copy your score in each domain into `NOTES.md`. The results page names the lesson behind each question you missed: list those in `work/missed.md`, with the domain of each, but not the questions themselves. The book's practice target is 51 of 70 (73 percent): a study guide, not a pass mark. If you took the optional early sitting at the end of [step 10](../../step-10-skills-over-mcp/#check-your-progress-the-connector-sample-exam), put its domain scores beside today's in `NOTES.md`: which domains did steps 11 to 21 move, and which didn't they? (That early sitting doesn't count toward step 24's readiness gate, which uses the sittings from this step on.)

## Done today when

Tick each box before you leave. A box you can't tick is the first thing you do at home.

- [ ] The scorer's tests pass
- [ ] Sitting 1 is done, timed, without AI, and its screenshot is saved
- [ ] No sample exam question appears in any file you wrote or any prompt
- [ ] The work-checker skill has checked each step you worked on (`Use the work-checker skill to check my step NN before I commit.`)
- [ ] Today's work committed and pushed in GitHub Desktop

**Commit before you leave.** Ask the work-checker skill, in your step's thread, to check each step you worked on; anything it lists that you finish at home is fine. Then review **Changes** in GitHub Desktop, make one commit for today's work, naming the steps in its summary, and push. You tag a step `step-NN-done` when it is finished, usually at home.

## Home work after class 15

Plan about 25 to 31 hours, over at least two weeks. Short of time? See [what to cut first](../semester-edition.md#your-home-work-budget). Each prompt below is exact: copy it as it is.

**1. Finish the work.** Step 22: instruction 5 (answer and score the practice questions: the practice-questions skill has written each step's `Practice:` line), instruction 6 (the practice the guide asks for), instruction 9 (your starting point), tag `step-22-done` and push. Step 23: all of step 23: the revision plan, the fault drills, the Domain 3 drills, one guide gap built, your own questions and the pace drill, tag `step-23-done` and push. Step 24: all of step 24: your exam-day plan, the sittings until the gate is met, Mock A and Mock B at least three days apart, in the practice-questions skill's timed mode or on paper (Mock B supervised if your instructor runs a sitting), and the booking decision, tag `step-24-done` and push.

**2. Practice questions,** on their own pages: [step 22](https://panaversity.github.io/learn-mcp/practice/step-22.html), [step 23](https://panaversity.github.io/learn-mcp/practice/step-23.html) and [step 24](https://panaversity.github.io/learn-mcp/practice/step-24.html). Answer each one on your own first, then read the answer and the reasons. At the end, copy the `Practice:` line into the step's `NOTES.md`.

Or answer them in the **chat tab** of Claude Desktop with the practice-questions skill, when you want to ask about an answer. Each is shown one at a time; answer it on your own first, then Claude tells you if you were right, explains why, and answers your questions. At the end it gives you each step's `Practice:` line for its `NOTES.md`, which step 22's scorer reads.

```text
Practice questions for class 15.
```

**Mock A and Mock B** (step 24, instruction 6), each in one sitting of 120 minutes, Mock B at least three days after Mock A. Sit each on its own page ([Mock A](https://panaversity.github.io/learn-mcp/practice/mock-a.html), [Mock B](https://panaversity.github.io/learn-mcp/practice/mock-b.html)), with every AI app closed: it runs the clock, shows no answers until you finish, and gives you the lines for your answers file. Or start each in a new chat with the practice-questions skill: it shows one question at a time, records your answer and gives no verdict and no help until you finish, then marks the sitting and goes through what you missed. Save the answers file it gives you as `step-24-timed-practice/work/mock/my-answers.md` (Mock B: `work/mock-b/`), where your scorer reads it. Or sit it on paper, with every AI app closed. Never paste a mock question into a chat yourself.

```text
Mock A
```

```text
Mock B
```

**3. Your notes and reflection.** Fill in each step's `NOTES.md` ([the layout](../notes-template.md)): the live `/mcp` URL first, your route and your hours, what the step asks for in it, and your reflection last: what you learned, what was hard and how you got past it, and what you will learn next on your own.

**4. Check each step before you commit it,** in that step's thread in your Claude project. Fix what it lists, then commit, tag the finished step `step-NN-done` and push in GitHub Desktop:

```text
Use the work-checker skill to check my step 22 before I commit.
Use the work-checker skill to check my step 23 before I commit.
Use the work-checker skill to check my step 24 before I commit.
```

**5. Submit milestone 7,** last, once everything above is committed, tagged and pushed: update the [form](https://forms.gle/u1m8F7UjDJxk3J9M6) with your fork's URL, `24` as the last step you completed and your step 21 server's live URL ([SUBMITTING, section 8](../../SUBMITTING.md#8-submit-your-work)).

**Claude plan:** Claude Pro (Claude Code) for the scorer and the drills. The guide gap in step 23 needs a Claude API key and costs a few cents. **Free route:** build the scorer and run the drills with your free agent; write the guide gap's code, mark it *not run*, and explain from the docs what the output would show.

---

← [Class 14](class-14.md) · [All classes](README.md)
