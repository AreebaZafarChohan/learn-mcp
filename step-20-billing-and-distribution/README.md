# Step 20: Billing and Distribution: Charging for Your Server and Listing It

> 🧑‍🏫 **Don't read this page like a book.** Open the bootcamp's folder in Claude Code or OpenCode and say `hi`. Your agent starts your next unfinished step by itself (or type `Teach me step 20` for this one) and takes you through it, one piece at a time ([how it works](../README.md#how-to-use-this-bootcamp-the-ai-teaches-you)).

Turn the server into something you can sell. You add plans and payment with Stripe, check every tool call against the company's plan and usage limits on the server, and prepare the server for listing in Claude's Connectors Directory and in ChatGPT's plugin directory: the review checklist, privacy policy, screenshots and test account a reviewer needs.

> 🏬 **Stockroom's ask:** Stockroom needs revenue: a plan for each customer company, usage limits that protect its costs, and listings in Claude's and ChatGPT's directories so new customers can find it.

> 🎓 **In a class?** This step is part of **class 13 of 15**, with step 19. Open the [class 13 workspace](../docs/classes/class-13.md) for the day's plan and prompts. In class: instructions 1 to 3. At home: the business-value sheet and instructions 4 to 7; then, if there is time, read step 21's brief and choose your client (it can wait for class 14). Studying on your own, or in the hackathon? Follow the step as written and submit once at the end ([semester edition](../docs/semester-edition.md)).

## Learn first

This bootcamp is the hands-on companion to [The AI Agent Factory](https://agentfactory.panaversity.org/). Study these lessons from the book **before** you start building this step:

- [17.9 How do you charge for a connector?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/charging-for-a-connector/). Value on the server, a plan check on every call, and payment outside the AI.
- [20.15 How do the pieces fit together?, "Where does the check of who has paid go?"](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/how-the-pieces-fit/#where-does-the-check-of-who-has-paid-go). The paid-plan check stays on the server, and no screen holds a checkout.
- [17.5 When is a connector worth writing?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/built-in-custom-skill-or-connector/). What a client will actually pay for.
- [20.16 How do today's products do this?, "Product reference"](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/how-todays-tools-realize-it/#product-reference). Where MCP Apps run today and each client's rules, including Claude's directory badge and the screenshots a submission needs.
- [MCP Apps field guide F2, The interactive-connector checklist](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/field-guide-mcp-apps/#f2-the-interactive-connector-checklist). The checks to pass before you publish.

**Official docs.** Keep these open while you build:

- [Stripe Checkout](https://docs.stripe.com/payments/checkout) and [Stripe subscriptions](https://docs.stripe.com/billing/subscriptions/overview). Taking payment for plans, on Stripe's own pages.
- [MCP: Elicitation, URL mode](https://modelcontextprotocol.io/specification/2026-07-28/client/elicitation#url-mode-elicitation-requests). Sending the user to a page such as Stripe Checkout, so payment details never pass through the chat.
- [Stripe webhooks](https://docs.stripe.com/webhooks). Updating a company's plan when a payment succeeds or a subscription ends.
- [Claude: directory or custom connector](https://claude.com/docs/connectors/building/directory-vs-custom). When to list publicly and when to share a custom connector.
- [OpenAI: plugin guidelines, Commerce and monetization](https://developers.openai.com/plugins/plugin-guidelines#commerce-and-monetization). Why a ChatGPT listing can't sell or promote a subscription.
- [Claude: submitting to the Connectors Directory](https://claude.com/docs/connectors/building/submission) and [review criteria](https://claude.com/docs/connectors/building/review-criteria). What Anthropic checks.
- [OpenAI: upload and submit your plugin](https://developers.openai.com/plugins/deploy/submission). How ChatGPT's plugin directory (which replaced its app directory) accepts a plugin built on your MCP server.

## Why this step matters

Skills only turn into income when someone pays. Most clients will pay you to build and run a server for them, and some products are sold to many users at once. Either way, you need plans, limits that protect your costs, and a way for users to find and connect the server. Directory listing also signals to clients that the server passed a review.

Plans per company are the right way to price the rails. The bigger opportunity is the finished work those rails make possible, priced per accepted result ([outcome as a service](https://agentfactory.panaversity.org/from-skills-to-income/sell-the-work-not-the-software/#outcome-as-a-service-the-theme-of-this-book)): [Part II](https://github.com/panaversity/learn-self-improving-workers) prices Stockroom's AP worker per supplier invoice closed, and the step 21 capstone asks what you would charge per result.

## Why this technology in an MCP server: billing and directory listing

- **What it is.** Stripe for plans, checkout and subscriptions; a plan and usage check on the server for every tool call, using the Durable Object counters you already have; and the materials Claude's and ChatGPT's directories require.
- **Why an MCP server uses it.** The model and the chat window can't be trusted to enforce payment, so the server decides on every call whether this company's plan allows it. Payment itself happens on Stripe's pages, outside the chat, as the book recommends. Directories are how most users will discover and add a connector.
- **What it solves.** Unpaid use that costs you money, users who can't find or trust your server, and rejected submissions because a privacy policy, test account or screenshots were missing.
- **Alternatives.** Other payment providers such as Paddle or Lemon Squeezy, invoicing a client directly for a private server, or sharing a custom connector URL instead of a public listing.

**In the Agent Factory Stack.** A connector-native app needs no model subscription of its own, which shapes what you charge for. See [From a traditional app to a connector-native app](../docs/agent-factory-stack.md#from-a-traditional-app-to-a-connector-native-app) in the stack guide.

## What you will learn

- Design plans (for example free, pro and team) with usage limits that match your costs
- Take payment with Stripe Checkout and keep the company's plan in sync with Stripe webhooks
- Check the company's plan and usage on every tool call, with a clear message and upgrade link when a limit is reached
- Keep checkout out of the chat and out of widgets
- Ask the user to approve a cost before the server spends it, with elicitation: a form that states the cost, or a URL-mode link to Stripe Checkout so card details never pass through the chat
- Prepare a directory submission: review checklist, privacy policy, terms, test account and screenshots
- Choose between a public listing and a custom connector for a single client

## What you will build

Three plans stored in Neon, a Stripe Checkout link and webhook handler that update the company's plan, per-plan monthly limits counted per company in a Durable Object named from the company ID and checked on every tool call, a `get_my_plan` tool and widget that show usage and an upgrade link that opens Stripe outside the chat, and a `DISTRIBUTION.md` with the completed directory checklist and the submission materials for Claude and ChatGPT.

## Key concepts

- **Plan check on every call**: The server, not the model or the widget, decides if a call is allowed.
- **Usage metering**: Counting calls or work per company per period, here in a Durable Object named from the company ID, so one company's usage never counts against another's.
- **Checkout outside the chat**: Payment happens on Stripe's own page, reached by a link.
- **Webhooks**: Stripe tells your server when a payment succeeds or a subscription changes.
- **Cost confirmation**: Before an action that costs money, the server asks the user through elicitation, as Supabase's server does before it creates a paid project. Payment itself happens at a URL (URL mode), never in a form.
- **Directory review**: The checks a client's directory runs before listing your server.

## Outline

1. What to charge for, and plan design
2. Stripe Checkout and subscriptions
3. Webhooks and keeping the plan in sync
4. Plan and usage checks on every tool call
5. Showing usage and upgrades without a checkout in the chat
6. Billing attack tests: the wrong company, the wrong person, repeated and late events, races and cancellations
7. Preparing for Claude's and ChatGPT's directories
8. Testing in Claude and ChatGPT

## Prerequisites

- [Step 19](../step-19-generative-ui-dashboard/)
- The tools and accounts listed in the [main README](../README.md#prerequisites), plus a free [Stripe](https://stripe.com/) account in test mode

## Build it with Claude Code

> 🧭 **Work with the [Panaversity AI Method](../docs/panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../docs/panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

Every step is built with **Claude in a thread of your bootcamp's Claude project**, working on your local clone (see [How we work](../README.md#how-we-work-local-first-human-in-the-loop)). Follow the instructions in order and paste each prompt into the thread. Read what Claude proposes before you approve it, because understanding the code is the point. Claude never commits or pushes: you review the changes, then commit and push them in GitHub Desktop. The prompts use Anthropic's `build-mcp-server` and `build-mcp-app` skills (see [Built-in skills](../README.md#built-in-skills)).

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 19 code into `step-20-billing-and-distribution/`.**

```text
Copy my step-19 code into step-20-billing-and-distribution/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-20 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Switch to plan mode and design the plans.**

```text
Read book lesson 17.9 and the "Where does the check of who has paid go?" section of lesson 20.15 (both linked in this step). Propose three plans for this sales server with monthly limits that cover my Cloudflare and Neon costs, and plan how the server checks the plan on every tool call, where usage is counted, and how payment happens outside the chat.
```

**3. Add Stripe.**

```text
Using Stripe in test mode, create the products and prices, add a Checkout link per plan, and add a webhook endpoint to the Worker that verifies Stripe's signature and updates the company's plan in Neon. Create each Checkout session on the server for the signed-in company, only for its owner or admin, and record the session ID against that company in Neon; when the webhook arrives, find the company from that stored record, never from metadata or anything the client sent. The webhook comes with no signed-in user, so forced row-level security hides that record: find the company through one narrow lookup that returns only the company for that session ID, then set the tenant with the step 6 helper before you change the plan. Process each Stripe event once (store its event ID) and ignore an event older than the plan change you already applied. List the cf workers secrets update commands for the Stripe keys; I run them in my own terminal and paste each key at its prompt.
```

**4. Check the plan on every call.**

```text
Count each company's monthly usage in a Durable Object named from the company ID (org:<orgId>) and check it, with the company's plan, at the start of every tool call. When a limit is reached, return a clear, recoverable message with an upgrade link that opens outside the chat. Add a get_my_plan tool and a small widget showing plan and usage, with no checkout inside it. When the user asks to upgrade from the chat, return input_required with a URL-mode elicitation that opens the Stripe Checkout page (never a form asking for card details), and treat the plan as changed only when Stripe's webhook says so. Before an action that uses a large share of the plan, such as a year-long report, confirm with a form-mode elicitation that states how much of the monthly limit it will use. Reuse the sealed requestState helper from step 16, and keep the plain upgrade link as the fallback for clients without elicitation.
```

**5. Prove the billing can't be tricked.**

```text
Add billing tests that must pass before this step is done: a member who isn't an owner or admin tries to upgrade the company and is refused; a webhook for a Checkout session recorded against company A can't change company B's plan, even when its metadata names B; the same event delivered twice changes the plan once; an older event arriving after a newer one doesn't undo it; twenty tool calls at once can't go past the usage limit (the Durable Object counts them one at a time); and a cancellation while a report or import is queued stops the work at its next run-time check instead of finishing on a plan the company no longer has. Run them and show me the results.
```

**6. Prepare the directory submissions.**

```text
Read Claude's directory submission and review-criteria docs and the build-mcp-app skill's directory checklist, and OpenAI's plugin submission guide. Create DISTRIBUTION.md with a completed checklist, a privacy policy and terms draft, a test account plan for reviewers, and the screenshots each directory needs. A listed ChatGPT plugin may not show plans, promote upgrades or link to checkout (OpenAI's guidelines, section 5.1), so plan a setting for a ChatGPT listing that keeps the limits but drops the upgrade link. Tell me what's still missing before I could submit.
```

**7. Deploy and test.**

```text
Deploy, then walk me through a test-mode purchase, hitting a limit and upgrading, and checking get_my_plan, in Claude and ChatGPT.
```

## Testing targets

- claude.ai and Claude Desktop (primary)
- ChatGPT (custom MCP server)
- Stripe test mode

## Talk it through with your teacher

Do this when the work is done, before you commit. Your agent is your teacher here: it asks, and you answer in your own words. If it doesn't start by itself, paste this:

```text
Be my teacher for this step. Play a customer who asks why they should pay for this. Then ask me where the plan limit is checked, and how a clever user could try to get around it. Ask one question at a time and wait for my answer. When I'm wrong, say so plainly and give me a hint, not the answer. At the end, tell me what I understand well and one thing to go back to. Don't change any files.
```

## Practice questions

> 🖥️ **[Answer these questions on their own page](https://panaversity.github.io/learn-mcp/practice/step-20.html)**: a case stays on the screen beside its questions, and you see the answer and the reasons after each one.

> 📝 **Practice in the CCDV-F 1.1 style.** Fifteen questions, written like the exam's: each has four options and one right answer. The first eight are on two cases about Stockroom's customers, four on each: read the case, and look for the fact or the constraint that decides each question. The other seven stand alone. Answer them on your own, without AI and without your code open, in about two minutes each. Write your answers on one line in this step's `NOTES.md` (for example `Practice: 1 B, 2 D, 3 A, …`) before you open the answers, then mark them. They were written for this bootcamp, so they are not the exam's own questions, and they aren't graded: they add nothing to this step's submission checklist. These questions were renewed on 27 December 2026, so if you answered them before that day, answer them again before you run step 22's scorer. If you miss one, read the book section its answer names. [Step 22](../step-22-know-the-exam/) brings your scores together by exam domain. Once you have answered on your own, you can also practise with the [practice-questions skill](../docs/practice-questions.md): ask it for `practice questions for step 20` and it asks one question at a time, marks your answer from the key and explains it, offers this step's book quiz questions, and can write new questions on the step's topics. In a class, practice questions are home work.

#### Case 1: Runs, reports and three plans

> Stockroom sells its sales assistant on three plans, paid by the month. Free has 15 report runs a month, Shop has 100, and Team has 2,000. A report takes one run for each month that it covers. Reports are made one after another, from a queue.
>
> For every run, Stockroom buys market prices from an outside service. The service is paid when the run starts, whether or not the report is ever finished. All the other tools cost almost nothing.
>
> Customers who use Claude add the assistant by its address. Customers who use ChatGPT find it in the plugin directory. A plugin that is listed there may not show plans or lead to a checkout.
>
> **Constraints**
>
> 1. In any month, Stockroom never pays for more runs than the company's plan allows.
> 2. A person is asked to confirm a report only when it takes more than a tenth of the month's runs.
> 3. A company that cancels keeps its plan until the end of the month.

**1.** A customer's report breaks off halfway, because of a fault in Stockroom's own code. What should happen to the runs that it took? *Choose one.*

- **A.** They stay counted, and the error message says so
- **B.** They are given back, and the error message says so
- **C.** They stay counted now, and are added to next month's runs
- **D.** They are given back, and the report starts again by itself

**2.** On the 12th, the owner of a shop cancels in Stripe. One of the shop's reports is still waiting in the queue. What should happen when its turn comes? *Choose one.*

- **A.** The server checks the plan again, and drops the report
- **B.** The server makes the report, with no new check of the plan
- **C.** The server holds the report until the owner has confirmed it
- **D.** The server checks the plan again, and makes the report

**3.** On 20 March, a Shop customer in ChatGPT asks for a report and has no runs left. What should the tool answer? *Choose one.*

- **A.** "This report can't be made now. Please try again later."
- **B.** "You have no runs left. The Team plan has 2,000 a month."
- **C.** "You have no runs left. Get more today, with Team, at this link."
- **D.** "You have no runs left. You get 100 new ones on 1 April."

**4.** A manager at a Team customer asks for a report on the last twelve months. What should come before the report starts? *Choose one.*

- **A.** A question from the model, because the tool's description asks for it
- **B.** No question at all, and the reply shows how many runs are left
- **C.** A page on Stripe, where the manager agrees to the cost
- **D.** A form that states how many runs it takes, with a yes or a no

#### Case 2: Nine branches, one contract

> Tunis Auto Glass sells car windows from nine branches in Tunisia. In Stockroom it is one company, with one plan for all its branches. The head office gives each branch a share of the plan's monthly runs. On any day, it can move runs from one branch to another.
>
> The company pays for a year at a time, by bank transfer. The bank tells Stockroom's server nothing. Zied, Stockroom's bookkeeper, sees the transfers on the bank's website. A pack of 50 extra runs is a smaller purchase, and it is paid by card on Stripe's page.
>
> **Constraints**
>
> 1. All the branches together may never go past the plan's limit, not even by one run.
> 2. Only the owner, Leila Gharbi, may spend the company's money. Branch managers may use every tool that costs nothing extra.
> 3. The contract runs from January to December. It gives the company 14 more days to pay for the next year, with the full service.

**5.** In December, the money for the next year arrives. How should the plan in Stockroom's database get its new end date? *Choose one.*

- **A.** Leila calls a tool in the chat to say that she has paid
- **B.** Zied changes the date in the plan's row, with one short SQL query
- **C.** A webhook brings the news, and the server checks its signature
- **D.** Zied runs a script that checks who he is and records the change

**6.** Where should the server count the runs that the branches use? *Choose one.*

- **A.** In a Durable Object for each user, added up every night
- **B.** In one Durable Object for the company, with nine counts
- **C.** In Workers KV, with one key for each branch and each month
- **D.** In nine Durable Objects, with one for each of the branches

**7.** The manager of the Sfax branch has used all his runs, and the other branches have none to give. He asks Claude to buy the pack of 50. What should the server do? *Choose one.*

- **A.** Open Stripe's page for him, and send the owner a message
- **B.** Show him a form with the price, and buy it after his yes
- **C.** Open Stripe's page for him with a URL-mode request
- **D.** Refuse, and tell him who in the company can buy it

**8.** It is 3 January, and the transfer for the new year has not come. What should the plan check do with the company's calls? *Choose one.*

- **A.** Let them all run, with the same limits as in December
- **B.** Let them all run, with the limits of the Free plan
- **C.** Let the reading tools run, and refuse all the reports
- **D.** Refuse them all, with a link to the page about plans

#### Single questions

**9.** A Stripe webhook says that a checkout has been paid. The server created that checkout for one company, and now it has to give the plan to that same company. How should the webhook handler find the company? *Choose one.*

- **A.** By the company name that the buyer typed in the checkout form
- **B.** By the session ID, which was saved for the company at the start
- **C.** By the email address of the person who paid on Stripe's page
- **D.** By the company in the user's token, as in every tool call

**10.** Stripe sends the same `checkout.session.completed` event twice, a minute apart. The handler checks the signature, and both events are real. The company gets 100 extra runs twice. What should change? *Choose one.*

- **A.** Save each event's ID with the change, and skip an ID that is known
- **B.** Answer the second event with an error, so that Stripe stops sending it
- **C.** Lock the company's row while the handler adds the runs
- **D.** Answer with 200 at once, and let a queue add the runs

**11.** A learner keeps a skill in `~/.claude/skills/` on a Mac. It works in local sessions, but cloud sessions don't find it. The learner wants it in the cloud sessions of every repository, and doesn't want it in any repository. What should the learner do? *Choose one.*

- **A.** Enable the skill for the learner's Claude account
- **B.** Put the skill in a plugin, and enable it in the user settings
- **C.** Paste the skill's steps into the first message of a session
- **D.** Commit the skill to `.claude/skills/` in each repository

**12.** Stockroom has sent its server to Claude's directory. A reviewer wants to try each tool, and the server needs a sign-in. What should Stockroom give the reviewer? *Choose one.*

- **A.** The sign-in of a small customer who has agreed to it
- **B.** A video in which each tool is used and explained
- **C.** A sign-in to a test company with sample orders
- **D.** An address without a sign-in, with the same tools

**13.** To test billing, a developer adds a Stripe MCP server to Claude Code. It needs a key, and only this developer and this project will use it. Which setup fits? *Choose one.*

- **A.** A test-mode key at user scope, with every write set to ask first
- **B.** A live key that can only read, at local scope for this project
- **C.** A test-mode key at project scope, in the shared `.mcp.json`
- **D.** A test-mode key at local scope, with every write set to ask first

**14.** The webhook handler reads the body as JSON, and then checks Stripe's signature. The check fails for every event. The secret is the right one, and the server's clock is correct. What should change? *Choose one.*

- **A.** Let the check accept events that are up to an hour old
- **B.** Check the raw body first, and read it as JSON afterwards
- **C.** Turn the JSON back into text, and check that text
- **D.** Accept events that come from Stripe's own IP addresses

**15.** The server goes live. The Worker creates checkout sessions and reads subscriptions. A separate program reads the payouts each night for the bookkeeper. Which Stripe keys should the two programs use? *Choose one.*

- **A.** One key with the rights that both need, kept as a secret in each
- **B.** One key with all rights, replaced on the first day of each month
- **C.** Two keys, each with only the rights that its own program needs
- **D.** A publishable key for the Worker, and a secret key for the report

### Answers

<details>
<summary>Open the answers only after you have answered all fifteen</summary>

**1. A.** The price service has already been paid for these runs. If they were given back, the company could use more paid runs than its plan allows (constraint 1). (B) is fair, and it is right when a report that fails costs nothing. Here the money is already spent. (C) moves the extra cost into next month, when the company would again get more runs than its plan allows. (D) pays the price service twice for one report, but counts the runs only once. *Domain 5, Model Selection and Optimization (5.3 Cost Diagnosis and Optimization). Read:* [17.9 How do you charge for a connector?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/charging-for-a-connector/)

**2. D.** Queued work always checks the plan again before it goes on. The check passes, because the shop keeps its plan until the end of the month (constraint 3). (A) is right when a cancellation ends the plan at once. This plan is still running. (B) gives the same report today, but it would also give one to a company whose plan has really ended. (C) asks for a yes that nobody needs, since the shop has paid for this month. *Domain 2, Applications and Integration (2.4 Integration Resilience). Read:* [17.9 How do you charge for a connector?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/charging-for-a-connector/)

**3. D.** It says what happened and when the customer can go on. It names no other plan and has no link, as the directory asks. (A) doesn't say why or until when, so the model may try again and again. (B) shows a plan, which a listed plugin may not do. It also doesn't say how to get more runs. (C) is the usual good answer, and it is right for a customer who uses Claude. A listed ChatGPT plugin may not name a plan or lead to a checkout. *Domain 2, Applications and Integration (2.2 Application Boundary and Surface Behavior). Read:* [17.3 What should a tool say when it fails?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/errors-that-say-what-to-do-next/)

**4. B.** The report takes 12 of 2,000 runs. That is far below a tenth, so nobody is asked (constraint 2). (A) asks when no question is needed. It also can't be relied on, because the model may leave it out. (C) is for a payment. The plan has already been paid for, and nothing is bought here. (D) is the right way to ask when one report takes a large share. On the Shop plan, 12 of 100 runs would need it. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [17.9 How do you charge for a connector?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/charging-for-a-connector/)

**5. D.** Only Zied can see this payment, so a person has to report it. A script checks who is asking and leaves a record. (A) takes the customer's word for a payment that only the bank's page can show. (B) changes the right row, but it skips the checks and leaves no record of who did it. (C) is right for a payment through Stripe, such as the pack of runs. No message comes from this bank. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [18.14 How does a company come in, change and leave?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/a-companys-life/)

**6. B.** One object sees every run, one at a time. So it can keep the total exact and move runs between branches in one step (constraint 1). (A) finds out only at night that the company went past its limit during the day. (C) can be out of date for a short time, so two branches could both use the last run. (D) is simpler when every branch has a limit of its own. Here no object would see the total, and moving runs would change two objects. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [17.4 What if a different copy answers the next call?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/stateless-servers/)

**7. D.** The server knows from its records that he is a branch manager, and only the owner may spend money (constraint 2). The answer tells him whom to ask. (A) tells the owner about the purchase, but he could still make it without her yes. (B) asks the wrong person, and a form is not the place for a payment. (C) is the right way to pay from a chat, but only for a person who may spend the company's money. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [18.7 What may each person do?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/permission-per-tool/)

**8. A.** The contract gives the full service until 14 January, so the plan is still active (constraint 3). (B) takes away most of the runs, which the contract still promises. (C) is a mild way to remind a customer, but the contract promises the full service in these days. (D) is the usual answer to a company whose plan has ended. This plan has not ended yet. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [17.9 How do you charge for a connector?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/charging-for-a-connector/)

**9. B.** The server wrote down which company the session is for when it created it, so the answer comes from its own record. (A) is useful on an invoice. As a key it is unsafe: a person typed it, so it can be misspelt, or be the name of another customer. (C) can fit two companies or none, since the payer may use a private address. (D) is right for tool calls. Stripe sends this event, so there is no user and no token. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [18.10 Which company is this request for?, "Where does the company come from?"](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/where-the-tenant-comes-from/#where-does-the-company-come-from)

**10. A.** The second event has the same ID, so the handler sees that the work is done and changes nothing. (B) does the opposite. After an error, Stripe sends the event again. (C) is right when two changes happen at the same moment. Here they come one after the other, and both would still be added. (D) is good when the work is slow, and Stripe advises a quick answer. The queue would add the runs twice too. *Domain 2, Applications and Integration (2.4 Integration Resilience). Read:* [Receive Stripe events in your webhook endpoint, "Handle duplicate events"](https://docs.stripe.com/webhooks#handle-duplicate-events)

**11. A.** A cloud session can't read a folder on the Mac, but it loads the skills that are enabled for the account. (B) is right for sharing several pieces with a team. A plugin that is enabled only in the user settings doesn't load in the cloud either. (C) works for one session. It has to be done again each time, and the copies soon differ. (D) is the usual way when everybody who works on a repository needs the skill. The learner doesn't want it there. *These app details were checked against Anthropic's docs in December 2026, and the app's names may change.* *Domain 3, Claude Code (3.2 Claude Code Customization and Extension). Read:* [Extend Claude with skills, "Use skills in Cowork and cloud sessions"](https://code.claude.com/docs/en/skills#skills-in-cowork-and-cloud-sessions)

**12. C.** The reviewer uses the real sign-in and every tool, and sees nobody's business data. (A) shows real use, but a customer's records and customers would be open to a stranger, and a test could change them. (B) is good on a sales page. The reviewer has to run the tools, not watch them. (D) saves the reviewer a step. It isn't the server that users will get, and it is open to everybody who finds the address. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [Connector pre-submission checklist, "Understand how Anthropic reviews connectors"](https://claude.com/docs/connectors/building/review-criteria#understand-how-anthropic-reviews-connectors)

**13. D.** Local scope keeps the server private to the developer and to this one project, and test mode means that a mistake costs nothing. (A) is right for a server that the developer uses everywhere. Here every other project would get it too. (B) can't change anything, but it lets the agent read the records of real customers. A billing test also has to write. (C) is right for a server that the whole team uses. That file is committed, so a key in it would be shared as well. *Domain 3, Claude Code (3.2 Claude Code Customization and Extension). Read:* [Connect Claude Code to tools via MCP](https://code.claude.com/docs/en/mcp)

**14. B.** Stripe signs the exact bytes that it sends, so the check needs those bytes. (A) helps when the clocks differ or an event comes late. The clock is correct here, and a longer time makes it easier to send an old event again. (C) gives other bytes, for example with other spaces, so the check still fails. (D) can be a second guard. It doesn't show that the content is unchanged. *Domain 7, Security and Safety (7.3 API Key and Credential Handling). Read:* [Receive Stripe events in your webhook endpoint, "Verify events are sent from Stripe"](https://docs.stripe.com/webhooks#verify-events)

**15. C.** If one key leaks, it opens only what that program does, and it can be replaced without stopping the other. (A) is less work, but a leak from the nightly program could then create checkouts too. (B) makes the time after a leak shorter. Until the change, the key can do everything in the account. (D) mixes up two kinds of key. A publishable key is made for pages in a browser, and it can't read subscriptions. *Domain 7, Security and Safety (7.3 API Key and Credential Handling). Read:* [API keys, "Use one secret key per service or use case"](https://docs.stripe.com/keys#use-one-key-per-service)

</details>

## Submission checklist

Submit through your **fork**, following [SUBMITTING.md](../SUBMITTING.md). ⛔ Do not open a pull request to the bootcamp repo.

- [ ] Your fork is synced with the bootcamp repo
- [ ] All code for this step is in `step-20-billing-and-distribution/` and pushed to your fork
- [ ] No secrets are committed (`.dev.vars.example` only, and no Stripe keys)
- [ ] The server is deployed to your own Cloudflare account and the `/mcp` URL works
- [ ] Stripe runs in test mode only, and the webhook verifies signatures
- [ ] Billing tests pass: a non-admin upgrade is refused, a session for one company can't change another's plan, duplicate and out-of-order events are handled, concurrent calls can't pass the limit, and a cancellation stops queued work
- [ ] An upgrade from the chat goes through a URL-mode elicitation to Stripe Checkout (or the link fallback), and a costly action asks for confirmation first
- [ ] DISTRIBUTION.md has the directory checklist and submission materials (you don't have to actually submit)
- [ ] Tenant isolation: plans and usage limits are per company, and one company's usage never counts against another's
- [ ] It works in claude.ai or Claude Desktop
- [ ] It works in ChatGPT (custom MCP server)
- [ ] Screenshots are committed in this step's folder as `claude.png` and `chatgpt.png` (add more files if you need them, and crop out anything private), showing a usage limit being reached and of get_my_plan after a test-mode upgrade in **Claude** and **ChatGPT**
- [ ] NOTES.md starts with this step's live `/mcp` URL
- [ ] **[Reflection](../docs/take-charge-of-your-own-learning.md#after-each-step-reflect):** `NOTES.md` ends with three lines in your own words: what you learned, what was hard and how you got past it, and what you will learn next on your own
- [ ] Tagged `step-20-done` and pushed (in GitHub Desktop: **History**, right-click the commit, **Create Tag…**, then **Push origin**)
- [ ] Submitted once through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6), or your response there updated: fork URL, the last step you completed and its live server URL (see [SUBMITTING.md](../SUBMITTING.md#8-submit-your-work))

## References

- [Stripe documentation](https://docs.stripe.com/)
- [Claude: Connectors Directory submission](https://claude.com/docs/connectors/building/submission)
- [Built-in skill: `build-mcp-app` directory checklist (see `.claude/skills/`)](../.claude/skills/build-mcp-app/references/directory-checklist.md)

---

← [Step 19: Generative UI: An Intent-Driven Sales Dashboard](../step-19-generative-ui-dashboard/) · [Roadmap](../README.md#roadmap) · [Step 21: Capstone: A Complete MCP App for a Real Client](../step-21-capstone-mcp-app/) →
