# Step 19: Generative UI: An Intent-Driven Sales Dashboard

> 🧑‍🏫 **Don't read this page like a book.** Open the bootcamp's folder in Claude Code or OpenCode and say `hi`. Your agent starts your next unfinished step by itself (or type `Teach me step 19` for this one) and takes you through it, one piece at a time ([how it works](../README.md#how-to-use-this-bootcamp-the-ai-teaches-you)).

Put the bootcamp's north star to work on the sales server. A user asks in plain language, for example "show me last quarter's sales forecast", and the model chooses and fills the right widget with live Neon data, in both Claude and ChatGPT.

> 🏬 **Stockroom's ask:** Stockroom's customers' managers don't want to learn a dashboard. They want to ask "how did we do last quarter?" and get the right screen. This is the feature Stockroom will sell on.

> 🎓 **In a class?** This step is part of **class 13 of 15**, with step 20. Open the [class 13 workspace](../docs/classes/class-13.md) for the day's plan and prompts. In class: instructions 1 to 4. At home: instructions 5 and 6. Studying on your own, or in the hackathon? Follow the step as written and submit once at the end ([semester edition](../docs/semester-edition.md)).

## Learn first

This bootcamp is the hands-on companion to [The AI Agent Factory](https://agentfactory.panaversity.org/). Study these lessons from the book **before** you start building this step:

- [20.10 Should the AI design the screen?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/screens-the-ai-designs/). Fixed, approved-parts and open screens. This is the core of generative UI.
- [20.15 How do the pieces fit together?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/how-the-pieces-fit/). Core MCP plus extensions as one connector, and common mistakes.
- [20.4 Who does a click act as?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/who-a-click-acts-as/). Who a widget action runs as.
- [20.7 What if the data holds page code?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/untrusted-text-on-the-screen/). Handling text you didn't write safely in a widget.
- [Lab 20b, a full interactive app](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/lab-review-workspace/). A worked example the size of this step.

**Official docs.** Keep these open while you build:

- [MCP Apps overview](https://modelcontextprotocol.io/extensions/apps/overview). The standard behind every widget.
- [MCP Apps: build an app](https://modelcontextprotocol.io/extensions/apps/build). Tool-to-UI linking and widget messaging.
- [Extensions client support matrix](https://modelcontextprotocol.io/extensions/client-matrix). What renders where.

**Optional viewing.** Not required, and it adds nothing to the submission checklist:

- [Generative UI for any agent, anywhere: A2UI, AG-UI, MCP Apps, and more](https://www.youtube.com/watch?v=UsMDkEsR-ok) (Google Cloud Tech, a Google Cloud Next 2026 session; the speakers include Ido Salomon, a co-creator of MCP Apps). Watch it as background on generative UI beyond this bootcamp, especially the MCP Apps part and the comparison of approaches. The talk also covers A2UI and AG-UI, which need a chat front end you host yourself, so this bootcamp leaves them out on purpose and your dashboard stays an MCP App that works in Claude and ChatGPT. See the note in [step 9](../step-09-generative-ui-mcp-apps/README.md#learn-first).

## Why this step matters

This is the bootcamp's north star, Generative UI + MCP: an app built around intent instead of navigation. The interface comes out of the user's request, and MCP supplies the tools, data, skills and governance behind it. It is also the last feature the sales server gets: step 20 puts a price on it, and in the step 21 capstone you build a new product from the same parts.

## Why this technology in an MCP server: Generative UI

- **What it is.** Generative UI means the model chooses which screen to show, and fills it, from what the user asks, instead of the user navigating menus. Your server supplies a library of well-described widgets and the data behind them.
- **Why an MCP server uses it.** MCP is how the model reaches your tools, data and widgets, and MCP Apps is how the chosen screen reaches the chat. The server's job is to make the right screen easy to choose and safe to show.
- **What it solves.** Fixed dashboards that never quite match the question, and one-widget-per-tool designs that can't combine views.
- **Alternatives.** A fixed dashboard app, one fixed widget per tool (step 9), or letting the model generate its own HTML ("open screens" in book lesson 20.10), which is harder to keep safe.

**In the Agent Factory Stack.** The dashboard is the connector-native idea in full: the model chooses the screen, and your server supplies the capabilities and data. See [From a traditional app to a connector-native app](../docs/agent-factory-stack.md#from-a-traditional-app-to-a-connector-native-app) in the stack guide.

## What you will learn

- Design a widget library that the model can compose from
- Map user intents to tools, skills and widgets
- Feed widgets from everything the server already has: Neon data, the draft order in each user's Durable Object, import status from the queue, and report runs from the Workflow
- Evaluate the result with real prompts in Claude and ChatGPT
- Reflect on where generative UI helps, and where a fixed UI is better

## What you will build

A complete, deployed sales-insights server where the dashboard is generated from the user's intent.

## Key concepts

- **Intent over navigation**: No menus. The request drives the interface.
- **Composable widgets**: Small, well-described components the model can choose from.
- **Governance**: Auth, annotations and confirmations keep generative UI safe.

## Outline

1. The dashboard brief and architecture
2. Building the widget library
3. Intent-to-UI mapping with tools and skills
4. Putting it together
5. Evaluation in Claude and ChatGPT
6. Retrospective: where generative UI helps, and where a fixed UI is better

## Prerequisites

- [Step 18](../step-18-deploy-and-test/)
- The tools and accounts listed in the [main README](../README.md#prerequisites)

## Build it with Claude Code

> 🧭 **Work with the [Panaversity AI Method](../docs/panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../docs/panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

Every step is built with **Claude in a thread of your bootcamp's Claude project**, working on your local clone (see [How we work](../README.md#how-we-work-local-first-human-in-the-loop)). Follow the instructions in order and paste each prompt into the thread. Read what Claude proposes before you approve it, because understanding the code is the point. Claude never commits or pushes: you review the changes, then commit and push them in GitHub Desktop. The prompts use Anthropic's `build-mcp-server` and `build-mcp-app` skills (see [Built-in skills](../README.md#built-in-skills)).

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 18 code into `step-19-generative-ui-dashboard/`.**

```text
Copy my step-18 code into step-19-generative-ui-dashboard/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-19 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Switch to plan mode and design the dashboard.**

```text
Design the dashboard: an intent-driven sales dashboard where the user asks in plain language and the model chooses and fills the right widgets with live Neon data. Map ten example intents to the tools, skills and widgets each one needs.
```

**3. Build the widget library.**

```text
Refactor the widgets into a small composable library (KPI card, table, chart, form, report) with consistent props and theming, and descriptions that help the model pick between them.
```

**4. Wire intents to the UI.**

```text
Update the tools and the monthly-sales-review skill so each example intent produces the right combination of widgets. Add any missing tools.
```

**5. Evaluate.**

```text
Write an evaluation script of 20 realistic prompts with the expected tool and widget for each. Help me run them in Claude and ChatGPT and record the results.
```

**6. Reflect and polish.**

```text
Summarize where generative UI worked well and where a fixed UI would have been better, then write it up in step-19-generative-ui-dashboard/NOTES.md (leave the bootcamp's README.md unchanged).
```

## Testing targets

- claude.ai and Claude Desktop (primary)
- ChatGPT (custom MCP server)

## Talk it through with your teacher

Do this when the work is done, before you commit. Your agent is your teacher here: it asks, and you answer in your own words. If it doesn't start by itself, paste this:

```text
Be my teacher for this step. Give me three requests from a sales manager, one at a time, and ask me which widget the model should choose and what it should do when none fits. Then ask me what the model is never allowed to decide on this dashboard. Ask one question at a time and wait for my answer. When I'm wrong, say so plainly and give me a hint, not the answer. At the end, tell me what I understand well and one thing to go back to. Don't change any files.
```

## Practice questions

> 🖥️ **[Answer these questions on their own page](https://panaversity.github.io/learn-mcp/practice/step-19.html)**: a case stays on the screen beside its questions, and you see the answer and the reasons after each one.

> 📝 **Practice in the CCDV-F 1.1 style.** Fifteen questions, written like the exam's: each has four options and one right answer. The first eight are on two cases about Stockroom's customers, four on each: read the case, and look for the fact or the constraint that decides each question. The other seven stand alone. Answer them on your own, without AI and without your code open, in about two minutes each. Write your answers on one line in this step's `NOTES.md` (for example `Practice: 1 B, 2 D, 3 A, …`) before you open the answers, then mark them. They were written for this bootcamp, so they are not the exam's own questions, and they aren't graded: they add nothing to this step's submission checklist. These questions were renewed on 27 December 2026, so if you answered them before that day, answer them again before you run step 22's scorer. If you miss one, read the book section its answer names. [Step 22](../step-22-know-the-exam/) brings your scores together by exam domain. Once you have answered on your own, you can also practise with the [practice-questions skill](../docs/practice-questions.md): ask it for `practice questions for step 19` and it asks one question at a time, marks your answer from the key and explains it, offers this step's book quiz questions, and can write new questions on the step's topics. In a class, practice questions are home work.

#### Case 1: Sweaters from the mountains

> Cusco Alpaca Goods, in Peru, sells alpaca sweaters to 200 shops abroad. Rosa, the owner, asks Claude about sales. Invoices are in euros, yen or dollars. Each invoice also holds the exchange rate to Peruvian soles on the day it was made.
>
> Two sales agents, in Berlin and Osaka, work in a chat app that shows text and no widgets. They plan their visits month by month, from the sales of each month.
>
> In the evening, Rosa picks some countries on the sales screen. The next morning her son Mateo opens the screen in a chat of his own and goes on with the same countries.
>
> **Constraints**
>
> 1. Every Monday, Rosa sends her bank a picture of the week's sales screen. The bank lays it beside last week's picture and compares each place on it.
> 2. In Cusco's books, a sale keeps the value in soles that it had on the day of its invoice.

**1.** What should the server offer for Rosa's Monday question about the week's sales? *Choose one.*

- **A.** One screen with a fixed layout, filled with new figures
- **B.** A short text answer with the week's most important figures
- **C.** A set of approved parts that the model puts together
- **D.** A page that the model writes, guided by last week's page

**2.** `get_sales_trend` shows a line chart of the last twelve months. What should its text answer hold? *Choose one.*

- **A.** The year's total and the month that changed most
- **B.** The twelve monthly totals that the chart shows
- **C.** The year's orders, one line each, with date and amount
- **D.** A sentence saying that the chart is now on the screen

**3.** Rosa wants one bar for each month of the past year, all in soles. Where should the amounts be turned into soles? *Choose one.*

- **A.** In the tool, with today's rate for each currency
- **B.** In the widget, with the rates that the tool sends
- **C.** In the tool, with the rate stored on each invoice
- **D.** In the model, from the totals in each currency

**4.** What should the sales widget do when Rosa picks countries? *Choose one.*

- **A.** Save the choice on the server, through a tool
- **B.** Hold the choice in the page while the chat is open
- **C.** Write the choice into the chat as Rosa's message
- **D.** Send the choice to the model as a context update

#### Case 2: Plants before noon

> Rotterdam Plants, in the Netherlands, sells plants to garden shops. Every morning at five, Stockroom's server makes the day's list of about 120 plants, with the price before any discount. It stays the same until evening. Clerks read it in Claude while they walk through the greenhouses. The connection there is weak: a call takes eight seconds, or fails.
>
> Each plant has a photo from its grower. The 90 growers keep the photos on their own websites, and new photos come every week.
>
> Three screens in the loading hall show where the trucks are, ten hours a day. Nobody types there.
>
> **Constraints**
>
> 1. Any clerk may give a discount of up to 30 percent. It can be taken back until noon, when the prices go out. Clerks give about 200 discounts each morning.
> 2. The company's plan allows 2,000 tool calls a day. The clerks need about 1,300 of them.
> 3. What a truck screen shows may be five minutes old, but no older.

**5.** A clerk looks at the day's list and wants only plants with a list price under 10 euros. What should the widget do? *Choose one.*

- **A.** Ask the model for a new list, through a chat message
- **B.** Call the tool again, with the highest price as an input
- **C.** Filter the full list, which it got with the first call
- **D.** Get the plants ten at a time, and filter each page

**6.** At ten in the morning, a clerk presses "20 percent off" beside a plant. What should the server do with this call? *Choose one.*

- **A.** Hold the discount until a manager has approved it
- **B.** Ask the clerk to confirm in a form, then give it
- **C.** Give the discount, since the page made the call
- **D.** Check the clerk's rights, and give the discount

**7.** The truck widget calls a tool to get new positions. How often should it do this? *Choose one.*

- **A.** Every single minute
- **B.** Every ten minutes
- **C.** Every four minutes
- **D.** At a press of a button

**8.** The list should show a photo beside each plant. How should the photos reach the widget? *Choose one.*

- **A.** From inside the widget's file, bundled with its code
- **B.** From the growers' own addresses, each one declared
- **C.** From one address of Stockroom's, which keeps copies
- **D.** From the tool's result, where each row holds its image

#### Single questions

**9.** A product name like `<script>…</script>` appears in a dashboard KPI card and runs. What is the right fix in the widget? *Choose one.*

- **A.** Show names as plain text through React, not as HTML
- **B.** Escape the angle brackets when a name is saved
- **C.** Refuse a name longer than 40 characters on import
- **D.** Remove script tags from each name with a pattern

**10.** The dashboard works well in Claude. In ChatGPT, the model uses one widget for every question. What should the team do first? *Choose one.*

- **A.** Name ChatGPT's widgets in the description of every tool
- **B.** Use ChatGPT's own widget calls when that app connects
- **C.** Add the name of the best widget to each tool's result
- **D.** Run the eval prompts there, and repair what they show

**11.** A team keeps its rules in `AGENTS.md`, for Codex and Claude Code. Yesterday someone added a `CLAUDE.md` with two rules that only Claude Code needs. Since then, Claude Code no longer follows the other rules. What should the team do? *Choose one.*

- **A.** Copy the rules from `AGENTS.md` into `CLAUDE.md`
- **B.** Put the line `@AGENTS.md` at the top of `CLAUDE.md`
- **C.** Write "See also `AGENTS.md`" at the top of `CLAUDE.md`
- **D.** Delete `CLAUDE.md`, and move its two rules to `AGENTS.md`

**12.** A designer sends a picture of the new dashboard. The widget library already has twelve components. Last time, Claude Code built five new ones that did the same work as old ones. How should the developer start? *Choose one.*

- **A.** Attach the picture, and ask first for a plan that names a component for each part
- **B.** Attach the picture, ask for the code, and compare the finished screen with it
- **C.** Describe each part of the picture in words, and list the twelve components
- **D.** Ask for a first version from the brief, and attach the picture for the corrections

**13.** Users ask "How did we do last quarter?" in many different words, and each should get the same kind of screen. Other questions should stay open to new screens. How should the team connect this one intent to its widgets? *Choose one.*

- **A.** With a skill that names the tools and the widgets for it
- **B.** With the question as an example in each widget's description
- **C.** With a saved dashboard that the server returns for that sentence
- **D.** With no fixed link, so that the model picks the parts each time

**14.** The model composes a dashboard: it sends a layout of widgets with their data. The library has nine approved widgets. Now and then the model sends a widget name that doesn't exist, or a chart without numbers. What should the server accept? *Choose one.*

- **A.** Any layout, because the page runs in the app's sandbox
- **B.** Any layout in which each widget's name starts with `ui://`
- **C.** HTML for the missing widgets, after a filter has cleaned it
- **D.** Only the nine widgets with valid data, and text for the rest

**15.** Only admins may see the margin of a product. The sales dashboard shows it to everybody. Where should the repair go? *Choose one.*

- **A.** In the widget, which hides the column from other roles
- **B.** In the tool, which leaves the margin out for other roles
- **C.** In the skill, which tells the model who may see margins
- **D.** In a second tool, which is hidden from the model's list

### Answers

<details>
<summary>Open the answers only after you have answered all fifteen</summary>

**1. A.** The bank compares two pictures place by place (constraint 1), so every figure must stand in the same place each week. (B) is right for one number or fact. The bank needs a screen that it can compare. (C) is usually the best choice when questions differ. The model may then choose other parts, or another order, from week to week. (D) can change its look each time, even with an example to follow. *Domain 8, Tools and MCP (8.3 Capability Mechanism Selection). Read:* [20.10 Should the AI design the screen?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/screens-the-ai-designs/)

**2. B.** The two agents see only the text, and they need each month's figure for their plans. (A) is a good short text when people also see the chart. The agents would miss the figures for most of the months. (C) fills the model's context with orders, and the model would have to add them up without a mistake. (D) tells the agents about a chart that their app doesn't show. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [20.9 What if the AI app shows no screens?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/a-text-answer-behind-every-screen/)

**3. C.** The books keep the value of the invoice's own day (constraint 2), and the server can total it exactly before it sends twelve numbers. (A) shows what the amounts are worth now. Past months would change each day and no longer match the books. (B) needs every invoice with its own rate, so the page gets all the rows instead of twelve totals. (D) asks the model to do sums, and a total for a currency no longer shows each invoice's rate. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [20.15 How do the pieces fit together?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/how-the-pieces-fit/)

**4. A.** Mateo opens the screen in another chat, so the choice must be stored where the server can find it again. (B) keeps the choice only as long as the page. The page is drawn again when it is opened. (C) stays in Rosa's chat too, and it puts words in her mouth. (D) is right for telling the model what the screen shows now. It reaches only Rosa's chat. *Domain 2, Applications and Integration (2.2 Application Boundary and Surface Behavior). Read:* [20.8 What does the model know about the screen?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/what-the-model-knows-about-the-screen/)

**5. C.** The list is short and doesn't change during the day. With all of it in the page, a filter needs no connection. (A) needs the connection too, and the model's time as well. (B) is right for a long list or one that changes often. Here each filter takes eight seconds, or fails. (D) needs up to twelve calls on a weak connection before the clerk has seen everything. *Domain 2, Applications and Integration (2.2 Application Boundary and Surface Behavior). Read:* [20.2 When does a screen beat text?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/when-a-screen-beats-text/)

**6. D.** The clerk may do this, and it can still be taken back (constraint 1). The server checks the role and the limit, as for any call. (A) fits a discount that is above the clerk's limit. (B) is right for a step that can't be undone. Here it would add 200 forms to every morning. (C) trusts the page. Anybody with a token can send the same call, so the server must check it. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [20.4 Who does a click act as?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/who-a-click-acts-as/)

**7. C.** Three screens make 450 calls in ten hours. That fits in the 700 that are left (constraint 2), and no position gets older than five minutes (constraint 3). (A) keeps the screens freshest. It makes 1,800 calls a day, and the clerks would run out of calls. (B) saves calls, but a position can then be ten minutes old. (D) is good for a screen that a person uses. Nobody works at these screens, so they would stay old. *Domain 5, Model Selection and Optimization (5.3 Cost Diagnosis and Optimization). Read:* [20.2 When does a screen beat text?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/when-a-screen-beats-text/)

**8. C.** The page may load only from addresses it declares. One address is enough when Stockroom copies each new photo there. (A) needs no address at all, and it is right for a few pictures that stay the same. These change every week, so the widget would need a release each time. (B) puts 90 outside addresses on the page's list. Each one is a place to which the page can send what it shows. (D) puts 120 images into one answer. On a weak connection, the whole list would then wait for its photos, or fail. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [20.6 What can the page reach?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/the-sandbox/)

**9. A.** React shows the characters as they are, so no name can run as code, whatever it holds. (B) changes the stored name, so every other place that shows it gets strange signs. A new way into the database could also forget it. (C) is a sensible limit for a layout, but a short name can hold a script too. (D) misses other ways to run code, such as an image tag with an event on it. *Domain 7, Security and Safety (7.1 Prompt Injection and Jailbreak Defense). Read:* [20.7 What if the data holds page code?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/untrusted-text-on-the-screen/)

**10. D.** The prompts show which questions go to the wrong widget, and then a few descriptions can be repaired and tested in both apps. (A) changes every tool before anybody knows which ones fail. It could also make Claude choose worse. (B) is right only for something that the standard can't do. A second way to show widgets must be built and tested apart. (C) comes too late, because the model has already chosen the tool and its widget. *Domain 4, Eval, Testing, and Debugging (4.1 Evaluation Design). Read:* [20.15 How do the pieces fit together?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/how-the-pieces-fit/)

**11. B.** With a `CLAUDE.md` in the folder, Claude Code reads that file instead of `AGENTS.md`. The `@` line brings the whole of `AGENTS.md` in at the start of each session. (A) works today, but then two copies have to be changed each time, and soon they differ. (C) only tells Claude that the file exists. It may open the file, or not. (D) is right when every rule is for both tools. Here Codex would get two rules that aren't meant for it. *Domain 3, Claude Code (3.2 Claude Code Customization and Extension). Read:* [12.4 Rules the agent reads, "What if the project also has a CLAUDE.md?"](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/rules-the-agent-reads/#what-if-the-project-also-has-a-claudemd)

**12. A.** The plan shows which old component each part will use, and the developer can correct it before any code exists. (B) is quick, and right for a page with no library to fit into. Here the extra components would be found only after they are built. (C) names the components, but words lose the distances and sizes that the picture shows. (D) is right when the design isn't ready yet. Here Claude would build a guess first, and then build it again. *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [12.3 Permissions, and plan before you act](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/permissions-and-plan/)

**13. A.** The model finds the skill by its meaning, whatever the words are, and the steps lead to the same tools and widgets. An eval with several wordings can prove it. (B) helps the model to find one widget. With the same example in all of them, it can't tell them apart. (C) is safe for one exact sentence, but users ask in many ways. (D) is right for the open questions. For this one, the screen would change from day to day. *Domain 8, Tools and MCP (8.3 Capability Mechanism Selection). Read:* [20.15 How do the pieces fit together?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/how-the-pieces-fit/)

**14. D.** A schema checks each part, so a wrong one becomes a short text and the rest of the screen still works. (A) counts on the sandbox, which limits what a page can reach. It doesn't repair a widget that is missing or empty. (B) checks how a name is written, and a wrong name can be written like that too. (C) gives the model more freedom, and it suits a tool for free drawings. A filter can miss something, and the screen no longer comes from approved parts. *Domain 6, Prompt and Context Engineering (6.3 Structured Output and Defensive Parsing). Read:* [20.10 Should the AI design the screen?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/screens-the-ai-designs/)

**15. B.** The server reads the role from its own records, and what it never sends can't be seen. (A) gives a clean screen, but the page still receives the margin, and so does the model. (C) can explain the rule to the model. It doesn't enforce it, and the data has already been sent. (D) keeps the list short, but hiding a tool doesn't protect it. Anybody with a token can still call it by its name. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [20.5 Does hiding a tool protect it?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/hidden-is-not-protected/)

</details>

## Submission checklist

Submit through your **fork**, following [SUBMITTING.md](../SUBMITTING.md). ⛔ Do not open a pull request to the bootcamp repo.

- [ ] Your fork is synced with the bootcamp repo
- [ ] All code for this step is in `step-19-generative-ui-dashboard/` and pushed to your fork
- [ ] No secrets are committed (`.dev.vars.example` only)
- [ ] The server is deployed to your own Cloudflare account and the `/mcp` URL works
- [ ] Tenant isolation: every dashboard intent and widget is scoped to the caller's company
- [ ] It works in claude.ai or Claude Desktop
- [ ] It works in ChatGPT (custom MCP server)
- [ ] Screenshots are committed in this step's folder as `claude.png` and `chatgpt.png` (add more files if you need them, and crop out anything private), showing two different intents producing two different dashboard widgets in **Claude** and **ChatGPT**
- [ ] NOTES.md starts with this step's live `/mcp` URL
- [ ] **[Reflection](../docs/take-charge-of-your-own-learning.md#after-each-step-reflect):** `NOTES.md` ends with three lines in your own words: what you learned, what was hard and how you got past it, and what you will learn next on your own
- [ ] Tagged `step-19-done` and pushed (in GitHub Desktop: **History**, right-click the commit, **Create Tag…**, then **Push origin**)
- [ ] Submitted once through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6), or your response there updated: fork URL, the last step you completed and its live server URL (see [SUBMITTING.md](../SUBMITTING.md#8-submit-your-work))

## References

- [Generative UI + MCP: The New Stack for AI-Native Applications (ODSC)](https://odsc.medium.com/generative-ui-mcp-the-new-stack-for-ai-native-applications-b62af183f2aa)
- [MCP Apps overview](https://modelcontextprotocol.io/extensions/apps/overview)

---

← [Step 18: Deploying and Testing on claude.ai, Claude Desktop and ChatGPT](../step-18-deploy-and-test/) · [Roadmap](../README.md#roadmap) · [Step 20: Billing and Distribution: Charging for Your Server and Listing It](../step-20-billing-and-distribution/) →
