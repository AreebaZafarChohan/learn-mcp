# Your class, week by week

> 📘 **Start of the semester? Set up first with the [Student Guide](../student-guide.md#start-here-at-the-start-of-the-semester).** It covers what you need, Step 00, how classes work, the free route, grading and the rules. Come back here every week after that.

**This is the page you come back to every week of the semester.** Bookmark it. Everything for each class starts here.

Each class has a **workspace**: one page you work down in class, with the book lessons to read before it, the job, the new words, what you'll make, a time plan for the 3 hours, every instruction and prompt for today copied from the steps, the boxes to tick before you leave, and the home work with its exact prompts. The step READMEs stay the reference. The times are a plan, not a rule: if a block runs over, finish its checks and move the next block home.

## Every week, the same rhythm

1. **Before class, read.** Each workspace starts with **Before class: read in the book**: the one lesson to read if you read only one, then the steps' other *Learn first* lessons. Class time goes on building, not on reading.
2. **In class, work down the workspace.** Start a new thread for each step in your Claude project, type `Teach me step 05` (with your step's number), go through the day's prompts with Claude, read every plan before you approve it, and check the result in the MCP Inspector and in Claude. Some classes add a client role-play, an AI-free challenge or a defence rehearsal.
3. **Before you leave, check and commit.** Ask the work-checker skill, in each step's thread, to check the step, then commit and push in GitHub Desktop. Claude never commits for you.
4. **At home, follow "Home work after class N"** at the bottom of the workspace: finish the step (the ChatGPT test and the screenshots are usually home work), the practice questions on [their own pages](https://panaversity.github.io/learn-mcp/practice/) or with the practice-questions skill, `NOTES.md` and your reflection, a check of each step before you commit it, the `step-NN-done` tag, and the reading for the next class. Plan about 5 to 8 hours a week; weeks 8, 10, 12 and 13 are heavier, and the capstone and the exam weeks need more ([your home work budget](../semester-edition.md#your-home-work-budget), with what to cut first when you are short of time).

## The classes

| Class | Steps | Workspace | Submit after it |
| --- | --- | --- | --- |
| 1 | 00, 01 | [Class 1: Get set up and ship your first MCP server](class-01.md) |   |
| 2 | 02, 03 | [Class 2: Tools the model calls correctly](class-02.md) |   |
| 3 | 04 | [Class 3: Sign-in, companies and roles](class-03.md) | Milestone 1 (defence 1) |
| 4 | 05 | [Class 4: A real business database](class-04.md) |   |
| 5 | 06 | [Class 5: Production data and row-level security](class-05.md) |   |
| 6 | 07 | [Class 6: Many companies, one server](class-06.md) |   |
| 7 | 08 | [Class 7: Search by meaning that cites or abstains](class-07.md) | Milestone 2 (defence 2) |
| 8 | 09, 10 | [Class 8: Screens in the chat and skills from the server](class-08.md) | Milestone 3 (defence 3) |
| 9 | 11, 12 | [Class 9: Per-user state and background imports](class-09.md) |   |
| 10 | 13, 14, 15 | [Class 10: Durable jobs, Tasks and Events](class-10.md) | Milestone 4 (defence 4) |
| 11 | 16 | [Class 11: Harden the server](class-11.md) |   |
| 12 | 17, 18 | [Class 12: Test, evaluate, observe and release](class-12.md) | Milestone 5 (defence 5) |
| 13 | 19, 20 | [Class 13: An intent-driven dashboard you can charge for](class-13.md) |   |
| 14 | 21 | [Class 14: Capstone: a complete MCP app for a client](class-14.md) | Milestone 6 (defence 6) |
| 15 | 22, 23, 24 | [Class 15: Get exam-ready](class-15.md) | Milestone 7 (exam ready) |

The [semester timetable](../semester-edition.md#fifteen-classes) gives each step's instruction numbers in class and at home, and each class's total work.

## Your two skills

Both come with your fork, in [`skills/`](../../skills/). You add them to your Claude account once, at the start of the semester ([Step 00, instruction 2](../../step-00-readiness-check/README.md#build-it-with-claude-code)). Then you use them every week:

- **work-checker** checks a step before you commit it, in the step's thread: `Use the work-checker skill to check my step 05 before I commit.` ([how it works](../work-checker.md))
- **practice-questions** asks you a class's or a step's practice questions one at a time, gives the verdict after you answer, and explains it, in the chat tab: `Practice questions for class 4.` ([how it works](../practice-questions.md)). It can also run step 24's Mock A and Mock B as timed sittings with no help until the end (or you sit them on paper), but never the book's sample exam.

## Submitting and grading

Each finished step is tagged `step-NN-done` in GitHub Desktop and pushed, and graded out of 10 ([SUBMITTING, section 9](../../SUBMITTING.md#9-how-each-step-is-graded)). In a class you submit after each milestone, as the table above shows: update the [form](https://forms.gle/u1m8F7UjDJxk3J9M6) with your fork's URL, the last step you completed and its live server URL ([section 8](../../SUBMITTING.md#8-submit-your-work)). The six project defences, recorded at home in one take, are pass or fail ([section 10](../../SUBMITTING.md#10-defend-your-project)). Write `Route: Semester edition` near the top of each step's `NOTES.md` ([the layout](../notes-template.md)).

## If you're stuck, behind or away

- **Stuck:** ask Claude in your step's thread, then your study buddy, then your instructor. The Student Guide has a [prompt that asks Claude to teach you rather than do the work](../student-guide.md#if-you-get-stuck-or-fall-behind).
- **Missed a class:** finish the missed step at home from its workspace before the next class, because every step starts from a copy of the one before it, and tell your instructor ([If you miss a class](../semester-edition.md#if-you-miss-a-class)).
- **Go straight to your instructor, not Claude,** if a key or password may have been exposed, if your setup still fails after a second try, or if something touches grading or the exam rules.

**Every class, in one line:** read at home, then in class work down the class's workspace: build the step with Claude in its own thread, check it in the Inspector and in Claude, and commit and push before you leave. At home, follow the workspace's home work: finish the step and test it in ChatGPT, answer the practice questions on your own before you see each answer, write `NOTES.md` and your reflection, check the step with the work-checker skill, then tag and push.

## The Student Guide

For anything that isn't about this week's class, see the [Student Guide](../student-guide.md): [how every class works](../student-guide.md#how-every-class-works), [the free route](../student-guide.md#the-free-route-step-by-step), [exam practice](../student-guide.md#exam-style-practice-scenario-based-mcqs), [the fifteen classes in short](../student-guide.md#part-2-the-15-classes), [grading and submission](../student-guide.md#grading-and-submission), [the rules](../student-guide.md#rules) and [what you need](../student-guide.md#what-you-need).
