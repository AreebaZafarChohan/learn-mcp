# Class 9: Per-user state and background imports

**Steps:** [Step 11](../../step-11-durable-objects/README.md), [Step 12](../../step-12-queues/README.md) · **3 hours** · [week by week](README.md) · [the semester timetable](../semester-edition.md)

**The job.** Reps build an order over several messages, one customer's script once hammered the write tools, and new customers arrive with years of orders in a CSV file. In step 11 a Durable Object per user holds a draft order and an exact rate limit. In step 12 a tool hands a bulk import to a queue and answers straight away, while the same Worker imports the rows in batches. The checking you learn: send the same message twice and prove nothing is written twice, and remove a user mid-import to prove the rest is refused.

> This page is your workspace for the class: start here, work down it, and tick the boxes at the end. Every prompt you need today is below, copied from the steps; the step READMEs stay the reference for the reading, the full checklists and anything this page doesn't cover.

**Before class: read in the book** (at home, so class time goes on building). Read the starred lesson at least; the rest are each step's *Learn first* lessons.

⭐ **If you read only one:** [17.4 What if a different copy answers the next call?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/stateless-servers/), because class 9 adds state and background work to a stateless server, and this lesson explains why memory can't hold it.

- **Step 11:** [17.4 What if a different copy answers the next call?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/stateless-servers/), [17.9 How do you charge for a connector?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/charging-for-a-connector/), [18.11 Can one company's answer reach another by accident?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/one-order-slip-per-request/). Optional: [19.9 What if the last call's company is still set?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/one-company-per-transaction/).
- **Step 12:** [17.4 What if a different copy answers the next call?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/stateless-servers/), [17.3 What should a tool say when it fails?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/errors-that-say-what-to-do-next/), [19.17 What if the database is slow or asleep?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/a-database-behind-a-stateless-server/), [19.6 How do you change tables that are in use?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/changing-the-tables-safely/), [14.8 Async and await](https://agentfactory.panaversity.org/building-ai-workers/structuring-programs/async-and-await/).

**New words:** **Durable Object**, one named object with its own storage; every request for that name reaches the same object; **strong consistency per key**, reads always see the latest write for that object; **alarm**, a timer a Durable Object sets to wake itself, for example to clear an old draft; **queue**, a list of messages a tool puts work on, consumed in the background in batches; **at-least-once delivery**, a message may arrive twice, so every write must be safe to repeat; **dead-letter queue**, where messages go after repeated failures, to be looked at by a person; **authority at run time**, re-checking a user's current membership and role right before a background write.

**By the end of this class, you can:**

- keep a draft order and an exact per-user rate limit in a Durable Object named from the company and user, never from tool input
- hand a bulk CSV import to Cloudflare Queues, with batches, retries, idempotent writes and a dead-letter queue
- carry the tenant envelope on every message and refuse the remaining batches when the user is removed mid-import

**Have open:** your Claude project (a new thread for each step), GitHub Desktop, a terminal for secrets, the MCP Inspector, claude.ai or Claude Desktop and the Neon console.

**What you'll make** (some of it is finished at home):

*Step 11: Per-User State with Durable Objects*

A `UserState` Durable Object, one per signed-in user, that holds a draft order and a rate-limit counter. New tools `add_to_draft`, `view_draft`, `clear_draft` and `submit_draft` build an order over several calls, and `submit_draft` writes it to Neon through `create_order`. Every write tool checks the user's rate limit first, and an alarm clears drafts left untouched for a day.

*Step 12: Background Work with Queues*

A `bulk_import_orders` tool that accepts CSV data, validates its header, splits the rows into batches and puts them on a `learn-mcp-step-12-order-imports` queue, then returns an import ID. The Worker's queue consumer inserts each batch into Neon for the signed-in user, keyed by import ID and row number so retries are safe. A `get_import_status` tool reports rows done, rows failed and why, read from an `imports` table in Neon.

> **Looking ahead: file uploads.** In this step the CSV travels as text inside the tool call, so it passes through the model's context and has to stay small. MCP's [File Uploads extension](https://github.com/modelcontextprotocol/experimental-ext-file-uploads) is an experimental draft (November 2026) in which the server gives the client an upload target, typically a pre-signed URL, and the client sends the file there directly over HTTPS, so the bytes never pass through the model. Anthropic has said Claude will support it soon, first with a few launch partners. Keep this step's size limit, and note in NOTES.md how `bulk_import_orders` would change once clients support uploads, for example a pre-signed upload to Cloudflare R2 under an `org:<orgId>:` key.

## The plan for the 3 hours

| Start | Do | Where | Done when |
| --- | --- | --- | --- |
| 0:00 | Recall, then the concept talk: state that can't live in memory; work after the request | — | — |
| 0:15 | Copy, plan, create and bind the Durable Object | Step 11, instructions 1 to 3 | Objects named `org:<orgId>:user:<userId>` |
| 0:55 | Draft order tools and the rate limit | Step 11, instructions 4 and 5 | A draft survives across messages; the limit refuses the extra call |
| 1:45 | Copy, plan, the queues, and sending work from a tool | Step 12, instructions 1 to 4 | A bulk import is queued with the tenant envelope |
| 2:50 | Check and commit | Done today when | Pushed |

The times are a plan, not a rule: if a block runs over, finish its checks and move the next block home.

## Today, step by step

### Step 11: Per-User State with Durable Objects

Today: instructions 1 to 5, in this order. The [step itself](../../step-11-durable-objects/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** Reps build an order over several messages, and one customer's script once hammered the write tools. Stockroom wants a draft order that survives between messages and an exact per-user rate limit.

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 10 code into `step-11-durable-objects/`.**

```text
Copy my step-10 code into step-11-durable-objects/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-11 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Switch to plan mode and plan the Durable Object.**

```text
Read the Cloudflare Durable Objects docs (https://developers.cloudflare.com/durable-objects/) and explain Durable Objects in plain words: naming, storage, consistency and alarms. Then plan a UserState Durable Object for this MCP server, one per signed-in user, holding a draft order and a rate-limit counter. Confirm that the /mcp handler stays stateless (createMcpHandler) and explain how keeping state in a Durable Object differs from the old McpAgent pattern of one Durable Object per MCP session.
```

**3. Create and bind the object.**

```text
Create the UserState Durable Object class, add its binding and an exports entry (exports.durableObject with storage "sqlite") to cloudflare.config.ts, and add a helper that gets the signed-in user's object with the step 7 tenantObjectName helper (org:<orgId>:user:<userId>). Explain why the name must come from the verified company and user IDs and never from tool input, and add a test that two users with the same user ID in different companies never share an object.
```

**4. Build the draft order tools.**

```text
Add add_to_draft, view_draft, clear_draft and submit_draft. Keep the draft in the user's UserState object. submit_draft should validate the draft, create the order in Neon with the existing create_order logic, and clear the draft only after the order is saved. Set the right tool annotations.
```

**5. Add a per-user rate limit.**

```text
Add a rate limit in UserState: at most 20 write-tool calls per user per minute. Check it at the start of every write tool, and when it's exceeded return a clear, recoverable error that tells the model when to try again.
```

### Step 12: Background Work with Queues

Today: instructions 1 to 4, in this order. The [step itself](../../step-12-queues/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** New customers arrive with years of orders in a CSV file. Stockroom wants imports that run in the background, retry what fails and report bad rows, while the chat keeps answering.

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 11 code into `step-12-queues/`.**

```text
Copy my step-11 code into step-12-queues/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-12 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Switch to plan mode and plan the import.**

```text
Read the Cloudflare Queues docs (https://developers.cloudflare.com/queues/) and explain producers, consumers, batching, at-least-once delivery, retries and dead-letter queues in plain words. Then plan a bulk order import for this MCP server: the tools, the queue and its dead-letter queue, the message shape, and how the consumer stays idempotent.
```

**3. Create and bind the queues.**

```text
Give me the cf commands (cf queues create) to create a learn-mcp-step-12-order-imports queue and a learn-mcp-step-12-order-imports-dlq dead-letter queue. The step number in the names keeps later steps, which copy this config, from taking this step's messages. Bind the order-imports queue to this Worker in cloudflare.config.ts as both producer (bindings.queue) and consumer (triggers.queue), with sensible batch size, retries and the dead-letter queue, and explain each setting.
```

**4. Send work from a tool.**

```text
Add bulk_import_orders. It takes CSV text, checks the header and size limits, records a new import in an imports table in Neon for the signed-in user's company, splits the rows into batches of 50 and sends them to the queue, each message wrapped in the step 7 tenant envelope, then returns the import ID right away. Set the right tool annotations.
```

## Done today when

Tick each box before you leave. A box you can't tick is the first thing you do at home.

- [ ] Every Durable Object is named from the verified company and user, never from tool input
- [ ] The rate limit holds under repeated calls
- [ ] Every queue message carries `orgId`, `userId` and `requestId`
- [ ] The work-checker skill has checked each step you worked on (`Use the work-checker skill to check my step NN before I commit.`)
- [ ] Today's work committed and pushed in GitHub Desktop

**Commit before you leave.** Ask the work-checker skill, in your step's thread, to check each step you worked on; anything it lists that you finish at home is fine. Then review **Changes** in GitHub Desktop, make one commit for today's work, naming the steps in its summary, and push. You tag a step `step-NN-done` when it is finished, usually at home.

## Home work after class 9

Plan about 4 to 6 hours. Short of time? See [what to cut first](../semester-edition.md#your-home-work-budget). Each prompt below is exact: copy it as it is.

**1. Finish the work.** Step 11: instruction 6 (the alarm), instruction 7 (deploy and test), screenshots, tag `step-11-done` and push. Step 12: instruction 5 (consume it safely), instruction 6 (report status), instruction 7 (deploy and test, with the removal test), screenshots, tag `step-12-done` and push.

**2. Practice questions,** on their own pages: [step 11](https://panaversity.github.io/learn-mcp/practice/step-11.html) and [step 12](https://panaversity.github.io/learn-mcp/practice/step-12.html). Answer each one on your own first, then read the answer and the reasons. At the end, copy the `Practice:` line into the step's `NOTES.md`.

Or answer them in the **chat tab** of Claude Desktop with the practice-questions skill, when you want to ask about an answer. Each is shown one at a time; answer it on your own first, then Claude tells you if you were right, explains why, and answers your questions. At the end it gives you each step's `Practice:` line for its `NOTES.md`, which step 22's scorer reads.

```text
Practice questions for class 9.
```

Want more? The book's own lesson quizzes for the same steps:

```text
Use the practice-questions skill for the book's questions for step 11.
Use the practice-questions skill for the book's questions for step 12.
```

**3. Your notes and reflection.** Fill in each step's `NOTES.md` ([the layout](../notes-template.md)): the live `/mcp` URL first, your route and your hours, what the step asks for in it, and your reflection last: what you learned, what was hard and how you got past it, and what you will learn next on your own.

**4. Check each step before you commit it,** in that step's thread in your Claude project. Fix what it lists, then commit, tag the finished step `step-NN-done` and push in GitHub Desktop:

```text
Use the work-checker skill to check my step 11 before I commit.
Use the work-checker skill to check my step 12 before I commit.
```

**5. Read for the next class:** the lessons under **Before class** on [class 10](class-10.md)'s page.

**Claude plan:** Claude Pro (Claude Code). Durable Objects and Queues are included in Cloudflare's free plan. **Free route:** prove idempotency with a test that delivers the same batch twice.

---

← [Class 8](class-08.md) · [All classes](README.md) · [Class 10](class-10.md) →
