# Class 4: A real business database

**Steps:** [Step 05](../../step-05-relational-databases/README.md) · **3 hours** · [week by week](README.md) · [the semester timetable](../semester-edition.md)

**The job.** Stockroom's customers want to ask about their sales, and their history arrives as a messy spreadsheet. You make the Neon branches yourself, connect the server, load the flat spreadsheet, and normalize it step by step to third normal form, writing down why each table exists. Then three read-only tools let Claude and ChatGPT describe the design, answer ten named business questions and show the anomalies the flat design causes. The checking you learn: run every migration on a fresh branch, and check every foreign key and every `org_id` yourself.

> This page is your workspace for the class: start here, work down it, and tick the boxes at the end. Every prompt you need today is below, copied from the steps; the step READMEs stay the reference for the reading, the full checklists and anything this page doesn't cover.

**Before class: read in the book** (at home, so class time goes on building). Read the starred lesson at least; the rest are each step's *Learn first* lessons.

⭐ **If you read only one:** [19.5 Where does each fact belong?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/third-normal-form-in-detail/), because class 4 takes a messy spreadsheet to third normal form, and this lesson is the reasoning you will explain in your walkthrough.

- **Step 05:** [19.1 Why move the data out of the code?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/why-a-database-now/), [19.2 What are tables, rows and keys?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/tables-rows-and-keys-from-zero/), [19.3 How do you read SQL an agent wrote?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/reading-sql/), [19.5 Where does each fact belong?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/third-normal-form-in-detail/), [Field guide F5, The SQL in detail](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/field-guide-business-data-and-retrieval/#f5-the-sql-in-detail), [Field guide F1, Postgres from zero](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/field-guide-business-data-and-retrieval/#f1-postgres-from-zero), [F2, Neon from zero](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/field-guide-business-data-and-retrieval/#f2-neon-from-zero), [19.6 How do you change tables that are in use?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/changing-the-tables-safely/). Optional: [18.8 How do you read the sign-in server's records?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/tables-rows-and-relationships/).

**New words:** **primary key and foreign key**, the column that names each row, and a column that points to a row in another table; **1NF, 2NF and 3NF**, the first three normal forms: one value per cell, every column about the whole key, and nothing about anything but the key; **migration**, a committed file that changes the database's tables, run the same way on every branch; **Neon branch**, a copy of a Neon database; from step 5 each step gets its own, named `step-NN`; **fixed SQL behind tools**, the model picks a named question; it never writes or sends SQL itself; **ER diagram**, a drawing of the tables and how their keys connect.

**By the end of this class, you can:**

- connect the server to Neon Postgres and change its tables only through committed migrations
- take a flat sales spreadsheet through 1NF, 2NF and 3NF, explain each move in your own words, and draw the ER diagram
- expose read-only tools whose fixed, parameterized SQL is scoped to the signed-in user's company

**Have open:** your Claude project (a new thread for each step), GitHub Desktop, a terminal for secrets, the MCP Inspector, claude.ai or Claude Desktop and the Neon console.

**What you'll make** (some of it is finished at home):

*Step 05: Relational Databases and Normal Forms with Neon*

The step 4 server, now backed by Neon. Its migrations load a flat spreadsheet of a year's sales (one row per order line, repeating the customer's details and the product's name, category and price) into a `staging` schema, then create the normalized 3NF design: `customers`, `categories`, `products`, `orders` and `order_items`, each row owned by a company (`org_id`, the tenant from step 4). Three read-only tools sit on top:

- `describe_schema`: the tables, columns and keys, so the model can explain the design.
- `answer_business_question`: one of ten named questions (monthly revenue, top products, best customers and so on), each a fixed, parameterized query scoped to the signed-in user's company.
- `compare_designs`: runs the same question against the flat table and the normalized tables, and shows the anomalies the flat design causes.

## The plan for the 3 hours

| Start | Do | Where | Done when |
| --- | --- | --- | --- |
| 0:00 | Recall, then the concept talk: tables, keys and the three normal forms | — | — |
| 0:15 | Copy, the Neon branches and the plan | Instructions 1 and 2 | Branches `step-05` and a dev branch exist |
| 0:50 | Client role-play | Below | Three business questions written down |
| 1:00 | Connect to Neon and load the flat spreadsheet | Instructions 3 and 4 | You can show three anomalies with queries |
| 1:45 | Normal forms on paper in pairs, then with Claude | Instruction 5 | Migrations take the data to 3NF |
| 2:50 | Check and commit | Done today when | Pushed |

The times are a plan, not a rule: if a block runs over, finish its checks and move the next block home.

## Today, step by step

### Step 05: Relational Databases and Normal Forms with Neon

Today: instructions 1 to 5, in this order. The [step itself](../../step-05-relational-databases/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** Notes aren't enough. Stockroom's customers want to ask about their sales ("who bought the most last month?"), and their history arrives as a messy spreadsheet. You design a proper sales database in Neon that the model can answer from.

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 4 code into `step-05-relational-databases/`.**

```text
Copy my step-04 code into step-05-relational-databases/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-05 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. In the Neon console (or with the [`neonctl`](https://neon.com/docs/reference/neon-cli) command-line tool), create a Neon project, a branch named `step-05` and a dev branch from it, then switch to plan mode and plan the change.** Claude may not have access to your Neon account, so you make the branches yourself.

```text
Plan how to add Neon Postgres to this MCP server as its business database, keeping D1 for auth only and replacing the KV notes tools (and the NOTES binding) with sales data. Use node-postgres (pg), the driver Neon recommends with Hyperdrive, which step 6 adds, and plan a simple migration runner that lives in this project; explain why. I have created a Neon branch named step-05 for this step and a dev branch from it to experiment on, so each later step can get its own branch and never break this one while it is graded. Plan tests that run against a test database the test run owns (a local Postgres or a Neon branch made for the run), not a mock, because a mock can't catch a wrong SQL statement.
```

**3. Connect the server to Neon.**

```text
Give me the cf workers secrets update command for the Neon connection string, which I run in my own terminal and paste the value into (it also goes in .dev.vars for local runs), connect to Neon from the Worker with pg (attach an error listener to every Client, so a dropped connection is logged instead of crashing the request as an unhandled error), and add an npm script that applies the numbered SQL files in db/migrations/ in order and records which ones ran. Explain tables, rows, primary keys and foreign keys using what we create.
```

**4. Load the flat spreadsheet.**

```text
Write the first migration: a staging.flat_sales table with a year of realistic sales, one row per order line, repeating the customer's name, email and city and the product's name, category and price on every row, with a few rows that put several products in one cell. Run it on my dev branch, then show me, with queries, an update anomaly, an insert anomaly and a delete anomaly in this table.
```

**5. Normalize to 1NF, 2NF and 3NF.**

```text
Walk me through normalizing the flat table one form at a time. For 1NF, 2NF and 3NF in turn: state the rule, point to the exact columns that break it, and write the next migration that creates the new tables and moves the data. Keep unit_price on order_items as a copy on purpose and explain why. End with customers, categories, products, orders and order_items, each row owned by an org_id (the company from step 4), with the company in every key, as book lesson 19.7 teaches (for example a primary key of (org_id, order_id) and foreign keys that include org_id, so no row can point at another company's row), plus NOT NULL, CHECK and UNIQUE constraints. Load the sample data into a demo company, and add a small seed script that copies it into my own company so my signed-in account sees it. Record the walkthrough and a Mermaid ER diagram in step-05-relational-databases/NOTES.md.
```

### 🎭 Client role-play (10 minutes)

Your buddy plays the owner of one of Stockroom's customers; find the three business questions the database must answer before you approve Claude's schema.

## Done today when

Tick each box before you leave. A box you can't tick is the first thing you do at home.

- [ ] Every migration runs cleanly on a fresh Neon branch
- [ ] You can say in your own words why each table exists
- [ ] Every business row carries `org_id`
- [ ] The three business questions from the role-play can be answered from the schema
- [ ] The work-checker skill has checked each step you worked on (`Use the work-checker skill to check my step NN before I commit.`)
- [ ] Today's work committed and pushed in GitHub Desktop

**Commit before you leave.** Ask the work-checker skill, in your step's thread, to check each step you worked on; anything it lists that you finish at home is fine. Then review **Changes** in GitHub Desktop, make one commit for today's work, naming the steps in its summary, and push. You tag a step `step-NN-done` when it is finished, usually at home.

## Home work after class 4

Plan about 4 to 6 hours. Short of time? See [what to cut first](../semester-edition.md#your-home-work-budget). Each prompt below is exact: copy it as it is.

**1. Finish the work.** Step 05: instruction 6 (the read-only tools), instruction 7 (deploy and test in both clients), the 1NF to 3NF walkthrough and ER diagram in `NOTES.md`, screenshots, tag `step-05-done` and push.

**2. Practice questions,** on its own page: [step 5](https://panaversity.github.io/learn-mcp/practice/step-05.html). Answer each one on your own first, then read the answer and the reasons. At the end, copy the `Practice:` line into the step's `NOTES.md`.

Or answer them in the **chat tab** of Claude Desktop with the practice-questions skill, when you want to ask about an answer. Each is shown one at a time; answer it on your own first, then Claude tells you if you were right, explains why, and answers your questions. At the end it gives you each step's `Practice:` line for its `NOTES.md`, which step 22's scorer reads.

```text
Practice questions for class 4.
```

Want more? The book's own lesson quizzes for the same steps:

```text
Use the practice-questions skill for the book's questions for step 05.
```

**3. Your notes and reflection.** Fill in each step's `NOTES.md` ([the layout](../notes-template.md)): the live `/mcp` URL first, your route and your hours, what the step asks for in it, and your reflection last: what you learned, what was hard and how you got past it, and what you will learn next on your own.

**4. Check each step before you commit it,** in that step's thread in your Claude project. Fix what it lists, then commit, tag the finished step `step-NN-done` and push in GitHub Desktop:

```text
Use the work-checker skill to check my step 05 before I commit.
```

**5. Read for the next class:** the lessons under **Before class** on [class 5](class-05.md)'s page.

**Claude plan:** Claude Pro (Claude Code). Neon's Free plan (10 branches per project: delete a graded step's branch when you need room) and D1 on Cloudflare's free plan. **Free route:** draw the ER diagram in `NOTES.md` before any SQL, and check every key the free model writes.

---

← [Class 3](class-03.md) · [All classes](README.md) · [Class 5](class-05.md) →
