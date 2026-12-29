# Class 6: Many companies, one server

**Steps:** [Step 07](../../step-07-multi-tenancy/README.md) · **3 hours** · [week by week](README.md) · [the semester timetable](../semester-edition.md)

**The job.** Stockroom is signing many small distributors on a shared plan and one large retailer that insists on its own database. You write the tenancy decision record first, then make the tenant context the architecture of the server: resolved once per request, checked against the database every time, and carried by helpers that every later step reuses. A dedicated Neon database for the enterprise company sits behind a tenant router. The checking you learn: a cross-tenant suite that acts as each company against every tool, so a leak fails the build, not the client.

> This page is your workspace for the class: start here, work down it, and tick the boxes at the end. Every prompt you need today is below, copied from the steps; the step READMEs stay the reference for the reading, the full checklists and anything this page doesn't cover.

**Before class: read in the book** (at home, so class time goes on building). Read the starred lesson at least; the rest are each step's *Learn first* lessons.

⭐ **If you read only one:** [19.7 Shared tables, or a database per company?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/three-ways-to-keep-data-apart/), because class 6 starts with choosing an isolation model, and this lesson compares the three.

- **Step 07:** [18.9 How does one connector serve many companies?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/what-a-tenant-is/), [18.10 Which company is this request for?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/where-the-tenant-comes-from/), [18.12 What can still leak after the token is checked?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/what-else-carries-the-company/), [18.14 How does a company come in, change and leave?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/a-companys-life/), [19.7 Shared tables, or a database per company?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/three-ways-to-keep-data-apart/), [19.9 What if the last call's company is still set?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/one-company-per-transaction/), [19.11 How does each company keep its own rules and data?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/each-companys-own-rules-and-data/), [19.12 How do you prove the data stays apart?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/proving-the-data-stays-apart/), [Field guide F9, The multi-tenant sign-in checklist](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/field-guide-securing-connectors/#f9-the-multi-tenant-sign-in-checklist), [F7, The multi-tenant data checklist](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/field-guide-business-data-and-retrieval/#f7-the-multi-tenant-data-checklist). Optional: [18.13 How do you prove companies stay apart?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/proving-the-sign-in-keeps-companies-apart/), [19.10 What can still leak when the rows are safe?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/where-the-guarantee-stops/).

**New words:** **isolation model**, how companies' data is kept apart: shared tables, a schema each, or a database each; **tenant context**, the company, user, role and tier, resolved once per request from the token; **tenant router**, the code that sends shared-tier companies to the shared database and an enterprise company to its own; **tenant-scoped key**, a key that starts with the company, such as `org:<orgId>:...`; **tenant envelope**, the company, user and request ID that every queue message, Workflow run, task and event will carry; **cross-tenant test**, a test that acts as one company and proves it can't reach another's data.

**By the end of this class, you can:**

- compare the three isolation models and record a decision for Stockroom's customers in `TENANCY.md`
- resolve one tenant context per request, route shared and dedicated companies, and re-check membership and role on every call
- prove isolation with a cross-tenant suite for a shared-tier and a dedicated-tier company

**Have open:** your Claude project (a new thread for each step), GitHub Desktop, a terminal for secrets, the MCP Inspector, claude.ai or Claude Desktop and the Neon console.

**What you'll make** (some of it is finished at home):

*Step 07: Multi-Tenant MCP Servers and Databases*

The step 6 sales server, made multi-tenant by design:

- `TENANCY.md`: a decision record comparing the three isolation models, with the server's choice: shared schema and row-level security for most companies, and a dedicated Neon database for an "enterprise" tier.
- A `tenant` module that resolves `{ orgId, userId, role, tier }` once per request from the token and hands it to every handler, plus helpers: `tenantKey()` for KV, `tenantObjectName()` for Durable Objects, and a `TenantEnvelope` type for queue messages, Workflow params, tasks and events.
- A tenant router: shared-tier companies go through the shared Hyperdrive config with row-level security, and an enterprise company goes through its own Hyperdrive config to its own Neon database, with the same migrations applied to both.
- Company tools: `list_my_companies`, `get_company_settings`, `update_company_settings` (admin only, cached in KV under `org:<orgId>:settings`), `invite_member` and `remove_member` (admin only).
- Optional: per-company single sign-on, linking one company's OIDC provider to its organization.
- `test/tenancy/`: a cross-tenant suite with two companies (one shared, one dedicated) that tries guessed order IDs, resource URIs, KV keys, a tool with its `WHERE` clause removed, switching to a company you don't belong to, and access after removal. Every attempt must fail.

## The plan for the 3 hours

| Start | Do | Where | Done when |
| --- | --- | --- | --- |
| 0:00 | Recall, then the concept talk: shared tables or a database per company | — | — |
| 0:15 | Copy, then write and argue the decision record in pairs | Instructions 1 and 2 | `TENANCY.md` has your decision and its reasons |
| 1:00 | Client role-play | Below | The retailer's real need is in `TENANCY.md` |
| 1:10 | One tenant context per request | Instruction 3 | Every handler gets the tenant from one module |
| 1:55 | Route shared and dedicated tenants | Instruction 4 | A dedicated company reaches its own database |
| 2:50 | Check and commit | Done today when | Pushed |

The times are a plan, not a rule: if a block runs over, finish its checks and move the next block home.

## Today, step by step

### Step 07: Multi-Tenant MCP Servers and Databases

Today: instructions 1 to 4, in this order. The [step itself](../../step-07-multi-tenancy/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** Stockroom is signing many small distributors on a shared plan and one large retailer that insists on its own database and its own sign-in. One deployment must serve them all, and a single leak between them would end Stockroom's business.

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

### 🎭 Client role-play (10 minutes)

Your buddy plays the IT lead of the large retailer that wants its own database; explain the cost and the trade-off of a dedicated database, agree what they really need, and record it in TENANCY.md.

## Done today when

Tick each box before you leave. A box you can't tick is the first thing you do at home.

- [ ] `TENANCY.md` compares the three models and records your choice
- [ ] The tenant is resolved once per request, from the token, and re-checked against the database
- [ ] No tool takes a company or user ID as input
- [ ] A shared-tier and a dedicated-tier company each reach only their own data
- [ ] The work-checker skill has checked each step you worked on (`Use the work-checker skill to check my step NN before I commit.`)
- [ ] Today's work committed and pushed in GitHub Desktop

**Commit before you leave.** Ask the work-checker skill, in your step's thread, to check each step you worked on; anything it lists that you finish at home is fine. Then review **Changes** in GitHub Desktop, make one commit for today's work, naming the steps in its summary, and push. You tag a step `step-NN-done` when it is finished, usually at home.

## Home work after class 6

Plan about 5 to 7 hours. Short of time? See [what to cut first](../semester-edition.md#your-home-work-budget). Each prompt below is exact: copy it as it is.

**1. Finish the work.** Step 07: instruction 5 (company settings and members), the optional instruction 6 (per-company single sign-on), instruction 7 (the cross-tenant suite), instruction 8 (deploy and test), screenshots, tag `step-07-done` and push.

**2. Practice questions,** on its own page: [step 7](https://panaversity.github.io/learn-mcp/practice/step-07.html). Answer each one on your own first, then read the answer and the reasons. At the end, copy the `Practice:` line into the step's `NOTES.md`.

Or answer them in the **chat tab** of Claude Desktop with the practice-questions skill, when you want to ask about an answer. Each is shown one at a time; answer it on your own first, then Claude tells you if you were right, explains why, and answers your questions. At the end it gives you each step's `Practice:` line for its `NOTES.md`, which step 22's scorer reads.

```text
Practice questions for class 6.
```

Want more? The book's own lesson quizzes for the same steps:

```text
Use the practice-questions skill for the book's questions for step 07.
```

**3. Your notes and reflection.** Fill in each step's `NOTES.md` ([the layout](../notes-template.md)): the live `/mcp` URL first, your route and your hours, what the step asks for in it, and your reflection last: what you learned, what was hard and how you got past it, and what you will learn next on your own.

**4. Check each step before you commit it,** in that step's thread in your Claude project. Fix what it lists, then commit, tag the finished step `step-NN-done` and push in GitHub Desktop:

```text
Use the work-checker skill to check my step 07 before I commit.
```

**5. Read for the next class:** the lessons under **Before class** on [class 7](class-07.md)'s page.

**Claude plan:** Claude Pro (Claude Code). A second Neon database for the dedicated company fits Neon's Free plan. **Free route:** test that company A's tools against company B's data return the same "not found" as a missing row.

---

← [Class 5](class-05.md) · [All classes](README.md) · [Class 7](class-07.md) →
