# Step 21: Capstone: A Complete MCP App for a Real Client

> 🧑‍🏫 **Don't read this page like a book.** Open the bootcamp's folder in Claude Code or OpenCode and say `hi`. Your agent starts your next unfinished step by itself (or type `Teach me step 21` for this one) and takes you through it, one piece at a time ([how it works](../README.md#how-to-use-this-bootcamp-the-ai-teaches-you)).

Build one complete, client-ready MCP app with the simplest design that meets a client's needs. Every capstone has the same core: a multi-tenant remote MCP server on Cloudflare Workers with sign-in, business data in Neon with row-level security, screens chosen from intent, security, tests, production deploys and a price. On top of that core, you add only the extras the client actually needs (company SSO, a dedicated database for an enterprise customer, search by meaning, skills, Durable Objects, Queues, Workflows, Tasks, Events, self-serve billing, a directory listing and more), and you justify each one. The capstone grades your judgment, not how many technologies you use. This time you don't extend the sales server. You start Stockroom's next product from a brief (or a product for a client of your own), which is the job you'll do as an FDE or a founder, and the result is your portfolio piece.

> 🏬 **Stockroom's ask:** Stockroom's sales assistant is selling, and its customers now want inventory and purchasing too. This time Stockroom hands you a brief instead of prompts. (You may bring a client of your own instead.)

> 🎓 **In a class?** This step is part of **class 14 of 15**. Open the [class 14 workspace](../docs/classes/class-14.md) for the day's plan and prompts. In class: instructions 1 to 4 started: the design challenged in groups, and an AI-free challenge. At home: the rest of instruction 4, instructions 5 to 9, the demo video, the required reading, **defence 6**. Class learners submit **milestone 6** after class 14. Studying on your own, or in the hackathon? Follow the step as written and submit once at the end ([semester edition](../docs/semester-edition.md)).

> **Note:** Some extensions (Skills over MCP, Tasks and Events) may still be rolling out in Claude or ChatGPT. Check the [client support matrix](https://modelcontextprotocol.io/extensions/client-matrix). If you choose one of them, make sure the app still works through plain tools where a client doesn't support them yet.

## Learn first

This bootcamp is the hands-on companion to [The AI Agent Factory](https://agentfactory.panaversity.org/). Study these lessons from the book **before** you start building this step:

- [17.5 When is a connector worth writing?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/built-in-custom-skill-or-connector/). Deciding what the client actually needs before building.
- [20.15 How do the pieces fit together?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/how-the-pieces-fit/). Core MCP plus extensions as one connector, the common mistakes, and (in its last section) where the check of who has paid goes when the app has screens.
- [18.9 How does one connector serve many companies?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/what-a-tenant-is/). A product serves many companies, and each company's people and data stay apart.
- [19.7 Shared tables, or a database per company?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/three-ways-to-keep-data-apart/). Choosing how tenants are separated in Neon.
- [Lab 20b, a full interactive app](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/lab-review-workspace/). A worked example of a full app, end to end.
- *Optional:* [17.10 How do you see what a connector did?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/watching-a-connector/). Knowing what the app is doing once real users arrive.

**Official docs.** Keep these open while you build:

- [MCP specification (2026-07-28)](https://modelcontextprotocol.io/specification/2026-07-28). The protocol, for every design decision you make.
- [MCP extensions overview](https://modelcontextprotocol.io/extensions/overview). All the extensions your app uses, in one place.
- [Better Auth: organization plugin](https://better-auth.com/docs/plugins/organization). Companies, members and roles for a multi-tenant app.
- [Neon: branching](https://neon.com/docs/introduction/branching). A separate branch for the new product and for testing.
- [Cloudflare Workers: pricing](https://developers.cloudflare.com/workers/platform/pricing/). Your running costs, for pricing the product.
- [Neon: plans](https://neon.com/docs/introduction/plans). Database costs, for pricing the product.

## Why this step matters

Every earlier step taught one technology on the same sales server, with the prompts written for you. Clients don't arrive with prompts. They arrive with a business problem, and you decide which parts to use and how they fit. The capstone proves you can take a brief, design the product, build it with Claude Code, ship it to the AI apps the client already uses, and explain your choices. It is the piece you show to clients and employers, and it pulls together what you practised for the PCDV-F and CCDV-F exams.

## Why this technology in an MCP server: The right ones, together

- **What it is.** The capstone combines the bootcamp's core technologies with the extras a real client needs. The requirements table below marks each feature as core or extra, and maps it to the technology and step that teaches it.
- **Why an MCP server uses it.** Each technology solves a different problem for an MCP server: Workers make it reachable, resources and prompts give users data and starting points, OAuth says who is calling, Neon holds the business data, pgvector searches it by meaning, KV caches it, MCP Apps shows it, skills teach the model the job, Durable Objects keep exact per-user state, Queues and Workflows run long work, Tasks and Events give that work a standard face, security hardening, tests and environments keep it safe and reliable, and billing and directory listing make it a product.
- **What it solves.** A real client's problem, end to end, in the AI apps they already use.
- **Alternatives.** Use the simplest piece that meets each requirement, and say why in NOTES.md. An extra you add without a client need costs points, because clients pay for a product they can run, not for a tour of the bootcamp. A client on another cloud may need other hosting or databases, but the MCP design (tools, auth, widgets, skills, tasks and events) carries over unchanged.

**In the Agent Factory Stack.** The capstone uses the whole stack, and the guide says when a client's situation justifies something else. See [When to choose something else](../docs/agent-factory-stack.md#when-to-choose-something-else) in the stack guide.

## What you will learn

- Turn a client brief into an architecture, choosing the right Cloudflare service and MCP feature for each requirement (the rules in [AGENTS.md](../AGENTS.md))
- Build a multi-tenant MCP server from scratch, where each company's users and data stay apart
- Combine the core technologies with only the extras a client needs, into one product that works in Claude and ChatGPT
- Plan fallbacks for extensions a client doesn't support yet
- Evaluate the product with realistic prompts, and document it for a client handover
- Present the product: a short demo, an architecture diagram and a price you could charge

## What you will build

**Stockroom Inventory**: Stockroom's next product, an AI-native inventory and purchasing app for the same small distributors and retailers. Their staff run the stockroom by asking Claude or ChatGPT, and the right screen appears in the chat. You may pick another client and domain instead (for example a clinic's appointments or a contractor's jobs), as long as your product meets this table. Build every **Core** row. Then pick at least two **Extra** rows that your client needs, and for each one write in NOTES.md the need, why something simpler isn't enough, and what it costs to run. For each extra you leave out, write one line on why the client doesn't need it.

| Requirement | Core or extra | Stockroom feature | Technology (step) |
| --- | --- | --- | --- |
| Remote server, good tools | Core | Tools for products, stock levels, suppliers and purchase orders, with annotations and recoverable errors | Workers, tool design (1, 2) |
| Reference data and starter prompts | Extra | Supplier terms and the product catalog as resources, and prompts such as "weekly stock check" | Resources and prompts (3) |
| Sign-in, many companies | Core | Each company has its own staff, roles (staff, manager) and data | Better Auth + D1, organization plugin (4), per-company row-level security (6) |
| Company sign-in (SSO) | Extra | A company's staff sign in with the company's own identity provider, for a client whose customers ask for it | Better Auth SSO plugin (4) |
| Tenant isolation everywhere | Core | Shared tables with row-level security, per-company settings, tenant-scoped keys, objects, messages, runs and events, and a cross-tenant test suite | Multi-tenant architecture (7) |
| Enterprise tier | Extra | A dedicated Neon database for one enterprise customer, behind the tenant router, for a client that sells to companies who require it | Multi-tenant architecture (7) |
| Business data | Core | Products, stock movements, suppliers and purchase orders, in a schema normalized to 3NF | Relational design + Neon Postgres (5, 6) |
| Search by meaning | Extra (core if the product answers questions from documents) | Supplier terms, return rules and the product catalog searchable by meaning, citing document and line or abstaining, measured by a question set in CI | pgvector retrieval (8) |
| Fast, slightly stale data | Extra | Supplier catalog and settings cached for quick lookups | Workers KV (2 to 4, 7) |
| Screens in the chat | Core | Stock table, reorder form, purchase-order card and a KPI dashboard, chosen by the model from intent | MCP Apps + generative UI (9, 19) |
| Know-how | Extra | A `weekly-reorder-review` skill that checks low stock, proposes orders and explains them, plus a per-company playbook (reorder rules and approvers) served only to that company | Skills over MCP (10) |
| Consistent per-user state | Extra | A purchase-order draft built over several messages, and per-user rate limits | Durable Objects (11) |
| Background work | Extra | Bulk import of a supplier price list or stock count from CSV, with failed rows reported | Queues (12) |
| Multi-step job with waiting | Extra | Purchase-order approval: manager approves, the order is sent, the app waits for the delivery confirmation and sends reminders | Workflows (13) |
| Long-running work, standard face | Extra | A month-end stock valuation report that clients can track | Tasks, backed by a Workflow (14) |
| Telling the client when something happens | Extra | `stock.low`, `po.approved` and `delivery.received` events | Events (15) |
| Safe against attack | Core | A threat model, token audience checks, least-privilege tools, elicitation confirmations before destructive actions, and an injection test on supplier and order notes | Security hardening (16) |
| Proven and observable | Core | Unit and integration tests, an eval set for tool and screen choice, structured logs and traces, and a `VERIFICATION.md` at all four levels, with an oracle built from the client's acceptance tests | Testing, evals and observability (17) |
| Production | Core | Staging and production environments, CI/CD and a release checklist with rollback | Deploy and test (18) |
| A price | Core | A monthly price with the Cloudflare and Neon costs behind it, in CLIENT.md and NOTES.md | Billing and distribution (20) |
| Self-serve plans and billing | Extra | Plans per company with usage limits checked on every call, and Stripe test-mode checkout, for a product sold to many companies (a bespoke build for one client is usually invoiced instead) | Billing and distribution (20) |
| Directory listing | Extra | A directory submission pack, for a product that customers should find in Claude's and ChatGPT's directories | Billing and distribution (20) |

## Key concepts

- **Brief to architecture**: Map each client requirement to the simplest technology that meets it, and write down why.
- **Core and extras**: The core is what every multi-tenant MCP product needs. An extra earns its place only when a client need calls for it.
- **Multi-tenancy**: One deployment serves many companies, and every query, object name and queue message carries the company and user it belongs to.
- **Graceful fallback**: When a client doesn't support an extension, plain tools still get the job done.
- **Evaluation**: A fixed set of realistic prompts with the expected tools and screens, run in each client before every release.
- **Handover**: Documentation, a demo and a test plan that let a client run and trust what you built.

## Outline

1. The client brief and choosing a product
2. Architecture: mapping requirements to technologies
3. A fresh project, tenants and sign-in
4. Data model and core tools
5. Screens and generative UI
6. The extras the client needs, and why
7. Production deploy, evaluation and fallbacks
8. Demo, documentation and pricing
9. Validating with a client

## Prerequisites

- [Step 20](../step-20-billing-and-distribution/), and every step before it
- The tools and accounts listed in the [main README](../README.md#prerequisites)

## Build it with Claude Code

> 🧭 **Work with the [Panaversity AI Method](../docs/panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../docs/panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

Every step is built with **Claude in a thread of your bootcamp's Claude project**, working on your local clone (see [How we work](../README.md#how-we-work-local-first-human-in-the-loop)). Follow the instructions in order and paste each prompt into the thread. Read what Claude proposes before you approve it, because understanding the code is the point. Claude never commits or pushes: you review the changes, then commit and push them in GitHub Desktop. The prompts use Anthropic's `build-mcp-server` and `build-mcp-app` skills (see [Built-in skills](../README.md#built-in-skills)). The prompts here are shorter than in earlier steps on purpose: you make more of the decisions.

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 20 code into `step-21-capstone-mcp-app/` as a starting skeleton.**

```text
Copy my step-20 code into step-21-capstone-mcp-app/ so I can build on it. Copy only the source and config files: skip README.md (this folder already has the bootcamp's README, which must not change), NOTES.md, node_modules/, .cloudflare/, .wrangler/, dist/ and .dev.vars. Then rename the Worker in cloudflare.config.ts to learn-mcp-step-21 so it deploys alongside my earlier steps instead of replacing them, run npm install, and confirm the project still builds. Don't change any features yet.
```

**2. Switch to plan mode and design the product.**

```text
Read step-21-capstone-mcp-app/README.md and the technology rules in AGENTS.md. I'm building Stockroom Inventory (or tell me if I name another product). Propose the architecture: tenants and roles, Neon tables, the tools with their annotations, and the widgets for every Core row. Then interview me about the client's needs and propose which Extra rows to add, at least two, with the need, why something simpler isn't enough and the running cost for each, and one line for each extra we leave out. If we choose Skills, Tasks or Events, include a fallback for clients that don't support them yet. Write the agreed design to step-21-capstone-mcp-app/NOTES.md.
```

**3. Start the product on a clean base.**

```text
Remove the sales-specific code, keeping the auth, Workers, widget build and test setup. Create a new D1 database for Stockroom Inventory's sign-in and a new Neon project or branch for its data, add tenants and roles (and single sign-on with Better Auth's SSO plugin only if we chose that extra), and make every query and tool scoped to the signed-in user's company.
```

**4. Build the data model and core tools.**

```text
Create the Neon schema and seed data for two sample companies, then build the core tools for products, stock, suppliers and purchase orders. If we chose search by meaning, make supplier terms and the catalog searchable with pgvector, citing or abstaining, with a retrieval question set. Add tests that one company can never see another's data.
```

**5. Build the screens.**

```text
Build the stock table, reorder form, purchase-order card and KPI dashboard widgets, and write tool and widget descriptions so the model picks the right screen from the user's intent.
```

**6. Add only the extras you chose.**

```text
Read the extras we chose in NOTES.md. Build each one the way its step taught it, scoped to the caller's company, with tests. Don't add anything that isn't on that list. If building an extra shows it isn't needed after all, tell me so we can drop it and update NOTES.md.
```

**7. Ship and evaluate.**

```text
Write SECURITY.md with a threat model and a test for each risk, add unit and integration tests, structured logs and traces, then set up staging and production environments with CI/CD. Then write an evaluation of 25 realistic prompts from a stockroom worker and a manager, with the expected tools and screens, and help me run it in claude.ai, Claude Desktop and ChatGPT and record the results in NOTES.md. Then help me verify the product at the four levels in docs/agentic-app-verification.md: I will choose the oracle cases from the client's acceptance tests and work out each answer myself, you drive a real browser against staging as my test users only, and you draft VERIFICATION.md without changing code until I have read the mismatches.
```

**8. Make it a product and prepare the handover.**

```text
If we chose self-serve billing, add plans per company with usage limits checked on every call and Stripe test-mode checkout outside the chat, with step 20's billing tests. If we chose directory listing, write DISTRIBUTION.md with the submission pack. Then add to NOTES.md: an architecture diagram in Mermaid, setup steps for a new client, known limits and fallbacks, a three-minute demo script, and a suggested monthly price with your reasoning.
```

**9. Validate it with a client.**

```text
Help me write CLIENT.md for a real small business, or a classmate playing one: discovery notes from a 30-minute interview about how they track stock today, a one-page proposal with scope and what is out of scope, a price with the costs behind it, notes from a live demo with their feedback, and five acceptance tests in their words, each marked passed or failed after they try the app.
```

## Testing targets

- claude.ai and Claude Desktop (primary)
- ChatGPT (custom MCP server)

## Talk it through with your teacher

Do this when the work is done, before you commit. Your agent is your teacher here: it asks, and you answer in your own words. If it doesn't start by itself, paste this:

```text
Be my teacher for this step. Play the client at the final meeting. Ask me why I chose each extra, what I left out and why, and what they should worry about after I leave. Push back when an answer is vague. Ask one question at a time and wait for my answer. When I'm wrong, say so plainly and give me a hint, not the answer. At the end, tell me what I understand well and one thing to go back to. Don't change any files.
```

## Practice questions

> 🖥️ **[Answer these questions on their own page](https://panaversity.github.io/learn-mcp/practice/step-21.html)**: a case stays on the screen beside its questions, and you see the answer and the reasons after each one.

> 📝 **Practice in the CCDV-F 1.1 style.** Fifteen questions, written like the exam's: each has four options and one right answer. The first eight are on two cases about Stockroom's customers, four on each: read the case, and look for the fact or the constraint that decides each question. The other seven stand alone. Answer them on your own, without AI and without your code open, in about two minutes each. Write your answers on one line in this step's `NOTES.md` (for example `Practice: 1 B, 2 D, 3 A, …`) before you open the answers, then mark them. They were written for this bootcamp, so they are not the exam's own questions, and they aren't graded: they add nothing to this step's submission checklist. These questions were renewed on 27 December 2026, so if you answered them before that day, answer them again before you run step 22's scorer. If you miss one, read the book section its answer names. [Step 22](../step-22-know-the-exam/) brings your scores together by exam domain. Once you have answered on your own, you can also practise with the [practice-questions skill](../docs/practice-questions.md): ask it for `practice questions for step 21` and it asks one question at a time, marks your answer from the key and explains it, offers this step's book quiz questions, and can write new questions on the step's topics. In a class, practice questions are home work.

#### Case 1: Pallets in the cold

> Davao Cold Storage, in the Philippines, keeps frozen fish and fruit for exporters. It wants Stockroom Inventory, and you build it. Each pallet has a label with its own number. It comes in once and goes out once, and after that the number is never used again.
>
> At the door, a worker scans the label, and the scanner gives every scan a new number. When workers are not sure that a scan has worked, they scan the pallet again. All day long, they ask Claude the same thing: in which room is this pallet?
>
> Ramon, the buyer, orders boxes and film from 14 suppliers. Three figures decide each order: the supplier's delivery time, its smallest order, and the days for returns. Mrs Santos, the manager, opens the list of waiting orders every morning.
>
> **Constraints**
>
> 1. Mrs Santos must approve every order above 50,000 pesos. An order may wait for as long as she likes.
> 2. Suppliers change their figures by phone. A new figure counts from that moment.

**1.** `record_movement` must not store the same movement twice. What should it use as the key? *Choose one.*

- **A.** The worker's ID, with the time of the scan
- **B.** The product and its weight, with the day
- **C.** The pallet's number, with "in" or "out"
- **D.** The number that the scanner gave to the scan

**2.** Where should a large order be kept until Mrs Santos has decided? *Choose one.*

- **A.** In a Durable Object, with a list of the orders for her
- **B.** On a queue, with a message that comes back every hour
- **C.** In a Workflow, with a step that waits for her answer
- **D.** In Neon, with a status that an approval tool changes

**3.** Ramon asks Claude about the terms of one supplier. Where should the server look for the answer? *Choose one.*

- **A.** In the supplier's row, which has a column for each figure
- **B.** In Workers KV, with a copy of the figures from last night
- **C.** In the supplier's documents, with a search by meaning
- **D.** In a skill, with a list of all the suppliers and their terms

**4.** You design the answer to the question that the workers ask most. What should they get? *Choose one.*

- **A.** One sentence with the room and the shelf
- **B.** A map of the rooms with the pallet marked on it
- **C.** A table of pallets that they can sort and filter
- **D.** A card for the pallet with buttons to change its data

#### Case 2: Hinges by the box

> Lodz Furniture Fittings sells hinges and screws to furniture makers in Poland. It is about as large as Stockroom's other customers, and it is moving to Stockroom Inventory. The other companies on that product share one Neon database in Frankfurt, Germany.
>
> The same hinge can come from three suppliers. One packs 50 in a box, and another packs 200. The same supplier packs large hinges in smaller boxes.
>
> There is a fixed rule for how much to order: the sales of the last 60 days, less the stock, rounded up to full boxes. The buyers use Claude or ChatGPT, and send off the result as it is.
>
> Your test server holds every movement of goods up to 30 November. That evening, the warehouse staff counted all the shelves, and corrected the stock report of the old program. Goods have come in and gone out every day since then.
>
> **Constraints**
>
> 1. By contract, the company's data must be stored in the European Union.
> 2. The same stock and the same sales must always give the same order.
> 3. The company accepts the product when its stock figures are right to the piece.

**5.** Where should the business data of this new customer be stored? *Choose one.*

- **A.** In a schema of its own, inside the shared database
- **B.** In the shared tables, with row-level security on each one
- **C.** In a Neon database of its own, behind the tenant router
- **D.** In a database of its own, in Lodz

**6.** Where should the company's rule for the size of an order live? *Choose one.*

- **A.** In the server's instructions, which every app reads
- **B.** In a tool, which works out the number on the server
- **C.** In a skill, which the server offers to this company only
- **D.** In a prompt, which the buyers start from the menu

**7.** Where in the tables should the number of pieces in a box be stored? *Choose one.*

- **A.** In the row of the supplier, next to its address
- **B.** In the table that joins a product to a supplier
- **C.** In each line of an order, as the buyer types it
- **D.** In the row of the product, next to its name

**8.** In December, you need the right stock of 20 products, to compare with what the test server says. Where should these 20 figures come from? *Choose one.*

- **A.** From a query that Claude Code writes on the new tables
- **B.** From a new count of the shelves, made this week
- **C.** From the old program's stock report of 30 November
- **D.** From the answers on which Claude and ChatGPT agree

#### Single questions

**9.** The app answers questions about supplier terms, with the source. In May a supplier sent new terms, and both versions are in the search. Orders placed before May still follow the old ones. Now some answers cite the wrong version. What should the team change? *Choose one.*

- **A.** Delete the old version from the search as soon as a new one comes
- **B.** Return both versions with their dates, and let the model pick
- **C.** Store the dates for which a version holds, and search by the order's date
- **D.** Give the newest version a higher score, so that it comes first

**10.** A report on what to order takes four minutes, and it must use the stock at the moment of the question. All users of this client work in an app that doesn't support the Tasks extension. How should they get the report? *Choose one.*

- **A.** As last night's copy, made by a job that runs at midnight
- **B.** As one long call that sends its progress every few seconds
- **C.** As a widget that fills up while the call is still open
- **D.** As a background job, with one tool to start it and one to ask for it

**11.** A student's capstone app is sold for Claude and ChatGPT. Its evaluation is 25 realistic prompts, run in both. Which record makes the results useful to the client? *Choose one.*

- **A.** The tool and screen expected for each prompt, and those each app gave
- **B.** The pass rate of each app, with the number of prompts that failed in it
- **C.** The tool that each prompt expects, and a pass or fail from Claude
- **D.** The answer that each app gave, and a note on how the screen looked

**12.** A long capstone session has almost filled Claude Code's context, and Claude mixes up earlier decisions. The learner is in the middle of a change and wants to finish it in this session. What should the learner do? *Choose one.*

- **A.** Run `/clear`, and then ask Claude to go on with the change
- **B.** Give the rest of the change to a subagent with a clean context
- **C.** Open a new session, and paste in the whole conversation
- **D.** Run `/compact`, and say which decisions the summary must keep

**13.** The capstone's tools take a `supplierId` argument chosen by the model. One supplier belongs to another company. What must the server do? *Choose one.*

- **A.** Look it up in the caller's company only, else say "not found"
- **B.** Trust the ID, because the model only sees the caller's suppliers
- **C.** Return the supplier with its company name, so the model can warn the user
- **D.** Accept the ID if the supplier is active, and log each lookup

**14.** To serve one company costs 4 dollars in most months, and 90 in a month in which it runs reports all day. The app saves a company about 300 dollars a month. The companies want the same bill every month. Which price should `CLIENT.md` propose? *Choose one.*

- **A.** 60 dollars a month, with as many reports as they like
- **B.** 60 dollars a month, with a limit on the reports
- **C.** 8 dollars a month, with a limit on the reports
- **D.** A price for each report, paid at the end of the month

**15.** The client's buyers ask about ten kinds of question about stock and orders. They act on the answers without checking them. The client asks for a tool that lets the model run any SQL. What should the student offer? *Choose one.*

- **A.** The SQL tool, with a database role that can only read
- **B.** Read tools for these questions, each with its SQL written and tested
- **C.** The SQL tool, with each query shown to the buyer before it runs
- **D.** An export of the tables, which the buyers open in a spreadsheet

### Answers

<details>
<summary>Open the answers only after you have answered all fifteen</summary>

**1. C.** A pallet moves in once and out once, so the pair names one movement, however often the label is scanned. (A) is also different for the second scan, so the movement is stored twice. (B) treats two pallets of the same fish as one, when both come in on the same day. (D) is a good key when each scan is one movement. Here a second scan of the same movement has a new number. *Domain 2, Applications and Integration (2.4 Integration Resilience). Read:* [19.2 What are tables, rows and keys?, "What is a relational database?"](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/tables-rows-and-keys-from-zero/#what-is-a-relational-database)

**2. D.** Nothing has to happen while the order waits, and she opens the list herself. A status and a tool are enough, and an extra has to earn its place. (A) keeps a business record outside the business database, and only to show a list. (B) does the same check again and again, until the message runs out of tries. (C) is the better choice when the waiting itself needs work, such as a reminder or a time limit. This order has neither (constraint 1). *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [17.5 When is a connector worth writing?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/built-in-custom-skill-or-connector/)

**3. A.** The terms are three figures for each supplier. A plain query finds them exactly, and a change by phone is one update. (B) is fast, but a figure that changed this morning would still be the old one (constraint 2). (C) is right when the terms are long texts. Here there is nothing to search, and a document would not have the change made by phone. (D) needs a new version of the skill after every phone call. *Domain 6, Prompt and Context Engineering (6.4 Grounding and Source Citation). Read:* [19.13 How does a search find a rule by its meaning?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/retrieval-from-zero/)

**4. A.** The question has one short answer, and a sentence gives it fastest. A screen is for people who look around or act. (B) takes time to build and to load, and it says no more than the name of the room. (C) helps a person who goes through many pallets. These workers ask about one. (D) offers actions, and the workers only want to know where the pallet is. *Domain 2, Applications and Integration (2.2 Application Boundary and Surface Behavior). Read:* [20.2 When does a screen beat text?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/when-a-screen-beats-text/)

**5. B.** Germany is in the European Union, so the shared database already meets the contract (constraint 1). A company moves out of the shared tables only for a reason that can be written down. (A) adds a second set of tables to look after, and the contract doesn't ask for it. (C) is right when a contract or a company's size asks for it. Here neither does, and every migration would have to run once more. (D) is stricter than the contract, and Stockroom would have to run a server by itself. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [19.7 Shared tables, or a database per company?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/three-ways-to-keep-data-apart/)

**6. B.** The rule is a calculation, and code gives the same number each time, in both apps (constraint 2). The buyers don't check the number. The 60 days and the rounding are settings of this company, so the tool serves other companies too. (A) sends one company's rule to all the companies, and the model still does the arithmetic. (C) is the place for steps that need judgment. A model that follows a skill does the arithmetic itself, and can get it wrong. (D) saves typing, but the model still does the arithmetic. *Domain 8, Tools and MCP (8.3 Capability Mechanism Selection). Read:* [16.2 Choosing the right piece](https://agentfactory.panaversity.org/building-ai-workers/skills-and-plugins/choosing-the-right-piece/)

**7. B.** The number depends on both the product and the supplier, so it belongs to the pair. (A) gives a supplier one box size, but its large hinges come in smaller boxes. (C) stores the same fact again with each order, and one wrong number makes the order wrong. (D) is right when a product comes in the same box from everyone. Here one hinge has boxes of 50 and of 200. *Domain 6, Prompt and Context Engineering (6.3 Structured Output and Defensive Parsing). Read:* [19.5 Where does each fact belong?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/third-normal-form-in-detail/)

**8. C.** The report was made right by a full count, on the same day that the test server's data ends. So the two can be compared to the piece (constraint 3). (A) reads the tables that you want to test, so it repeats any mistake in them. (B) is the best source when the server follows every movement until today. This server's data stops at 30 November, so the two would differ even if it is right. (D) shows that both apps read the same server, not that the server is right. *Domain 4, Eval, Testing, and Debugging (4.1 Evaluation Design). Read:* [17.6 How do you trust a connector an agent wrote?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/specify-generate-verify/)

**9. C.** The order's date decides which terms hold, and a filter on dates applies that rule each time. (A) is right when nothing follows the old terms any more. Here questions about older orders would get the new terms. (B) lets a person compare the two. The model may still pick the wrong one, and that is the fault to repair. (D) is good for news, where the newest text counts. For an order from April, it would put the wrong version first. *Domain 6, Prompt and Context Engineering (6.4 Grounding and Source Citation). Read:* [19.15 What if the policies do not answer the question?, "Who decides which documents count?"](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/answers-that-cite-or-abstain/#who-decides-which-documents-count)

**10. D.** The first tool answers at once with a number for the job, and the second gives the status or the report. Every app can call plain tools. (A) is right when the figures may be some hours old. Here they must be from now. (B) keeps one request open for four minutes. If the app gives up waiting, the report is lost. (C) looks quicker to the user, but the same long call has to stay open. *Domain 2, Applications and Integration (2.2 Application Boundary and Surface Behavior). Read:* [20.1 What is an MCP extension?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/what-an-mcp-extension-is/)

**11. A.** The client can see, for each prompt and app, what should happen and what did happen. (B) is a good headline. It doesn't say which prompts failed, so nobody can repair them. (C) is enough when users work in Claude only and no screen matters. This app is sold for both Claude and ChatGPT. (D) records what happened, but there is nothing to compare it with. *Domain 4, Eval, Testing, and Debugging (4.1 Evaluation Design). Read:* [17.6 How do you trust a connector an agent wrote?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/specify-generate-verify/)

**12. D.** The history becomes a short summary, and the learner decides what stays in it. Decisions that must last also go into `NOTES.md`. (A) is right before a new task. It empties the context, so Claude no longer knows about the change. (B) is right for a side task that a short brief can explain. This change depends on the decisions in this session. (C) fills the new context with the same long history. *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [12.5 Context, sessions and choosing the effort](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/context-sessions-effort/)

**13. A.** Every lookup stays inside the caller's company, so another company's supplier looks like one that doesn't exist. (B) counts on the model. An ID can also come from a user, an old chat or a guess. (C) tells the caller that this supplier belongs to another company, and which one. That is already a leak. (D) is a useful check and a useful record. It says nothing about whose supplier it is. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [18.12 What can still leak after the token is checked?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/what-else-carries-the-company/)

**14. B.** The bill is always the same, the limit keeps a busy company below its price, and 60 dollars is a small part of what the company saves. (A) loses money in each month in which a company runs reports all day. (C) covers the usual cost, but it leaves almost nothing for support and has little to do with the value. (D) follows the cost closely, and it is fair when use differs a lot. The bill would change every month. *Domain 5, Model Selection and Optimization (5.3 Cost Diagnosis and Optimization). Read:* [17.9 How do you charge for a connector?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/charging-for-a-connector/)

**15. B.** Each query has been read and tested once, so the same question gets the right figure every time. (A) stops a query from changing data. It can still count the wrong rows, and nobody would notice. (C) is right for people who can read SQL. These buyers would say yes to a query that they can't check. (D) suits an analyst with many new questions. The buyers would work on copies that are soon out of date. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [19.3 How do you read SQL an agent wrote?, "What do you ask the agent about any query?"](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/reading-sql/#what-do-you-ask-the-agent-about-any-query)

</details>

## Submission checklist

Submit through your **fork**, following [SUBMITTING.md](../SUBMITTING.md). ⛔ Do not open a pull request to the bootcamp repo.

- [ ] Your fork is synced with the bootcamp repo
- [ ] All code for this step is in `step-21-capstone-mcp-app/` and pushed to your fork
- [ ] No secrets are committed (`.dev.vars.example` only)
- [ ] The server is deployed to your own Cloudflare account and the `/mcp` URL works
- [ ] Tenant isolation: at least two sample companies (plus a dedicated-database company if you chose the enterprise tier), and the cross-tenant suite proves they never see each other's data
- [ ] It works in claude.ai or Claude Desktop
- [ ] It works in ChatGPT (custom MCP server)
- [ ] Every Core row is implemented, and at least two Extra rows, each justified in NOTES.md (with a fallback where a client doesn't support an extension yet)
- [ ] NOTES.md has the architecture, evaluation results, setup steps, demo script and price
- [ ] `VERIFICATION.md` covers all four levels of [verification](../docs/agentic-app-verification.md) for the commit you tag, with its oracle cases taken from the client's acceptance tests
- [ ] CLIENT.md has the discovery notes, proposal, price, demo feedback and acceptance test results
- [ ] Project defence recorded (up to ten minutes: it works, one tool end to end, one tenant-isolation decision, one change you made; see [SUBMITTING.md](../SUBMITTING.md#10-defend-your-project)) and its link added to this step's NOTES.md
- [ ] Screenshots are committed in this step's folder as `claude.png` and `chatgpt.png` (add more files if you need them, and crop out anything private), showing at least three different screens chosen from intent in **Claude** and **ChatGPT**
- [ ] NOTES.md starts with this step's live `/mcp` URL
- [ ] A demo video of up to three minutes is recorded, and its link is in NOTES.md
- [ ] **Required reading:** you read [Sell the work, not the software](https://agentfactory.panaversity.org/from-skills-to-income/sell-the-work-not-the-software/) and the three pages after it, and `NOTES.md` says in a short paragraph which service you would sell first, to whom, and at what price per result
- [ ] **[Reflection](../docs/take-charge-of-your-own-learning.md#after-each-step-reflect):** `NOTES.md` ends with three lines in your own words: what you learned, what was hard and how you got past it, and what you will learn next on your own
- [ ] Tagged `step-21-done` and pushed (in GitHub Desktop: **History**, right-click the commit, **Create Tag…**, then **Push origin**)
- [ ] Submitted once through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6), or your response there updated: fork URL, the last step you completed and its live server URL (see [SUBMITTING.md](../SUBMITTING.md#8-submit-your-work))

## References

- [MCP Apps overview](https://modelcontextprotocol.io/extensions/apps/overview)
- [Extensions client support matrix](https://modelcontextprotocol.io/extensions/client-matrix)
- [Cloudflare: Model Context Protocol](https://developers.cloudflare.com/agents/model-context-protocol/)
- [Cloudflare Durable Objects](https://developers.cloudflare.com/durable-objects/), [Queues](https://developers.cloudflare.com/queues/) and [Workflows](https://developers.cloudflare.com/workflows/)

---

← [Step 20: Billing and Distribution: Charging for Your Server and Listing It](../step-20-billing-and-distribution/) · [Roadmap](../README.md#roadmap) · [Step 22: Know the Exam](../step-22-know-the-exam/) →
