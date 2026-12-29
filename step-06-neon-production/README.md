# Step 06: Production Data Tools on Neon: Hyperdrive, Writes and Row-Level Security

> 🧑‍🏫 **Don't read this page like a book.** Open the bootcamp's folder in Claude Code or OpenCode and say `hi`. Your agent starts your next unfinished step by itself (or type `Teach me step 06` for this one) and takes you through it, one piece at a time ([how it works](../README.md#how-to-use-this-bootcamp-the-ai-teaches-you)).

Your server already reads a well-designed schema from Neon. Now make its data access ready for real clients: fast pooled connections through Cloudflare Hyperdrive, a Neon branch per environment, list tools that page and summarize, a write tool that validates and runs in a transaction, and row-level security so the database itself keeps each company's rows apart.

> 🏬 **Stockroom's ask:** Stockroom's first paying customers are coming on. Their staff will page through thousands of orders and record new ones, and they must never see another customer's rows, even if one of your queries has a bug.

> 🎓 **In a class?** This step is part of **class 5 of 15**. Open the [class 5 workspace](../docs/classes/class-05.md) for the day's plan and prompts. In class: instructions 1 to 5, and instruction 6 started together. At home: the rest of instruction 6, and instruction 7. Studying on your own, or in the hackathon? Follow the step as written and submit once at the end ([semester edition](../docs/semester-edition.md)).

## Learn first

This bootcamp is the hands-on companion to [The AI Agent Factory](https://agentfactory.panaversity.org/). Study these lessons from the book **before** you start building this step:

- [19.17 What if the database is slow or asleep?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/a-database-behind-a-stateless-server/). Connecting a Worker to Postgres without exhausting connections.
- [19.8 What if a query forgets its company filter?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/row-level-security/). Letting the database enforce whose rows a query may see.
- [19.9 What if the last call's company is still set?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/one-company-per-transaction/). Setting the owner for one transaction only, so a pooled connection never leaks it.
- [Field guide F3, Hyperdrive from zero](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/field-guide-business-data-and-retrieval/#f3-hyperdrive-from-zero). Pooling Postgres connections for Workers.
- [19.10 What can still leak when the rows are safe?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/where-the-guarantee-stops/). Seven things that happen outside row-level security (keys, error messages, roles that skip it, exports, caches, logs) and the rule that closes each.
- [19.12 How do you prove the data stays apart?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/proving-the-data-stays-apart/). A data matrix that tries every table from another company, with planted bugs it must catch.

**Official docs.** Keep these open while you build:

- [Cloudflare Hyperdrive with Neon](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/neon/). Setting up Hyperdrive for a Neon database.
- [Neon: connection pooling](https://neon.com/docs/connect/connection-pooling). How Neon pools connections, and when to use it.
- [Neon: branching](https://neon.com/docs/introduction/branching). A database branch per environment.
- [Neon: roles](https://neon.com/docs/manage/roles). A least-privilege role for the server.
- [PostgreSQL: row security policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html). How Postgres row-level security works.

## Why this step matters

A schema that works for one person testing is not yet safe for a client. Real users bring many concurrent requests, large result sets, writes that must not half-succeed, and the risk that one bug in a `WHERE` clause shows one user another user's orders. This step adds the production habits that every later step (widgets, imports, workflows and reports) relies on.

## Why this technology in an MCP server: Hyperdrive, least-privilege roles and row-level security

- **What it is.** Hyperdrive pools and speeds up Postgres connections from Workers. A least-privilege role can only do what the server needs. Row-level security (RLS) makes Postgres itself filter every query to the current company's rows.
- **Why an MCP server uses it.** An MCP server answers many short, concurrent tool calls from many users, and each call may open a database connection. Pooling keeps that fast and stops Neon running out of connections. Because tools act on behalf of a signed-in user, the database should enforce that user's boundary too, not just your code.
- **What it solves.** Slow or failing calls under load, oversized tool results that overflow the model's context (solved with pagination and summaries), half-finished writes (solved with transactions), and one missing `WHERE` clause leaking another user's orders (solved with RLS).
- **Alternatives.** Neon's own connection pooler or its HTTP driver without Hyperdrive, and filtering only in application code without RLS, which works until the first bug.

**In the Agent Factory Stack.** Hyperdrive with a standard Postgres driver is the stack's chosen way to reach Neon, and the guide compares it with Neon's serverless driver. See [Two decisions this stack makes for you](../docs/agent-factory-stack.md#two-decisions-this-stack-makes-for-you) in the stack guide.

## What you will learn

- Connect through Cloudflare Hyperdrive, and explain why pooling matters for Workers
- Use a separate Neon branch for development and production
- Use two database roles: an owner role that runs migrations, and a connector role that can't change the schema and has no `BYPASSRLS`
- Build list tools with filters and cursor pagination, and summary tools that fit the model's context
- Build a write tool that validates input and runs in a transaction
- Force row-level security on every business table, with `USING` (which rows a query may see) and `WITH CHECK` (which rows it may write), failing closed when no company is set
- Set the company with `set_config('app.tenant_id', $1, true)` inside each tool call's transaction, from the token only (book lesson 19.9)
- Close the gaps row-level security doesn't cover: the company in every key, identical "not found" errors, no `SECURITY DEFINER` functions, no view the connector reads unless it is `security_invoker`, no `TRUNCATE` right for either role, Hyperdrive query caching off, and no rows in logs (book lesson 19.10)
- Prove it with a data matrix that tries every table from another company, plus planted bugs it must catch, and learn which bug only a check of the queries themselves can catch

## What you will build

The step 5 sales server, production-ready: `list_orders` (filters and cursor pagination), `get_sales_summary` (totals by month, product or customer) and `create_order` (validated, transactional and scoped to the signed-in user), all running through Hyperdrive as a least-privilege role, with row-level security policies on every business table.

## Key concepts

- **Connection pooling**: Reusing a few database connections across many short-lived Worker requests.
- **Branch per environment**: Development and production each get their own Neon branch, so experiments never touch real data.
- **Least privilege**: The server's role can read and write business rows, but can't change the schema.
- **Transactions**: A group of writes that all succeed or all fail.
- **Row-level security**: Database policies that filter every query to the current company's rows, as a second guard behind your tool code.
- **Forced RLS**: `FORCE ROW LEVEL SECURITY` makes the policies apply even to the table's owner, so no role you connect as can skip them by accident.
- **`USING` and `WITH CHECK`**: `USING` hides other companies' rows from reads, updates and deletes; `WITH CHECK` refuses writing a row for another company.
- **Failing closed**: `current_setting('app.tenant_id', true)` returns null when no company is set, so a query with no company sees no rows.
- **Data matrix**: A test that acts as one company against every table and every route, and must find nothing of another company's.
- **Context budgeting**: Return pages and summaries, not whole tables.

## Outline

1. From "it works" to production data access
2. Hyperdrive and pooled connections
3. Branches per environment and a least-privilege role
4. List tools with pagination
5. Summary tools
6. A transactional write tool
7. Row-level security
8. Testing in Claude and ChatGPT

## Prerequisites

- [Step 5](../step-05-relational-databases/)
- The tools and accounts listed in the [main README](../README.md#prerequisites)

## Build it with Claude Code

> 🧭 **Work with the [Panaversity AI Method](../docs/panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../docs/panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

Every step is built with **Claude in a thread of your bootcamp's Claude project**, working on your local clone (see [How we work](../README.md#how-we-work-local-first-human-in-the-loop)). Follow the instructions in order and paste each prompt into the thread. Read what Claude proposes before you approve it, because understanding the code is the point. Claude never commits or pushes: you review the changes, then commit and push them in GitHub Desktop. The prompts use Anthropic's `build-mcp-server` and `build-mcp-app` skills (see [Built-in skills](../README.md#built-in-skills)).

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

**7. Deploy and test.**

```text
Run the migrations against the production branch, deploy, and give me prompts to try in Claude and ChatGPT that page through orders, ask for summaries and create an order. Show me how to confirm the requests went through Hyperdrive.
```

## Testing targets

- claude.ai and Claude Desktop (primary)
- ChatGPT (custom MCP server)
- Locally, `npm run dev` reaches the database through the Hyperdrive binding's [local connection string](https://developers.cloudflare.com/hyperdrive/configuration/local-development/), which must include the password. Keep it in a git-ignored file or environment variable, never written into `cloudflare.config.ts` (the config can read it from that variable, because it is TypeScript)

## Talk it through with your teacher

Do this when the work is done, before you commit. Your agent is your teacher here: it asks, and you answer in your own words. If it doesn't start by itself, paste this:

```text
Be my teacher for this step. Ask me what happens if my write tool fails halfway, and how I know. Then ask me why the database should refuse a row from another company even when my code has a bug, and which test shows that it does. Ask one question at a time and wait for my answer. When I'm wrong, say so plainly and give me a hint, not the answer. At the end, tell me what I understand well and one thing to go back to. Don't change any files.
```

## Practice questions

> 🖥️ **[Answer these questions on their own page](https://panaversity.github.io/learn-mcp/practice/step-06.html)**: a case stays on the screen beside its questions, and you see the answer and the reasons after each one.

> 📝 **Practice in the CCDV-F 1.1 style.** Fifteen questions, written like the exam's: each has four options and one right answer. The first eight are on two cases about Stockroom's customers, four on each: read the case, and look for the fact or the constraint that decides each question. The other seven stand alone. Answer them on your own, without AI and without your code open, in about two minutes each. Write your answers on one line in this step's `NOTES.md` (for example `Practice: 1 B, 2 D, 3 A, …`) before you open the answers, then mark them. They were written for this bootcamp, so they are not the exam's own questions, and they aren't graded: they add nothing to this step's submission checklist. These questions were renewed on 27 December 2026, so if you answered them before that day, answer them again before you run step 22's scorer. If you miss one, read the book section its answer names. [Step 22](../step-22-know-the-exam/) brings your scores together by exam domain. Once you have answered on your own, you can also practise with the [practice-questions skill](../docs/practice-questions.md): ask it for `practice questions for step 6` and it asks one question at a time, marks your answer from the key and explains it, offers this step's book quiz questions, and can write new questions on the step's topics. In a class, practice questions are home work.

#### Case 1: Tyres for garages and buses

> Accra Tyre Depot sells tyres in Ghana. Its salespeople tell Claude about most orders, and `create_order` saves them. Some still write orders on paper forms. These reach the office up to a week later, and are entered with the number and the date on the form.
>
> Garages pay the price in `products`. Fourteen large customers, such as Volta Buses, have their own prices in the table `price_agreements`. Some of them pay in US dollars. An order in dollars also holds the exchange rate of its day.
>
> **Constraints**
>
> 1. Customers wait gladly for a tyre that is out of stock. It comes from the port within a week, and nobody cancels an order because of it.
> 2. A salesperson may not change a price or give a discount.
> 3. Each morning Efua, in the office, reads every order that has come into the system since the morning before.
> 4. The bank wants one sales figure for each month, in Ghana's own money, the cedi.

**1.** In which order should `list_orders` give Efua its pages? *Choose one.*

- **A.** By the date of the order, with the newest date first
- **B.** By the number of the order, with the highest first
- **C.** By the time when the order was entered, newest first
- **D.** By the name of the customer, and then by order date

**2.** A garage orders four kinds of tyre, and one of them is not in stock. What should `create_order` do? *Choose one.*

- **A.** Save the three lines that are in stock, and report the fourth
- **B.** Save the order and lower the stock of the tyre below zero
- **C.** Save the order with all four lines, and mark one as waiting
- **D.** Save nothing, and return an error that names the missing tyre

**3.** A salesman tells Claude: "Ten tyres for Volta Buses, at 900 each." Where should `create_order` get the `unit_price`? *Choose one.*

- **A.** From the tool's input, after a check with Zod
- **B.** From the last order of this customer for the tyre
- **C.** From the present price of the tyre in `products`
- **D.** From the customer's row in `price_agreements`

**4.** What should `get_sales_summary` return for March, when some orders are in dollars? *Choose one.*

- **A.** One total in cedis, with each order at its own stored rate
- **B.** One total in cedis, with every order at the rate of today
- **C.** One total in cedis and one in dollars, and nothing added up
- **D.** All orders with amount and rate, so that the model adds them

#### Case 2: Boots, tents and hotel orders

> Bergen Outdoor sells boots and tents in Norway, in four shops and to hotels. Its orders are in Stockroom's shared tables on Neon, with row-level security. Neon has a production branch, and a demo branch with invented companies. Both have the same tables.
>
> Three checks run on each pull request. The role check reads the rights of the database roles. The data matrix calls every tool as one company, through the connector role, and looks for rows of another company. The query check runs the tools' queries on test data, as a role that skips row-level security, and looks for the same.
>
> **Constraints**
>
> 1. By contract, nobody may copy the data of Bergen's customers, not even for a day.
> 2. Shop staff may not open hotel orders. They see the numbers of these orders on boxes in the shop, and they should bring questions about them to Ingrid.
> 3. The new table `postcodes` will hold each company's own delivery price for each postcode. Companies change their prices when they like, and rivals use Stockroom too.

**5.** A new migration changes how shoe sizes are stored. Where should the team try it first? *Choose one.*

- **A.** On a laptop's Postgres, filled from a production backup
- **B.** On the production branch, in a transaction that is undone
- **C.** On a new branch, made from the production branch
- **D.** On a new branch, made from the demo branch

**6.** An assistant in a shop asks Claude about order 4471, which is for a hotel. What should `get_order` answer? *Choose one.*

- **A.** "4471 is for a hotel, with 20 tents, not yet sent."
- **B.** "You need one more permission for 4471. Approve it."
- **C.** "4471 is a hotel order. Please ask Ingrid about it."
- **D.** "There is no order 4471. Check the number again."

**7.** A pull request takes the company out of the `WHERE` clause in `list_orders`. Nothing else changes. Which checks fail? *Choose one.*

- **A.** None of the three checks
- **B.** Only the data matrix
- **C.** The query check and the matrix
- **D.** Only the query check

**8.** A migration adds the table `postcodes`. How should it be protected? *Choose one.*

- **A.** No right to read, and a view of the owner role on top of it
- **B.** An `org_id` that stays empty, and the same policy as on `orders`
- **C.** An `org_id` in each row, and the same policy as on `orders`
- **D.** One policy that lets every company read, and no right to write

#### Single questions

**9.** A Worker opens a new connection to Postgres for each request. In the busy hour, the database refuses new connections. The queries themselves are fast. What should the team change? *Choose one.*

- **A.** Open one connection at module level, and use it for every request
- **B.** Connect through Hyperdrive, which shares a pool of connections
- **C.** Raise the number of connections that the database allows
- **D.** Try a refused connection again, with a longer wait each time

**10.** Row-level security is enabled on `orders`, with one policy for all roles. The connector role sees only the rows of its company. The role that owns the table has no `BYPASSRLS` right, but in a test it still sees every company's rows. What is missing? *Choose one.*

- **A.** `WITH CHECK` in the policy, with the same condition as `USING`
- **B.** The setting `FORCE ROW LEVEL SECURITY` on `orders`
- **C.** An index on `org_id`, so that the policy finds its rows
- **D.** A policy on `orders` that names the owner's role

**11.** A program takes a connection from its own pool for each request, and sets the company with `SET app.tenant_id = '…'`, which the row-level security policies read. The pool does not reset a connection when it comes back. Sometimes a request that forgot this line sees another company's rows. Which change closes the gap? *Choose one.*

- **A.** Set the company for one transaction only, in a helper that every tool uses
- **B.** Set the company again before each query, on whichever connection is free
- **C.** Add the company to the `WHERE` clause of each query, and keep the rest
- **D.** Clear the company at the end of each request, as the last line of its code

**12.** A `list_orders` tool returns up to 5,000 rows at once. Claude truncates its answers and loses track of the user's question. Which change fits the model best? *Choose one.*

- **A.** Return all rows, but as CSV text instead of JSON, so the same data takes fewer characters
- **B.** Return the first 5,000 rows, and the rest only when the user explicitly asks for all of the orders
- **C.** Keep the 5,000 rows, but add a `fields` input so the model can drop columns it doesn't need
- **D.** Return a page of rows with a cursor and a short summary, with filters to narrow the request

**13.** Claude shows its plan for row-level security. It names `orders`, `order_items`, `customers` and `products`, and says that the tests will run as the owner of the tables. The learner knows that each company has its own `categories` too. What should the learner do now? *Choose one.*

- **A.** Correct the plan: add the table, and name the connector role
- **B.** Accept the plan, and look for the missing table in the diff
- **C.** Accept the plan, because the tests will find a missing table
- **D.** Ask Claude to think harder, and to check its own plan again

**14.** A developer added a Postgres MCP server to Claude Code for all of their repositories, with the owner role's connection string for the main branch. They need it for one job: trying out migrations on the branch of the present step. Which setup is better? *Choose one.*

- **A.** For this repository only, with the owner's connection string as now
- **B.** For this repository only, with a role for the step's branch alone
- **C.** For all repositories, with a role that can only read the main branch
- **D.** For all repositories, with a prompt that names the allowed branch

**15.** Row-level security is forced on `orders`, and each call sets its company in its own transaction. The pool in front of the database keeps query results for 60 seconds. Company B sometimes gets rows of company A from `SELECT * FROM orders LIMIT 20`. What is the cause, and what should change? *Choose one.*

- **A.** The policy on `orders` is missing. Add it again.
- **B.** The company stays on the connection. Set it for each request.
- **C.** The cache doesn't see the company. Turn the cache off.
- **D.** The rows have no fixed order. Add an `ORDER BY` to the query.

### Answers

<details>
<summary>Open the answers only after you have answered all fifteen</summary>

**1. C.** Efua wants what is new in the system (constraint 3). A paper form that is entered today can carry last week's date. (A) is the usual order for a list of sales. Here a late form would stand several pages down, among last week's orders. (B) follows the numbers on the forms, and a late form has an old number. (D) helps to find one customer. New orders would be spread over all the pages. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [19.3 How do you read SQL an agent wrote? "Block 1. Filter, sort, take the first few"](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/reading-sql/#block-1-filter-sort-take-the-first-few)

**2. C.** The customer wants all four and will wait for the last one (constraint 1). One transaction saves the order and its four lines together. (A) loses the fourth line, although the customer still wants the tyre. (B) makes the stock number false, and nothing shows which order is waiting. (D) is right when a customer takes the full order or nothing. Here it loses a sale that the customer wants. *Domain 2, Applications and Integration (2.4 Integration Resilience). Read:* [19.9 What if the last call's company is still set?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/one-company-per-transaction/)

**3. D.** Volta Buses has its own prices, and a salesperson can't set one (constraint 2). So the server reads the price where it is agreed. (A) lets the salesman set the price. Zod can check that 900 is a number, but not that it was agreed. (B) is out of date as soon as the agreement changes. (C) is this step's own design, and it is right for the garages. Volta Buses would pay the wrong price. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [19.11 How does each company keep its own rules and data?, "Where do a company's own rules live?"](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/each-companys-own-rules-and-data/#where-do-a-companys-own-rules-live)

**4. A.** The bank wants one figure (constraint 4), and each dollar order holds the rate that it needs. The database can add this up exactly. (B) changes March's figure each time somebody asks for it. (C) is the honest answer when nobody has recorded a rate. Here it leaves the last sum to the model or to the owner. (D) fills the model's context with rows, and leaves exact sums to a model. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [16.2 Choosing the right piece, "Where do calculations go?"](https://agentfactory.panaversity.org/building-ai-workers/skills-and-plugins/choosing-the-right-piece/#where-do-calculations-go)

**5. D.** A branch is a copy of the data, and the contract forbids a copy (constraint 1). The demo branch has the same tables and no real people. (A) is a copy as well, and it also takes the data out of Neon. (B) makes no copy, but it tries an untested change on tables that customers are using. (C) is the usual way to try a migration on real rows. Here it copies the data of Bergen's customers. *Domain 2, Applications and Integration (2.3 Configuration and SDLC Integration). Read:* [19.6 How do you change tables that are in use?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/changing-the-tables-safely/)

**6. C.** The order belongs to the assistant's own company, and its number is on a box in the shop. So nothing leaks, and the answer names the person to ask (constraint 2). (A) shows what is in the order, and shop staff may not see that. (B) promises a way in that shop staff don't have. (D) is the right answer when the order belongs to another company, because even its existence is a secret then. Here it sends the assistant to check a number that is correct. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [17.3 What should a tool say when it fails?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/errors-that-say-what-to-do-next/)

**7. D.** The data matrix works through the connector role, so row-level security still hides the other company's rows. The query check skips row-level security, so it sees them. (A) would be true without the query check. The database would then cover the mistake, and nobody would notice. (B) is what many expect of a test that looks for other companies' rows. Here the database hides the mistake from it. (C) would be true if both checks used a role that skips row-level security. *Domain 4, Eval, Testing, and Debugging (4.1 Evaluation Design). Read:* [19.12 How do you prove the data stays apart?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/proving-the-data-stays-apart/)

**8. C.** The rows hold each company's own prices, and rivals must not see them (constraint 3). So the table needs the company in each row and the forced policy, like every other business table. (A) works around the policies with the owner's rights, so one company could read another's prices. (B) shows the rows to nobody, because an empty value never equals a company. (D) is right for a list that is the same for everyone, and that only Stockroom loads. Here it shows each company's prices to its rivals, and nobody can change their own. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [19.8 What if a query forgets its company filter?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/row-level-security/)

**9. B.** Many short requests can then share a few open connections. (A) is normal in a program that runs on one server for a long time, but a Worker has many copies and must not share a connection between requests. (C) gives some room, but each connection costs memory, and the next busy hour reaches the new limit. (D) is right for a failure that lasts a moment, but here each new try asks for one more connection. *Domain 2, Applications and Integration (2.4 Integration Resilience). Read:* [19.17 What if the database is slow or asleep?, "What is a connection pool?"](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/a-database-behind-a-stateless-server/#what-is-a-connection-pool)

**10. B.** The owner of a table skips its policies until the table is forced. Forcing doesn't stop a role with `BYPASSRLS`, so on Neon check that right first. (A) decides which rows a role may write, and this test only reads. (C) makes the filter faster on a big table, but it doesn't change who is filtered. (D) is needed when no policy covers a role, but here the policy is for all roles, and the owner skips every policy. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [19.8 What if a query forgets its company filter?, "Who skips row-level security?"](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/row-level-security/#who-skips-row-level-security)

**11. A.** The setting then ends with the transaction, so the next request finds no company and sees no rows. A mistake shows at once. (B) can put the setting on one connection and the query on another. (C) is a good second guard, but the setting still stays behind, and one query without the clause leaks again. (D) works on a good day, but a request that stops halfway never reaches its last line. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [19.9 What if the last call's company is still set?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/one-company-per-transaction/)

**12. D.** Pages and summaries keep results inside the model's context. (A) shrinks little and stays huge, (B) still floods the context, and (C) trims columns but still returns thousands of rows. *Domain 6, Prompt and Context Engineering (6.1 Context Management for Long-Running Sessions). Read:* [19.17 What if the database is slow or asleep?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/a-database-behind-a-stateless-server/)

**13. A.** The learner already knows two mistakes, and a sentence now costs less than a change to finished code. (B) is a habit to keep, but a missing table is hard to see in a diff, because nothing shows there. (C) is right when the tests cover the case, but these tests run as a role that may skip the policies. (D) can find mistakes that Claude can see, but only the learner knows that categories belong to a company. *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [12.3 Permissions, and plan before you act, "How do I read a plan?"](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/permissions-and-plan/#how-do-i-read-a-plan)

**14. B.** Only the sessions that need the tool get it, and a mistake can reach only one branch. (A) limits which sessions see the tool, but each of them can still change the main branch. (C) is right for questions about real data, but a migration has to write, and on another branch. (D) asks the agent to be careful, but the connection itself still allows everything. *Domain 3, Claude Code (3.2 Claude Code Customization and Extension). Read:* [16.9 Installing is a trust decision](https://agentfactory.panaversity.org/building-ai-workers/skills-and-plugins/installing-is-a-trust-decision/)

**15. C.** To the cache, both companies send the same query, so B can get A's saved answer without asking the database. As a second guard, every query should also name the company as a parameter. (A) would show rows of all companies in every call, not only sometimes. (B) is the cause when the company is set for a whole connection, but here each transaction sets its own. (D) can change which 20 rows of its own a company gets, but never whose rows they are. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [19.9 What if the last call's company is still set?, "Can a cache mix companies?"](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/one-company-per-transaction/#can-a-cache-mix-companies)

</details>

## Submission checklist

Submit through your **fork**, following [SUBMITTING.md](../SUBMITTING.md). ⛔ Do not open a pull request to the bootcamp repo.

- [ ] Your fork is synced with the bootcamp repo
- [ ] All code for this step is in `step-06-neon-production/` and pushed to your fork
- [ ] No secrets are committed (`.dev.vars.example` only)
- [ ] The server is deployed to your own Cloudflare account and the `/mcp` URL works
- [ ] Row-level security is forced on every business table, the connector role has no BYPASSRLS, and the data matrix and the query check pass and caught each planted bug
- [ ] It works in claude.ai or Claude Desktop
- [ ] It works in ChatGPT (custom MCP server)
- [ ] Screenshots are committed in this step's folder as `claude.png` and `chatgpt.png` (add more files if you need them, and crop out anything private), showing paging through orders and creating an order in **Claude** and **ChatGPT**
- [ ] NOTES.md starts with this step's live `/mcp` URL
- [ ] **[Reflection](../docs/take-charge-of-your-own-learning.md#after-each-step-reflect):** `NOTES.md` ends with three lines in your own words: what you learned, what was hard and how you got past it, and what you will learn next on your own
- [ ] Tagged `step-06-done` and pushed (in GitHub Desktop: **History**, right-click the commit, **Create Tag…**, then **Push origin**)
- [ ] Submitted once through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6), or your response there updated: fork URL, the last step you completed and its live server URL (see [SUBMITTING.md](../SUBMITTING.md#8-submit-your-work))

## References

- [Neon documentation](https://neon.com/docs)

---

← [Step 05: Relational Databases and Normal Forms with Neon](../step-05-relational-databases/) · [Roadmap](../README.md#roadmap) · [Step 07: Multi-Tenant MCP Servers and Databases](../step-07-multi-tenancy/) →
