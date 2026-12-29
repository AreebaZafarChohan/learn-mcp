# Step 05: Relational Databases and Normal Forms with Neon

> 🧑‍🏫 **Don't read this page like a book.** Open the bootcamp's folder in Claude Code or OpenCode and say `hi`. Your agent starts your next unfinished step by itself (or type `Teach me step 05` for this one) and takes you through it, one piece at a time ([how it works](../README.md#how-to-use-this-bootcamp-the-ai-teaches-you)).

Give your remote MCP server a real business database, and learn to design one well while you do it. The server connects to Neon Postgres, its migrations create a sales schema that you take from a messy spreadsheet through the first three normal forms (1NF, 2NF and 3NF), and new read-only tools let Claude and ChatGPT explore the schema, answer business questions from it and show why normalization matters. Auth stays in D1, and the KV notes tools from steps 2 to 4 are replaced by sales data.

> 🏬 **Stockroom's ask:** Notes aren't enough. Stockroom's customers want to ask about their sales ("who bought the most last month?"), and their history arrives as a messy spreadsheet. You design a proper sales database in Neon that the model can answer from.

> 🎓 **In a class?** This step is part of **class 4 of 15**. Open the [class 4 workspace](../docs/classes/class-04.md) for the day's plan and prompts. In class: instructions 1 to 5. At home: instructions 6 and 7, the walkthrough and the ER diagram. Studying on your own, or in the hackathon? Follow the step as written and submit once at the end ([semester edition](../docs/semester-edition.md)).

## Learn first

This bootcamp is the hands-on companion to [The AI Agent Factory](https://agentfactory.panaversity.org/). Study these lessons from the book **before** you start building this step:

- [19.1 Why move the data out of the code?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/why-a-database-now/). Why business data moves into a database server, separate from the sign-in data.
- [19.2 What are tables, rows and keys?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/tables-rows-and-keys-from-zero/). Tables, columns, primary and foreign keys, and the three shapes of query.
- [19.3 How do you read SQL an agent wrote?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/reading-sql/). Reading SQL before you trust it, including SQL a coding agent writes.
- [19.5 Where does each fact belong?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/third-normal-form-in-detail/). Normal forms from zero, then 3NF in detail, and when to keep a copy on purpose.
- [Field guide F5, The SQL in detail](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/field-guide-business-data-and-retrieval/#f5-the-sql-in-detail). The SQL reference, with first, second and third normal form side by side.
- [Field guide F1, Postgres from zero](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/field-guide-business-data-and-retrieval/#f1-postgres-from-zero) and [F2, Neon from zero](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/field-guide-business-data-and-retrieval/#f2-neon-from-zero). Setting up Postgres on Neon.
- [19.6 How do you change tables that are in use?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/changing-the-tables-safely/). Numbered migrations, applied once and in order.
- *Optional:* [18.8 How do you read the sign-in server's records?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/tables-rows-and-relationships/). The same ideas at reading depth, if you want a gentler start.

**Official docs.** Keep these open while you build:

- [Neon: architecture overview](https://neon.com/docs/introduction/architecture-overview). What serverless Postgres is.
- [Neon: branching](https://neon.com/docs/introduction/branching). A throwaway copy of your database for trying designs and migrations.
- [Neon: roles](https://neon.com/docs/manage/roles). The database users the server connects as.
- [Neon: connect from Cloudflare Workers](https://neon.com/docs/guides/cloudflare-workers). Why node-postgres with Hyperdrive is the recommended way to reach Neon from a Worker.
- [Cloudflare Workers: secrets](https://developers.cloudflare.com/workers/configuration/secrets/). Keeping the Neon connection string out of git.
- [PostgreSQL: data definition](https://www.postgresql.org/docs/current/ddl.html). Tables, constraints and keys in Postgres itself.
- [PostgreSQL: queries](https://www.postgresql.org/docs/current/queries.html). `SELECT`, joins and grouping.

## Why this step matters

Almost every client server you build as an FDE has a database behind it, and a badly designed one causes bugs no tool description can fix: a customer's city that differs between orders, a product renamed in one place but not another, totals that don't add up. Normal forms are the simple rules that keep each fact in one place. Designing the schema inside your MCP server, and watching the model answer questions from it, shows you exactly how the design shapes what your tools can do.

## Why this technology in an MCP server: A relational database (Neon Postgres) and normal forms

- **What it is.** A relational database stores data in tables linked by keys and answers questions with SQL. Neon is serverless Postgres with database branching and a driver that works from Workers. Normal forms are the design rules that keep each fact in one place.
- **Why an MCP server uses it.** Most client servers exist to let a model work with a business's data. The questions users ask ("top products last quarter", "best customers") are joins, filters and totals, which SQL answers exactly. A normalized schema means every tool returns the same, consistent answer, and fixed SQL behind each tool keeps the model from running queries you didn't write.
- **What it solves.** A flat spreadsheet repeats facts, so the same customer can have two addresses and totals drift. Normalization removes those contradictions before a model ever reads the data.
- **Alternatives.** D1 (SQLite) works for smaller data, and we keep it for sign-in. Supabase or another hosted Postgres works the same way. Document databases are weaker at the joins and totals business questions need.

**In the Agent Factory Stack.** Neon Postgres becomes the stack's system of record here. See [Why these foundations](../docs/agent-factory-stack.md#why-these-foundations) in the stack guide.

## What you will learn

- Explain tables, rows, primary keys and foreign keys, and how tables relate (one-to-many, many-to-many)
- Connect your Worker to Neon with a driver that works on Cloudflare, with the connection string as a Worker secret
- Apply **first normal form** (one value per cell, no repeating groups)
- Apply **second normal form** (every fact depends on the whole key)
- Apply **third normal form** (no fact depends on another non-key column)
- Know when to keep a copy on purpose, such as the price at the time of sale
- Write the design as numbered migrations, with constraints that enforce the rules, run from the server project
- Expose the schema through safe, read-only tools with fixed SQL, never SQL written by the model

## What you will build

The step 4 server, now backed by Neon. Its migrations load a flat spreadsheet of a year's sales (one row per order line, repeating the customer's details and the product's name, category and price) into a `staging` schema, then create the normalized 3NF design: `customers`, `categories`, `products`, `orders` and `order_items`, each row owned by a company (`org_id`, the tenant from step 4). Three read-only tools sit on top:

- `describe_schema`: the tables, columns and keys, so the model can explain the design.
- `answer_business_question`: one of ten named questions (monthly revenue, top products, best customers and so on), each a fixed, parameterized query scoped to the signed-in user's company.
- `compare_designs`: runs the same question against the flat table and the normalized tables, and shows the anomalies the flat design causes.

## Key concepts

- **Primary key**: The column (or columns) that identifies one row, such as `order_id`.
- **Foreign key**: A column that points to a row in another table, such as `orders.customer_id`.
- **First normal form (1NF)**: Each cell holds one value, and there are no repeating groups like "product1, product2".
- **Second normal form (2NF)**: In a table with a composite key, every other column depends on the whole key, not part of it.
- **Third normal form (3NF)**: No column depends on another non-key column, so each fact is stored once, in the table it describes.
- **A copy on purpose**: Storing `unit_price` on each order line breaks 3NF deliberately, because the sale price must not change when the catalog price does.
- **Migrations**: Numbered SQL files that change the schema once, in order, so every database ends up the same.
- **Fixed SQL behind tools**: Tools run queries you wrote and reviewed, with parameters, so the model can never run arbitrary SQL.

## Outline

1. Why a relational database, and connecting the Worker to Neon
2. Tables, rows and keys
3. The flat sales spreadsheet and its anomalies
4. First, second and third normal form
5. The copy we keep on purpose
6. Constraints, migrations and seed data
7. Read-only tools over the schema
8. Testing in Claude and ChatGPT

## Prerequisites

- [Step 4](../step-04-auth/)
- The tools and accounts listed in the [main README](../README.md#prerequisites), including a Neon account

## Build it with Claude Code

> 🧭 **Work with the [Panaversity AI Method](../docs/panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../docs/panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

Every step is built with **Claude in a thread of your bootcamp's Claude project**, working on your local clone (see [How we work](../README.md#how-we-work-local-first-human-in-the-loop)). Follow the instructions in order and paste each prompt into the thread. Read what Claude proposes before you approve it, because understanding the code is the point. Claude never commits or pushes: you review the changes, then commit and push them in GitHub Desktop. The prompts use Anthropic's `build-mcp-server` and `build-mcp-app` skills (see [Built-in skills](../README.md#built-in-skills)). In this step, ask Claude to explain every SQL statement, and predict each result before you run it.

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

**6. Add the read-only tools.**

```text
Add three read-only tools, each scoped to the signed-in user's company: describe_schema (tables, columns and keys), answer_business_question (an enum of ten named questions such as monthly_revenue and top_products, each a fixed parameterized query) and compare_designs (runs one question against staging.flat_sales and the normalized tables and reports the differences and anomalies). Never accept SQL from the model. Set readOnlyHint and write descriptions that tell the model when to use each tool.
```

**7. Deploy and test.**

```text
Apply the migrations to a fresh Neon branch, set the secret, deploy, and give me prompts to try in Claude and ChatGPT: one that asks the model to explain the schema, three business questions, and one that asks why the old spreadsheet gave a customer two different cities.
```

## Testing targets

- claude.ai and Claude Desktop (primary)
- ChatGPT (custom MCP server)

## Talk it through with your teacher

Do this when the work is done, before you commit. Your agent is your teacher here: it asks, and you answer in your own words. If it doesn't start by itself, paste this:

```text
Be my teacher for this step. Pick one table from my schema and ask me what would go wrong if a customer changed address while the data was still in the spreadsheet. Then ask me to name the normal form that fixes it, and one copy of data I kept on purpose. Ask one question at a time and wait for my answer. When I'm wrong, say so plainly and give me a hint, not the answer. At the end, tell me what I understand well and one thing to go back to. Don't change any files.
```

## Practice questions

> 🖥️ **[Answer these questions on their own page](https://panaversity.github.io/learn-mcp/practice/step-05.html)**: a case stays on the screen beside its questions, and you see the answer and the reasons after each one.

> 📝 **Practice in the CCDV-F 1.1 style.** Fifteen questions, written like the exam's: each has four options and one right answer. The first eight are on two cases about Stockroom's customers, four on each: read the case, and look for the fact or the constraint that decides each question. The other seven stand alone. Answer them on your own, without AI and without your code open, in about two minutes each. Write your answers on one line in this step's `NOTES.md` (for example `Practice: 1 B, 2 D, 3 A, …`) before you open the answers, then mark them. They were written for this bootcamp, so they are not the exam's own questions, and they aren't graded: they add nothing to this step's submission checklist. These questions were renewed on 27 December 2026, so if you answered them before that day, answer them again before you run step 22's scorer. If you miss one, read the book section its answer names. [Step 22](../step-22-know-the-exam/) brings your scores together by exam domain. Once you have answered on your own, you can also practise with the [practice-questions skill](../docs/practice-questions.md): ask it for `practice questions for step 5` and it asks one question at a time, marks your answer from the key and explains it, offers this step's book quiz questions, and can write new questions on the step's topics. In a class, practice questions are home work.

#### Case 1: Two years of olive oil

> Izmir Olive Traders sells olive oil to shops and restaurants in Turkey. It is moving to Stockroom, and its sales of the last two years come as one spreadsheet with 14,000 rows, one for each order line. You design the tables in Neon and write the migration that loads the sheet.
>
> Customers often phone a day later and add more of an oil that is already on their order. The clerk writes it as one more line, at the same price. Prices are for one litre and have four decimals, such as 312.4750 lira. (A lira has 100 kuruş.) The sheet holds only orders that have left the warehouse. In 40 rows, the cell `paid on` is empty.
>
> **Constraints**
>
> 1. An order leaves the warehouse only after the customer has paid for it.
> 2. A customer has one address. New orders can wait for weeks, and if the customer moves, they go to the new address. The delivery company keeps its own record of where each order went.
> 3. The bookkeeper, Defne, has the bank's papers and can correct the sheet in the first week. Later she checks the tables against the sheet, and each row of the sheet must be one line there.

**1.** What should the primary key of `order_items` be? *Choose one.*

- **A.** `(org_id, order_id, product_id, quantity)`
- **B.** `(org_id, order_id, product_id)`
- **C.** `(org_id, order_id, line_no)`
- **D.** `(org_id, order_id, product_id, unit_price)`

**2.** Where should the design keep the delivery address? *Choose one.*

- **A.** In `customers`, with one more row each time the customer moves
- **B.** In `orders`, copied from the customer at the time of the order
- **C.** In `customers` only, in the one row that this customer has
- **D.** In both tables, and a nightly job copies changes to `orders`

**3.** What should the migration do with a row that has nothing in `paid on`? *Choose one.*

- **A.** Load it with `NULL`, which means that no payment has come
- **B.** Keep it out of the tables, and put it on a list for Defne
- **C.** Load it with `1900-01-01`, so that the column has no gaps
- **D.** Load it with the date of the order, and add a note to the row

**4.** Which type should the column `unit_price` have? *Choose one.*

- **A.** `text`, as in the sheet
- **B.** `bigint`, in whole kuruş
- **C.** `double precision`, in lira
- **D.** `numeric(12,4)`, in lira

#### Case 2: Questions about 240 schools

> Cebu School Goods sells uniforms, bags and paper to schools in the Philippines. All its orders since January 2023 are in Neon, and its staff ask Claude about them through Stockroom's read-only tools. Behind each tool stands a fixed query with parameters.
>
> The table `schools` has 240 rows. Of these schools, 12 have no e-mail address, and 35 have never ordered anything. All the orders together number 1,900.
>
> Each school sets the dates of its own terms, and they are different every year. The staff know them, but they are not in the database.
>
> **Constraints**
>
> 1. The company takes no orders in April and May, when its schools are on holiday.
> 2. In June the schools send back what they didn't sell. The staff enter this as an order line with a minus quantity, so that it lowers the sales total.

**5.** The owner asks for the revenue of April 2025, and the query finds no rows. What should the tool answer? *Choose one.*

- **A.** "April 2025: 0 orders, and a revenue of 0 pesos."
- **B.** "The query for April 2025 did not work. Try later."
- **C.** "No orders found. Check the month, then try again."
- **D.** "No sales data is loaded for April 2025."

**6.** The staff ask how many schools are on the list, and the tool says 205. What is the most likely mistake in its query? *Choose one.*

- **A.** It counts the column `email`, so it skips the empty cells
- **B.** It counts all the rows that a join with `orders` gives
- **C.** It counts each school once, but after a join with `orders`
- **D.** It stops at a `LIMIT` that is lower than the number of schools

**7.** The staff want the best-selling products for a school's last term. What should `top_products` take as its input, next to the school? *Choose one.*

- **A.** A first day and a last day, both as dates
- **B.** A year and a month, each from a fixed list
- **C.** One of three names: first, second or third term
- **D.** The number of days to look back from today

**8.** In `order_items`, the column `quantity` is already `NOT NULL`. Which check should the migration add to it? *Choose one.*

- **A.** `CHECK (quantity <> 0)`
- **B.** `CHECK (quantity BETWEEN 1 AND 1000)`
- **C.** `CHECK (quantity >= 0)`
- **D.** `CHECK (quantity > 0)`

#### Single questions

**9.** `order_items` has the key `(order_id, product_id)`, and also holds `product_name` and `unit_price`. Prices change every month, and an old order must keep the price of its day. When a product gets a new name, all reports should show the new one. Which column should leave `order_items`? *Choose one.*

- **A.** `product_name`, because it depends on the product alone
- **B.** `unit_price`, because `products` has a price as well
- **C.** Both, because each value is repeated on many order lines
- **D.** Neither, because a nightly job can copy each new name

**10.** For three hours, one thread has built the tables of a step. Now Claude edits a migration as if its first version were still there, and forgets a rule from the first message. The tables are finished and committed. The next job is the read-only tools. What should the learner do? *Choose one.*

- **A.** Repeat the rule in this thread, and then ask for the tools
- **B.** Compact this thread into a summary, and then ask for the tools
- **C.** Give this thread a stronger model, and then ask for the tools
- **D.** Have the thread write down where things stand, and start a new one

**11.** A team wants Claude to answer questions such as "Who were our top customers last month?" from its Postgres tables. The managers ask about ten different things, in many different words. Which design is safest and still useful to them? *Choose one.*

- **A.** A tool that runs the model's SQL in a transaction, and then undoes it
- **B.** A tool with ten named questions, each with a fixed query behind it
- **C.** A tool that runs the model's SQL, if it begins with `SELECT`
- **D.** A tool that shows the model's SQL to the manager before it runs

**12.** A tool puts a customer's name into its SQL text between two quotes. It works until someone asks about "O'Brien Stores", and then the query fails. How should the developer repair it? *Choose one.*

- **A.** Send the name as a parameter, beside the text of the query
- **B.** Write each quote in the name twice before it goes into the text
- **C.** Refuse every name with a quote, in the tool's input schema
- **D.** Run the query with a role that can only read this table

**13.** A developer changes a table's shape by editing the original `001_create_tables.sql` file and re-running it on their database. Teammates' databases and production now differ. What should they have done? *Choose one.*

- **A.** Edited the file in place, and asked every teammate to drop their database and run all files again
- **B.** Changed the production database by hand first, then copied the change into the original file
- **C.** Added a new numbered migration that makes the change, so every database applies it once in order
- **D.** Edited the original file, then run a script that compares each database's schema and fixes any drift

**14.** A learner wants Claude to run the migration script against Neon. The script runs on the learner's computer and needs the connection string, which holds the database password. How should the script get it? *Choose one.*

- **A.** From the chat, where the learner pastes it for Claude
- **B.** From a file on the computer that git ignores
- **C.** From `cloudflare.config.ts`, next to the other settings
- **D.** From the Worker's secret, which the script asks for

**15.** A developer wants every new SQL migration reviewed for a missing `org_id` and a missing down step. The review reads many files, and they don't want its output to fill the main session's context. What fits best? *Choose one.*

- **A.** A longer `CLAUDE.md` listing every migration rule, read at the start of each session
- **B.** A `/review` command run in the main session after each migration is written
- **C.** A skill with the review rules, loaded into the main session when needed
- **D.** A reviewer subagent with read-only tools that returns a short verdict for each file

### Answers

<details>
<summary>Open the answers only after you have answered all fifteen</summary>

**1. C.** One order can hold the same oil twice at the same price. Only a line number tells the two lines apart. (A) works until a customer adds the same quantity again. Then the second line is refused. (B) is a common key, and it is right when each product stands on an order once. Here the database would refuse the line that was added by phone. The loader could add the two quantities together, but then Defne would not find both rows of the sheet (constraint 3). (D) fails in the same way, because the added line has the same price. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [19.2 What are tables, rows and keys?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/tables-rows-and-keys-from-zero/)

**2. C.** The address is a fact about the customer, and a waiting order must follow it (constraint 2). Nobody needs the old address in Stockroom. (A) gives one customer two rows, and the waiting orders still point to the old one. (B) is a good copy on purpose when the order must show for years where it went. Here a waiting order would go to the old address. (D) stores the fact twice, and an order that leaves before the job runs goes to the old address. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [19.5 Where does each fact belong?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/third-normal-form-in-detail/)

**3. B.** Every order in the sheet has left the warehouse, so every one has been paid (constraint 1). The date is missing by mistake, and Defne can find it (constraint 3). (A) is right when an empty cell means "not paid yet". Here every query for unpaid orders would list customers who have paid. (C) stores a false date, which every query on payments would then have to leave out. (D) invents a date, and the reports would show it like a real one. *Domain 6, Prompt and Context Engineering (6.3 Structured Output and Defensive Parsing). Read:* [19.3 How do you read SQL an agent wrote? "Block 4. NULL means 'no value', and nothing equals it"](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/reading-sql/#block-4-null-means-no-value-and-nothing-equals-it)

**4. D.** The prices have four decimals, so they need a number type that keeps all four exactly. (A) keeps the digits, but it sorts them as text, so 95 comes after 312. (B) is a good way to keep money when every price is a whole number of kuruş. Here 312.4750 lira is 31,247.5 kuruş, and the half is lost. (C) holds most decimal numbers only nearly, so long sums can be a little wrong. *Domain 6, Prompt and Context Engineering (6.3 Structured Output and Defensive Parsing). Read:* [PostgreSQL: Documentation: Numeric Types](https://www.postgresql.org/docs/current/datatype-numeric.html)

**5. A.** All orders since 2023 are loaded, and the company sells nothing in April (constraint 1). Zero is the true answer. (B) reports a fault where there is none. The query worked and found nothing. (C) treats a good question as a mistake, and the model may try other months. (D) is the right warning when a month was never loaded. Here it sends the owner to look for data that isn't missing. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [17.3 What should a tool say when it fails?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/errors-that-say-what-to-do-next/)

**6. C.** A join drops every school that has no order, and 240 less 35 is 205. (A) would give 228, because 12 schools have no address. (B) is a common mistake too, but it would give 1,900. (D) would give a round number such as 100 or 200, and nothing in the case points to one. *Domain 4, Eval, Testing, and Debugging (4.2 Failure-Mode Diagnosis). Read:* [19.3 How do you read SQL an agent wrote? "Block 2. A join gives one row for every match"](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/reading-sql/#block-2-a-join-gives-one-row-for-every-match)

**7. A.** The terms are different for each school and each year, and only the staff know them. Dates can describe any term. (B) can't describe a term that starts or ends in the middle of a month. (C) is a tight input that a model can hardly get wrong. It needs terms that the server knows, and here it doesn't know them. (D) always ends today, but a school's last term ended some time ago. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [17.2 How does the model pick the right tool?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/a-tool-is-its-description/)

**8. A.** Goods that come back are stored with a minus quantity (constraint 2). Only a line with zero pieces makes no sense. (B) catches a slip such as 50,000 bags, but it refuses every return as well. (C) refuses the returns too, and it lets in lines with zero pieces. (D) is the usual rule for order lines. Here the database would refuse every return. *Domain 6, Prompt and Context Engineering (6.3 Structured Output and Defensive Parsing). Read:* [Field guide F1, Postgres from zero](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/field-guide-business-data-and-retrieval/#f1-postgres-from-zero)

**9. A.** The name is a fact about the product, which is only one part of the key. This breaks second normal form, and a new name would have to be changed on every line. (B) loses the price of the day, which is a fact about this order line and not about the product. (C) is right about the name, but a value that repeats is not always a copy of the same fact. (D) can work when reports may be a day late, but until the job has run, two names stand for one product. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [19.5 Where does each fact belong?, "When is a copy not a copy?"](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/third-normal-form-in-detail/#when-is-a-copy-not-a-copy)

**10. D.** The thread is full of old text, and a new job is a good moment for a clean start with a short written handover. (A) helps with one slip, but old file contents stay in the context, and the next rule is lost too. (B) fits a long job that still goes well, but this one doesn't, and a summary can carry the mistakes along. (C) fits a hard problem, but here the thread has too much old text, not too little thinking. *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [12.5 Context, sessions and choosing the effort, "What can I do about it?"](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/context-sessions-effort/#what-can-i-do-about-it)

**11. B.** The model picks a question and fills in parameters, and people have reviewed each query. (A) keeps the data unchanged, but the model can still read any table and start a very slow query. (C) stops most writes, but a `SELECT` can also read what this person must not see. (D) is fine for a developer who reads SQL, but a manager can't judge it and would click yes. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [19.3 How do you read SQL an agent wrote?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/reading-sql/)

**12. A.** With a parameter, the name never becomes part of the SQL, so no name can break the query or change it. (B) repairs this name, but one place where somebody forgets it opens the way for SQL injection. (C) closes that way, but the shop's real customer can no longer be found. (D) limits the harm of an injection and is worth having, but this query would still fail. *Domain 7, Security and Safety (7.1 Prompt Injection and Jailbreak Defense). Read:* [19.3 How do you read SQL an agent wrote?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/reading-sql/)

**13. C.** Numbered migrations, applied once and in order, keep every database the same. (A) destroys data, (B) lets environments drift, and (D) repairs drift after it happens instead of recording each change once, in order. *Domain 2, Applications and Integration (2.3 Configuration and SDLC Integration). Read:* [19.6 How do you change tables that are in use?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/changing-the-tables-safely/)

**14. B.** The script reads the file by itself, so the password is in no chat and in no commit. (A) would work once, but the password then stays in the conversation and has gone to the model's provider. (C) is the right place for settings that are not secret, but this file is committed. (D) is right for the deployed Worker, but Cloudflare doesn't show a secret's value again, so a script on the computer can't fetch it. *Domain 7, Security and Safety (7.3 API Key and Credential Handling). Read:* [Field guide F0, The repository you start with, and the secrets on your computer](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/field-guide-business-data-and-retrieval/#f0-the-repository-you-start-with-and-the-secrets-on-your-computer)

**15. D.** A subagent works in its own context with limited tools, and hands back only the result. (A) gives the agent the rules while it writes, but nobody then checks the finished file. (B) does the review, but in the main session, which fills up with every file that it reads. (C) loads the rules only when they are needed, but the reading still happens in the main session. *Domain 3, Claude Code (3.2 Claude Code Customization and Extension). Read:* [16.2 Choosing the right piece](https://agentfactory.panaversity.org/building-ai-workers/skills-and-plugins/choosing-the-right-piece/)

</details>

## Submission checklist

Submit through your **fork**, following [SUBMITTING.md](../SUBMITTING.md). ⛔ Do not open a pull request to the bootcamp repo.

- [ ] Your fork is synced with the bootcamp repo
- [ ] All code for this step is in `step-05-relational-databases/` and pushed to your fork
- [ ] No secrets are committed (`.dev.vars.example` only, and no Neon connection string)
- [ ] The server is deployed to your own Cloudflare account and the `/mcp` URL works
- [ ] The migrations run cleanly on a fresh Neon branch
- [ ] NOTES.md has the 1NF, 2NF and 3NF walkthrough and the ER diagram
- [ ] It works in claude.ai or Claude Desktop
- [ ] It works in ChatGPT (custom MCP server)
- [ ] Screenshots are committed in this step's folder as `claude.png` and `chatgpt.png` (add more files if you need them, and crop out anything private), showing the model explaining your schema and answering a business question in **Claude** and **ChatGPT**
- [ ] NOTES.md starts with this step's live `/mcp` URL
- [ ] **[Reflection](../docs/take-charge-of-your-own-learning.md#after-each-step-reflect):** `NOTES.md` ends with three lines in your own words: what you learned, what was hard and how you got past it, and what you will learn next on your own
- [ ] Tagged `step-05-done` and pushed (in GitHub Desktop: **History**, right-click the commit, **Create Tag…**, then **Push origin**)
- [ ] Submitted once through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6), or your response there updated: fork URL, the last step you completed and its live server URL (see [SUBMITTING.md](../SUBMITTING.md#8-submit-your-work))

## References

- [Neon documentation](https://neon.com/docs)
- [PostgreSQL documentation](https://www.postgresql.org/docs/current/)

---

← [Step 04: Adding Authorization with Better Auth and D1](../step-04-auth/) · [Roadmap](../README.md#roadmap) · [Step 06: Production Data Tools on Neon: Hyperdrive, Writes and Row-Level Security](../step-06-neon-production/) →
