# Class 5: Production data and row-level security

**Steps:** [Step 06](../../step-06-neon-production/README.md) · **3 hours** · [week by week](README.md) · [the semester timetable](../semester-edition.md)

**The job.** Stockroom's first paying customers will page through thousands of orders and record new ones, and must never see another customer's rows, even if one of your queries has a bug. You move the connection to Hyperdrive and a least-privilege role, build list and summary tools that fit the model's context, and a write tool that runs in a transaction. Then row-level security puts the rule in the database itself. The checking you learn: plant a bug on purpose and confirm a test catches it; a test that has never failed has proved nothing.

> This page is your workspace for the class: start here, work down it, and tick the boxes at the end. Every prompt you need today is below, copied from the steps; the step READMEs stay the reference for the reading, the full checklists and anything this page doesn't cover.

**Before class: read in the book** (at home, so class time goes on building). Read the starred lesson at least; the rest are each step's *Learn first* lessons.

⭐ **If you read only one:** [19.8 What if a query forgets its company filter?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/row-level-security/), because class 5 makes the database itself keep companies apart, and this lesson explains forced row-level security.

- **Step 06:** [19.17 What if the database is slow or asleep?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/a-database-behind-a-stateless-server/), [19.8 What if a query forgets its company filter?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/row-level-security/), [19.9 What if the last call's company is still set?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/one-company-per-transaction/), [Field guide F3, Hyperdrive from zero](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/field-guide-business-data-and-retrieval/#f3-hyperdrive-from-zero), [19.10 What can still leak when the rows are safe?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/where-the-guarantee-stops/), [19.12 How do you prove the data stays apart?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/proving-the-data-stays-apart/).

**New words:** **Hyperdrive**, Cloudflare's connection pooler between short-lived Workers and Postgres; **least-privilege role**, a database role with only the rights the server needs, and never `BYPASSRLS`; **transaction**, a group of writes that succeed or fail together; **row-level security**, policies in Postgres that decide which rows a query can see or write; **`FORCE`, `USING` and `WITH CHECK`**, forcing the policies on the table's owner too, and checking rows read and rows written; **`set_config(..., true)`**, setting the company for one transaction only, so a pooled connection never carries it over; **data matrix**, a test that acts as one company against every table and tool.

**By the end of this class, you can:**

- reach Neon through Hyperdrive as a least-privilege role, with list tools that page and summarize so results fit the model's context
- write a validated, transactional `create_order` tool scoped to the signed-in user
- force row-level security on every business table, set the company once per transaction, and prove with planted bugs which check catches which mistake

**Have open:** your Claude project (a new thread for each step), GitHub Desktop, a terminal for secrets, the MCP Inspector, claude.ai or Claude Desktop and the Neon console.

**What you'll make** (some of it is finished at home):

*Step 06: Production Data Tools on Neon: Hyperdrive, Writes and Row-Level Security*

The step 5 sales server, production-ready: `list_orders` (filters and cursor pagination), `get_sales_summary` (totals by month, product or customer) and `create_order` (validated, transactional and scoped to the signed-in user), all running through Hyperdrive as a least-privilege role, with row-level security policies on every business table.

## The plan for the 3 hours

| Start | Do | Where | Done when |
| --- | --- | --- | --- |
| 0:00 | Recall, then the concept talk: forced row-level security, one company per transaction | — | — |
| 0:15 | Copy, plan, Hyperdrive and the least-privilege role | Instructions 1 to 3 | The connector role has no BYPASSRLS |
| 1:00 | The list and summary tools | Instruction 4 | Paginated results in the Inspector |
| 1:35 | The write tool | Instruction 5 | An order is created in one transaction |
| 2:10 | Row-level security, started together: read the policy SQL line by line before you approve it | Instruction 6 | You can explain `USING` and `WITH CHECK` for one table |
| 2:50 | Check and commit | Done today when | Pushed |

The times are a plan, not a rule: if a block runs over, finish its checks and move the next block home.

## Today, step by step

### Step 06: Production Data Tools on Neon: Hyperdrive, Writes and Row-Level Security

Today: instructions 1 to 6, in this order. The [step itself](../../step-06-neon-production/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** Stockroom's first paying customers are coming on. Their staff will page through thousands of orders and record new ones, and they must never see another customer's rows, even if one of your queries has a bug.

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 5 code into `step-06-neon-production/`.**

```text
Copy my step-05 code into step-06-neon-production/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-06 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Switch to plan mode and plan the production changes.**

```text
Read the Neon and Hyperdrive docs linked in this step. Plan how to make this server's data access production-ready: Hyperdrive in front of Neon, a Neon branch for development and one for production, a least-privilege database role for the server, paginated list tools, a transactional write tool and row-level security. Show me the plan before writing code.
```

**3. Add Hyperdrive, branches and a least-privilege role.**

```text
Use this step's step-06 Neon branch as its production branch, create a dev branch from it, and create a role for the server that can read and write the business tables but not change the schema. Create that role in a SQL migration with NOBYPASSRLS, not in the Neon console: a role made in the console or API joins neon_superuser and gets BYPASSRLS, which skips every policy. Add a test that reads rolbypassrls for the role and fails if it is true. Set up Hyperdrive in front of the production branch, bind it in cloudflare.config.ts, and keep using the dev branch locally. Explain what pooling changes. Use two roles: the owner role runs migrations, and the connector role the Worker uses can read and write business rows but can't change the schema and has no BYPASSRLS. Turn Hyperdrive's query caching off for this database, and explain why a cache that doesn't see the company setting could hand one company another's rows (book lesson 19.9). Create the Hyperdrive config with cf as the Hyperdrive section of ../docs/cloudflare-cli-with-your-agent.md says: write hyperdrive.json without the password and tell me the command, and I'll run it in my own terminal and give you the ID.
```

**4. Build the list and summary tools.**

```text
Add list_orders, with filters (date range, customer, product) and cursor pagination, and get_sales_summary, with totals by month, product or customer. Reuse the queries behind answer_business_question where they fit. Keep responses small enough for the model's context.
```

**5. Build a write tool.**

```text
Add create_order with strict validation. Insert the order and its order_items in one transaction, copying the current product price into unit_price as designed in step 5. Set the right tool annotations, and return a clear, recoverable error when validation fails.
```

**6. Add row-level security.**

```text
Add row-level security to every business table, as book lessons 19.8 and 19.9 teach: ENABLE and FORCE row level security, and a policy for all roles (not only the connector role) with USING (org_id = current_setting('app.tenant_id', true)) and the same WITH CHECK, so a query with no company set sees nothing. Because FORCE applies the policies to the table's owner too, a policy only for the connector role would leave the owner's seed and migration scripts seeing nothing, so make those scripts set the company the same way. Add one forTenant(ctx, fn) helper that opens a transaction, calls set_config('app.tenant_id', $1, true) with the company from the verified token as a parameter, runs the tool's queries and commits, and make every tool use it. Then close the gaps from lesson 19.10: make every "not found" identical whether the row is missing or belongs to another company, make sure the connector role can't reach a SECURITY DEFINER function, a view that isn't security_invoker or a materialized view, and that neither role may TRUNCATE a table (row-level security doesn't apply to TRUNCATE), and keep rows out of logs and errors. Finally add a data matrix test (lesson 19.12) that acts as one company against every table and tool, and plant two bugs that the matrix must catch before you remove them: a policy whose WITH CHECK is true (a policy with no WITH CHECK at all wouldn't leak, because PostgreSQL then checks new rows with USING), and a query outside forTenant. Then plant a third, a tool query with no org_id in its WHERE clause, and show that the matrix can't catch it, because row-level security still hides the other company's rows. Add a check of the queries themselves that does catch it (for example a test that runs each tool's queries as a role that bypasses row-level security on a test database, or a search that fails when a business query has no org_id filter), and explain in NOTES.md which check catches which bug.
```

## Done today when

Tick each box before you leave. A box you can't tick is the first thing you do at home.

- [ ] The Worker reaches Neon only through Hyperdrive, with caching off
- [ ] The connector role has no BYPASSRLS
- [ ] The company is set per transaction through one helper
- [ ] You read every policy before you approved it
- [ ] The work-checker skill has checked each step you worked on (`Use the work-checker skill to check my step NN before I commit.`)
- [ ] Today's work committed and pushed in GitHub Desktop

**Commit before you leave.** Ask the work-checker skill, in your step's thread, to check each step you worked on; anything it lists that you finish at home is fine. Then review **Changes** in GitHub Desktop, make one commit for today's work, naming the steps in its summary, and push. You tag a step `step-NN-done` when it is finished, usually at home.

## Home work after class 5

Plan about 4 to 6 hours. Short of time? See [what to cut first](../semester-edition.md#your-home-work-budget). Each prompt below is exact: copy it as it is.

**1. Finish the work.** Step 06: the rest of instruction 6 (the gaps from lesson 19.10, the data matrix, the three planted bugs and the query check), instruction 7 (deploy and test), screenshots, tag `step-06-done` and push.

**2. Practice questions,** on its own page: [step 6](https://panaversity.github.io/learn-mcp/practice/step-06.html). Answer each one on your own first, then read the answer and the reasons. At the end, copy the `Practice:` line into the step's `NOTES.md`.

Or answer them in the **chat tab** of Claude Desktop with the practice-questions skill, when you want to ask about an answer. Each is shown one at a time; answer it on your own first, then Claude tells you if you were right, explains why, and answers your questions. At the end it gives you each step's `Practice:` line for its `NOTES.md`, which step 22's scorer reads.

```text
Practice questions for class 5.
```

Want more? The book's own lesson quizzes for the same steps:

```text
Use the practice-questions skill for the book's questions for step 06.
```

**3. Your notes and reflection.** Fill in each step's `NOTES.md` ([the layout](../notes-template.md)): the live `/mcp` URL first, your route and your hours, what the step asks for in it, and your reflection last: what you learned, what was hard and how you got past it, and what you will learn next on your own.

**4. Check each step before you commit it,** in that step's thread in your Claude project. Fix what it lists, then commit, tag the finished step `step-NN-done` and push in GitHub Desktop:

```text
Use the work-checker skill to check my step 06 before I commit.
```

**5. Read for the next class:** the lessons under **Before class** on [class 6](class-06.md)'s page.

**Claude plan:** Claude Pro (Claude Code). Neon's Free plan and Hyperdrive on Cloudflare's free plan. **Free route:** plant and remove the three bugs exactly as the step says, and write the proof in `NOTES.md`; it is the evidence that your free model's code is safe.

---

← [Class 4](class-04.md) · [All classes](README.md) · [Class 6](class-06.md) →
