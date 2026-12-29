# Step 07: Multi-Tenant MCP Servers and Databases

> 🧑‍🏫 **Don't read this page like a book.** Open the bootcamp's folder in Claude Code or OpenCode and say `hi`. Your agent starts your next unfinished step by itself (or type `Teach me step 07` for this one) and takes you through it, one piece at a time ([how it works](../README.md#how-to-use-this-bootcamp-the-ai-teaches-you)).

Almost every server you build for a client, and every product you sell, serves many companies from one deployment. Each company (a *tenant*) has its own people, settings and data, and no tenant may ever see another's. Steps 4 to 6 gave every user a company, put an `org_id` on every row and turned on row-level security. This step makes multi-tenancy the architecture of the whole server: you choose an isolation model for each kind of customer, carry one tenant context through every tool call, give each company its own settings and sign-in, build tenant-scoped helpers that every later step reuses for keys, Durable Objects, queue messages, Workflow runs, tasks and events, and prove isolation with a cross-tenant test suite.

> 🏬 **Stockroom's ask:** Stockroom is signing many small distributors on a shared plan and one large retailer that insists on its own database and its own sign-in. One deployment must serve them all, and a single leak between them would end Stockroom's business.

> 🎓 **In a class?** This step is part of **class 6 of 15**. Open the [class 6 workspace](../docs/classes/class-06.md) for the day's plan and prompts. In class: instructions 1 to 4. At home: instructions 5 to 8. Studying on your own, or in the hackathon? Follow the step as written and submit once at the end ([semester edition](../docs/semester-edition.md)).

## Learn first

This bootcamp is the hands-on companion to [The AI Agent Factory](https://agentfactory.panaversity.org/). Study these lessons from the book **before** you start building this step:

- [18.9 How does one connector serve many companies?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/what-a-tenant-is/). A product serves many companies, and each company's people and data stay apart.
- [18.10 Which company is this request for?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/where-the-tenant-comes-from/). The company comes from the verified token, never from what the model sends.
- [18.12 What can still leak after the token is checked?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/what-else-carries-the-company/). Keys, caches, logs and background work must carry the company too.
- [18.14 How does a company come in, change and leave?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/a-companys-life/). Creating a company, inviting and removing members, and closing it.
- [19.7 Shared tables, or a database per company?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/three-ways-to-keep-data-apart/). Shared tables, a schema per company or a database per company, and when to use each.
- [19.9 What if the last call's company is still set?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/one-company-per-transaction/). Setting the company for one transaction only, so a pooled connection never leaks it.
- [19.11 How does each company keep its own rules and data?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/each-companys-own-rules-and-data/). Per-company settings and rules without per-company code.
- [19.12 How do you prove the data stays apart?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/proving-the-data-stays-apart/). Tests that try to cross the line, and must fail.
- [Field guide F9, The multi-tenant sign-in checklist](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/field-guide-securing-connectors/#f9-the-multi-tenant-sign-in-checklist) and [F7, The multi-tenant data checklist](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/field-guide-business-data-and-retrieval/#f7-the-multi-tenant-data-checklist). The checks you will turn into tests.
- *Optional:* [18.13 How do you prove companies stay apart?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/proving-the-sign-in-keeps-companies-apart/) and [19.10 What can still leak when the rows are safe?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/where-the-guarantee-stops/). What row-level security does not cover.

**Official docs.** Keep these open while you build:

- [Neon: multitenancy](https://neon.com/docs/guides/multitenancy). Shared tables versus a database or project per tenant on Neon, with the trade-offs.
- [PostgreSQL: row security policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html). The shared-schema guard you added in step 6.
- [PostgreSQL: schemas](https://www.postgresql.org/docs/current/ddl-schemas.html). What a schema per tenant would mean.
- [Better Auth: organization plugin](https://better-auth.com/docs/plugins/organization). Companies, members, roles, invitations and the active company.
- [Better Auth: SSO plugin](https://better-auth.com/docs/plugins/sso). Linking a company's own identity provider to its organization.
- [Cloudflare Hyperdrive with Neon](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/neon/). One Hyperdrive config per database, including a dedicated tenant database.
- [Cloudflare Workers KV](https://developers.cloudflare.com/kv/). Where per-company settings are cached.

## Why this step matters

Clients rarely want a server for one person. A distributor wants one for every branch, a SaaS founder wants one for every customer, and an enterprise wants its own sign-in and sometimes its own database. Getting tenancy wrong is the most expensive bug an FDE can ship: one company seeing another's orders ends the contract. Getting it right early, with one tenant context and helpers every later feature must use, means Durable Objects, queues, workflows, tasks, events and billing in later steps are multi-tenant from the first line.

## Why this technology in an MCP server: multi-tenant architecture

- **What it is.** One deployment that serves many companies, with a chosen isolation model for their data (shared tables with row-level security, a schema per company, or a database per company), a tenant context taken from the verified token, and tenant-scoped names for everything the server stores or sends.
- **Why an MCP server uses it.** An MCP server acts for signed-in people at many companies, and the model can be steered by any text it reads. The company must therefore come from the token, never from tool input, and every store and message must carry it, so no tool call, background job or event can cross from one company to another.
- **What it solves.** Data leaks between customers, per-customer forks of the code, enterprise customers who need their own sign-in or their own database, and noisy neighbours that slow everyone down.
- **Alternatives.** A separate deployment per customer (simple isolation, but every update ships many times and costs grow per customer), or a database per tenant for everyone (strong isolation, harder migrations and higher cost). Most products use shared tables by default and a dedicated database only for customers who pay or must comply.

**In the Agent Factory Stack.** Tenant isolation spans every layer of the stack, from the verified token in Better Auth to row-level security in Neon. See [Where each technology appears in this bootcamp](../docs/agent-factory-stack.md#where-each-technology-appears-in-this-bootcamp) in the stack guide.

## What you will learn

- Compare the three isolation models (shared schema with row-level security, schema per tenant, database or Neon project per tenant) on isolation, cost, migrations, noisy neighbours and compliance, and choose one per kind of customer
- Resolve one tenant context (company ID, user ID, role, isolation tier) from the verified token at the start of every request, and pass it to every tool, resource and prompt
- Route each company's queries to the shared database or to its own dedicated database, behind one data layer the tools don't need to know about
- Give each company its own settings and limits, cached in Workers KV under company-scoped keys
- Link a company's own identity provider to its organization, so its staff land in the right company
- Build tenant-scoped helpers for KV keys, Durable Object names and a tenant envelope for queue messages, Workflow runs, tasks and events, used in every later step
- Handle a company's life: create, invite, work in another company by reconnecting, remove a member and close a company
- Prove isolation with a cross-tenant test suite that tries every way across the line

## What you will build

The step 6 sales server, made multi-tenant by design:

- `TENANCY.md`: a decision record comparing the three isolation models, with the server's choice: shared schema and row-level security for most companies, and a dedicated Neon database for an "enterprise" tier.
- A `tenant` module that resolves `{ orgId, userId, role, tier }` once per request from the token and hands it to every handler, plus helpers: `tenantKey()` for KV, `tenantObjectName()` for Durable Objects, and a `TenantEnvelope` type for queue messages, Workflow params, tasks and events.
- A tenant router: shared-tier companies go through the shared Hyperdrive config with row-level security, and an enterprise company goes through its own Hyperdrive config to its own Neon database, with the same migrations applied to both.
- Company tools: `list_my_companies`, `get_company_settings`, `update_company_settings` (admin only, cached in KV under `org:<orgId>:settings`), `invite_member` and `remove_member` (admin only).
- Optional: per-company single sign-on, linking one company's OIDC provider to its organization.
- `test/tenancy/`: a cross-tenant suite with two companies (one shared, one dedicated) that tries guessed order IDs, resource URIs, KV keys, a tool with its `WHERE` clause removed, switching to a company you don't belong to, and access after removal. Every attempt must fail.

## Key concepts

- **Tenant**: A customer company. One server serves many tenants.
- **Isolation model**: How tenants' data is kept apart: shared tables with row-level security (pool), a schema per tenant (bridge) or a database per tenant (silo).
- **Tenant context**: The company, user, role and tier resolved from the verified token once per request, never from tool input.
- **Tenant router**: The one place that turns a tenant context into the right database connection.
- **Tenant-scoped key**: A name that starts with the company, such as `org:<orgId>:settings`, so two companies can never share an entry.
- **Tenant envelope**: The company and user carried with every background message, Workflow run, task and event, and re-checked when it is handled.
- **Noisy neighbour**: One tenant's heavy use slowing everyone, handled with per-company limits and, if needed, a dedicated tier.
- **Cross-tenant test**: A test that acts as one company and tries to reach another's data, and passes only if it fails.

## Outline

1. Tenants, and the three ways to keep their data apart
2. Choosing an isolation model per kind of customer
3. One tenant context per request
4. A tenant router: shared and dedicated databases
5. Per-company settings, limits and sign-in
6. Tenant-scoped helpers for keys, objects, messages, runs and events
7. A company's life: invite, switch, remove, close
8. Proving isolation with cross-tenant tests
9. Testing in Claude and ChatGPT

## Prerequisites

- [Step 6](../step-06-neon-production/)
- The tools and accounts listed in the [main README](../README.md#prerequisites)

## Build it with Claude Code

> 🧭 **Work with the [Panaversity AI Method](../docs/panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../docs/panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

Every step is built with **Claude in a thread of your bootcamp's Claude project**, working on your local clone (see [How we work](../README.md#how-we-work-local-first-human-in-the-loop)). Follow the instructions in order and paste each prompt into the thread. Read what Claude proposes before you approve it, because understanding the code is the point. Claude never commits or pushes: you review the changes, then commit and push them in GitHub Desktop. The prompts use Anthropic's `build-mcp-server` and `build-mcp-app` skills (see [Built-in skills](../README.md#built-in-skills)).

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 6 code into `step-07-multi-tenancy/`.**

```text
Copy my step-06 code into step-07-multi-tenancy/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-07 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Switch to plan mode and write the tenancy decision record.**

```text
Read the Neon multitenancy guide and the book lessons linked in this step. Compare shared schema with row-level security, schema per tenant, and database (or Neon project) per tenant on isolation, cost, migrations, noisy neighbours, backups and compliance. Recommend shared schema with RLS for most companies and a dedicated Neon database for an enterprise tier, and write the comparison and decision to step-07-multi-tenancy/TENANCY.md. Then list every place this server touches company data (tools, resources, prompts, KV, logs) and plan how each gets the tenant context. Don't change code yet.
```

**3. One tenant context per request.** Book lesson 18.14 notes that a removed person's token keeps working until it runs out (up to 10 minutes in the book's example). This step closes that gap by checking membership and role against the database on every request.

```text
Add a tenant module that resolves { orgId, userId, role, tier } once per request and passes it to every tool, resource and prompt handler. The company comes only from the verified token: the user picks it when they connect, and a token speaks for one company for its whole life. On every request, check that the user is still a member of that company and read their current role from the membership table, so a removed member or a demoted admin loses access on the next call. Membership decides which company's data a call may touch; the role decides what the call may do there. Add negative tests: a removed member's token, a demoted admin calling an admin tool, and a tool argument that names another company. No tool may accept an org_id or user_id as input. Add helpers tenantKey(ctx, ...parts) for KV keys, tenantObjectName(ctx) for Durable Object names, and a TenantEnvelope type ({ orgId, userId, requestId }) for later queue messages, Workflow params, tasks and events, with unit tests.
```

**4. Route shared and dedicated tenants.**

```text
Add a tenants table (org_id, tier, database binding name) and a tenant router that returns the right database client: shared-tier companies use the shared Hyperdrive config with the company set for one transaction (as in step 6), and an enterprise company uses its own Hyperdrive config pointing at its own Neon database. Create that dedicated database and its own Hyperdrive config the same way as in step 6 (you write hyperdrive.json without the password, I run npx cf hyperdrive create and give you the ID), apply the same numbered migrations to both, and add an npm script that runs migrations across every tenant database. Make sure no tool code knows which tier it is using.
```

**5. Company settings, members and switching.**

```text
Add list_my_companies (which tells the user to reconnect to work in another company; no tool changes the company a token speaks for), get_company_settings and an admin-only update_company_settings (currency, fiscal year start, sales threshold), stored in Neon with RLS and cached in Workers KV under tenantKey(ctx, "settings"), with the cache cleared on update. Add admin-only invite_member and remove_member using Better Auth's organization plugin, and make a removed member lose access on their next call. The plugin's endpoints expect a signed-in browser session, not the connector's OAuth token, so the tools write through Better Auth's database adapter inside the tenant context, checking the caller's admin role themselves, and the invitee accepts on a signed-in page of the server. The server sends no email, so accept an invitation only for a signed-in user whose verified email matches it, and write that limit down in TENANCY.md. Set the right annotations and return clear 403-style errors for members.
```

**6. Optional: per-company single sign-on.**

```text
Using Better Auth's SSO plugin, link one company's OIDC identity provider to its organization, so staff who sign in through it land in that company with the member role. Explain how this differs from the step 4 SSO setup and what happens when someone belongs to two companies.
```

**7. Prove isolation.**

```text
Create test/tenancy/ (inside the existing test/ folder, so the copied Vitest config runs it) with two companies, one shared-tier and one dedicated, and tests that act as company A and try to reach company B through every tool, resource and prompt: guessed order IDs, note and resource URIs, KV keys, a query with its WHERE clause removed (RLS must still block it), switching to a company the user doesn't belong to, and access after removal. Every attempt must fail, and the suite must run with npm test. Record the results in TENANCY.md.
```

**8. Deploy and test.**

```text
Deploy, then give me prompts to try in Claude and ChatGPT as two users in different companies: list orders, change settings as a member (refused) and as an admin, reconnect as a different company, and ask for another company's order by ID (refused). Include a user in two companies who picks each in turn on the deployed server, because a company picker that works locally can loop once deployed. Show me how to confirm which database each company's queries reached.
```

## Testing targets

- claude.ai and Claude Desktop (primary)
- ChatGPT (custom MCP server)
- The cross-tenant suite in `test/tenancy/`

## Talk it through with your teacher

Do this when the work is done, before you commit. Your agent is your teacher here: it asks, and you answer in your own words. If it doesn't start by itself, paste this:

```text
Be my teacher for this step. Play a big customer who asks me why their data is safe on a server they share with other companies. Then ask me what I would say if they wanted their own database, and what that would cost me. Ask one question at a time and wait for my answer. When I'm wrong, say so plainly and give me a hint, not the answer. At the end, tell me what I understand well and one thing to go back to. Don't change any files.
```

## Practice questions

> 🖥️ **[Answer these questions on their own page](https://panaversity.github.io/learn-mcp/practice/step-07.html)**: a case stays on the screen beside its questions, and you see the answer and the reasons after each one.

> 📝 **Practice in the CCDV-F 1.1 style.** Fifteen questions, written like the exam's: each has four options and one right answer. The first eight are on two cases about Stockroom's customers, four on each: read the case, and look for the fact or the constraint that decides each question. The other seven stand alone. Answer them on your own, without AI and without your code open, in about two minutes each. Write your answers on one line in this step's `NOTES.md` (for example `Practice: 1 B, 2 D, 3 A, …`) before you open the answers, then mark them. They were written for this bootcamp, so they are not the exam's own questions, and they aren't graded: they add nothing to this step's submission checklist. These questions were renewed on 27 December 2026, so if you answered them before that day, answer them again before you run step 22's scorer. If you miss one, read the book section its answer names. [Step 22](../step-22-know-the-exam/) brings your scores together by exam domain. Once you have answered on your own, you can also practise with the [practice-questions skill](../docs/practice-questions.md): ask it for `practice questions for step 7` and it asks one question at a time, marks your answer from the key and explains it, offers this step's book quiz questions, and can write new questions on the step's topics. In a class, practice questions are home work.

#### Case 1: A pharmacy group signs up

> Medina Pharmacy Wholesale, in Saudi Arabia, sells medicines to 400 pharmacies. It is about to join Stockroom. Stockroom's other customers are small firms. They all use one deployment, and Stockroom puts a new version of it online most weeks.
>
> Medina has two companies: the wholesaler, and a small firm that sells cosmetics. Each will be a company of its own in Stockroom, with its own staff. The contract asks for one database for these two, with no other customer in it. All of these people have their accounts with one identity provider, and all of their email addresses end in the same way.
>
> A pharmacist at the wholesaler can block a medicine, for example when its maker calls a batch back.
>
> **Constraints**
>
> 1. Medina's inspectors must try each new version of the server before Medina's staff use it. This takes them up to six weeks.
> 2. No order for a blocked medicine may be taken after the block has been saved.
> 3. The cosmetics firm also has an outside owner. Neither company may see the other's records.

**1.** How should Stockroom set Medina up? *Choose one.*

- **A.** The shared deployment and tables, at its own address
- **B.** The shared deployment, with its own schema
- **C.** A deployment of its own, with its own database
- **D.** The shared deployment, with its own database

**2.** `create_order` runs hundreds of times an hour. Where should it look for the blocked medicines? *Choose one.*

- **A.** In Workers KV, with the entry cleared at each change
- **B.** In Neon, inside the transaction that writes the order
- **C.** In Workers KV, with an entry that lasts one minute
- **D.** In the Worker's memory, loaded when a copy starts

**3.** Medina's staff will sign in with the accounts that they have now. How should the server know which company a person belongs to? *Choose one.*

- **A.** From the last part of the email address in the account
- **B.** From the identity provider, linked to the wholesaler
- **C.** From the identity provider, linked to both companies
- **D.** From the invitation that a company's admin has sent

**4.** In Medina's server, the code that sets the company for each query has been changed. Which test should Medina ask to see first? *Choose one.*

- **A.** A person who has left the cosmetics firm asks for one of its orders
- **B.** A clerk of the wholesaler asks for an order number that nobody has
- **C.** A clerk of the cosmetics firm asks for one of the wholesaler's orders
- **D.** A clerk of another Stockroom customer asks for one of Medina's orders

#### Case 2: Sixty growers, one market

> Quito Flower Exchange, in Ecuador, runs a market where 60 flower growers sell. Each grower is a company of its own in Stockroom, and all of them share one set of tables. Stockroom loads and checks a grower's records first. Only then can anyone from that grower sign in. Some growers have not sold anything yet.
>
> About 40 agents do the selling. Most of them work for several growers, and they connect for one grower at a time. Each agent agrees a rate of pay with each grower.
>
> The growers make half of their sales in the three weeks before 14 February. Last year, the long reports of one big grower, Andes Roses, made everybody's calls slow in those weeks.
>
> **Constraints**
>
> 1. Agents may not see each other's rates, even when they sell for the same grower.
> 2. In those three weeks, no call from a grower may be refused or put off.
> 3. The exchange decides on which day the sales year starts. It is the same day for all growers, and it changes once in several years.

**5.** `get_my_rate` keeps its answer in Workers KV for an hour. What should the key be made from? *Choose one.*

- **A.** The company's ID and the agent's role there
- **B.** The agent's user ID, through the auth library
- **C.** The company's ID, through the tenant helper
- **D.** The company's ID and the agent's user ID

**6.** What should Stockroom do about Andes Roses before next February? *Choose one.*

- **A.** Set a limit on each company's calls
- **B.** Set a limit on each person's reports
- **C.** Move it to a schema of its own
- **D.** Move it to a database of its own

**7.** A grower joined on Monday. On Tuesday, its owner asks for the orders, and `list_orders` finds no rows. What should the tool return? *Choose one.*

- **A.** That no order data is connected for this grower yet
- **B.** That something went wrong, and to try again later
- **C.** That the owner's role does not allow orders here
- **D.** That the grower has no orders, with a count of 0

**8.** The sales reports of all growers need the first day of the sales year. Where should it be kept? *Choose one.*

- **A.** In each company's settings, filled in when it joins
- **B.** Once, in the configuration that all growers share
- **C.** In the report tool's input, which the model fills in
- **D.** In each company's settings, which its admin can edit

#### Single questions

**9.** Rana works for two companies. In the middle of a chat with the first one, she asks Claude: "Now show me the orders of my other company." How should the server make this possible? *Choose one.*

- **A.** With a tool that switches the company, if she is a member of it
- **B.** With an optional company ID in each tool, checked against her companies
- **C.** With a new sign-in, where she picks the other company
- **D.** With the company she used last, kept by the server

**10.** Imports run in the background, sometimes hours after a user has started them. Each message carries the company, the user and the request ID. What should the consumer do right before it writes the rows? *Choose one.*

- **A.** Write them, since the user had the right at the start
- **B.** Look up the user's present role, and stop if the right is gone
- **C.** Find the request ID in the audit log, and check that the user matches
- **D.** Check that the user's access token has not run out, and stop if it has

**11.** A team runs each migration by hand, first on the shared database and then on the database of each large customer. Now one of these is two migrations behind, and a tool fails there. What should the team change? *Choose one.*

- **A.** Compare the versions at each request, and write a warning to the log
- **B.** Run migrations on the shared database in CI, and on the others by request
- **C.** Let the server run the missing migrations when a customer's first call comes
- **D.** Have one script run all missing migrations on every customer's database

**12.** A set of tests acts as company A and tries to read company B's data through each tool. It has passed on every run since the first day. A customer asks how the team knows that the tests would notice a leak. What is the best proof? *Choose one.*

- **A.** They run on every push, and a change can't be merged when one fails
- **B.** They cover every tool, every resource and every kind of key
- **C.** They failed when the team took the company filter out on purpose
- **D.** They were read by two senior developers from another team

**13.** A team wants Claude Code to route every query through the tenant helper, and wants that rule to hold even when a prompt or a tired reviewer misses it. Where should the rule live? *Choose one.*

- **A.** Only in `CLAUDE.md`, because the agent reads that file at the start of every session
- **B.** In `CLAUDE.md` for the agent, and in an architecture check that fails CI on a breach
- **C.** In `CLAUDE.md`, and in a hook that reminds the agent of it after each file edit
- **D.** In `CLAUDE.md`, and in a reviewer subagent the developer runs before merging

**14.** A company ends its contract and asks Stockroom to delete everything. Its orders are in the shared tables, and some settings and answers are in Workers KV. What should Stockroom do? *Choose one.*

- **A.** Stop its sign-ins, then delete its data in each store, and record that it was done
- **B.** Delete the company in the sign-in database, so that nobody can reach the rest
- **C.** Delete its rows in Neon, and leave the entries in KV until they run out
- **D.** Stop its sign-ins, and keep its rows behind row-level security for two years

**15.** An admin removes a member from company A at 10:00. The member's token is still valid until 10:45. What should happen when they call a tool at 10:01? *Choose one.*

- **A.** The server looks up the membership, finds none, and refuses the call
- **B.** The call succeeds, because the token is valid until 10:45 and was issued while they were a member
- **C.** The call succeeds, but the server marks the token so it will be refused once the client refreshes it
- **D.** The client is told to drop the connector, and the server trusts it to stop sending the old token

### Answers

<details>
<summary>Open the answers only after you have answered all fifteen</summary>

**1. C.** Medina can't take a new version before its inspectors have tried it (constraint 1), and the shared deployment changes most weeks. Only a deployment of its own can wait. (A) changes only the address. The code behind it is the same, and so are the tables, which the contract forbids. (B) keeps the tables apart, but inside a database that other customers use, and the contract forbids that. The code would still change most weeks too. (D) is the usual way to serve a large customer that wants its data in a separate database. But Medina would still get every new version on the day it goes online. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [18.9 How does one connector serve many companies?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/what-a-tenant-is/)

**2. B.** A block must count from the moment it is saved (constraint 2). Only the database gives the present list. The transaction also locks the row of the medicine, so no block can be saved between the check and the order. (A) is this step's way for company settings, and it saves many reads. But a change in KV can take up to a minute to reach other places, and an order could pass in that minute. (C) leaves up to a minute, or more, in which a blocked medicine can still be ordered. (D) keeps the old list for as long as that copy of the Worker runs. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [19.11 How does each company keep its own rules and data?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/each-companys-own-rules-and-data/)

**3. D.** The provider holds the staff of both companies, so it can prove who a person is, but not where they work. An admin's invitation says that, for one company. (A) is the same for all of them, so it can't tell the two companies apart. (B) is the best way when all the provider's accounts belong to one company. Here it would let the cosmetics staff into the wholesaler (constraint 3). (C) makes every person a member of both companies, which constraint 3 forbids. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [18.14 How does a company come in, change and leave?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/a-companys-life/)

**4. C.** Only Medina's two companies are in this database, and neither may see the other's records (constraint 3). This is the only test that tries to cross that line. (A) checks the membership, not the code that sets the company. (B) checks the text of a "not found" answer, and no company's data is at risk in it. (D) is the usual test when many customers share the tables. Here no other customer is in the database, so it would pass even if Medina's two companies could read each other's records. *Domain 4, Eval, Testing, and Debugging (4.1 Evaluation Design). Read:* [19.12 How do you prove the data stays apart?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/proving-the-data-stays-apart/)

**5. D.** The rate belongs to one agent at one grower. Two agents of a grower need different entries (constraint 1), and so does one agent at two growers. (A) gives all the agents of a grower one entry, since they have the same role. (B) mixes the growers, because most agents work for several and have a rate with each. (C) is right for settings that a whole company shares. Here the second agent would get the first agent's rate. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [18.12 What can still leak after the token is checked?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/what-else-carries-the-company/)

**6. D.** Its reports then run on another database and can't slow the other growers, and no call has to be refused (constraint 2). (A) is the usual first answer to a noisy neighbour. But a limit works by refusing calls, and that is not allowed in those weeks. (B) refuses calls too, only counted for each person. (C) keeps the tables apart, but the same database still does all the work. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [19.7 Shared tables, or a database per company?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/three-ways-to-keep-data-apart/)

**7. D.** The records were loaded and checked before the owner could sign in, so an empty list is the true answer. Some growers have not sold anything yet. (A) is the right answer when people can sign in before their data is there. Here it would make the owner wait for something that has already happened. (B) reports a fault where there is none, and a second try gives the same result. (C) is about permission, and the call was allowed. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [18.12 What can still leak after the token is checked?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/what-else-carries-the-company/)

**8. B.** The date is a fact about the exchange, not about a grower (constraint 3). A fact that is kept once can't differ between two growers. (A) makes 60 copies of one fact. When it changes, one copy is easily missed. (C) lets the model choose the day, so two reports may use different ones. (D) is right for what each company decides for itself, such as its currency. Here an admin could set a day that the exchange never chose. *Domain 2, Applications and Integration (2.3 Configuration and SDLC Integration). Read:* [19.5 Where does each fact belong?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/third-normal-form-in-detail/)

**9. C.** The company then comes from the verified token, and one chat never mixes two companies without her choice. (A) checks her membership, but the model makes the call, so a line hidden in a record could switch the company too. (B) lets the model name the company in every call, and one tool that forgets the check opens every company. (D) is handy for a list of recent files, but here a guess decides whose data she sees. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [18.10 Which company is this request for?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/where-the-tenant-comes-from/)

**10. B.** The user may have left or lost the role since then, so the database must be asked again. (A) is fine for work that is done within the request, but here hours have passed. (C) proves that the message is real, but not that the user still has the right. (D) checks the wrong thing: a token lasts only minutes, so honest imports would stop too. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [18.14 How does a company come in, change and leave?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/a-companys-life/)

**11. D.** One run then brings every database to the same version, and nobody has to remember a list. (A) shows the problem sooner, but the database is still behind. (B) is how a customer with a deployment of its own may want it, but here all share one server, whose tools need the same tables. (C) needs a server role that may change tables, and the connector role must not have that right. *Domain 2, Applications and Integration (2.3 Configuration and SDLC Integration). Read:* [19.6 How do you change tables that are in use?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/changing-the-tables-safely/)

**12. C.** Only a planted mistake shows that the tests can fail for the right reason. (A) makes sure that the tests run, but not that they can see a leak. (B) shows where the tests look, but a test can call a tool and still check the wrong thing. (D) can find gaps in the tests, but it is an opinion, and the customer asked for proof. *Domain 4, Eval, Testing, and Debugging (4.1 Evaluation Design). Read:* [19.12 How do you prove the data stays apart?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/proving-the-data-stays-apart/)

**13. B.** Tell the agent where it reads, and enforce what must always hold in a check that blocks. (A) is a reminder only, (C) adds another reminder that blocks nothing, and (D) depends on someone remembering to run the reviewer. *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [15.10 Architecture is the control](https://agentfactory.panaversity.org/building-ai-workers/code-review/architecture-is-the-control/)

**14. A.** The company's data lies in several stores, and a deletion has to reach all of them. Sign-ins stop first, so that nothing new is written. (B) closes the door, but every order and every saved answer is still there. (C) removes the largest part, but settings in KV may have no end date. (D) is right when a contract or a law asks Stockroom to keep the records, but this customer asked for deletion. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [19.11 How does each company keep its own rules and data?, "Where do a company's own rules live?"](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/each-companys-own-rules-and-data/#where-do-a-companys-own-rules-live)

**15. A.** Membership and role are re-checked against the database on every request, so a removal takes effect on the next call. (B) trusts a token for 45 minutes after the right behind it is gone, (C) still serves the removed member until a refresh, and (D) leaves the decision to a client the server doesn't control. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [18.10 Which company is this request for?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/where-the-tenant-comes-from/)

</details>

## Submission checklist

Submit through your **fork**, following [SUBMITTING.md](../SUBMITTING.md). ⛔ Do not open a pull request to the bootcamp repo.

- [ ] Your fork is synced with the bootcamp repo
- [ ] All code for this step is in `step-07-multi-tenancy/` and pushed to your fork
- [ ] No secrets are committed (`.dev.vars.example` only, and no Neon connection strings)
- [ ] The server is deployed to your own Cloudflare account and the `/mcp` URL works
- [ ] TENANCY.md has the isolation-model comparison, your decision and the test results
- [ ] Tenant isolation: the cross-tenant suite passes for a shared-tier and a dedicated-tier company, and no tool accepts a company or user ID as input
- [ ] It works in claude.ai or Claude Desktop
- [ ] It works in ChatGPT (custom MCP server)
- [ ] Screenshots are committed in this step's folder as `claude.png` and `chatgpt.png` (add more files if you need them, and crop out anything private), showing two users in different companies each seeing only their own data, and of a cross-company request being refused, in **Claude** and **ChatGPT**
- [ ] NOTES.md starts with this step's live `/mcp` URL
- [ ] **[Reflection](../docs/take-charge-of-your-own-learning.md#after-each-step-reflect):** `NOTES.md` ends with three lines in your own words: what you learned, what was hard and how you got past it, and what you will learn next on your own
- [ ] Tagged `step-07-done` and pushed (in GitHub Desktop: **History**, right-click the commit, **Create Tag…**, then **Push origin**)
- [ ] Submitted once through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6), or your response there updated: fork URL, the last step you completed and its live server URL (see [SUBMITTING.md](../SUBMITTING.md#8-submit-your-work))

## References

- [Neon: multitenancy](https://neon.com/docs/guides/multitenancy)
- [Better Auth: organization plugin](https://better-auth.com/docs/plugins/organization)
- [PostgreSQL: row security policies](https://www.postgresql.org/docs/current/ddl-rowsecurity.html)

---

← [Step 06: Production Data Tools on Neon: Hyperdrive, Writes and Row-Level Security](../step-06-neon-production/) · [Roadmap](../README.md#roadmap) · [Step 08: Search by Meaning with pgvector: Answers That Cite or Abstain](../step-08-semantic-search-pgvector/) →
