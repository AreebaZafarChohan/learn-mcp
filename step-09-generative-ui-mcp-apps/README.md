# Step 09: Generative UI with MCP Apps

Give the server a face. Tools return interactive React widgets (tables, charts, forms) that render inside the chat in Claude and ChatGPT, and the model picks which widget to show based on what the user asked.

> 🏬 **Stockroom's ask:** Customers' staff find long text tables hard to read in a chat. Stockroom wants real screens (an orders table, a sales chart, an order form) that appear in Claude and ChatGPT when someone asks.

## Learn first

This bootcamp is the hands-on companion to [The AI Agent Factory](https://agentfactory.panaversity.org/). Study these lessons from the book **before** you start building this step:

- [20.1 What is an MCP extension?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/what-an-mcp-extension-is/). Extensions, their stages and fallbacks.
- [20.2 When does a screen beat text?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/when-a-screen-beats-text/). When a widget is worth it.
- [20.3 How does a tool get a screen?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/how-an-mcp-app-works/). The `ui://` resource, the tool pointer, the sandbox and messaging.
- [20.6 What can the page reach?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/the-sandbox/). What the iframe can and cannot do.
- [20.9 What if the AI app shows no screens?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/a-text-answer-behind-every-screen/). Making the same widget work in Claude and ChatGPT.

**Official docs.** Keep these open while you build:

- [MCP Apps overview](https://modelcontextprotocol.io/extensions/apps/overview). The standard for interactive UI in MCP.
- [MCP Apps: build an app](https://modelcontextprotocol.io/extensions/apps/build). Registering `ui://` resources and linking them to tools.
- [Extensions client support matrix](https://modelcontextprotocol.io/extensions/client-matrix). Which clients render MCP Apps today.

## Why this step matters

Text is a poor interface for data. MCP Apps is the open standard for interactive UI in MCP: the server ships an HTML/JS app as a `ui://` resource, and the host renders it in a sandboxed frame. Building with the standard `@modelcontextprotocol/ext-apps` APIs, and nothing client-specific, lets one server work in both Claude and ChatGPT.

## Why this technology in an MCP server: MCP Apps (interactive UI in the chat)

- **What it is.** MCP Apps is the MCP extension for interactive UI. The server registers an HTML/JS app as a `ui://` resource, a tool points to it, and the host renders it in a sandboxed frame inside the chat. It grew out of the community's MCP-UI project and OpenAI's Apps SDK, and it was MCP's first official extension, so the same app works in ChatGPT, Claude, Goose and Visual Studio Code. Real products already ship this way: AllTrails, for example, shows hikes on a map right in the chat ([MCP blog](https://blog.modelcontextprotocol.io/posts/mcp-turns-two/)). We build the apps with React.
- **Why an MCP server uses it.** Text is a poor way to show a table of orders, a chart or a form. MCP Apps lets a tool return a real interface in Claude and ChatGPT, built once with the standard APIs, and lets the widget call tools back through the host.
- **What it solves.** Users get screens they can read and act on without leaving the chat, and you ship one UI that works in both major clients instead of building a separate web app.
- **Alternatives.** Client-specific APIs such as ChatGPT-only `window.openai` calls (we avoid them to stay portable), markdown tables or images in text replies, or a separate web app that users have to switch to.

**In the Agent Factory Stack.** MCP Apps widgets are how a connector-native app shows screens without building a website. See [From a traditional app to a connector-native app](../docs/agent-factory-stack.md#from-a-traditional-app-to-a-connector-native-app) in the stack guide.

## What you will learn

- Explain the MCP Apps model: UI resources, linking a tool to its UI, and the sandboxed iframe
- Build React widgets and bundle them as `ui://` resources
- Pass tool results into a widget, and let the widget call tools back
- Place this step among the three ways to make a screen in book lesson 20.10 (fixed, from approved parts, open): here the model picks one fixed screen per request and fills it with data; step 19 lets it compose from approved parts
- Keep widgets portable across Claude and ChatGPT
- Respect payload size, theming and accessibility inside the chat

## What you will build

Sales widgets for the step 8 server, each showing only the signed-in company's data: an orders table, a sales chart and an order-entry form. The model picks whichever fits the request.

## Key concepts

- **UI resources (`ui://`)**: HTML/JS bundles that the server registers and the host renders.
- **Tool to UI linkage**: How a tool tells the host which UI to show with its result.
- **Widget to host messaging**: Widgets can call tools and send messages back through the host.
- **Fixed, approved-parts and open screens (book lesson 20.10)**: This step builds fixed screens that the model selects. Composing a screen from approved parts comes in step 19. Open screens, where the model writes its own HTML, are out of scope because they are hard to keep safe.

## Outline

1. How MCP Apps works
2. Setting up React and a bundler for widgets
3. Registering a UI resource
4. Linking tools to widgets
5. Two-way communication between widget and server
6. Letting the model choose the widget
7. Portability checklist for Claude and ChatGPT
8. Testing in both clients

## Prerequisites

- [Step 8](../step-08-semantic-search-pgvector/)
- The tools and accounts listed in the [main README](../README.md#prerequisites)

## Build it with Claude Code

> 🧭 **Work with the [Panaversity AI Method](../docs/panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, paste the prompts below as your brief, then improve, check and commit with the [end-of-step prompt](../docs/panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

Every step is built with **Claude in a thread of your bootcamp's Claude project**, working on your local clone (see [How we work](../README.md#how-we-work-local-first-human-in-the-loop)). Follow the instructions in order and paste each prompt into the thread. Read what Claude proposes before you approve it, because understanding the code is the point. Claude never commits or pushes: you review the changes, then commit and push them in GitHub Desktop. The prompts use Anthropic's `build-mcp-server` and `build-mcp-app` skills (see [Built-in skills](../README.md#built-in-skills)).

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 8 code into `step-09-generative-ui-mcp-apps/`.**

```text
Copy my step-08 code into step-09-generative-ui-mcp-apps/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-09 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Switch to plan mode and plan the widgets.**

```text
Use the build-mcp-app skill. Plan how to add MCP Apps widgets to this server using React and the standard @modelcontextprotocol/ext-apps APIs only, with nothing Claude-specific or ChatGPT-specific, so it works in both. Propose the build setup for bundling widgets.
```

**3. Set up the widget build.**

```text
Set up a React widget build that outputs self-contained bundles the server can serve as ui:// resources. Add a script that builds the widgets before deploying.
```

**4. Build the first widget.**

```text
Build an OrdersTable widget and link it to list_orders, so the table renders in the chat with the tool's result. Follow the skill's guidance on payload size and theming.
```

**5. Add more widgets.**

```text
Add a SalesChart widget for get_sales_summary and an OrderForm widget that calls create_order from inside the widget. Show how the widget calls the tool back through the host.
```

**6. Let the model choose.**

```text
Improve the tool and widget descriptions so the model picks the table, chart or form based on what the user asks. Give me prompts that should each produce a different widget.
```

**7. Test portability.**

```text
Deploy, then give me a test checklist for Claude (web and Desktop) and ChatGPT covering rendering, theming, tool callbacks and error states. Note anything that behaves differently between clients.
```

## Testing targets

- claude.ai and Claude Desktop (primary)
- ChatGPT (custom MCP server)

## Practice questions

> 📝 **Practice in the CCDV-F 1.1 style.** Ten scenario questions, written like the exam's: each has four options and one right answer. Answer them on your own, without AI and without your code open, in about two minutes each. Write your answers on one line in this step's `NOTES.md` (for example `Practice: 1 B, 2 D, 3 A, …`) before you open the answers, then mark them. They were written for this bootcamp, so they are not the exam's own questions, and they aren't graded: they add nothing to this step's submission checklist. If you miss one, read the book section its answer names. [Step 22](../step-22-know-the-exam/) brings your scores together by exam domain.

**1.** A `show_orders` tool is meant to display an orders table widget. In Claude, the tool returns data, but no widget appears. The `ui://orders-table` resource exists. What is the most likely missing piece? *Choose one.*

- **A.** The tool's metadata doesn't name the `ui://` resource, so the host has no screen to show
- **B.** The widget is written in React, and hosts only render widgets written in plain HTML and JavaScript
- **C.** The tool is marked read-only, and hosts only show widgets for the tools that change data
- **D.** The server didn't send a list-changed notification after the widget had first been rendered

**2.** A widget fetches `https://api.example.com/rates` directly from inside the chat, and the request is blocked. The developer asks why. What is the best explanation? *Choose one.*

- **A.** The widget must use the server's OAuth token to call outside APIs, and it doesn't have one yet
- **B.** Widgets run in a sandboxed frame that may reach only the domains its resource declares
- **C.** Hosts block all network traffic from widgets, so a widget can never show live data at all
- **D.** The request needs to go through the model, which then pastes the response into the widget

**3.** An orders widget works in Claude. In a client that doesn't render MCP Apps, users get an empty reply. What should the tool return so both clients work? *Choose one.*

- **A.** A link to a separate web page that shows the same table, in place of any text content
- **B.** Nothing extra: clients without MCP Apps support aren't in scope for an MCP app
- **C.** A short text summary and structured data in the tool result, with the widget as an extra
- **D.** An error telling the user to switch to an AI app that supports MCP Apps widgets

**4.** A team wants a CI job where Claude Code fixes lint errors in the widgets and the pipeline reads what it changed. Nobody watches the job. How should they run Claude Code? *Choose one.*

- **A.** Headless with `-p` and plain text output, which the pipeline searches with grep
- **B.** Headless with all permission checks turned off, so the job never stops for a prompt
- **C.** Headless with `-p` and JSON output, allowing the same tools a developer uses
- **D.** Headless with `-p`, a JSON output format and only the tools the job needs allowed

**5.** A sales chart widget receives 50,000 data points in its tool result, and the chat becomes slow. What is the best change? *Choose one.*

- **A.** Return totals by week, and let the widget ask for the detail when it is needed
- **B.** Compress the 50,000 points into a base64 string, so the result takes fewer characters
- **C.** Send the points one at a time in separate tool calls, so each result stays very small
- **D.** Keep all points and raise the client's timeout, so the widget has time to finish drawing

**6.** A team builds three fixed widgets and lets the model pick one per request. A designer wants the model to write fresh HTML for every answer instead. Why does the bootcamp keep fixed screens here? *Choose one.*

- **A.** Model-written HTML can't use React, and the bootcamp requires React for every widget
- **B.** Screens the model writes freely are hard to keep safe, so it picks from fixed ones
- **C.** Hosts refuse any HTML that wasn't present when the server was first registered with the client
- **D.** Fixed widgets are faster to render, and speed is the only reason to choose between the options

**7.** A customer's name contains `<img src=x onerror=alert(1)>`. The orders widget shows it with `innerHTML`, and the script runs. What should the widget do? *Choose one.*

- **A.** Strip the word `onerror` from names on the server, and keep using `innerHTML` in the widget
- **B.** Show only names that pass a list of allowed characters, and hide customers whose names fail it
- **C.** Ask the model to clean each name before the widget receives the result of the tool call
- **D.** Render untrusted text as text, for example with React's normal rendering, never as HTML

**8.** A learner starts a thread for step 9 in a folder on their laptop, then closes the lid and goes to class. What happens to that thread? *Choose one.*

- **A.** It moves itself to the cloud and finishes the widget work there in the meantime
- **B.** It keeps running, because a project runs all its threads on Anthropic's servers
- **C.** It pauses while the computer sleeps, and carries on once the laptop is awake
- **D.** It is deleted, together with the project's memory, and must be started again

**9.** A user asks "show me last month's orders", and the model calls the sales chart tool instead of the orders table tool. Both widgets render correctly when called directly. Which fix is most direct? *Choose one.*

- **A.** Merge the two tools into one that returns both widgets, so the right one is always on screen
- **B.** Rewrite each tool's description to say which question it answers and which screen it shows
- **C.** Remove the chart tool until the model learns to pick the table for questions about orders
- **D.** Ask users to name the widget in their message, such as "use the orders table widget"

**10.** A team asks how to test a widget before trying it in Claude and ChatGPT. Which approach fits the book's advice? *Choose one.*

- **A.** Read the bundled JavaScript and check that each React component has its own unique name
- **B.** Deploy straight to production and ask a colleague to try every button in the real chat
- **C.** Test the page in a test host with sample results, and check each of its states
- **D.** Take a screenshot of the widget in one client and compare it with the designer's mock-up

### Answers

<details>
<summary>Open the answers only after you have answered all ten</summary>

**1. A.** A tool links to its screen through its metadata, which names the `ui://` resource. (B) is false, because a bundled React widget is HTML and JavaScript, (C) invents a rule, and (D) is about list changes, not rendering. *Domain 8, Tools and MCP (8.2 MCP Server Development and Integration). Read:* [20.3 How does a tool get a screen?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/how-an-mcp-app-works/)

**2. B.** The page runs in a sandbox that allows only what it declares; live data usually comes through a tool call via the host. (A) misplaces the token, (C) is too strong, and (D) misdescribes how widgets get data. *Domain 2, Applications and Integration (2.2 Application Boundary and Surface Behavior). Read:* [20.6 What can the page reach?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/the-sandbox/)

**3. C.** Every screen needs a text answer behind it, so the tool is useful without the widget. (A) sends users away, (B) ignores a required client, and (D) blames the user. *Domain 2, Applications and Integration (2.2 Application Boundary and Surface Behavior). Read:* [20.9 What if the AI app shows no screens?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/a-text-answer-behind-every-screen/)

**4. D.** Non-interactive runs use print mode with machine-readable output and a narrow set of allowed tools. (A) gives the pipeline free text to scrape and sets no tool limit, (B) removes every guard on an unwatched job, and (C) gives an unwatched job far more tools than fixing lint needs. *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [12.7 The same agent outside the app](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/outside-the-app/)

**5. A.** Shape the payload to what the screen needs, and fetch detail on demand. (B) and (C) keep the volume or multiply calls, and (D) hides the cost. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [20.3 How does a tool get a screen?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/how-an-mcp-app-works/)

**6. B.** Open screens are hard to keep safe; fixed or approved-part screens keep control with the developer. (A), (C) and (D) are not the reason. *Domain 8, Tools and MCP (8.3 Capability Mechanism Selection). Read:* [20.10 Should the AI design the screen?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/screens-the-ai-designs/)

**7. D.** Text you didn't write is shown as text. (A) is a fragile blocklist, (B) hides real customers, and (C) asks the model to do a security job. *Domain 7, Security and Safety (7.1 Prompt Injection and Jailbreak Defense). Read:* [20.7 What if the data holds page code?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/untrusted-text-on-the-screen/)

**8. C.** A thread on your own computer runs only while that computer is awake with Remote Control on. (A) doesn't happen on its own, (B) is true only of cloud threads, and (D) is false: nothing is deleted. *These app details were checked against Anthropic's docs in December 2026, and the app's names may change.* *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [12.6 Many sessions at once: a coordinator, threads and side chats](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/many-sessions/)

**9. B.** The model chooses screens through the tools' names and descriptions. (A) doubles the payload, (C) removes a feature, and (D) moves the job to users. *Domain 6, Prompt and Context Engineering (6.2 Prompt Revision). Read:* [17.2 How does the model pick the right tool?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/a-tool-is-its-description/)

**10. C.** Test the page on its own with sample data first, then in each client. (B) tests on users, (A) checks names, not behaviour, and (D) is one manual look. *Domain 4, Eval, Testing, and Debugging (4.1 Evaluation Design). Read:* [MCP Apps field guide F1, Testing a page](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/field-guide-mcp-apps/#f1-testing-a-page)

</details>

## Submission checklist

Submit through your **fork**, following [SUBMITTING.md](../SUBMITTING.md). ⛔ Do not open a pull request to the bootcamp repo.

- [ ] Your fork is synced with the bootcamp repo
- [ ] All code for this step is in `step-09-generative-ui-mcp-apps/` and pushed to your fork
- [ ] No secrets are committed (`.dev.vars.example` only)
- [ ] The server is deployed to your own Cloudflare account and the `/mcp` URL works
- [ ] Tenant isolation: widgets show only the signed-in company's data, and every tool a widget calls re-checks the caller's company
- [ ] It works in claude.ai or Claude Desktop
- [ ] It works in ChatGPT (custom MCP server)
- [ ] Screenshots are committed in this step's folder as `claude.png` and `chatgpt.png` (add more files if you need them, and crop out anything private), showing a React widget (table, chart or form) rendering in the chat in **Claude** and **ChatGPT**
- [ ] NOTES.md starts with this step's live `/mcp` URL
- [ ] **[Reflection](../docs/take-charge-of-your-own-learning.md#after-each-step-reflect):** `NOTES.md` ends with three lines in your own words: what you learned, what was hard and how you got past it, and what you will learn next on your own
- [ ] Tagged `step-09-done` and pushed (in GitHub Desktop: **History**, right-click the commit, **Create Tag…**, then **Push origin**)
- [ ] Submitted once through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6), or your response there updated: fork URL, the last step you completed and its live server URL (see [SUBMITTING.md](../SUBMITTING.md#8-submit-your-work))

## References

- [MCP Apps overview](https://modelcontextprotocol.io/extensions/apps/overview)
- [SEP-1865: MCP Apps](https://modelcontextprotocol.io/seps/1865-mcp-apps-interactive-user-interfaces-for-mcp)
- [`ext-apps` SDK](https://github.com/modelcontextprotocol/ext-apps)
- [Built-in skill: `build-mcp-app` (see `.claude/skills/`)](../.claude/skills/build-mcp-app/SKILL.md)

---

← [Step 08: Search by Meaning with pgvector: Answers That Cite or Abstain](../step-08-semantic-search-pgvector/) · [Roadmap](../README.md#roadmap) · [Step 10: Skills over MCP](../step-10-skills-over-mcp/) →
