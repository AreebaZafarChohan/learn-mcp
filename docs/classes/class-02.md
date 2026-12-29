# Class 2: Tools the model calls correctly

**Steps:** [Step 02](../../step-02-tool-design/README.md), [Step 03](../../step-03-resources-and-prompts/README.md) · **3 hours** · [week by week](README.md) · [the semester timetable](../semester-edition.md)

**The job.** Stockroom's first feature is account notes for sales reps, and a wrong tool call in front of a customer's staff costs trust. You copy step 1 as the bootcamp's copying rules say, build the notes toolset in Workers KV, and add structured output, annotations and useful errors. Then you build a deliberately bad version of the same tools and watch the model pick the wrong one. In step 03 the same notes become resources and a prompt. The checking you learn: read every schema and description yourself, and judge a tool by what the model actually calls in Claude and ChatGPT, not by what the code looks like.

> This page is your workspace for the class: start here, work down it, and tick the boxes at the end. Every prompt you need today is below, copied from the steps; the step READMEs stay the reference for the reading, the full checklists and anything this page doesn't cover.

**Before class: read in the book** (at home, so class time goes on building). Read the starred lesson at least; the rest are each step's *Learn first* lessons.

⭐ **If you read only one:** [17.2 How does the model pick the right tool?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/a-tool-is-its-description/), because class 2 is about writing tools the model chooses correctly, and this lesson shows that a tool's description is a prompt.

