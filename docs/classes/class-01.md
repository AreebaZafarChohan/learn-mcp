# Class 1: Get set up and ship your first MCP server

**Steps:** [Step 00](../../step-00-readiness-check/README.md), [Step 01](../../step-01-hello-world/README.md) · **3 hours** · [week by week](README.md) · [the semester timetable](../semester-edition.md)

**The job.** The class starts with the tools everything else runs on. You install them, create the accounts, fork the bootcamp, clone your fork with GitHub Desktop, and create the Claude project that every later step works in, with the rule that Claude never commits or pushes. A short prompt then asks Claude to check your setup and the skills it can use. In the second half you build Stockroom's first ask: the smallest useful remote MCP server, two tools in TypeScript, checked in the MCP Inspector, deployed to Cloudflare and connected to Claude. The checking you learn: the Inspector shows what your server really returns, whatever Claude says it does, and nothing reaches GitHub until you have read the diff.

> This page is your workspace for the class: start here, work down it, and tick the boxes at the end. Every prompt you need today is below, copied from the steps; the step READMEs stay the reference for the reading, the full checklists and anything this page doesn't cover.

**Before class: read in the book** (at home, so class time goes on building). Read the starred lesson at least; the rest are each step's *Learn first* lessons.

⭐ **If you read only one:** [17.1 How does an AI app ask a connector for help?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/mcp-in-one-picture/), because class 1 builds your first MCP server, and this lesson shows the whole protocol in one picture.

