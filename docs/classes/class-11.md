# Class 11: Harden the server

**Steps:** [Step 16](../../step-16-security-hardening/README.md) · **3 hours** · [week by week](README.md) · [the semester timetable](../semester-edition.md)

**The job.** A large retailer's security team sends Stockroom a questionnaire before it will connect anything. You write the threat model first, then harden tokens and permissions, add elicitation confirmations to destructive actions, validate input, handle untrusted text safely, and add an audit log. Every fix gets a test. The checking you learn: attack your own server the way the threat model says someone could, and keep the test that shows the attack failing.

> This page is your workspace for the class: start here, work down it, and tick the boxes at the end. Every prompt you need today is below, copied from the steps; the step READMEs stay the reference for the reading, the full checklists and anything this page doesn't cover.

**Before class: read in the book** (at home, so class time goes on building). Read the starred lesson at least; the rest are each step's *Learn first* lessons.

⭐ **If you read only one:** [17.7 What if a record tells the AI what to do?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/untrusted-output/), because class 11 hardens the server, and prompt injection through tool results is the threat specific to MCP.

- **Step 16:** [17.7 What if a record tells the AI what to do?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/untrusted-output/), [17.8 How do you put a connector online safely?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/securing-a-remote-server/), [18.6 Is this token real, and is it for this connector?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/a-token-made-for-one-door/), [18.7 What may each person do?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/permission-per-tool/), [18.4 What if someone copies the code?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/two-guards-for-the-code/), [20.5 Does hiding a tool protect it?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/hidden-is-not-protected/), [20.7 What if the data holds page code?](https://agentfactory.panaversity.org/building-ai-workers/mcp-apps/untrusted-text-on-the-screen/), [Field guide F8, More input during a call](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/field-guide-connectors/#more-input-during-a-call). Optional: [19.10 What can still leak when the rows are safe?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/where-the-guarantee-stops/).

**New words:** **threat model**, a written list of who could attack the server, how, and what stops them; **token audience**, the server a token was issued for; a token for another server is refused; **prompt injection**, instructions hidden in data, such as an imported customer name, that try to steer the model; **elicitation**, the server asking the person to confirm, through the AI app, before a costly or irreversible action; **sealed request state**, the confirmation's details, signed with an HMAC and bound to the company, user, tool, arguments and an expiry; **audit log**, a record of who did what, for which company, kept without secrets or row data.

**By the end of this class, you can:**

- write a threat model for the whole server and fix each risk with a test that proves it
- refuse tokens for another audience, cut every tool down to least privilege, and confirm every destructive action through elicitation with a sealed request state and a two-call fallback
- show that injected text can't cause a write, and that secrets never reach logs or tool results

**Have open:** your Claude project (a new thread for each step), GitHub Desktop, a terminal for secrets, the MCP Inspector, claude.ai or Claude Desktop and the Neon console.

**What you'll make** (some of it is finished at home):

*Step 16: Security Hardening for MCP Servers*

A hardened version of the server, plus `SECURITY.md` in the step folder: the threat model, each risk and its fix, and the test that proves it. Tests cover a token for another audience being refused, one user never reaching another's data, an injected instruction in outsider-written text (an imported customer or product name, say) not causing a write, oversized or malformed input being rejected, and secrets never appearing in logs or tool results.

## The plan for the 3 hours

| Start | Do | Where | Done when |
| --- | --- | --- | --- |
| 0:00 | Recall, then the concept talk: what can go wrong in an MCP server | — | — |
| 0:15 | Copy, and the threat model drafted in pairs before Claude proposes any fix | Instructions 1 and 2 | `SECURITY.md` lists the threats and who is affected |
| 1:15 | Tokens and permissions | Instruction 3 | Wrong-audience tokens are refused |
| 1:55 | Confirm destructive actions with elicitation | Instruction 4 | A changed, expired or cross-company confirmation is refused |
| 2:50 | Check and commit | Done today when | Pushed |

The times are a plan, not a rule: if a block runs over, finish its checks and move the next block home.

## Today, step by step

### Step 16: Security Hardening for MCP Servers

Today: instructions 1 to 4, in this order. The [step itself](../../step-16-security-hardening/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** A large retailer's security team sends Stockroom a questionnaire before it will connect anything. Stockroom needs a threat model and proof that each risk is handled.

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 15 code into `step-16-security-hardening/`.**

```text
Copy my step-15 code into step-16-security-hardening/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-16 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Switch to plan mode and write the threat model.**

```text
Read the MCP security best practices and the authorization security considerations linked in this step. Then review this whole server (tools, resources, prompts, widgets, skills, elicitation confirmations, Durable Objects, queues, workflows, tasks and events) and write a threat model in step-16-security-hardening/SECURITY.md: assets, attackers, entry points and the top risks, ranked. Don't change code yet.
```

**3. Harden tokens and permissions.**

```text
Make sure every request's token is checked for issuer, audience (this server only) and expiry, and that no user token is ever passed on to another service. Add scopes per tool, and return clear 401 and 403 responses. MCP SDK v2 ships requireScopes for the per-tool check; use it if it fits, and explain to me what it checks and what it leaves to us (the role check in the database).
```

**4. Confirm destructive actions with elicitation.**

```text
Read the MCP elicitation and multi round-trip request docs linked in this step. For every destructive or irreversible tool (for example cancelling an order, deleting a note, or an import that replaces data), return input_required with a form-mode elicitation that says exactly what will happen and asks the user to type the order number, or the word the tool names, to confirm. Seal requestState with an HMAC key kept as a Worker secret, bind it to the company, user, tool name, arguments and a short expiry (MCP SDK v2's createRequestStateCodec does the sealing, expiry and constant-time check; use it, and show me exactly what our bind function puts in, because the codec only binds what we give it), and refuse a retry whose state is missing, changed, expired or from another user. Never ask for passwords, tokens or payment details in a form. For clients that don't support elicitation, fall back to two calls: the first returns a summary and a sealed confirmation token, and the second must send it back. Add tests for each refusal, including a confirmation replayed by a user from another company.
```

## Done today when

Tick each box before you leave. A box you can't tick is the first thing you do at home.

- [ ] `SECURITY.md` has the threat model, written with your pair before any fix
- [ ] A token for another server is refused
- [ ] Every destructive tool confirms through a sealed elicitation, with the two-call fallback
- [ ] The work-checker skill has checked each step you worked on (`Use the work-checker skill to check my step NN before I commit.`)
- [ ] Today's work committed and pushed in GitHub Desktop

**Commit before you leave.** Ask the work-checker skill, in your step's thread, to check each step you worked on; anything it lists that you finish at home is fine. Then review **Changes** in GitHub Desktop, make one commit for today's work, naming the steps in its summary, and push. You tag a step `step-NN-done` when it is finished, usually at home.

## Home work after class 11

Plan about 3 to 4 hours. Short of time? See [what to cut first](../semester-edition.md#your-home-work-budget). Each prompt below is exact: copy it as it is.

**1. Finish the work.** Step 16: instruction 5 (input and output), instruction 6 (secrets, limits and audit), instruction 7 (prove it), deploy, screenshots, tag `step-16-done` and push.

**2. Practice questions,** on its own page: [step 16](https://panaversity.github.io/learn-mcp/practice/step-16.html). Answer each one on your own first, then read the answer and the reasons. At the end, copy the `Practice:` line into the step's `NOTES.md`.

Or answer them in the **chat tab** of Claude Desktop with the practice-questions skill, when you want to ask about an answer. Each is shown one at a time; answer it on your own first, then Claude tells you if you were right, explains why, and answers your questions. At the end it gives you each step's `Practice:` line for its `NOTES.md`, which step 22's scorer reads.

```text
Practice questions for class 11.
```

Want more? The book's own lesson quizzes for the same steps:

```text
Use the practice-questions skill for the book's questions for step 16.
```

**3. Your notes and reflection.** Fill in each step's `NOTES.md` ([the layout](../notes-template.md)): the live `/mcp` URL first, your route and your hours, what the step asks for in it, and your reflection last: what you learned, what was hard and how you got past it, and what you will learn next on your own.

**4. Check each step before you commit it,** in that step's thread in your Claude project. Fix what it lists, then commit, tag the finished step `step-NN-done` and push in GitHub Desktop:

```text
Use the work-checker skill to check my step 16 before I commit.
```

**5. Read for the next class:** the lessons under **Before class** on [class 12](class-12.md)'s page.

**Claude plan:** Claude Pro (Claude Code). **Free route:** keep the sealed confirmation in every later step, because a free model refactoring may "simplify" it away.

---

← [Class 10](class-10.md) · [All classes](README.md) · [Class 12](class-12.md) →
