# Step 01: Hello World: A Minimal Remote MCP Server on Cloudflare

> 🧑‍🏫 **Don't read this page like a book.** Open the bootcamp's folder in Claude Code or OpenCode and say `hi`. Your agent starts your next unfinished step by itself (or type `Teach me step 01` for this one) and takes you through it, one piece at a time ([how it works](../README.md#how-to-use-this-bootcamp-the-ai-teaches-you)).

Build and deploy the smallest useful remote MCP server: two small tools, written in TypeScript, running on Cloudflare Workers, and connected to Claude and ChatGPT.

> 🏬 **Stockroom's ask:** Meet your client. Throughout this bootcamp you work for **Stockroom**, a fictional startup that sells AI-native back-office software to small distributors and retailers, as its Forward Deployed Engineer (see [Your client: Stockroom](../README.md#your-client-stockroom)). Its first ask is small: Stockroom wants proof that its customers can reach a server of yours from Claude and ChatGPT before it pays for anything bigger. A live `/mcp` URL with two working tools is that proof.

> 🎓 **In a class?** This step is part of **class 1 of 15**, with step 00. Open the [class 1 workspace](../docs/classes/class-01.md) for the day's plan and prompts. In class: instructions 1 to 7, as far as connecting in Claude. At home: the ChatGPT half of instruction 7, the screenshots, instruction 8. Studying on your own, or in the hackathon? Follow the step as written and submit once at the end ([semester edition](../docs/semester-edition.md)).

## Learn first

This bootcamp is the hands-on companion to [The AI Agent Factory](https://agentfactory.panaversity.org/). Study these lessons from the book **before** you start building this step:

- [12.1 From a chat to a coding agent](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/from-chat-to-coding-agent/). How to drive Claude Code to build the server.
- [14.7 JSON and REST APIs](https://agentfactory.panaversity.org/building-ai-workers/structuring-programs/json-and-rest-apis/). MCP is JSON over HTTP, so you'll read a lot of requests and responses.
- [17.1 How does an AI app ask a connector for help?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/mcp-in-one-picture/). Client, server, tool call and reply in one diagram.
- [Field guide F1, Cloudflare from zero](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#f1-cloudflare-from-zero-and-running-the-servers-on-your-computer). What a Worker is and how to run one locally.
- [Field guide F2, The MCP Inspector](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#f2-the-mcp-inspector). Test the server before connecting a client.

**Optional reading.** Not required, and it adds nothing to the submission checklist:

- [The AI-native SDLC playbook](https://claude.com/resources/articles/the-ai-native-sdlc-playbook) (Louis Claxton, Anthropic, August 2026; one vendor's view of its own products, not a study). It describes six stages, from plan to maintain, each ending in a file people review. Read its **Build** section now: ask Claude for a plan before it writes code, keep a short `CLAUDE.md` ("When Claude makes a mistake twice, the correction goes into CLAUDE.md"), and remember that skills are advice, so a rule that must always hold needs a check that blocks. Your fork already has a `CLAUDE.md` and skills in `.claude/skills/`, and step 17 adds the check that blocks. One difference: the playbook lets Claude work with fewer approvals, but here you approve each command and commit by hand in GitHub Desktop. The article doesn't change what you build.

**Official docs.** Keep these open while you build:

- [MCP specification (2026-07-28)](https://modelcontextprotocol.io/specification/2026-07-28). The protocol itself: hosts, clients, servers and messages.
- [MCP: Key changes in 2026-07-28](https://modelcontextprotocol.io/specification/2026-07-28/changelog). Why the protocol is now stateless, and which older features (sessions, the `initialize` handshake, sampling) to ignore when a tutorial still shows them.
- [MCP: Streamable HTTP transport](https://modelcontextprotocol.io/specification/2026-07-28/basic/transports/streamable-http). How a remote server talks to clients at `/mcp`.
- [MCP: Tools](https://modelcontextprotocol.io/specification/2026-07-28/server/tools). Tool names, descriptions and input schemas.
- [MCP Inspector](https://modelcontextprotocol.io/docs/2026-07-28/tools/inspector). Testing your server before connecting a client.
- [Cloudflare CLI: deploy your first Worker](https://developers.cloudflare.com/cf/get-started/first-worker/). Creating, running and deploying a Worker with `cf` and `cloudflare.config.ts`.
- [Cloudflare CLI: use cf with coding agents](https://developers.cloudflare.com/cf/agents/). Signing in yourself, and how Claude finds the right `cf` command.
- [Cloudflare Workers: TypeScript](https://developers.cloudflare.com/workers/languages/typescript/). Worker types and `tsconfig.json` (with `cf`, the types come from `cf workers types`).
- [Cloudflare: Model Context Protocol](https://developers.cloudflare.com/agents/model-context-protocol/). Cloudflare's guide to remote MCP servers.
- [Cloudflare: MCP handler API (`createMcpHandler`)](https://developers.cloudflare.com/agents/model-context-protocol/apis/handler-api/). The stateless handler this bootcamp uses to serve `/mcp`. (The older `McpAgent` class is deprecated, so don't follow tutorials that use it.)
- [OpenAI: add a custom MCP server](https://developers.openai.com/api/docs/guides/custom-mcp-server). Connecting your server in ChatGPT Plugins (formerly developer mode) and calling its tools with `@`.
- [Cloudflare: workers.dev routes](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/). Where your public `/mcp` URL comes from.

## Why this step matters

Everything else in this bootcamp builds on a server that is reachable over the internet. Before adding auth, databases or UI, we want the full loop working end to end: write a tool, deploy it, connect a client, and watch the model call it.

## Why this technology in an MCP server: Cloudflare Workers and Streamable HTTP

- **What it is.** Cloudflare Workers run your TypeScript on Cloudflare's global network. Streamable HTTP is the MCP transport that lets a client talk to a server over an ordinary HTTPS URL, here `/mcp`.
- **Why an MCP server uses it.** claude.ai, Claude Desktop connectors and ChatGPT all connect to **remote** MCP servers by URL. A remote server is installed once and used by every client and every user, with nothing to install on their computers. Workers give you that URL with no server to manage, start instantly, scale down to zero when idle, and have a free plan, which suits a server that may get ten calls a day or ten thousand.
- **What it solves.** A local (stdio) server only runs on one person's computer and can't be reached from claude.ai on the web or from ChatGPT. A remote server can, so it can serve paying clients.
- **Alternatives.** Node.js on a container or VM (Fly.io, Render, Google Cloud Run), or serverless functions on Vercel or AWS Lambda. For tools that must touch a user's own files or apps, a local server packaged as an MCPB bundle. The book and this bootcamp standardize on Cloudflare.

**In the Agent Factory Stack.** Workers and the stateless `createMcpHandler` are the compute layer of the stack: serverless-first, free to start, scaling on their own, with no servers for you to manage. See [The architectural advantage](../docs/agent-factory-stack.md#the-architectural-advantage-serverless-first) in the stack guide.

## What you will learn

- Explain what an MCP server is, and how a *remote* server (Streamable HTTP) differs from a *local* one (stdio)
- Scaffold a TypeScript MCP server for Cloudflare Workers
- Define your first tools, each with a name, description and typed input schema
- Run the server locally and inspect it with the MCP Inspector
- Deploy it to Cloudflare and get a public `/mcp` URL
- Add the server once as a custom connector on your Claude account (it then works in claude.ai, Claude Desktop and the mobile apps), then in ChatGPT as a custom MCP server, and call the tool from a chat

## What you will build

A server with a `greet` tool and a second `get_time` tool (so you see the model choose between tools), deployed to `*.workers.dev` as a Worker named `learn-mcp-step-01`.

## Key concepts

- **Hosts, clients and servers**: Claude or ChatGPT is the host. It runs an MCP client that connects to our server.
- **Transports**: Remote servers speak Streamable HTTP. Local servers usually use stdio.
- **Tools**: Functions the model can call, each described by a name, a description and a JSON Schema for its inputs.
- **Capabilities on every request**: Since the 2026-07-28 spec there is no handshake when a client connects. Each request carries the protocol version and the client's capabilities in its `_meta`, and a client can ask the server what it supports with `server/discover`. New features, such as MCP Apps, Skills, Tasks and Events, arrive as optional *extensions* that both sides must declare.
- **A stateless server**: We serve `/mcp` with Cloudflare's `createMcpHandler` and MCP SDK v2. Two things have different lifetimes here. The handler is created once, when the Worker starts. For every request, the handler calls your factory function, which builds a fresh MCP server, registers the tools and answers that one request. The MCP spec (2026-07-28) removed protocol sessions and the `Mcp-Session-Id` header altogether, so no session is kept and any copy of the Worker can answer any request, just like an ordinary web service behind a load balancer. Anything that must last between calls goes in a store (KV, D1, Neon or a Durable Object), never in memory. Some of Cloudflare's examples build the handler inside `fetch`; that works too, but we build it once because it holds no request data.

## Outline

1. Project setup: Node, the Cloudflare CLI (`cf`) and the Cloudflare account
2. Scaffolding the Worker and the MCP server
3. Writing the `greet` and `get_time` tools
4. Testing locally with the MCP Inspector
5. Deploying with `cf deploy`
6. Connecting from claude.ai and Claude Desktop
7. Connecting from ChatGPT (custom MCP server)
8. Troubleshooting common connection errors

## Prerequisites

- [Step 00: Are You Ready? Readiness Check](../step-00-readiness-check/), passed or tested out
- The tools and accounts listed in the [main README](../README.md#prerequisites)

## Build it with Claude Code

> 🧭 **Work with the [Panaversity AI Method](../docs/panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../docs/panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

Every step is built with **Claude in a thread of your bootcamp's Claude project**, working on your local clone (see [How we work](../README.md#how-we-work-local-first-human-in-the-loop)). Follow the instructions in order and paste each prompt into the thread. Read what Claude proposes before you approve it, because understanding the code is the point. Claude never commits or pushes: you review the changes, then commit and push them in GitHub Desktop. The prompts use Anthropic's `build-mcp-server` and `build-mcp-app` skills (see [Built-in skills](../README.md#built-in-skills)).

> 🛠️ **Claude runs the Cloudflare CLI, not you.** From this step on, Claude runs every `cf` command (`npx cf dev`, `npx cf deploy`) and you approve it. To learn each command, ask about it: [Let Claude Run the Cloudflare CLI](../docs/cloudflare-cli-with-your-agent.md) has the prompts, and its first one is worth pasting at the start of every thread.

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

**8. Review, then commit in GitHub Desktop.**

```text
Review the code for anything unclear or unnecessary. Then write a short NOTES.md in step-01-hello-world/ explaining how to run, test and deploy this server (don't touch README.md, which belongs to the bootcamp). Don't commit: I'll read the diff and commit it myself in GitHub Desktop.
```

## Testing targets

- claude.ai and Claude Desktop (primary)
- ChatGPT (custom MCP server)

## Talk it through with your teacher

Do this when the work is done, before you commit. Your agent is your teacher here: it asks, and you answer in your own words. If it doesn't start by itself, paste this:

```text
Be my teacher for this step. Ask me to follow one message from the chat to my server and back, naming the host, the client, the server and the tool. Then ask me what the server remembers between two calls, and how I know. Ask one question at a time and wait for my answer. When I'm wrong, say so plainly and give me a hint, not the answer. At the end, tell me what I understand well and one thing to go back to. Don't change any files.
```

## Practice questions

> 🖥️ **[Answer these questions on their own page](https://panaversity.github.io/learn-mcp/practice/step-01.html)**: a case stays on the screen beside its questions, and you see the answer and the reasons after each one.

> 📝 **Practice in the CCDV-F 1.1 style.** Fifteen questions, written like the exam's: each has four options and one right answer. The first eight are on two cases about Stockroom's customers, four on each: read the case, and look for the fact or the constraint that decides each question. The other seven stand alone. Answer them on your own, without AI and without your code open, in about two minutes each. Write your answers on one line in this step's `NOTES.md` (for example `Practice: 1 B, 2 D, 3 A, …`) before you open the answers, then mark them. They were written for this bootcamp, so they are not the exam's own questions, and they aren't graded: they add nothing to this step's submission checklist. These questions were renewed on 27 December 2026, so if you answered them before that day, answer them again before you run step 22's scorer. If you miss one, read the book section its answer names. [Step 22](../step-22-know-the-exam/) brings your scores together by exam domain. Once you have answered on your own, you can also practise with the [practice-questions skill](../docs/practice-questions.md): ask it for `practice questions for step 1` and it asks one question at a time, marks your answer from the key and explains it, offers this step's book quiz questions, and can write new questions on the step's topics. In a class, practice questions are home work.

#### Case 1: Two servers for a lamp seller

> Tashkent Lamps sells lamps to shops and architects in Uzbekistan and Turkey. Its stock program runs on one computer in the warehouse, and keeps the stock in a file there. That computer has Claude Desktop, but nobody can reach it from the internet. Only the storekeeper, Dilnoza, needs the stock numbers.
>
> The architects use claude.ai in a browser, or ChatGPT. For them, Stockroom plans a remote server, which has no sign-in yet. One of its tools will make a light plan: which lamps a room needs. A library written in C does the calculation, in about one second. There is no version of it for TypeScript or WebAssembly.
>
> **Constraints**
>
> 1. The stock file is never copied to another computer or service.
> 2. The architects can't install anything on their computers.
> 3. Delivery days are counted by the warehouse's own calendar and clock in Tashkent, for every customer.
> 4. The price list goes only to known customers, because rival sellers would like to have it. Each architect also has a discount, and only that architect knows it.

**1.** Dilnoza wants to ask Claude how many lamps of one type are left. What should Stockroom build for her? *Choose one.*

- **A.** A remote Worker, with a copy of the stock file each night
- **B.** A remote Worker, which reads the file over the internet
- **C.** A local server over stdio on the warehouse computer
- **D.** A remote Worker, with a tool that takes the file's path

**2.** Where should the tool for light plans run? *Choose one.*

- **A.** On the warehouse computer, which a Worker calls for each plan
- **B.** On each architect's computer, as a bundle over stdio
- **C.** On a container platform, behind a public `/mcp` URL
- **D.** On a Cloudflare Worker, on the paid plan for more CPU time

**3.** An architect asks when a lamp can be delivered, and the model calls `get_delivery_day`. What should this tool take as its input? *Choose one.*

- **A.** The lamp, and a required IANA time zone
- **B.** The lamp, and the date and time from the chat
- **C.** The lamp only, and the server uses Tashkent time
- **D.** The lamp, and an optional IANA time zone

**4.** Before sign-in is added, some architects ask for a tool that gives the price of a lamp. What should the first version return? *Choose one.*

- **A.** No price, until the server has sign-in for customers
- **B.** The list price of the lamp, the same for everyone
- **C.** The architect's own price, at a URL sent only to them
- **D.** The architect's own price, by the name in the call

#### Case 2: The first server on free plans

> You are building Stockroom's first server, a Worker with two tools. `greet` returns a welcome in one of three languages. The marketing team changes these three texts on most days, and a new text may show a few minutes late. `get_order_service_status` asks Stockroom's old order service, which takes about three seconds to answer. In each call, the Worker itself computes for about 2 ms.
>
> You use the free plan of Cloudflare and the free plan of Claude. Stockroom expects up to 3,000 calls a day. This winter, its investors watch your demos at 17:00 in Toronto, which is 22:00 UTC.
>
> **Constraints**
>
> 1. You pay for a bigger plan only if the work or a demo would fail without it.
> 2. Every step keeps its own Worker and its own URL, because the steps are graded later.
> 3. Only you may deploy, and the marketing team must not have to wait for you.

**5.** The step 2 Worker is now online, and you want to try its tools in Claude. What should you do? *Choose one.*

- **A.** Remove the step 1 connector, then add the step 2 URL
- **B.** Deploy the step 2 code to the step 1 Worker's URL
- **C.** Add the step 2 URL, and turn step 1 off in the chat
- **D.** Test step 2 in the MCP Inspector, and leave Claude as it is

**6.** Stockroom asks what hosting this server needs for its first customers. What do you answer? *Choose one.*

- **A.** The free plan of Workers is enough
- **B.** A container, for the long waits
- **C.** The paid plan, for more CPU time
- **D.** The paid plan, for more calls a day

**7.** Where should the three welcome texts be kept? *Choose one.*

- **A.** In a module-level map, which a tool can update
- **B.** In a constant in the code, at module level
- **C.** In the old order service, next to its other texts
- **D.** In Workers KV, which `greet` reads each time

**8.** You finish a long load test at 18:00 UTC. The next demo is less than a day away. Now every call to the Worker fails. The error says that the free requests of your account are used up for today. What should you do? *Choose one.*

- **A.** Move to the paid plan now, so that the calls work again
- **B.** Do nothing, because the calls will work again before the demo
- **C.** Deploy the same code tonight, as a new Worker with a new URL
- **D.** Make each call compute less, and deploy the Worker again

#### Single questions

**9.** A Worker serves `/mcp` with `createMcpHandler`. To save time, a developer creates one `McpServer` at module level, and the factory returns that same object for every request. One call at a time works. When 20 people call at once, most calls fail with an internal error. What is the most likely cause? *Choose one.*

- **A.** Twenty calls at once need more CPU time than the plan gives to one request
- **B.** One server object can be connected to only one request at a time
- **C.** Some calls reach a new copy of the Worker, where no tools are registered yet
- **D.** The account has used up its free requests for the day

**10.** A developer has just deployed a new MCP server and added it to Claude. Claude says that it can't reach the tools. The deploy itself ended without an error. What should the developer do first? *Choose one.*

- **A.** Go back to the last version that worked, and then read the logs
- **B.** Remove the connector from Claude, and add it again with the same URL
- **C.** Rewrite the tool descriptions, so that they use the words of the users
- **D.** List and call the tools at the deployed URL with the MCP Inspector

**11.** A server has two tools, `greet` and `get_time`. When users ask "what time is it in Lahore?", the model often calls `greet`. Both tools work when called directly. Which change most directly fixes the choice? *Choose one.*

- **A.** Rewrite each tool's description to say plainly what it does and when to use it, and name `get_time`'s timezone input
- **B.** Add a server instruction listing example questions for each tool, and leave both tool descriptions unchanged
- **C.** Set `readOnlyHint` on `get_time` only, so that the model prefers it for any question that just reads information
- **D.** Add a `category` field to each tool's output schema, so that the model learns which tool answers time questions

**12.** A learner in Karachi (UTC+5) sets up a Worker at 2 a.m., and Claude writes the day's date into `compatibilityDate`. The deploy fails with an error that this date is in the future. What should the learner change? *Choose one.*

- **A.** The clock of the computer, to the time in UTC
- **B.** The region of the account, to one near Pakistan
- **C.** The date, to the day that it is now in UTC
- **D.** The flags, to add `nodejs_compat` for this date

**13.** A developer gives Claude Code a large first task in an unfamiliar repository: "build the MCP server and deploy it". Which way of working best limits the damage a wrong assumption could do? *Choose one.*

- **A.** Run it in auto mode inside a sandboxed container, then review the full diff and the deploy log once it finishes
- **B.** Ask for a plan first, read it against the step's requirements, and approve edits before they are made
- **C.** Let it edit and test freely, but require approval for the final `cf deploy` command only
- **D.** Split it into small prompts run one after another, and accept each result as soon as its tests pass

**14.** A Worker needs a file of test keys that git ignores, so the file is only on the learner's computer. The learner wants Claude to run the Worker, fix what fails, and show each command before it runs. Where should this session run? *Choose one.*

- **A.** In the cloud, on the learner's fork at GitHub
- **B.** On the learner's computer, in the folder of the repository
- **C.** On the learner's computer, in the home folder with all projects
- **D.** In the cloud, with the test keys pasted into the first message

**15.** Under the 2026-07-28 specification, a client wants to know whether a server supports MCP Apps before it shows a widget. How does it find out? *Choose one.*

- **A.** It sends `initialize` once when it connects, then keeps the server's capability list for the rest of the session
- **B.** It reads the `Mcp-Session-Id` header from the first response, which lists the features the server has turned on
- **C.** It calls each tool once with a test argument, then treats any tool that returns a widget as an MCP Apps tool
- **D.** It can ask the server with `server/discover`, and every request it sends carries the client's own capabilities in `_meta`

### Answers

<details>
<summary>Open the answers only after you have answered all fifteen</summary>

**1. C.** The file may not be copied (constraint 1), and nobody can reach its computer from outside. A program that runs on that computer can read it, and Claude Desktop can start one there. (A) is the better design when people in many places need the numbers and a copy is allowed. Constraint 1 forbids the copy. (B) needs a way in from the internet, and the warehouse computer has none. (D) gets a path that means nothing in Cloudflare's network, because the file is on another machine. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [Field guide F8, "The transport"](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#the-transport)

**2. C.** A container can run a library written in C, and a remote server at a URL needs no installation (constraint 2). Clients see no difference between this server and a Worker. (A) can run the library too, but nobody can reach that computer from the internet. (B) can run native code, but the architects can't install it (constraint 2), and a browser can't start it. (D) solves the one second of calculation. But a native library with no WebAssembly version doesn't run there. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [Field guide F6, "When a server outgrows Workers"](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#when-a-server-outgrows-workers)

**3. C.** The answer depends on one clock only (constraint 3), and the server knows which one. An input that can't change the answer correctly is one more thing for the model to get wrong. (A) makes the model ask for something that must not change the answer. (B) lets the model send its own idea of the time, although the server has a clock. (D) is right for a tool like `get_time`, where each user wants their own time. Here another zone would give a wrong day. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [17.2 How does the model pick the right tool?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/a-tool-is-its-description/)

**4. A.** Anyone who has the URL can call this server, and it can't tell who is calling. The price list is only for known customers (constraint 4), so the tool has to wait for sign-in. (B) is right when a catalogue already shows these prices to everyone. Here a rival could read the whole list, lamp by lamp. (C) treats an address as if it were a sign-in. Anyone who gets the URL can read the discount. (D) trusts a name that any caller can type, so it shows one architect's discount to another. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [17.8 How do you put a connector online safely?, "What guards the door?"](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/securing-a-remote-server/#what-guards-the-door)

**5. A.** The free plan of Claude allows one custom connector. Removing it changes only your Claude account, so the step 1 Worker stays online (constraint 2). (B) saves the change in Claude, but the step 1 server is then gone before it is graded. (C) is what you do on a paid plan, where several connectors fit. The free plan has no room for a second one. (D) is a good first check of the server. But it doesn't show how Claude chooses and calls the tools. *Domain 2, Applications and Integration (2.2 Application Boundary and Surface Behavior). Read:* [Get started with custom connectors using remote MCP](https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp)

**6. A.** The free plan allows 10 ms of CPU time in a request and 100,000 requests a day. The three seconds are spent waiting for the old service, and waiting isn't CPU time. (B) mixes up waiting and computing. A Worker may wait for another service. (C) would be right if the Worker itself computed for longer than 10 ms. It computes for 2 ms. (D) would be right for more than 100,000 calls a day. Stockroom expects 3,000. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [Field guide F1, "The free plan, in plain words"](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#the-free-plan-in-plain-words)

**7. D.** The texts change between deploys, and only you may deploy (constraint 3). A value in KV can change without a deploy, for example in Cloudflare's dashboard, every copy of the Worker can read it, and a short delay is allowed. (A) gives each copy of the Worker its own version, and a change is lost when a copy stops. (B) is the simplest place for texts that change only with the code. Here the marketing team would wait for your next deploy. (C) makes every welcome wait about three seconds, which is the time that this service needs. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [17.4 What if a different copy answers the next call?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/stateless-servers/)

**8. A.** The count of free requests starts again at midnight UTC. The demo is at 22:00 UTC, two hours before that, so it would fail without the paid plan (constraint 1). (B) is right, and costs nothing, when midnight UTC comes before the demo. This demo comes first. (C) doesn't help, because the limit counts the requests of the whole account. (D) is the cure for too much CPU time in a request. This error is about the number of requests. *Domain 4, Eval, Testing, and Debugging (4.2 Failure-Mode Diagnosis). Read:* [Field guide F1, "The free plan, in plain words"](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#the-free-plan-in-plain-words)

**9. B.** The factory must build a fresh server for each request. Here a second request arrives while the shared object is still connected to the first one, so the SDK refuses it: its error asks for a separate server instance for each connection. (A) is a real limit, but it counts for each request alone, so many calls at once don't add up. (C) can't happen here, because every new copy runs the same module code and registers the same tools. (D) would make every call fail until midnight UTC, also when people call one at a time. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [MCP Server · Cloudflare Agents docs, "Factory lifecycle"](https://developers.cloudflare.com/agents/model-context-protocol/apis/handler-api/#factory-lifecycle)

**10. D.** The Inspector talks to the server without Claude. If it works there, the fault is in the connector's settings, and if it fails, the fault is in the server. (A) is right for a server that people already use, but this one is new and has no earlier version. (B) can help when the server is known to work, but now it changes something before you know which half is broken. (C) is the cure when Claude sees the tools and picks the wrong one. *Domain 4, Eval, Testing, and Debugging (4.2 Failure-Mode Diagnosis). Read:* [Field guide F2, The MCP Inspector](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#f2-the-mcp-inspector)

**11. A.** The model picks tools from their names, descriptions and input schemas, so the fix belongs there. (B) adds guidance elsewhere while the vague descriptions still mislead, (C) uses an annotation that describes side effects rather than purpose, and (D) changes the output, which the model sees only after it has chosen. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [17.2 How does the model pick the right tool?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/a-tool-is-its-description/)

**12. C.** At 2 a.m. in Karachi it is still 9 p.m. of the day before in UTC, and Cloudflare reads the date in UTC. (A) leaves the wrong date in the file, so the next deploy fails in the same way. (B) changes nothing about the date, since a Worker runs in all of Cloudflare's cities. (D) is about code that needs Node.js functions, and the error doesn't speak of code. *Domain 2, Applications and Integration (2.3 Configuration and SDLC Integration). Read:* [Compatibility dates · Cloudflare Workers docs](https://developers.cloudflare.com/workers/configuration/compatibility-dates/)

**13. B.** A plan shows a wrong assumption before any code exists, and approvals match the agent's freedom to the blast radius. (A) contains the agent but finds the mistake only after it is built and deployed, (C) guards only the deploy, after the wrong assumption is built in, and (D) trusts tests the agent wrote from the same assumption, without ever seeing a plan. *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [12.3 Permissions, and plan before you act](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/permissions-and-plan/)

**14. B.** The file is only on this computer, and a local session can be watched step by step. (A) is right for long work that goes on while the laptop is closed, but the copy from GitHub doesn't hold the ignored file. (C) finds the file too, but it lets the agent read and change all the other projects. (D) gives the session its keys by putting them into a chat, where secrets must never go. *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [12.2 The workspace: folder, session and where it runs, "Which machine?"](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/the-workspace/#which-machine)

**15. D.** The 2026-07-28 spec has no handshake: capabilities travel on each request, and `server/discover` answers what the server supports, including extensions such as MCP Apps. (A) uses the handshake the 2026-07-28 spec removed, along with protocol sessions, (B) relies on the session header the same spec removed, and it never listed features, and (C) runs tools for real just to learn about them, which can change data and still guesses. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [Field guide F8, The protocol in detail](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#f8-the-protocol-in-detail)

</details>

## Submission checklist

Submit through your **fork**, following [SUBMITTING.md](../SUBMITTING.md). ⛔ Do not open a pull request to the bootcamp repo.

- [ ] Your fork is synced with the bootcamp repo
- [ ] All code for this step is in `step-01-hello-world/` and pushed to your fork
- [ ] No secrets are committed (`.dev.vars.example` only)
- [ ] The server is deployed to your own Cloudflare account and the `/mcp` URL works
- [ ] It works in claude.ai or Claude Desktop
- [ ] It works in ChatGPT (custom MCP server)
- [ ] Screenshots are committed in this step's folder as `claude.png` and `chatgpt.png` (add more files if you need them, and crop out anything private), showing the model calling `greet` in **Claude** and **ChatGPT**
- [ ] NOTES.md starts with this step's live `/mcp` URL
- [ ] **[Reflection](../docs/take-charge-of-your-own-learning.md#after-each-step-reflect):** `NOTES.md` ends with three lines in your own words: what you learned, what was hard and how you got past it, and what you will learn next on your own
- [ ] Tagged `step-01-done` and pushed (in GitHub Desktop: **History**, right-click the commit, **Create Tag…**, then **Push origin**)
- [ ] Submitted once through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6), or your response there updated: fork URL, the last step you completed and its live server URL (see [SUBMITTING.md](../SUBMITTING.md#8-submit-your-work))

## References

- [MCP: Getting started](https://modelcontextprotocol.io/docs/2026-07-28/getting-started/intro)
- [Cloudflare: Model Context Protocol](https://developers.cloudflare.com/agents/model-context-protocol/)

---

← [Step 00: Are You Ready? Readiness Check](../step-00-readiness-check/) · [Roadmap](../README.md#roadmap) · [Step 02: Designing Good Tools](../step-02-tool-design/) →
