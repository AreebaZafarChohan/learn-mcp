# Class 3: Sign-in, companies and roles

**Steps:** [Step 04](../../step-04-auth/README.md) · **3 hours** · [week by week](README.md) · [the semester timetable](../semester-edition.md)

**The job.** Stockroom sells to companies, so their staff must sign in and see only their own notes, and admins need more rights than members. You add Better Auth with D1, protect the MCP endpoint, give every user a company and a role, and make the notes per user and per company. A security review follows. This class ends milestone 1, so it closes with a rehearsal of the project defence. The checking you learn: sign in as two different people and prove that neither sees the other's notes, and find where the company comes from in the code.

> This page is your workspace for the class: start here, work down it, and tick the boxes at the end. Every prompt you need today is below, copied from the steps; the step READMEs stay the reference for the reading, the full checklists and anything this page doesn't cover.

**Before class: read in the book** (at home, so class time goes on building). Read the starred lesson at least; the rest are each step's *Learn first* lessons.

⭐ **If you read only one:** [18.2 How does signing in become a token?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/sign-in-in-one-picture/), because class 3 wires sign-in into the server, and this lesson shows the whole OAuth flow in one picture.

- **Step 04:** [18.1 Who is calling?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/who-is-calling/), [18.2 How does signing in become a token?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/sign-in-in-one-picture/), [18.3 Where does the app send you to sign in?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/finding-the-door/), [18.7 What may each person do?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/permission-per-tool/), [18.9 How does one connector serve many companies?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/what-a-tenant-is/), [Field guide F3, Better Auth from zero](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/field-guide-securing-connectors/#f3-better-auth-from-zero). Optional: [20.13 How does a company decide which employees connect?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/employees-through-their-company/).

**New words:** **OAuth 2.1**, the sign-in standard MCP uses: the AI app sends the person to sign in and gets a token for your server; **token**, proof of who is calling, checked on every request; **Better Auth**, the open-source auth library the bootcamp uses, chosen for its single sign-on plugin; **Cloudflare D1**, Cloudflare's SQL database, used only for sign-in data; **tenant**, a customer company; every user belongs to one, with a role (`member` or `admin`); **single sign-on (SSO)**, signing in with an account the company already has, such as Okta or Microsoft Entra; **project defence**, a recorded walkthrough of your own code at the end of a milestone.

**By the end of this class, you can:**

- protect the server with OAuth sign-in through Better Auth, with users and sessions in D1
- give every user a company and a role, and build every note key from the company and user in the verified token, never from tool input
- sign in from Claude and ChatGPT, run a security review, and defend one tool and one tenant-isolation decision in your own words

**Have open:** your Claude project (a new thread for each step), GitHub Desktop, a terminal for secrets, the MCP Inspector and claude.ai or Claude Desktop.

**What you'll make** (some of it is finished at home):

*Step 04: Adding Authorization with Better Auth and D1*

The notes server from steps 2 and 3, now behind sign-in. Every user belongs to a company with a role (`member` or `admin`), and a first sign-in creates a personal company. Notes stay in Workers KV, with every key prefixed by the company and the owner's user ID (`org:<orgId>:user:<userId>:note:<noteId>`), so each user sees only their own notes. A new admin-only `list_company_members` tool shows a role check at work.

## The plan for the 3 hours

| Start | Do | Where | Done when |
| --- | --- | --- | --- |
| 0:00 | Recall, then the concept talk: sign-in becomes a token; companies and roles | — | — |
| 0:15 | Copy, plan the auth, create the D1 database | Instructions 1 to 3 | The plan names where the company comes from |
| 0:55 | Configure Better Auth and protect `/mcp` | Instructions 4 and 5 | `/mcp` answers 401 without a token |
| 1:35 | Per-user notes | Instruction 6 | Notes keys start with `org:<orgId>:user:<userId>` |
| 2:00 | Deploy and sign in from Claude | Instruction 7 (Claude part) | You use your own notes after signing in |
| 2:20 | AI-free challenge, then a defence rehearsal in pairs | Below | You can trace one tool call aloud |
| 2:50 | Check and commit | Done today when | Pushed |

The times are a plan, not a rule: if a block runs over, finish its checks and move the next block home.

## Today, step by step

### Step 04: Adding Authorization with Better Auth and D1

Today: instructions 1 to 7, in this order. The [step itself](../../step-04-auth/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** Stockroom sells to companies, not individuals. Each customer company's staff must sign in and see only their own notes, admins need more rights than members, and Stockroom's bigger prospects already ask whether their staff can sign in with their company accounts (SSO).

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 3 code into `step-04-auth/`.**

```text
Copy my step-03 code into step-04-auth/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-04 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Switch to plan mode and plan the auth.**

```text
Read the build-mcp-server skill's auth reference. Then plan how to add OAuth to this server using Better Auth, with Cloudflare D1 as Better Auth's database, so that Claude and ChatGPT can sign users in when they add the connector. Show me the plan and any choices I need to make.
```

**3. Create the D1 database.**

```text
Tell me the cf commands to create a D1 database for auth (cf d1 create), then add the binding to cloudflare.config.ts. Apply migrations with --local first, because cf d1 migrations apply writes to the remote database by default. Don't generate Better Auth's schema yet: it depends on the plugins we choose in the next prompt.
```

**4. Configure Better Auth.**

```text
Set up Better Auth in the Worker with the D1 database, and enable what an MCP server needs to act as an OAuth-protected resource, including the discovery metadata clients look for. Add the organization plugin so every user belongs to a company with a role (member or admin), and create a personal company on a user's first sign-in. Explain each config option you set. Use Better Auth's MCP packages: mcp() from @better-auth/mcp (it is the OAuth server, so don't add oauthProvider() as well), cimd() from @better-auth/cimd for Client ID Metadata Documents, and the jwt() plugin. Keep Dynamic Client Registration only as the fallback the spec still allows, and tell me which one Claude and ChatGPT use when they connect. Once the plugins are set, generate the schema migrations for D1 with Better Auth's CLI, which is now the auth package (npx auth generate; the old @better-auth/cli package is deprecated), and apply them.
```

> **If the Worker stops at startup with `ZodLazy is not a constructor`:** the bundle has ended up with two copies of Zod (one imported as `zod`, one as `zod/v4`). Ask Claude to alias `zod/v4` to `zod` in `vite.config.ts` (`resolve.alias`), and to explain why two copies of Zod broke the Worker.

**5. Protect the MCP endpoint.**

```text
Require a valid token on /mcp, return the correct unauthorized response with discovery info when it's missing, and make the signed-in user's ID, the company they chose when they connected (read from the verified token, never from a tool argument) and their current role (looked up in the membership table on every request) available inside tool handlers.
```

**6. Make the notes per-user.**

```text
Change the notes tools so each user only sees and changes their own notes, by prefixing every Workers KV key with the company and user ID (org:<orgId>:user:<userId>:note:<noteId>) and listing only that prefix. Add an admin-only list_company_members tool that returns a clear 403-style error for members. Add quick tests that one user can't read another user's note and that a member can't call the admin tool.
```

**7. Deploy and sign in from each client.**

```text
List the cf workers secrets update commands for the needed secrets, which I run in my own terminal and paste each value into, then deploy with cf deploy once I say they're set, and give me a checklist for connecting and signing in from claude.ai, Claude Desktop and ChatGPT.
```

> 💡 **Tip: test ChatGPT's sign-in on the deployed server.** ChatGPT identifies itself with a Client ID Metadata Document at `https://chatgpt.com/oauth/client.json`, which your auth server fetches. From `npm run dev` that fetch can get a bot-check page (HTTP 403) instead of the document, while the deployed Worker gets it fine. So you can try Claude locally, but test ChatGPT against your deployed `/mcp` URL.

> 💡 **Tip: local testing after sign-in is on.** The MCP Inspector may now stop with an error about Dynamic Client Registration, and the tunnel link changes on every restart. **[Test Locally Once Sign-In Is On](../local-testing-with-sign-in.md)** explains why and gives the routes that work, starting with Claude Code against `http://localhost` with no tunnel.

### 🧠 AI-free challenge (20 minutes, every AI app closed)

On paper, trace one tool call on your own server: from the request's token, through the user and company, to the KV key it reads.

### 🎙️ Defence rehearsal

In pairs, take turns: show it working, follow one tool from its input schema through the tenant context to the data and back, explain one tenant-isolation decision, and name one change you made to what Claude proposed ([SUBMITTING, section 10](../../SUBMITTING.md#10-defend-your-project)). Your partner asks one question a grader would. You record the real defence at home, in one take.

## Done today when

Tick each box before you leave. A box you can't tick is the first thing you do at home.

- [ ] `/mcp` refuses a request with no token or a bad one
- [ ] Two users see only their own notes
- [ ] The company comes from the token, never from a tool's input
- [ ] You traced one tool call on paper, without AI
- [ ] The work-checker skill has checked each step you worked on (`Use the work-checker skill to check my step NN before I commit.`)
- [ ] Today's work committed and pushed in GitHub Desktop

**Commit before you leave.** Ask the work-checker skill, in your step's thread, to check each step you worked on; anything it lists that you finish at home is fine. Then review **Changes** in GitHub Desktop, make one commit for today's work, naming the steps in its summary, and push. You tag a step `step-NN-done` when it is finished, usually at home.

## Home work after class 3

Plan about 3 to 5 hours, plus defence 1. Short of time? See [what to cut first](../semester-edition.md#your-home-work-budget). Each prompt below is exact: copy it as it is.

**1. Finish the work.** Step 04: signing in from ChatGPT (the rest of instruction 7), the security review (instruction 8), the optional single sign-on (instruction 9), a second AI's review, **the defence**, screenshots, tag `step-04-done` and push.

**2. Practice questions,** on its own page: [step 4](https://panaversity.github.io/learn-mcp/practice/step-04.html). Answer each one on your own first, then read the answer and the reasons. At the end, copy the `Practice:` line into the step's `NOTES.md`.

Or answer them in the **chat tab** of Claude Desktop with the practice-questions skill, when you want to ask about an answer. Each is shown one at a time; answer it on your own first, then Claude tells you if you were right, explains why, and answers your questions. At the end it gives you each step's `Practice:` line for its `NOTES.md`, which step 22's scorer reads.

```text
Practice questions for class 3.
```

Want more? The book's own lesson quizzes for the same steps:

```text
Use the practice-questions skill for the book's questions for step 04.
```

**3. Your notes and reflection.** Fill in each step's `NOTES.md` ([the layout](../notes-template.md)): the live `/mcp` URL first, your route and your hours, what the step asks for in it, and your reflection last: what you learned, what was hard and how you got past it, and what you will learn next on your own.

**4. Check each step before you commit it,** in that step's thread in your Claude project. Fix what it lists, then commit, tag the finished step `step-NN-done` and push in GitHub Desktop:

```text
Use the work-checker skill to check my step 04 before I commit.
```

**5. Read for the next class:** the lessons under **Before class** on [class 4](class-04.md)'s page.

**6. Submit milestone 1,** last, once everything above is committed, tagged and pushed: update the [form](https://forms.gle/u1m8F7UjDJxk3J9M6) with your fork's URL, `4` as the last step you completed and step 04's live `/mcp` URL, and your defence video's link ([SUBMITTING, section 8](../../SUBMITTING.md#8-submit-your-work)).

**Claude plan:** Claude Pro (Claude Code). D1 is on Cloudflare's free plan (10 databases per account; delete a graded step's database when you need room). The optional single sign-on needs a free test identity provider, such as an Okta developer account. **Free route:** this is the hardest step for free models; split it into the four parts the Quratulain Zero-Cost AI Workflow names, and finish each before the next.

---

← [Class 2](class-02.md) · [All classes](README.md) · [Class 4](class-04.md) →
