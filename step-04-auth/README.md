# Step 04: Adding Authorization with Better Auth and D1

> 🧑‍🏫 **Don't read this page like a book.** Open the bootcamp's folder in Claude Code or OpenCode and say `hi`. Your agent starts your next unfinished step by itself (or type `Teach me step 04` for this one) and takes you through it, one piece at a time ([how it works](../README.md#how-to-use-this-bootcamp-the-ai-teaches-you)).

Protect the server so that only signed-in users can use it, and so that every tool call knows *who* is calling. We use OAuth with Better Auth, and store users and sessions in Cloudflare D1. We chose Better Auth partly because it supports single sign-on (SSO) through its open-source `@better-auth/sso` plugin, so a client's staff can later sign in with the company account they already have. Every user also belongs to a company (a *tenant*) with a role, because the servers you build for clients serve whole teams, and from here on every step keeps each company's data apart.

> 🏬 **Stockroom's ask:** Stockroom sells to companies, not individuals. Each customer company's staff must sign in and see only their own notes, admins need more rights than members, and Stockroom's bigger prospects already ask whether their staff can sign in with their company accounts (SSO).

> 🎓 **In a class?** This step is part of **class 3 of 15**. Open the [class 3 workspace](../docs/classes/class-03.md) for the day's plan and prompts. In class: instructions 1 to 7, as far as signing in from Claude; an AI-free challenge and a defence rehearsal. At home: signing in from ChatGPT, instructions 8 and 9, a second AI's review, **defence 1**. Class learners submit **milestone 1** after class 3. Studying on your own, or in the hackathon? Follow the step as written and submit once at the end ([semester edition](../docs/semester-edition.md)).

## Learn first

This bootcamp is the hands-on companion to [The AI Agent Factory](https://agentfactory.panaversity.org/). Study these lessons from the book **before** you start building this step:

- [18.1 Who is calling?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/who-is-calling/). Why a shared key is not enough.
- [18.2 How does signing in become a token?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/sign-in-in-one-picture/). The parties in OAuth and the flow that starts with the first 401.
- [18.3 Where does the app send you to sign in?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/finding-the-door/). How clients discover where to sign in (protected-resource discovery).
- [18.7 What may each person do?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/permission-per-tool/). Scopes per tool, 403 responses and step-up.
- [18.9 How does one connector serve many companies?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/what-a-tenant-is/). A product serves many companies, and each company's people and data stay apart.
- [Field guide F3, Better Auth from zero](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/field-guide-securing-connectors/#f3-better-auth-from-zero). Read F2 for D1 as well. Its "Going further: sign in with your company (SSO)" section explains how SSO and the connector's sign-in work together.
- *Optional:* [20.13 How does a company decide which employees connect?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/employees-through-their-company/). Enterprise-Managed Authorization: the company's identity provider decides which employees may use a connector, so nobody clicks a consent screen.

**Official docs.** Keep these open while you build:

- [MCP: Authorization](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization). The OAuth rules every remote MCP server follows.
- [MCP: Authorization server discovery](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/authorization-server-discovery). The metadata clients look for after a 401.
- [MCP: Client registration](https://modelcontextprotocol.io/specification/2026-07-28/basic/authorization/client-registration). How Claude and ChatGPT register with your auth server. Client ID Metadata Documents are now the preferred way; Dynamic Client Registration is deprecated in this spec version but still allowed for older clients.
- [MCP: Authorization extensions](https://modelcontextprotocol.io/extensions/auth/overview). What the official extensions add on top of the core spec: client credentials for machines, and Enterprise-Managed Authorization for companies.
- [MCP: Enterprise-Managed Authorization](https://modelcontextprotocol.io/extensions/auth/enterprise-managed-authorization). How a company's identity provider (such as Okta) authorizes your server once for all its staff.
- [Better Auth: MCP plugin](https://better-auth.com/docs/plugins/mcp). Better Auth's support for MCP servers, now in its own packages: `@better-auth/mcp` (the `mcp()` plugin, which is itself the OAuth server), `@better-auth/cimd` (Client ID Metadata Documents) and the `jwt()` plugin from `better-auth/plugins`. Older guides import an MCP plugin from `better-auth/plugins`, which no longer exists.
- [Better Auth: OAuth provider plugin](https://better-auth.com/docs/plugins/oauth-provider). Background only: `mcp()` is built on this plugin, so read it to understand the options, but don't add `oauthProvider()` as a second plugin.
- [Better Auth: SSO plugin](https://better-auth.com/docs/plugins/sso). Signing people in with their company's identity provider over OIDC or SAML.
- [Better Auth: organization plugin](https://better-auth.com/docs/plugins/organization). Companies, members and roles, so every user belongs to a tenant.
- [Cloudflare CLI: Wrangler to cf reference](https://developers.cloudflare.com/cf/wrangler/reference/). The `cf d1` and `cf workers secrets` commands for the auth database, its migrations and the secrets.
- [Cloudflare Workers: secrets](https://developers.cloudflare.com/workers/configuration/secrets/). Storing auth secrets outside your code.

## Why this step matters

Real servers act on behalf of real users. Claude and ChatGPT both support OAuth when connecting to a remote MCP server. Getting auth right early means every later step (business data, UI, tasks) can safely be per-user.

## Why this technology in an MCP server: OAuth with Better Auth and Cloudflare D1

- **What it is.** OAuth is the sign-in standard that MCP's authorization spec is built on. Better Auth is a TypeScript library that can act as the OAuth server for your MCP server. D1 is Cloudflare's SQLite database, where Better Auth keeps users, sessions and registered clients. Its open-source `@better-auth/sso` plugin adds single sign-on with a company's own identity provider (such as Okta or Microsoft Entra ID) over OIDC or SAML.
- **Why an MCP server uses it.** When a user adds your server as a connector, Claude and ChatGPT run the OAuth sign-in for them and then send a token with every request. That token tells your tools **who** is calling, which is what lets the server keep each user's data apart and decide what each user may do.
- **What it solves.** A shared API key can't tell one person from another, can't be limited per user, and is hard to revoke (book lesson 18.1). OAuth gives each user their own revocable access, which clients and their security teams expect.
- **Why SSO matters for client work.** Enterprise clients usually require their staff to sign in with the company account their IT team manages, so access starts and ends with employment. Better Auth gives you that with an open-source plugin, inside your own Worker and database, instead of a paid identity service. SSO proves who the person is; your server still decides what they may do.
- **Alternatives.** Hosted identity providers such as Auth0, Clerk, WorkOS or Stytch, or Cloudflare's own OAuth provider library for Workers. We use Better Auth because it supports SSO through an open-source plugin, runs inside your Worker, stores its data in your own database and is what the book teaches.

**In the Agent Factory Stack.** Better Auth is the stack's identity foundation, and the guide explains why it is the one authorization server, rather than running Cloudflare's OAuth provider beside it. See [Two decisions this stack makes for you](../docs/agent-factory-stack.md#two-decisions-this-stack-makes-for-you) in the stack guide.

## What you will learn

- Understand how MCP authorization works: the server as an OAuth resource server, discovery metadata, and tokens on every request
- Set up Better Auth on Cloudflare Workers, with Cloudflare D1 as its database
- Run the OAuth flow when a user adds the connector in Claude or ChatGPT
- Read the authenticated user inside a tool handler
- Apply per-user authorization rules to tools
- Put every user in a company (a tenant) with a role, using Better Auth's organization plugin, so later steps can keep each company's data apart
- Know what the MCP authorization extensions add on top of the core spec, including Enterprise-Managed Authorization, where an admin authorizes the server once for the whole company
- Optionally, let a client company sign in with its own identity provider through Better Auth's SSO plugin

## What you will build

The notes server from steps 2 and 3, now behind sign-in. Every user belongs to a company with a role (`member` or `admin`), and a first sign-in creates a personal company. Notes stay in Workers KV, with every key prefixed by the company and the owner's user ID (`org:<orgId>:user:<userId>:note:<noteId>`), so each user sees only their own notes. A new admin-only `list_company_members` tool shows a role check at work.

## Key concepts

- **OAuth 2.1 for MCP**: How hosts discover your auth server and obtain tokens.
- **Better Auth**: A TypeScript auth framework that provides the sign-in, session and OAuth provider pieces.
- **Cloudflare D1**: SQLite at the edge, used here only for auth data (users, sessions, clients).
- **Identity in tool calls**: Turning a validated token into a user ID, company ID and role your tools can trust.
- **Tenant**: A customer company. One server serves many tenants, and no tenant ever sees another's people or data.
- **Role**: What a member may do inside their company, such as `member` or `admin`, checked by the server on every call.
- **Single sign-on (SSO)**: Signing in with the account a person's company already manages, over OIDC or SAML. It proves who they are, and your server still decides what they may do.
- **Enterprise-Managed Authorization**: An official, stable MCP extension, built with Okta and others, for a world where agents run without someone clicking a consent button. The company's identity provider gives the AI app a pass (an ID-JAG) that your auth server trades for an ordinary token, so an admin decides once which employees may use the server. MCP's maintainers are also drafting authorization extensions that tie a token to the client that requested it and let cloud agents sign in with their own identity, the first steps toward agent identity ([MCP blog](https://blog.modelcontextprotocol.io/posts/mcp-turns-two/)); none of this changes what you build here.
- **Client registration**: How an AI app identifies itself to your auth server. The 2026-07-28 spec prefers Client ID Metadata Documents (the client's ID is a URL to its own description) over Dynamic Client Registration.

## Outline

1. How Claude and ChatGPT authenticate to remote MCP servers
2. Creating the D1 database and binding it to the Worker
3. Configuring Better Auth
4. Exposing the OAuth metadata MCP clients expect
5. Protecting the `/mcp` endpoint
6. Companies, roles and the user's identity in tools
7. Connecting and signing in from Claude and ChatGPT
8. Security checklist

## Prerequisites

- [Step 3](../step-03-resources-and-prompts/)
- The tools and accounts listed in the [main README](../README.md#prerequisites)

## Build it with Claude Code

> 🧭 **Work with the [Panaversity AI Method](../docs/panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../docs/panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

Every step is built with **Claude in a thread of your bootcamp's Claude project**, working on your local clone (see [How we work](../README.md#how-we-work-local-first-human-in-the-loop)). Follow the instructions in order and paste each prompt into the thread. Read what Claude proposes before you approve it, because understanding the code is the point. Claude never commits or pushes: you review the changes, then commit and push them in GitHub Desktop. The prompts use Anthropic's `build-mcp-server` and `build-mcp-app` skills (see [Built-in skills](../README.md#built-in-skills)).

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

> 💡 **Tip: local testing after sign-in is on.** The MCP Inspector may now stop with an error about Dynamic Client Registration, and the tunnel link changes on every restart. **[Test Locally Once Sign-In Is On](../docs/local-testing-with-sign-in.md)** explains why and gives the routes that work, starting with Claude Code against `http://localhost` with no tunnel.

**8. Run a security review.**

```text
Review the auth setup for security issues: token validation, redirect URIs, secret handling and CORS. If we wrote our own fetcher for Client ID Metadata Documents, check that it refuses redirects (301, 302, 303, 307 and 308) but lets 304 Not Modified through, because Better Auth's CIMD plugin revalidates a cached document with If-None-Match, and add a test for each case. List anything to fix and fix it.
```

**9. Optional: add single sign-on for a client company.** You'll need a test identity provider, such as a free Okta developer account or Microsoft Entra ID.

```text
Read Better Auth's SSO plugin docs and the "sign in with your company (SSO)" section of the book's field guide F3. Add the @better-auth/sso plugin so a company can register its own OIDC (or SAML) identity provider and its staff sign in with their company accounts when they connect the server from Claude or ChatGPT. Keep our own rules for what each signed-in user may do, and explain how SSO and the connector's OAuth sign-in fit together. Then read the Enterprise-Managed Authorization docs linked in this step and write in NOTES.md how it differs from SSO, and what our auth server would need to accept an ID-JAG: check it against the identity provider's published keys, issuer, audience and expiry, map its subject (and email, for existing accounts) to a user and company, then issue our own token. Check whether Better Auth supports it yet, and build it only if it does.
```

## Testing targets

- claude.ai and Claude Desktop (primary)
- ChatGPT (custom MCP server)

## Talk it through with your teacher

Do this when the work is done, before you commit. Your agent is your teacher here: it asks, and you answer in your own words. If it doesn't start by itself, paste this:

```text
Be my teacher for this step. Ask me how my server knows who is calling, step by step from sign-in to tool call. Then play a user who asks a tool for somebody else's notes, and ask me which line of my code stops you. Ask one question at a time and wait for my answer. When I'm wrong, say so plainly and give me a hint, not the answer. At the end, tell me what I understand well and one thing to go back to. Don't change any files.
```

## Practice questions

> 🖥️ **[Answer these questions on their own page](https://panaversity.github.io/learn-mcp/practice/step-04.html)**: a case stays on the screen beside its questions, and you see the answer and the reasons after each one.

> 📝 **Practice in the CCDV-F 1.1 style.** Fifteen questions, written like the exam's: each has four options and one right answer. The first eight are on two cases about Stockroom's customers, four on each: read the case, and look for the fact or the constraint that decides each question. The other seven stand alone. Answer them on your own, without AI and without your code open, in about two minutes each. Write your answers on one line in this step's `NOTES.md` (for example `Practice: 1 B, 2 D, 3 A, …`) before you open the answers, then mark them. They were written for this bootcamp, so they are not the exam's own questions, and they aren't graded: they add nothing to this step's submission checklist. These questions were renewed on 27 December 2026, so if you answered them before that day, answer them again before you run step 22's scorer. If you miss one, read the book section its answer names. [Step 22](../step-22-know-the-exam/) brings your scores together by exam domain. Once you have answered on your own, you can also practise with the [practice-questions skill](../docs/practice-questions.md): ask it for `practice questions for step 4` and it asks one question at a time, marks your answer from the key and explains it, offers this step's book quiz questions, and can write new questions on the step's topics. In a class, practice questions are home work.

#### Case 1: Notes between three shifts

> Gdansk Marine Supplies sells rope, paint and engine parts to ships in Poland. Its 60 people work in three shifts and use Stockroom's notes through Claude. At the end of a shift they write notes for the people who come next, and those people often correct them.
>
> All 60 have a work account in Okta, and nobody else has one. The IT team closes an account on a person's last day. Stockroom keeps its own list of members, and its server looks at that list on every call.
>
> Today people sign in through Okta in the browser, and then approve the app. Stockroom asks Okta only at that moment, and a sign-in is good for seven days. An access token lasts ten minutes and is renewed without a new sign-in. The next version will change how people connect.
>
> **Constraints**
>
> 1. In the next version, the IT team decides once, for everyone, which AI apps may use Stockroom. No member of staff is then asked to approve anything.
> 2. A new person must be able to use the notes from the first hour.
> 3. Only the office manager, Ewa, changes the list of members by hand. She does this on the last day of each month.

**1.** In the next version, what should happen when a member of staff connects Claude to Stockroom for the first time? *Choose one.*

- **A.** Sign-in at Okta, and then a consent screen from Stockroom
- **B.** Sign-in with a Stockroom password, and then a consent screen
- **C.** Sign-in at Okta, whose own token then goes with every call
- **D.** Sign-in at Okta, where company policy gives consent

**2.** Kasia starts on a Monday and signs in at eight. She is on no list yet. What should the sign-in server do? *Choose one.*

- **A.** Add her to the company at once, and give her the role `member`
- **B.** Hold her sign-in until Ewa has added her to the company
- **C.** Show her all the companies, so that she can pick her own
- **D.** Give her a personal company, until Ewa sends an invitation

**3.** Which key should a note have in Workers KV? *Choose one.*

- **A.** `org:<orgId>:role:<role>:note:<noteId>`
- **B.** `user:<userId>:note:<noteId>`
- **C.** `org:<orgId>:note:<noteId>`
- **D.** `org:<orgId>:user:<userId>:note:<noteId>`

**4.** The next version is not online yet. Marek's last day is Tuesday the 9th. He last signed in on Monday the 8th, and Claude on his own phone is still connected. What ends his access to the notes? *Choose one.*

- **A.** Ewa's next change to Stockroom's list of its members
- **B.** The end of his access token, ten minutes after work
- **C.** The end of his sign-in, seven days after he made it
- **D.** The end of his work account, on Tuesday evening

#### Case 2: Two shops and nine people

> Lahore Paper House sells paper and office goods in Pakistan, from a shop in Anarkali and a shop in Gulberg. In Stockroom it is one company with nine people. They work in both shops, often on the same day, and each of them reads and writes notes about both shops all day long.
>
> Farhan, the owner, and his sister Sana are the admins. They open the list of members about once a month. The server looks up a person's role on every call.
>
> When a shop closes, the last person there starts a program on the shop's computer. It counts the day's sales and saves the result as a note.
>
> **Constraints**
>
> 1. Every note shows the name of the person behind it, also when a program has saved it.
> 2. Only an admin may see the list of members, and only Farhan makes someone an admin.
> 3. The first consent screen asks for what most of the nine need on a normal day, and for nothing else. An app can ask for more later.

**5.** Bilal asks Claude: "What did we write about the Gulberg printer?" How should `list_notes` learn which shop he means? *Choose one.*

- **A.** From his member record, where Farhan entered his shop
- **B.** From his last note, which the server looks up
- **C.** From the token, after he picked the shop at sign-in
- **D.** From an input of the tool, which the model fills in

**6.** Hira packs orders. She asks Claude who else works at the company. What should `list_company_members` answer? *Choose one.*

- **A.** "Only an admin can see this list. Ask Farhan or Sana."
- **B.** "Your sign-in is no longer valid. Connect to Stockroom again."
- **C.** "This needs one more permission. Approve it, then try again."
- **D.** "There are no other members in this company at the moment."

**7.** How should the program on the shop's computer sign in to the MCP server? *Choose one.*

- **A.** As the shop, with one account that all nine people share
- **B.** As the person who starts it, through the normal browser sign-in
- **C.** As Farhan, with a refresh token kept on the computer
- **D.** As itself, with client credentials and one narrow scope

**8.** An app connects with no token. Which scopes should the 401 response name? *Choose one.*

- **A.** No scopes, and each tool then asks for its own
- **B.** `notes:read` and nothing more
- **C.** `notes:read`, `notes:write` and `members:read`
- **D.** `notes:read` and `notes:write`

#### Single questions

**9.** A Claude client calls an MCP server for the first time without a token. Which server response starts the sign-in flow correctly? *Choose one.*

- **A.** A 200 response with an error message in the tool result asking the user to paste an access key
- **B.** A 401 response whose `WWW-Authenticate` header points to the server's protected-resource metadata
- **C.** A 403 response with a link to the login page in the body, which the client opens in a new tab
- **D.** A redirect to the authorization server's login page, which the client then follows to sign the user in

**10.** A server receives a valid, unexpired token whose audience is a different MCP server run by the same company. What should it do? *Choose one.*

- **A.** Accept it, because the same authorization server signed it and the user is real
- **B.** Accept it only for read-only tools, because reading data can't cause harm
- **C.** Refuse it, because a token must have been issued for this server's own resource
- **D.** Forward it to the other server and return that server's answer to the client

**11.** Claude is adding sign-in to a server. It edits files that are under git, runs `npm test` often, and sometimes runs `cf` commands that change a database online. The learner reads the whole diff before each commit. They now click "yes" to every question without reading it. Which permissions fit best? *Choose one.*

- **A.** Edits and `npm test` run alone, and each `cf` command asks first
- **B.** Every edit and every command asks first
- **C.** Everything runs alone, on the learner's own computer
- **D.** Edits, `npm test` and `cf` commands run alone, and deletes ask first

**12.** While debugging sign-in, Claude Code asks to read `.dev.vars`, which holds `BETTER_AUTH_SECRET`. The developer wants it to keep debugging but never read that file in any session. What should they set? *Choose one.*

- **A.** A note in `CLAUDE.md` saying the agent must never open `.dev.vars` while it debugs
- **B.** An entry for `.dev.vars` in `.gitignore`, so the agent's tools skip the file
- **C.** A sandbox for Bash commands, so that no shell command can open the file
- **D.** A deny rule for reading `.dev.vars` in the project's Claude Code settings file

**13.** A server keeps its sign-in data in D1. Now it needs a place for the orders of 200 companies. The database itself must hide other companies' rows, even when a query forgets its filter. The team wants to change one set of tables, not 200. Where should the orders go? *Choose one.*

- **A.** In the D1 database that holds the sign-in data
- **B.** In Workers KV, under keys that begin with the company's ID
- **C.** In Postgres, in shared tables with row-level security
- **D.** In D1, with a database of its own for each company

**14.** A learner committed `.dev.vars` with the real `BETTER_AUTH_SECRET`, and pushed it to a public fork. The same secret is used by the deployed Worker. What should the learner do first? *Choose one.*

- **A.** Delete the file, and push a new commit without it
- **B.** Make a new secret, and set it on the deployed Worker
- **C.** Add `.dev.vars` to `.gitignore`, and push the change
- **D.** Remove the file from the whole git history, and push that

**15.** Each time Sadia opens ChatGPT, it asks her again to approve the server. In Claude she was asked only once. The developer wants to know whether her approval of ChatGPT was ever saved. Where should they look? *Choose one.*

- **A.** In the Worker's logs, at the last tool calls that Sadia has made
- **B.** In the token that Claude sends, after decoding it
- **C.** In D1, in the table with one row for each browser session
- **D.** In D1, in the table with one row for each approval of an app

### Answers

<details>
<summary>Open the answers only after you have answered all fifteen</summary>

**1. D.** The IT team decides once for everyone, and nobody should be asked (constraint 1). This is Enterprise-Managed Authorization: Okta checks the company's policy, and Stockroom's sign-in server then makes its own token. (A) is the usual way with single sign-on, and it is right when each person should see and approve what an app may do. Here nobody should be asked. (B) is right for a company with no identity provider. Here it gives 60 people a second password that the IT team can't close. (C) sends a token that was made for another server. Stockroom's sign-in server has to make its own token for the MCP server. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [20.13 How does a company decide which employees connect?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/employees-through-their-company/)

**2. A.** Everyone with a work account belongs to the company, so a sign-in through its Okta is proof enough. Waiting for Ewa would take until the end of the month (constraints 2 and 3). (B) is right when some people with a work account must stay out. Here Kasia would wait until the end of the month. (C) lets a person claim any company. The list at sign-in shows only companies where the person is a member already. (D) is this step's rule for a person with no company. Kasia has one, and she couldn't read its notes until Ewa's next change. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [18.14 How does a company come in, change and leave?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/a-companys-life/)

**3. C.** The next shift has to read and correct the notes, so they belong to the company. The company in the key, taken from the token, still keeps every other company out. (A) hides the notes of an admin from the members, and nothing in the case asks for that. (B) loses the company as well, so the notes of a person who works for two companies would mix. (D) is this step's own key, and it is right for private notes. Here the next shift would find an empty list. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [18.12 What can still leak after the token is checked?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/what-else-carries-the-company/)

**4. C.** His sign-in ends on Monday the 15th, and he can't sign in again, because his work account is closed. Until then the server finds him on its own list, which Ewa changes only at the end of the month (constraint 3). (A) would end his access at the next call, because the server looks at the list each time. But it comes two weeks after his sign-in has ended. (B) changes nothing, because the app gets a new token without asking him. (D) stops his next sign-in at Okta. But today his app stays signed in until the 15th, and the server doesn't ask Okta in between. In the next version, Okta gives his app no new pass, so this would end his access soon. *Domain 4, Eval, Testing, and Debugging (4.2 Failure-Mode Diagnosis). Read:* [18.14 How does a company come in, change and leave?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/a-companys-life/)

**5. D.** A shop is not a tenant here. Everyone may read the notes of both shops, so the shop is only a filter, and the model can take it from the question. (A) fits people who each belong to one shop. These nine work in both. (B) gives him Anarkali's notes if he wrote his last note there. (C) is how the server learns the company, and it must be so for a company. For a shop, it would make people connect again on their way across town. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [18.10 Which company is this request for?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/where-the-tenant-comes-from/)

**6. A.** Hira is not an admin, and no new consent can change her role (constraint 2). The answer says who can help, so the model doesn't try again. (B) is for a token that is missing, wrong or expired. Hers is good, and a new sign-in would change nothing. (C) is right for a person whose role allows it and whose token lacks the scope. Hira would approve it and be refused again. (D) is not true, and the model would repeat it to her as a fact. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [18.7 What may each person do?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/permission-per-tool/)

**7. B.** A person is there each time, and the note must show that person's name (constraint 1). The normal sign-in puts the person into the token. (A) shows the shop's name on the note, and nobody can tell who started the count. (C) puts Farhan's name on every count, and an admin's rights on a shop computer. (D) is the right way for a job that runs with nobody there. Its token names only the program, so the note could not name a person. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [20.14 How does a program sign in with no person?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/machines-with-no-person/)

**8. D.** All nine write notes on a normal day, so writing belongs to the first screen. Only two of them open the list of members, once a month (constraint 3). (A) leads to one screen after another, as each tool is used for the first time. (B) looks like the least access. But it sends all nine to a second screen on their first morning. (C) asks seven people for a permission that their role can never use. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [18.7 What may each person do?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/permission-per-tool/)

**9. B.** MCP servers act as OAuth resource servers: the 401 tells the client where to discover the authorization server. (A) asks for a shared key, (C) uses the code for "not allowed", and (D) treats the API like a web page. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [18.3 Where does the app send you to sign in?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/finding-the-door/)

**10. C.** The audience check stops a token that was made for one service from being used at another. (A) proves that the token is real, but not that it was made for this server. (B) still gives a stranger's token access to data, and reading can do harm too. (D) passes a user's token on to another service, which the MCP specification forbids. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [18.6 Is this token real, and is it for this connector?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/a-token-made-for-one-door/)

**11. A.** An edit under git is easy to undo, and the learner reads the diff later. A change to a database online is hard to undo, so that question must stay, and it is seen when there are few others. (B) is a good start in a new repository, but this learner has stopped reading, so the dangerous question gets a "yes" as well. (C) belongs in a sandbox that can be thrown away, and never on your own machine. (D) lets a migration change the online database before anybody has seen the command. *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [12.3 Permissions, and plan before you act, "How do I choose a rung?"](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/permissions-and-plan/#how-do-i-choose-a-rung)

**12. D.** A deny rule is enforced by the tool whatever a prompt says. (A) is guidance the agent may not follow, (B) controls what git tracks, not what the agent reads, and (C) limits shell commands while the agent's file-reading tool can still open it. *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [12.3 Permissions, and plan before you act](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/permissions-and-plan/)

**13. C.** Postgres checks each row against the company, so a forgotten filter shows nothing of another company. (A) keeps everything in one place, but D1 has no row-level security, so one forgotten filter shows every company's orders. (B) is fine for small notes that are read by key, but it has no tables, and only the code keeps the companies apart. (D) keeps the companies apart without a filter, but each change to the tables must then run 200 times. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [19.1 Why move the data out of the code?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/why-a-database-now/)

**14. B.** Anyone may have copied the secret already, so the only cure is to make it useless. (A) takes the file out of the newest version, but the old commit still shows it. (C) stops the next mistake and should follow, but it changes nothing for a file that is already pushed. (D) is a good clean-up afterwards, but copies that others have made keep the old secret. *Domain 7, Security and Safety (7.3 API Key and Credential Handling). Read:* [18.15 The sign-in server you run, "How is it kept safe?"](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/the-sign-in-server-you-run/#how-is-it-kept-safe)

**15. D.** The sign-in server writes a row for each approval, with the person, the app and the scopes. If ChatGPT has no row there, the approval was not saved. (A) shows which calls came in, but an approval is not a tool call. (B) describes Claude's own access, and says nothing about another app. (C) shows whether her browser is signed in, but one session can approve several apps or none. *Domain 4, Eval, Testing, and Debugging (4.2 Failure-Mode Diagnosis). Read:* [Field guide F2, Relational databases and D1 from zero](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/field-guide-securing-connectors/#f2-relational-databases-and-d1-from-zero)

</details>

## Submission checklist

Submit through your **fork**, following [SUBMITTING.md](../SUBMITTING.md). ⛔ Do not open a pull request to the bootcamp repo.

- [ ] Your fork is synced with the bootcamp repo
- [ ] All code for this step is in `step-04-auth/` and pushed to your fork
- [ ] No secrets are committed (`.dev.vars.example` only)
- [ ] The server is deployed to your own Cloudflare account and the `/mcp` URL works
- [ ] It works in claude.ai or Claude Desktop
- [ ] It works in ChatGPT (custom MCP server)
- [ ] Project defence recorded (up to five minutes: it works, one tool end to end, one tenant-isolation decision, one change you made; see [SUBMITTING.md](../SUBMITTING.md#10-defend-your-project)) and its link added to this step's NOTES.md
- [ ] Screenshots are committed in this step's folder as `claude.png` and `chatgpt.png` (add more files if you need them, and crop out anything private), showing signing in and using your own notes in **Claude** and **ChatGPT**
- [ ] NOTES.md starts with this step's live `/mcp` URL
- [ ] **[Reflection](../docs/take-charge-of-your-own-learning.md#after-each-step-reflect):** `NOTES.md` ends with three lines in your own words: what you learned, what was hard and how you got past it, and what you will learn next on your own
- [ ] Tagged `step-04-done` and pushed (in GitHub Desktop: **History**, right-click the commit, **Create Tag…**, then **Push origin**)
- [ ] Submitted once through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6), or your response there updated: fork URL, the last step you completed and its live server URL (see [SUBMITTING.md](../SUBMITTING.md#8-submit-your-work))

## References

- [MCP: Authorization extensions](https://modelcontextprotocol.io/extensions/auth/overview)
- [MCP: Enterprise-Managed Authorization](https://modelcontextprotocol.io/extensions/auth/enterprise-managed-authorization)
- [Better Auth](https://better-auth.com/docs)
- [Cloudflare D1](https://developers.cloudflare.com/d1/)

---

← [Step 03: Resources and Prompts: The Other Two MCP Primitives](../step-03-resources-and-prompts/) · [Roadmap](../README.md#roadmap) · [Step 05: Relational Databases and Normal Forms with Neon](../step-05-relational-databases/) →