- **Step 02:** [17.2 How does the model pick the right tool?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/a-tool-is-its-description/), [17.3 What should a tool say when it fails?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/errors-that-say-what-to-do-next/), [14.5 What a schema holds, and what it lets through](https://agentfactory.panaversity.org/building-ai-workers/structuring-programs/schema-rules/), [17.4 What if a different copy answers the next call?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/stateless-servers/), [17.7 What if a record tells the AI what to do?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/untrusted-output/).
- **Step 03:** [17.1 How does an AI app ask a connector for help?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/mcp-in-one-picture/), [Field guide F8, The protocol in detail](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#f8-the-protocol-in-detail), [17.2 How does the model pick the right tool?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/a-tool-is-its-description/). Optional: [20.11 How does a skill travel with the connector?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/skills-that-travel-with-the-server/).

**New words:** **tool description**, the text the model reads to decide whether to call a tool, so it is written as a prompt; **input schema**, the Zod 4 rules for a tool's input: required fields, enums and length limits; **structured output**, a typed result returned beside a short text summary; **annotations**, hints such as `readOnlyHint` and `destructiveHint` that tell the AI app which tools are safe; **Workers KV**, Cloudflare's key-value store, which holds the notes in steps 2 to 4; **resource**, data with a fixed address, such as `note://{id}`, that the AI app can read and attach; **prompt**, a ready-made message template that a person picks, often from a slash menu.

**By the end of this class, you can:**

- design tools with clear names, descriptions written for the model, tight Zod schemas, structured output, correct annotations and errors that say what to do next
- show, with a badly designed and a well-designed version of the same tools, how the design changes which tool the model picks
- publish data as resources and one prompt, and explain when a feature should be a tool, a resource or a prompt

**Have open:** your Claude project (a new thread for each step), GitHub Desktop, a terminal for secrets, the MCP Inspector and claude.ai or Claude Desktop.

**What you'll make** (some of it is finished at home):

*Step 02: Designing Good Tools*

We refactor the step 1 server into a small "notes" toolset (`list_notes`, `get_note`, `create_note`, `delete_note`) stored in Cloudflare Workers KV, then compare a badly designed version against a well-designed one.

*Step 03: Resources and Prompts: The Other Two MCP Primitives*

The step 2 notes server, now also listing each note as a resource (`note://{id}`, with the note's text as its content) and offering one prompt, `summarize_notes` (optionally for a tag). The notes tools stay, so the same data is reachable all three ways.

## The plan for the 3 hours

| Start | Do | Where | Done when |
| --- | --- | --- | --- |
| 0:00 | Recall, then the concept talk: a tool's description is a prompt | — | — |
| 0:15 | Copy, review the tools, and build the notes toolset | Step 02, instructions 1 to 3 | The notes tools run in the Inspector |
| 1:00 | Structured output, annotations and useful errors | Step 02, instructions 4 and 5 | Each tool returns structured content and a clear error |
| 1:35 | Client role-play | Below | You can name what the sales manager needs |
| 1:45 | The bad-versus-good comparison, and the tool-selection test in Claude | Step 02, instructions 6 and 7 | Claude picks the right tool for each request |
| 2:30 | Start step 03: copy and plan | Step 03, instructions 1 and 2 | You have read and approved the plan |
| 2:50 | Check and commit | Done today when | Pushed |

The times are a plan, not a rule: if a block runs over, finish its checks and move the next block home.

## Today, step by step

### Step 02: Designing Good Tools

Today: instructions 1 to 7, in this order. The [step itself](../../step-02-tool-design/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** Stockroom's first feature is account notes for its customers' sales reps ("called Ali at Karachi Foods, wants a price list on Friday"). Before any of it is real data, Stockroom wants notes tools the model calls correctly every time, because a wrong call in front of a customer's staff costs trust.

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 1 code into `step-02-tool-design/`.**

```text
Copy my step-01 code into step-02-tool-design/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-02 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Review how the tools are defined today.**

```text
Read the project in step-02-tool-design/ and summarize how the tools are defined today. Then use the build-mcp-server skill's tool-design guidance to list what makes a well-designed MCP tool.
```

**3. Build the notes toolset.**

```text
Replace the demo tools with a notes toolset: list_notes, get_note, create_note and delete_note. Store the notes in a Workers KV namespace bound as NOTES, not in the Worker's memory, and explain why memory would fail once the server is online. Give me the cf command to create the namespace (cf kv namespaces create) and add the binding to cloudflare.config.ts. Use precise input schemas (required fields, string limits, enums where it makes sense) and descriptions that tell the model when to use each tool.
```

**4. Add structured output and annotations.**

```text
Make each tool return structured content alongside a short human-readable text summary. Add tool annotations: mark the read tools readOnlyHint and delete_note destructiveHint. Explain how Claude and ChatGPT use these hints.
```

**5. Make errors useful.**

```text
Review error handling. When a note isn't found or the input is invalid, return a clear, recoverable error message the model can act on instead of throwing.
```

**6. Compare a bad design with a good one.**

```text
Create a deliberately badly designed version of one tool in a separate file (vague name, loose schema, no description), and write a short markdown comparison explaining why the good version gets called correctly more often.
```

**7. Deploy and test tool selection.**

```text
Deploy, then give me five realistic prompts to try in Claude and ChatGPT that check the model picks the right notes tool each time. Word them the way a user would, without naming any tool, and if a tool is never picked, tell me which words in its name or the start of its description to change.
```

### Step 03: Resources and Prompts: The Other Two MCP Primitives

Today: instructions 1 and 2, in this order. The [step itself](../../step-03-resources-and-prompts/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** Reps want to attach an account's notes to a chat, and managers want one ready-made way to ask for a summary of the week's notes. That is a resource and a prompt, not another tool.

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 2 code into `step-03-resources-and-prompts/`.**

```text
Copy my step-02 code into step-03-resources-and-prompts/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-03 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Switch to plan mode and plan the change.**

```text
Read the build-mcp-server skill's resources-and-prompts reference and the MCP resources and prompts docs linked in this step. Explain the three MCP primitives and who controls each. Then plan how this notes server should expose notes as resources and offer one prompt, summarize_notes.
```

### 🎭 Client role-play (10 minutes)

Your buddy plays a sales manager at one of Stockroom's customers; ask questions until you know what they need from the notes tools, then compare it with what you built.

## Done today when

Tick each box before you leave. A box you can't tick is the first thing you do at home.

- [ ] Every notes tool has a clear name, description, tight Zod schema and correct annotations
- [ ] A wrong input returns an error the model can recover from
- [ ] Claude chooses the right notes tool in the selection test
- [ ] Step 03's plan is approved
- [ ] The work-checker skill has checked each step you worked on (`Use the work-checker skill to check my step NN before I commit.`)
- [ ] Today's work committed and pushed in GitHub Desktop

**Commit before you leave.** Ask the work-checker skill, in your step's thread, to check each step you worked on; anything it lists that you finish at home is fine. Then review **Changes** in GitHub Desktop, make one commit for today's work, naming the steps in its summary, and push. You tag a step `step-NN-done` when it is finished, usually at home.

## Home work after class 2

Plan about 4 to 6 hours. Short of time? See [what to cut first](../semester-edition.md#your-home-work-budget). Each prompt below is exact: copy it as it is.

**1. Finish the work.** Step 02: the ChatGPT half of instruction 7's test, both screenshots, tag `step-02-done` and push. Step 03: instructions 3 to 6 (resources, the prompt, tool, resource or prompt, deploy and test in both clients), screenshots, tag `step-03-done` and push.

**2. Practice questions,** on their own pages: [step 2](https://panaversity.github.io/learn-mcp/practice/step-02.html) and [step 3](https://panaversity.github.io/learn-mcp/practice/step-03.html). Answer each one on your own first, then read the answer and the reasons. At the end, copy the `Practice:` line into the step's `NOTES.md`.

Or answer them in the **chat tab** of Claude Desktop with the practice-questions skill, when you want to ask about an answer. Each is shown one at a time; answer it on your own first, then Claude tells you if you were right, explains why, and answers your questions. At the end it gives you each step's `Practice:` line for its `NOTES.md`, which step 22's scorer reads.

```text
Practice questions for class 2.
```

Want more? The book's own lesson quizzes for the same steps:

```text
Use the practice-questions skill for the book's questions for step 02.
Use the practice-questions skill for the book's questions for step 03.
```

**3. Your notes and reflection.** Fill in each step's `NOTES.md` ([the layout](../notes-template.md)): the live `/mcp` URL first, your route and your hours, what the step asks for in it, and your reflection last: what you learned, what was hard and how you got past it, and what you will learn next on your own.

**4. Check each step before you commit it,** in that step's thread in your Claude project. Fix what it lists, then commit, tag the finished step `step-NN-done` and push in GitHub Desktop:

```text
Use the work-checker skill to check my step 02 before I commit.
Use the work-checker skill to check my step 03 before I commit.
```

**5. Read for the next class:** the lessons under **Before class** on [class 3](class-03.md)'s page.

**Claude plan:** Claude Pro (Claude Code). Workers KV is on Cloudflare's free plan. **Free route:** your free agent and the free plans of claude.ai and ChatGPT. On free claude.ai, remove step 01's connector before you add step 02's.

---

← [Class 1](class-01.md) · [All classes](README.md) · [Class 3](class-03.md) →