- **Step 00:** nothing to read first: its seven checks tell you what to read if you don't pass one.
- **Step 01:** [12.1 From a chat to a coding agent](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/from-chat-to-coding-agent/), [14.7 JSON and REST APIs](https://agentfactory.panaversity.org/building-ai-workers/structuring-programs/json-and-rest-apis/), [17.1 How does an AI app ask a connector for help?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/mcp-in-one-picture/), [Field guide F1, Cloudflare from zero](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#f1-cloudflare-from-zero-and-running-the-servers-on-your-computer), [Field guide F2, The MCP Inspector](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#f2-the-mcp-inspector).

**New words:** **fork, clone, commit, push, tag, sync**, the GitHub words in the table below; **Claude project**, a space in the Claude app that keeps one piece of work together: your local folder, your GitHub fork, its instructions and its threads; **thread**, one conversation inside the project; you start one for each step; **remote MCP server**, a program on the internet, reached by a URL, that offers tools to AI apps such as Claude and ChatGPT; **Worker**, a small program that runs on Cloudflare's network; each step deploys its own, named `learn-mcp-step-NN`; **MCP Inspector**, a free tool that calls your server directly and shows exactly what it returns; **stateless**, the server keeps nothing in memory between requests, so any copy can answer the next call.

**By the end of this class, you can:**

- install and sign in to every tool the bootcamp uses, and set up your fork, your local clone and a Claude project whose instructions say Claude never commits or pushes
- build a two-tool MCP server in TypeScript with Claude, check it in the MCP Inspector, and deploy it to Cloudflare Workers
- connect it to Claude and ChatGPT, then read the diff, commit, tag and push it yourself in GitHub Desktop

**Have open:** Claude Desktop, GitHub Desktop, a terminal, the MCP Inspector, and your accounts at GitHub, Claude, Cloudflare, Neon and ChatGPT.

**What you'll make** (some of it is finished at home):

*Step 00: Are You Ready? Readiness Check*

- Your fork, cloned with GitHub Desktop, in a Claude project whose instructions say never to commit or push
- The two bootcamp skills ready in the chat tab, and `step-00-readiness-check/NOTES.md` with your seven results, tagged `step-00-done`

*Step 01: Hello World: A Minimal Remote MCP Server on Cloudflare*

A server with a `greet` tool and a second `get_time` tool (so you see the model choose between tools), deployed to `*.workers.dev` as a Worker named `learn-mcp-step-01`.

## The plan for the 3 hours

| Start | Do | Where | Done when |
| --- | --- | --- | --- |
| 0:00 | Welcome, how the semester works, and a 10-minute concept talk: a remote MCP server in one picture | — | — |
| 0:15 | Installs, accounts, fork and clone, the Claude project and the two skills | Step 00, instructions 1 and 2 | Claude answers the setup prompt |
| 1:10 | First commit of `NOTES.md` in GitHub Desktop | Step 00, check 1 | The commit is on your fork |
| 1:25 | Plan, scaffold and the two tools | Step 01, instructions 1 to 3 | `greet` and `get_time` exist |
| 2:00 | The Inspector and the stateless test | Step 01, instructions 4 and 5 | Both tools answer in the Inspector |
| 2:30 | Deploy and connect in Claude | Step 01, instructions 6 and 7 | Claude calls `greet` on your live server |
| 2:50 | Check and commit | Done today when | Pushed |

The times are a plan, not a rule: if a block runs over, finish its checks and move the next block home.

**GitHub basics, one word at a time.** If any of these words is new, you learn it by doing it on your own fork:

| Word | What it means | When you do it in class 1 |
| --- | --- | --- |
| Repository (repo) | A project's folder of files, with the full history of every change | You open the bootcamp's repository on GitHub |
| Fork | Your own copy of someone else's repository, on GitHub | You click **Fork** |
| Clone | A copy of your fork on your own computer, linked to GitHub | You clone it in GitHub Desktop |
| Diff | What changed in a file, line by line | You read Claude's first files in GitHub Desktop |
| Commit | Keeping a checked set of changes, with a short summary | You commit `NOTES.md`, then step 01 |
| Push | Sending your commits to your fork on GitHub | You push and see the commit on GitHub |
| Tag | A name on one commit, such as `step-01-done`, that marks a finished step | You tag step 00 and step 01 |
| Sync | Bringing the bootcamp's latest version into your fork, then your computer | You see the **Sync fork** button, used before every step |

**Common setup problems.** If something goes wrong, look here first:

| What you see | Likely cause | Fix |
| --- | --- | --- |
| Push fails with a permission error | You cloned `panaversity/learn-mcp`, not your fork | Clone again, choosing `<your-username>/learn-mcp` |
| The MCP Inspector won't start | Node is older than 24.22.1 | Install the current Node 24 LTS, then reopen the terminal |
| Claude can't see the folder | The folder isn't added to the project, or you added a step folder | Add the repo root `learn-mcp` to the project |
| `/build-mcp-server` isn't listed when you type `/` | The skills aren't on your Claude account | Install the `mcp-server-dev` plugin or upload the skills ([Built-in skills](../../README.md#built-in-skills)) |
| Claude suggests `McpAgent` or `@modelcontextprotocol/sdk` | Older tutorials in its training | Follow the step: `createMcpHandler` and SDK v2. Where a skill and a step disagree, follow the step |
| `cf deploy` asks you to sign in | `cf` isn't signed in to Cloudflare (it doesn't reuse a Wrangler login) | Ask Claude to run `npx cf auth login`, then approve it in your browser ([Let Claude Run the Cloudflare CLI](../cloudflare-cli-with-your-agent.md)) |
| Claude can't add the connector | The Free plan already has one custom connector | Remove the old connector first, or use a paid plan |
| Push is rejected because the fork is behind | The bootcamp was updated since you cloned | **Sync fork** on GitHub, then **Fetch origin** and **Pull origin**, then push |

## Today, step by step

### Step 00: Are You Ready? Readiness Check

Today: instructions 1 and 2, in this order. The [step itself](../../step-00-readiness-check/README.md) has the reading, the full submission checklist and everything for home.

**1. Fork and clone the repo with GitHub Desktop.** Follow [Set up: fork, clone and sync](../../README.md#set-up-fork-clone-and-sync) in the main README. That is the first part of check 1 (Git and GitHub).

**2. Set up your Claude project and start a thread.** Follow [How we work](../../README.md#how-we-work-local-first-human-in-the-loop), steps 2 and 3: create a project, add your local `learn-mcp` folder and your GitHub fork, write the project instructions (including "never commit or push"), and add the bootcamp's skills to your Claude account: install Anthropic's `mcp-server-dev` plugin under **Customize → Plugins**, or upload the skills under **Customize → Skills** (step-by-step in [Built-in skills](../../README.md#built-in-skills)). Upload the bootcamp's own two skills the same way, from the zips in [`skills/`](../../skills/): **work-checker**, which checks a step before you commit it, and **practice-questions**, which asks you each step's practice questions one at a time ([Your two bootcamp skills](../../README.md#your-two-bootcamp-skills)). Then start a thread and paste this prompt. That is check 7 in practice.

```text
I'm starting the CCDV-F Bootcamp. Before we change anything, check my setup: run node --version, npm --version, git --version and npx cf --version, and tell me if any of them is missing, or if Node.js is older than 24.22.1. Then tell me which of the bootcamp's skills (build-mcp-server, build-mcp-app, build-mcpb, work-checker, practice-questions) you can use here and what each one is for, in one sentence each, and run the self-tests of work-checker and practice-questions. Don't edit any files yet, and never commit or push.
```

> 💡 **Tip: keep your computer awake.** When Claude works in your local folder, it works on your computer, so a long run or a scheduled task stops if the computer goes to sleep. In Claude Desktop, open **Settings → Desktop app** and turn on **Keep computer awake**. Two limits: closing a laptop's lid still puts it to sleep, and cloud sessions don't need this setting. For a job that must keep running with the lid closed, use a cloud session on your GitHub fork instead ([How we work](../../README.md#how-we-work-local-first-human-in-the-loop), step 5).

### Step 01: Hello World: A Minimal Remote MCP Server on Cloudflare

Today: instructions 1 to 7, in this order. The [step itself](../../step-01-hello-world/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** Meet your client. Throughout this bootcamp you work for **Stockroom**, a fictional startup that sells AI-native back-office software to small distributors and retailers, as its Forward Deployed Engineer (see [Your client: Stockroom](../../README.md#your-client-stockroom)). Its first ask is small: Stockroom wants proof that its customers can reach a server of yours from Claude and ChatGPT before it pays for anything bigger. A live `/mcp` URL with two working tools is that proof.

**1. Start a new thread for this step in your bootcamp's Claude project, and make sure Claude plans before it writes code (the prompt asks it to). All code for this step goes in `step-01-hello-world/`.**

```text
Use the build-mcp-server skill. I want a minimal remote MCP server in TypeScript, deployed to Cloudflare Workers over Streamable HTTP, with no auth yet. Serve /mcp with Cloudflare's stateless createMcpHandler (from agents/mcp/server) and MCP SDK v2, which is the @modelcontextprotocol/server package at the version agents lists as its peer dependency (never @modelcontextprotocol/sdk, which is v1), following the handler API docs linked in this step, not the deprecated McpAgent class. Create the handler once at module level, and give it a factory that builds a new McpServer and registers the tools on every request. Nothing about a request may be kept in module scope. Ask me any questions you need, then propose a plan and a file layout before writing code.
```

**2. Approve the plan, then let Claude scaffold the project.**

```text
Scaffold the project in step-01-hello-world/ with Cloudflare's CLI, cf 1.0 (npx cf init, choosing npm; if it asks a question you can't answer, stop and ask me): package.json, tsconfig, cloudflare.config.ts, vite.config.ts and the server entry point. Name the Worker learn-mcp-step-01 in cloudflare.config.ts and expose the MCP endpoint at /mcp. Pin TypeScript 7 and use it only to type-check (noEmit), because cf builds the code with Cloudflare's Vite plugin. In tsconfig, use moduleResolution "bundler" and isolatedModules, include .cloudflare/types, and list node in types (install @types/node). Set compatibilityDate in cloudflare.config.ts to today's date in UTC, with no nodejs_compat flag, because Node.js compatibility is on by default for dates from 2026-08-04. Add a typecheck script that runs cf workers types && tsc, and check that .cloudflare/ is git-ignored. Leave the existing README.md in that folder unchanged, because it belongs to the bootcamp. Explain each file in one or two sentences.
```

**3. Add the first tools.**

```text
Add two tools: `greet`, which takes a required `name` string and returns a friendly greeting, and `get_time`, which takes an optional IANA `timezone` and returns the current time. Write clear descriptions and input schemas.
```

**4. Run it locally and inspect it.**

```text
Start the server locally and tell me how to open the MCP Inspector against it. Then list the tools and call each one so we can see the responses.
```

**5. Prove the server keeps no state between requests.**

```text
Add a test with Vitest and Cloudflare's Vitest plugin (@cloudflare/vitest-plugin) that sends 20 concurrent tools/call requests with different names to greet and checks that each response has its own name. Then explain what would break if the McpServer were created once at module level instead of inside the factory.
```

**6. Deploy to Cloudflare.**

```text
Walk me through signing in with npx cf auth login (I'll approve it in the browser myself) and deploying this Worker with cf deploy. After deploying, tell me the exact MCP URL to use in clients.
```

**7. Connect from Claude and ChatGPT. This part happens in their settings, not in Claude Code.**

In Claude you add the server once, under **Customize → Connectors**, and it then works in claude.ai, Claude Desktop and the mobile apps. Every step has a new URL, so you add one connector per step: the Free plan allows only one custom connector, so remove the previous step's first; on a paid plan, turn on only the step you are testing in each chat so the model doesn't call an older server's tools ([Anthropic: custom connectors](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)).

```text
Give me step-by-step instructions to add this server as a custom connector on my Claude account (once, under Customize → Connectors) and in ChatGPT (as a custom MCP server), and a test prompt for each that should make the model call `greet`. Check the steps against Anthropic's and OpenAI's current docs, because both menus change.
```

## Done today when

Tick each box before you leave. A box you can't tick is the first thing you do at home.

- [ ] Your fork is cloned, and your Claude project's instructions say never to commit or push
- [ ] `npx cf --version`, `node --version` and `git --version` print versions
- [ ] `greet` and `get_time` answer in the MCP Inspector, locally and on your `learn-mcp-step-01` Worker
- [ ] Claude calls `greet` on your live server
- [ ] The work-checker skill has checked each step you worked on (`Use the work-checker skill to check my step NN before I commit.`)
- [ ] Today's work committed and pushed in GitHub Desktop

**Commit before you leave.** Ask the work-checker skill, in your step's thread, to check each step you worked on; anything it lists that you finish at home is fine. Then review **Changes** in GitHub Desktop, make one commit for today's work, naming the steps in its summary, and push. You tag a step `step-NN-done` when it is finished, usually at home.

## Home work after class 1

Plan about 2 to 4 hours. Short of time? See [what to cut first](../semester-edition.md#your-home-work-budget). Each prompt below is exact: copy it as it is.

**1. Finish the work.** Step 00: the seven checks (each with its short test), instruction 3 (your results in `NOTES.md`), instruction 4 (commit, tag `step-00-done`, push) and instruction 5 for any check you didn't pass. Step 01: connect the server in ChatGPT (the rest of instruction 7), both screenshots, and instruction 8 (review, commit, tag `step-01-done`, push).

**2. Practice questions,** on its own page: [step 1](https://panaversity.github.io/learn-mcp/practice/step-01.html). Answer each one on your own first, then read the answer and the reasons. At the end, copy the `Practice:` line into the step's `NOTES.md`.

Or answer them in the **chat tab** of Claude Desktop with the practice-questions skill, when you want to ask about an answer. Each is shown one at a time; answer it on your own first, then Claude tells you if you were right, explains why, and answers your questions. At the end it gives you each step's `Practice:` line for its `NOTES.md`, which step 22's scorer reads.

```text
Practice questions for class 1.
```

Want more? The book's own lesson quizzes for the same steps:

```text
Use the practice-questions skill for the book's questions for step 01.
```

**3. Your notes and reflection.** Fill in each step's `NOTES.md` ([the layout](../notes-template.md)): the live `/mcp` URL first, your route and your hours, what the step asks for in it, and your reflection last: what you learned, what was hard and how you got past it, and what you will learn next on your own.

**4. Check each step before you commit it,** in that step's thread in your Claude project. Fix what it lists, then commit, tag the finished step `step-NN-done` and push in GitHub Desktop:

```text
Use the work-checker skill to check my step 00 before I commit.
Use the work-checker skill to check my step 01 before I commit.
```

**5. Read for the next class:** the lessons under **Before class** on [class 2](class-02.md)'s page.

**Claude plan:** Claude Pro or higher, for Claude Code in a Claude project. Free accounts at Cloudflare and Neon (Neon is first used in class 4). Check that your ChatGPT plan can add a custom MCP server. **Free route:** set up OpenCode (or Codex on ChatGPT's free plan) instead of the Claude project, as the Quratulain Zero-Cost AI Workflow describes, and test in the free plans of claude.ai and ChatGPT.

---

[All classes](README.md) · [Class 2](class-02.md) →
