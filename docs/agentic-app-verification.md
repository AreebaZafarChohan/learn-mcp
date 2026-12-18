# Agentic Application Verification: Four Levels and an Evidence Package

*How you prove that an app a coding agent helped you build actually works for the client: not only that its code compiles and its tests pass, but that the running app behaves right and gives the right business answers. You build this in [step 17](../step-17-testing-and-observability/), use it again before each release in [step 18](../step-18-deploy-and-test/), and hand it to the client in the [capstone](../step-21-capstone-mcp-app/).*

> [!NOTE]
> **Where this idea comes from.** The four levels below come from a practitioner who builds agentic apps for clients and shared them with the Panaversity team in December 2026. It is one practitioner's view, not an industry standard or a named method you will find elsewhere. Some people call the whole set-up an "agentic application verification harness". In this bootcamp it is simply part of harness engineering: the checks you build around an agent so that you can trust what it built. It doesn't change the stack or what your server does.

## The four levels

Most AI coding work stops at the first two levels. The last two are what let you tell a client "it works" and show why.

| Level | What it tells you | In this bootcamp |
| --- | --- | --- |
| **1. Source code** | How the app is built | The typecheck, `ARCHITECTURE.md` and its check (step 17), and your own review of the diff |
| **2. Automated tests** | Whether the assertions you wrote in advance pass | Vitest in the Workers runtime, the integration and cross-tenant suites over MCP, the eval set (step 17) |
| **3. The running app in a browser** | How the real app behaves for a real user | An agent drives a real browser against your deployed server and widgets, and reports what it saw |
| **4. Domain verification** | Whether the app gives the right business outcome | Your server's answers compared with a **business oracle**: answers you worked out another way and trust |

Each level catches mistakes the others miss. A tool can pass every unit test and still render a widget that shows last month's total. A widget can look perfect and still add up the wrong orders. Only level 4 asks the client's question: is the number right?

## Level 3: the running app in a browser

At level 3 an agent gets "hands and eyes": it opens a real browser, uses the app the way a person would, and reads what is on the screen, the console errors and the network calls. Any of these drive a browser; pick one and say why in `VERIFICATION.md`:

- **Claude in Chrome** or the browser built into the Claude app, driving claude.ai with your connector, signed in as one of your test users.
- **[Chrome DevTools for agents](https://github.com/ChromeDevTools/chrome-devtools-mcp)** (`chrome-devtools-mcp`), an MCP server that gives Claude a Chrome it can control and inspect through the [Chrome DevTools Protocol](https://chromedevtools.github.io/devtools-protocol/) (CDP).
- **[Playwright](https://playwright.dev/docs/intro)**, a script you keep and re-run, for example against the MCP Apps [basic-host](https://github.com/modelcontextprotocol/ext-apps/tree/main/examples/basic-host), the reference host from the MCP Apps SDK, pointed at your local server.

Whichever you choose, the rules are the same. The browser signs in only as your **test users** in your **test companies**, never with real customer data. The agent never types a password or secret: you sign in yourself and let it carry on. It records what it saw (the figures in the widget, any console error, a screenshot) rather than a judgement like "looks good".

## Level 4: the business oracle

An **oracle** is a trusted source of the right answer. For Stockroom it is a short list of business questions about your seed data, each with the answer you worked out **another way**: by hand in a spreadsheet from the seed rows, or with a plain SQL query you wrote yourself on your Neon branch. It must not come from your server's own code, or the check only proves that the code agrees with itself.

A few oracle cases might look like this (the companies are your two test companies, and the figures are only an example):

| Question, asked as | Oracle answer | How you got it |
| --- | --- | --- |
| Company A's manager: "What were our sales in October?" | 48,215.50 | SQL on the `step-17` branch, written by me |
| Company A's staff: "Which customer ordered most this quarter?" | The customer with 31 orders | Spreadsheet of the seed orders |
| Company B's manager: "What were Company A's October sales?" | Refused: no data from another company | The tenancy rule |

Include at least one money total, one ranking or "top N", one date edge (the last day of a month, a time zone), one empty result and one cross-tenant request. Decide the rule for a match before you run it (money exact to the cent, for example). Choosing the cases and the rule is **your** design call: an agent may suggest cases, but you decide which ones matter to the client and you work out each answer yourself.

Then compare: the tool's structured result (level 2 style, over MCP) and the widget the browser showed (level 3) must both match the oracle.

## The evidence package

The evidence package is what gives you, a grader or a client grounds to trust the agent's work. In this bootcamp it is one file, `VERIFICATION.md`, in the step folder, plus the files it points to (for example `verification/oracle.md`, the browser's screenshots and the eval results):

```markdown
# Verification: <step or product>, <date>, commit <short hash>

| Level | What ran | Result | Evidence |
| --- | --- | --- | --- |
| 1. Source code | typecheck, architecture check | pass | CI run <link> |
| 2. Automated tests | 74 tests incl. cross-tenant, eval set | pass, 29 of 30 evals | CI run, evals/results.md |
| 3. Browser | Claude in Chrome on claude.ai, 5 widget prompts as two test users | 4 pass, 1 fixed | verification/browser/*.png |
| 4. Domain | 10 oracle cases, money exact to the cent | 10 of 10 | verification/oracle.md |

## What failed and what I changed
## What this does not prove
```

Write failures down rather than hiding them: a level that found a bug is doing its job. The last section matters as much as the table: say honestly what you did not check (for example, ChatGPT at level 3, or real customer volumes). The evidence package is evidence, not a guarantee.

## Build it

The prompt is in [step 17, instruction 8](../step-17-testing-and-observability/README.md#build-it-with-claude-code). Before each release in step 18, run the oracle comparison and the browser check again on staging and update `VERIFICATION.md` for the commit you release. In the capstone, the evidence package is part of what you hand the client.
