# Step 11: Per-User State with Durable Objects

> 🧑‍🏫 **Don't read this page like a book.** Open the bootcamp's folder in Claude Code or OpenCode and say `hi`. Your agent starts your next unfinished step by itself (or type `Teach me step 11` for this one) and takes you through it, one piece at a time ([how it works](../README.md#how-to-use-this-bootcamp-the-ai-teaches-you)).

Some state can't wait a minute to be consistent and doesn't belong in the business database: a draft order a user builds over several tool calls, or a count of how many times they called a write tool this minute. Your MCP server keeps that kind of state in Cloudflare Durable Objects. A Durable Object is one named object (for example, one per user) with its own storage, and every request for that name reaches the same object, so reads and writes are strongly consistent. The objects are defined and bound inside the same Worker that serves `/mcp`, and the server's tools call them.

> 🏬 **Stockroom's ask:** Reps build an order over several messages, and one customer's script once hammered the write tools. Stockroom wants a draft order that survives between messages and an exact per-user rate limit.

> 🎓 **In a class?** This step is part of **class 9 of 15**, with step 12. Open the [class 9 workspace](../docs/classes/class-09.md) for the day's plan and prompts. In class: instructions 1 to 5. At home: instructions 6 and 7. Studying on your own, or in the hackathon? Follow the step as written and submit once at the end ([semester edition](../docs/semester-edition.md)).

## Learn first

This bootcamp is the hands-on companion to [The AI Agent Factory](https://agentfactory.panaversity.org/). Study these lessons from the book **before** you start building this step:

> **Note:** The book mentions Durable Objects only in passing (in the connectors field guide), not in a lesson yet. The lessons below give the ideas this step relies on. Use the [Durable Objects docs](https://developers.cloudflare.com/durable-objects/) for the feature itself.

- [17.4 What if a different copy answers the next call?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/stateless-servers/). Why the Worker keeps nothing in memory, and why state needs a shared place every copy can reach.
- [17.9 How do you charge for a connector?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/charging-for-a-connector/). A plan check on every call, which needs an exact per-user count.
- [18.11 Can one company's answer reach another by accident?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/one-order-slip-per-request/). Nothing on a shared note, and where call counts for rate limits belong.
- *Optional:* [19.9 What if the last call's company is still set?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/one-company-per-transaction/). Keeping one user's state from leaking into another's.

**Official docs.** Keep these open while you build:

- [Cloudflare Durable Objects](https://developers.cloudflare.com/durable-objects/). Naming, storage, consistency and alarms.
- [Cloudflare: rate limiting binding](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/). Cloudflare's built-in alternative for simple rate limits, to compare with your own. Its counts are approximate and kept per location, so it can't give an exact per-user limit.
- [Cloudflare: MCP handler API](https://developers.cloudflare.com/agents/model-context-protocol/apis/handler-api/). Why the stateless handler keeps no session, and where cross-request data should live instead (a Durable Object is one of the answers).

## Why this step matters

Client servers need limits and multi-call flows: "no more than 20 orders a minute", "build the order, review it, then submit". Workers KV is too slow to agree with itself for this, and Neon is the wrong place for short-lived drafts and counters. Durable Objects give each user their own consistent little store right next to your server. Your `/mcp` handler stays stateless, as Cloudflare's handler docs recommend: the Durable Object holds application state behind the verified user ID, not an MCP session.

## Why this technology in an MCP server: Cloudflare Durable Objects

- **What it is.** A Durable Object is a named instance of a class, such as one per user, with its own storage. Every request for that name reaches the same object, so its reads and writes are strongly consistent, and it can set alarms.
- **Why an MCP server uses it.** The Worker is stateless and KV can be briefly out of date, but some MCP state must be exact: a draft order built over several tool calls, a rate limit, a user's event subscriptions. A Durable Object gives each user that exact state right next to your server. Cloudflare's handler docs point to Durable Objects for exactly this: durable data behind an authenticated handle, while the MCP handler itself stays stateless.
- **What it solves.** Lost or conflicting state across tool calls, and limits that two parallel calls could both slip past.
- **Alternatives.** Rows in Postgres with locking (slower and adds database load), an external store such as Redis, or Cloudflare's built-in rate-limiting binding for simple limits (approximate and counted per location, not exact).

**In the Agent Factory Stack.** Durable Objects are one of the Cloudflare services the stack adds only when a step needs them, and one of the parts that ties you to Cloudflare. See [Cloudflare services, one at a time](../docs/agent-factory-stack.md#cloudflare-services-one-at-a-time) in the stack guide.

## What you will learn

- Explain what a Durable Object is: one named instance per key, with its own storage and strongly consistent reads and writes
- Define a Durable Object class and bind it to your MCP server's Worker
- Route each signed-in user to their own object, and call it from tool handlers
- Build a multi-call flow (a draft order) whose state lives in the object
- Enforce a per-user rate limit for write tools, with a clear error the model can act on
- Use an alarm to clean up stale state, and know when Durable Objects are the wrong choice

## What you will build

A `UserState` Durable Object, one per signed-in user, that holds a draft order and a rate-limit counter. New tools `add_to_draft`, `view_draft`, `clear_draft` and `submit_draft` build an order over several calls, and `submit_draft` writes it to Neon through `create_order`. Every write tool checks the user's rate limit first, and an alarm clears drafts left untouched for a day.

## Key concepts

- **Durable Object**: A class whose instances each have a unique name, private storage and a single place where they run.
- **Strong consistency per key**: All requests for one name reach one object, so two calls can't both read a stale count.
- **Routing by ID**: Turning the signed-in user's ID into the object's name, so users never share an object.
- **Alarms**: A timer an object sets for itself, used here to expire stale drafts.
- **Right tool for the job**: Durable Objects for small per-key state, Neon for business records, KV for data that can be a little stale.

## Outline

1. Where state is allowed in a stateless server
2. Durable Objects in one picture
3. Defining and binding the `UserState` object
4. A draft order built over several tool calls
5. Per-user rate limits
6. Alarms for clean-up
7. A stateless handler with stateful objects behind it
8. Testing in Claude and ChatGPT

## Prerequisites

- [Step 10](../step-10-skills-over-mcp/)
- The tools and accounts listed in the [main README](../README.md#prerequisites)

## Build it with Claude Code

> 🧭 **Work with the [Panaversity AI Method](../docs/panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../docs/panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

Every step is built with **Claude in a thread of your bootcamp's Claude project**, working on your local clone (see [How we work](../README.md#how-we-work-local-first-human-in-the-loop)). Follow the instructions in order and paste each prompt into the thread. Read what Claude proposes before you approve it, because understanding the code is the point. Claude never commits or pushes: you review the changes, then commit and push them in GitHub Desktop. The prompts use Anthropic's `build-mcp-server` and `build-mcp-app` skills (see [Built-in skills](../README.md#built-in-skills)).

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 10 code into `step-11-durable-objects/`.**

```text
Copy my step-10 code into step-11-durable-objects/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-11 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Switch to plan mode and plan the Durable Object.**

```text
Read the Cloudflare Durable Objects docs (https://developers.cloudflare.com/durable-objects/) and explain Durable Objects in plain words: naming, storage, consistency and alarms. Then plan a UserState Durable Object for this MCP server, one per signed-in user, holding a draft order and a rate-limit counter. Confirm that the /mcp handler stays stateless (createMcpHandler) and explain how keeping state in a Durable Object differs from the old McpAgent pattern of one Durable Object per MCP session.
```

**3. Create and bind the object.**

```text
Create the UserState Durable Object class, add its binding and an exports entry (exports.durableObject with storage "sqlite") to cloudflare.config.ts, and add a helper that gets the signed-in user's object with the step 7 tenantObjectName helper (org:<orgId>:user:<userId>). Explain why the name must come from the verified company and user IDs and never from tool input, and add a test that two users with the same user ID in different companies never share an object.
```

**4. Build the draft order tools.**

```text
Add add_to_draft, view_draft, clear_draft and submit_draft. Keep the draft in the user's UserState object. submit_draft should validate the draft, create the order in Neon with the existing create_order logic, and clear the draft only after the order is saved. Set the right tool annotations.
```

**5. Add a per-user rate limit.**

```text
Add a rate limit in UserState: at most 20 write-tool calls per user per minute. Check it at the start of every write tool, and when it's exceeded return a clear, recoverable error that tells the model when to try again.
```

**6. Clean up with an alarm.**

```text
Set an alarm in UserState that clears a draft left untouched for 24 hours. Explain what happens to the object when no requests arrive.
```

**7. Deploy and test.**

```text
Deploy, then give me prompts to try in Claude and ChatGPT that build a draft order over several messages, submit it, and trigger the rate limit. Some clients run "parallel" calls one after another while the limit refills, so ask for enough calls to pass it at that pace, and prove the limit in a unit test with truly simultaneous calls. Show me the Durable Object namespace with cf (npx cf durable-objects namespaces list).
```

## Testing targets

- claude.ai and Claude Desktop (primary)
- ChatGPT (custom MCP server)

## Talk it through with your teacher

Do this when the work is done, before you commit. Your agent is your teacher here: it asks, and you answer in your own words. If it doesn't start by itself, paste this:

```text
Be my teacher for this step. Give me four pieces of data from my server, one at a time, and ask me where each should live: KV, a Durable Object, Neon or D1. Ask me what would break if I chose wrongly. Ask one question at a time and wait for my answer. When I'm wrong, say so plainly and give me a hint, not the answer. At the end, tell me what I understand well and one thing to go back to. Don't change any files.
```

## Practice questions

> 🖥️ **[Answer these questions on their own page](https://panaversity.github.io/learn-mcp/practice/step-11.html)**: a case stays on the screen beside its questions, and you see the answer and the reasons after each one.

> 📝 **Practice in the CCDV-F 1.1 style.** Fifteen questions, written like the exam's: each has four options and one right answer. The first eight are on two cases about Stockroom's customers, four on each: read the case, and look for the fact or the constraint that decides each question. The other seven stand alone. Answer them on your own, without AI and without your code open, in about two minutes each. Write your answers on one line in this step's `NOTES.md` (for example `Practice: 1 B, 2 D, 3 A, …`) before you open the answers, then mark them. They were written for this bootcamp, so they are not the exam's own questions, and they aren't graded: they add nothing to this step's submission checklist. These questions were renewed on 27 December 2026, so if you answered them before that day, answer them again before you run step 22's scorer. If you miss one, read the book section its answer names. [Step 22](../step-22-know-the-exam/) brings your scores together by exam domain. Once you have answered on your own, you can also practise with the [practice-questions skill](../docs/practice-questions.md): ask it for `practice questions for step 11` and it asks one question at a time, marks your answer from the key and explains it, offers this step's book quiz questions, and can write new questions on the step's topics. In a class, practice questions are home work.

#### Case 1: Offers for the hotels

> Recife Beach Goods, in Brazil, sells chairs, umbrellas and towels to 200 hotels. A hotel's order starts as a draft in Stockroom's server. In the morning a rep visits the hotel and enters the products and quantities from a phone. In the afternoon a colleague in the office opens the same draft, adds the prices, and sends the hotel a written offer.
>
> The two work under their own accounts. The phone network on the beach is poor. When no answer comes back, the rep's app sends the same call again, although the first one may have worked.
>
> When the hotel says yes, the office calls `submit_draft`, which writes the order to Neon.
>
> **Constraints**
>
> 1. A hotel has one open draft at a time. Only the rep changes its quantities, and only the office changes its prices.
> 2. Every offer names its last day, between one and four weeks ahead. The hotel can say yes until the end of that day.
> 3. The hotel pays the prices in the written offer, whatever happens to the price list later.

**1.** The drafts are kept in Durable Objects. For whom should the server create one? *Choose one.*

- **A.** One for each hotel of the company, with its draft
- **B.** One for the whole service, with a draft for each hotel
- **C.** One for each chat, with the draft that began there
- **D.** One for each signed-in user, with that user's drafts

**2.** Many drafts are never submitted, and an alarm should clear them. When should a draft be cleared? *Choose one.*

- **A.** As soon as the office has sent the offer
- **B.** 24 hours after the last change to it
- **C.** Four weeks after the rep began it
- **D.** The day after the offer's last day

**3.** The rep says, "Ten more chairs for this hotel." The draft has 30. How should the phone's call to the server give the quantity? *Choose one.*

- **A.** As the new total, 40 chairs
- **B.** As part of a full copy of the draft
- **C.** As an addition, once the rep confirms
- **D.** As an addition, 10 chairs

**4.** A draft from Monday has umbrellas at 80 reais. On Tuesday the list price goes up to 90. On Wednesday the office submits the draft. What should `submit_draft` do about the price? *Choose one.*

- **A.** Write the order at 80, from the draft
- **B.** Write the order at 80, and update the list
- **C.** Refuse, and ask the office to check it
- **D.** Write the order at 90, from Neon

#### Case 2: Four shops in Peshawar

> Peshawar Tools and Hardware has four shops in Pakistan and 30 sellers. Each seller uses Stockroom's server from a chat app, with their own account. Two features are new.
>
> A builder who plans a large job gets a quote. Builders often come back weeks later, to any of the shops, and whoever is there goes on with the quote.
>
> A seller can also give a special discount while the customer stands at the counter. Each seller has ten of them a day. When a seller has none left, the shop's manager can still give one, from the manager's own account.
>
> **Constraints**
>
> 1. A seller never gets an eleventh discount, even from two devices at once. But a customer always gets the discount of a seller who has one left, even while Neon is down.
> 2. The customer must know at once whether they get the discount. The order may show it some minutes later.
> 3. Every morning the owner searches the open quotes of all shops by product, to decide what to buy.
> 4. The tools that only read need a limit, just to stop a script that runs wild. A few calls too many do no harm, and Stockroom doesn't want to write or look after code for it.

**5.** How should the server limit the calls to `search_products`? *Choose one.*

- **A.** With one row for each user and minute in Neon
- **B.** With Cloudflare's own rate limiting binding
- **C.** With a counter for each user in Workers KV
- **D.** With a counter in each user's Durable Object

**6.** Where should the server keep the open quotes? *Choose one.*

- **A.** In Workers KV, with the company in each key
- **B.** In a Durable Object for each quote, with an alarm
- **C.** In a Durable Object for each seller, like a draft order
- **D.** In a Neon table, with the company on each row

**7.** A seller has used all ten special discounts and calls `give_discount` again. What should the tool say? *Choose one.*

- **A.** "None left today. Give a smaller one this time."
- **B.** "Too many discounts. Try again in one minute."
- **C.** "None left today. The shop manager can give this one."
- **D.** "None left today. You can give one again tomorrow."

**8.** `give_discount` first takes one of the ten in the seller's Durable Object, then writes to Neon. This time the write fails, and Neon confirms that nothing was stored. What should the server do? *Choose one.*

- **A.** Count the discount only after Neon has saved it
- **B.** Give the one back, and tell the seller to try again
- **C.** Keep the one, and tell the seller that it has failed
- **D.** Keep the one, and have the object repeat the write later

#### Single questions

**9.** `add_to_draft` takes a `userId` from the model and names the user's Durable Object with it. A reviewer stops the change. What should the name be made from? *Choose one.*

- **A.** The same `userId`, once the schema has checked its format
- **B.** The ID of the chat, so that each chat has its own draft
- **C.** The email address that the model finds in the user's profile
- **D.** The company and user IDs in the verified token

**10.** A learner wants Claude to try two designs for the draft-order Durable Object at once, in two Code tab sessions on the same repository, without one session's edits touching the other's files. What should they turn on? *Choose one.*

- **A.** Worktree for each session, so each one works on its own branch in its own folder
- **B.** Plan mode in both sessions, so neither one writes until the learner has approved it
- **C.** Split view, so the learner can watch both sessions edit the same folder side by side
- **D.** Accept edits in only one session, so the other one asks before it changes any file

**11.** Each user's Durable Object asks a slow tax service for a rate inside `blockConcurrencyWhile`, and then saves the draft. All other calls of that user now wait for the tax service. What should the developer change? *Choose one.*

- **A.** Give each call an object of its own, so that none has to wait
- **B.** Call the service outside the block, then check the draft and save
- **C.** Give the call to the service more time before it is cut off
- **D.** Keep each tax rate in the object, so that it is asked for once

**12.** A repository has two similar files, `draft-order.ts` and `draft-orders.ts`. Asked to fix the draft limit, Claude Code edits the wrong one. How should the developer prompt to avoid this? *Choose one.*

- **A.** Describe the draft limit in more detail, so the agent can find the right code
- **B.** Raise the effort level, so the agent spends longer searching for the right file to edit
- **C.** Name the exact file with an @ reference, and ask for a plan before any change is made
- **D.** Ask Claude to search the repo for every file mentioning the draft limit and update them all

**13.** A learner adds a `DraftOrder` Durable Object class and binds it to the Worker. The deploy stops with a message that this class was never created. What is missing? *Choose one.*

- **A.** A migration file for its table, in the Neon migrations folder
- **B.** A migration for its data, applied to the step's D1 database
- **C.** A call in the Worker that creates the first object at the start
- **D.** An `exports` entry for the class in `cloudflare.config.ts`

**14.** A Durable Object can stop at any time and start again later. The next call must still see the last change to the draft, and the team wants no database write for each small change. Where should the object keep the draft? *Choose one.*

- **A.** In its own storage, saved before the reply goes out
- **B.** In its class fields, which every call to it can read
- **C.** In Workers KV, under a key with the company and user
- **D.** In a Neon table, with a new row for each change

**15.** One Durable Object named `limits` counts the calls of every user in every company. With 50 companies, all write tools have become slow. What should the team change? *Choose one.*

- **A.** Keep the one object, and hold the counters in its memory
- **B.** Move the counters to Workers KV, with a key for each user
- **C.** Keep the one object, and place it close to the database
- **D.** Use one object for each user, named from the token

### Answers

<details>
<summary>Open the answers only after you have answered all fifteen</summary>

**1. A.** The rep and the office colleague work on the same draft from two accounts, and a hotel has one draft at a time (constraint 1). The company comes from the token, and the server checks that the hotel is one of its customers. (B) puts different companies' drafts in one object, and makes every company wait for the same one. (C) splits a draft between the morning's chat and the afternoon's. (D) is this step's own design, and it is right when one person builds an order alone. Here the office would open an empty draft. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [Rules of Durable Objects](https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/#model-your-durable-objects-around-your-atom-of-coordination)

**2. D.** The hotel may still accept until its last day has ended (constraint 2), and after that nobody needs the draft. (A) removes the products and prices that `submit_draft` needs when the hotel says yes. (B) is a sensible rule for a draft that one person finishes in a day. Here the hotel is still thinking, and nothing changes in that time. (C) is far too late for a one-week offer. A four-week offer would be gone before its last day has ended. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [Alarms](https://developers.cloudflare.com/durable-objects/api/alarms/)

**3. A.** The app may send the call twice, and setting the quantity to 40 twice still gives 40. Nobody else changes quantities (constraint 1), so 30 is still the right starting point. (B) also writes the old prices back, and the office may be changing them at that moment. (C) guards against a number that Claude misheard. But the confirmed call can still arrive twice. (D) is how a tool named `add_to_draft` usually works, and it is safe when several people add at once. Sent twice here, it gives 50 chairs. *Domain 2, Applications and Integration (2.4 Integration Resilience). Read:* [Schema Reference, "idempotentHint"](https://modelcontextprotocol.io/specification/2026-07-28/schema#toolannotations-idempotenthint)

**4. A.** The price in the draft is what the hotel was promised (constraint 3). It is a fact about this offer, not an old copy of the list. (B) gives every other customer a price that was only promised to this hotel. (C) helps when nobody knows which price holds. Here it is known, and the hotel would wait for nothing. (D) is the careful choice when the list price at the time of the order counts, because a draft can be out of date. *Domain 2, Applications and Integration (2.4 Integration Resilience). Read:* [19.5 Where does each fact belong?, "When is a copy not a copy?"](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/third-normal-form-in-detail/#when-is-a-copy-not-a-copy)

**5. B.** The binding's count is approximate, and that is good enough here (constraint 4). It is built in, so there is no counter to write. (A) is exact, but it needs code and gives the database a write for every search. (C) needs code as well, and two calls at once can read the same old count. (D) is this step's way to count calls exactly. It is right when one call too many costs something, but it is more code to look after. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [Rate Limiting](https://developers.cloudflare.com/workers/runtime-apis/bindings/rate-limit/)

**6. D.** The owner searches all of them by product (constraint 3), and any seller may need one weeks later. A table can be searched, and its rows are safe under row-level security. (A) finds a value by its key. It has no search by product, and it can be out of date. (B) gives each quote a safe place, but a search by product would have to open every object. (C) fits a draft that one person finishes in a short time. Here another seller couldn't open it, and the owner would have to ask 30 objects. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [19.1 Why move the data out of the code?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/why-a-database-now/)

**7. C.** The customer is waiting (constraint 2), and the manager still can help. The model can tell the seller the one step that works now. (A) suggests something that the limit doesn't allow, because a smaller discount is also one of the ten. (B) is right for a limit on calls per minute. This limit is for the whole day, so the model would try again for nothing. (D) is true, and it is the usual message for a limit that resets. But it sends the customer away when there is a way to help today. *Domain 8, Tools and MCP (8.1 Tool Design and Response Shaping). Read:* [17.3 What should a tool say when it fails?](https://agentfactory.panaversity.org/building-ai-workers/connectors-and-mcp/errors-that-say-what-to-do-next/)

**8. D.** The seller had one left, so the answer is yes (constraint 1), and the order may show it later (constraint 2). The object keeps the discount and writes it again with an alarm, and the same ID each time, so it is saved only once. (A) seems simpler, but two devices could both see nine used, both save, and make eleven. (B) is right when a discount counts only once it is in the order. Here the customer would stand at the counter without the yes that the rule promises. (C) is right for a limit that protects a server, where a failed call costs as much as a good one. Here the seller loses a discount that nobody got. *Domain 2, Applications and Integration (2.4 Integration Resilience). Read:* [Rules of Durable Objects](https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/#make-alarm-handlers-idempotent)

**9. D.** The model can be led to send any ID, so the name has to come from something that it can't change. (A) proves that the ID looks right, not that it belongs to the caller. (B) suits notes that should end with a chat. A rep who comes back in a new chat would find an empty draft. (C) is also a value that passes through the model, and a changed address would lose the draft. *Domain 7, Security and Safety (7.2 Deterministic Guardrails and Least Privilege). Read:* [18.12 What can still leak after the token is checked?](https://agentfactory.panaversity.org/building-ai-workers/securing-connectors/what-else-carries-the-company/)

**10. A.** With Worktree on, each session gets its own Git worktree and branch, so their edits stay apart. (B) stops both from building, (C) only changes how the sessions are shown, and (D) still lets both edit the same files. *These app details were checked against Anthropic's docs in December 2026, and the app's names may change.* *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [12.6 Many sessions at once: a coordinator, threads and side chats](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/many-sessions/)

**11. B.** The block holds every other call of this object until the slow work ends. Outside it, other calls can go on. The draft may change in the meantime, so the code checks it again before it saves. (A) ends the waiting, but the calls no longer share one draft. (C) helps when the service is cut off too early. Here it makes the others wait longer. (D) is a good addition when the same rate is needed often, but each new rate still blocks everyone. *Domain 4, Eval, Testing, and Debugging (4.2 Failure-Mode Diagnosis). Read:* [Rules of Durable Objects](https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/#use-blockconcurrencywhile-sparingly)

**12. C.** Give precise context and check the plan before edits. (A) adds detail but still leaves the agent to choose between two similar files, (B) costs more without removing the ambiguity, and (D) finds both files again and still leaves the agent to choose. *Domain 3, Claude Code (3.1 Claude Code Operation). Read:* [12.3 Permissions, and plan before you act](https://agentfactory.panaversity.org/building-ai-workers/agentic-coding/permissions-and-plan/)

**13. D.** The `exports` entry tells Cloudflare that the class exists and which storage it has. A binding alone doesn't do this. (A) is how a new business table reaches Neon, but the object brings its own storage. (B) is how the sign-in tables are made, and the object doesn't use them. (C) isn't needed, because an object is there as soon as its name is used. The class has to be known before that. *Domain 2, Applications and Integration (2.3 Configuration and SDLC Integration). Read:* [Durable Object class exports](https://developers.cloudflare.com/durable-objects/reference/durable-objects-migrations/)

**14. A.** The object's storage is still there after a restart, and it is always up to date. (B) is fast, and fine for a copy that can be built again. The fields are empty after a restart. (C) is good for settings that change rarely, but a read can bring the draft from before the last change. (D) is the right home for the finished order. For a draft, it means a database write for each small change. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [Rules of Durable Objects](https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/#understand-the-difference-between-in-memory-state-and-persistent-storage)

**15. D.** All calls go through one single-threaded object, so they queue behind each other. With one object for each user, a user waits only for their own calls. (A) makes each call shorter, but all of them still share one object, and a restart sets the counters to zero. (B) spreads the load, but two calls at once can read the same old count. (C) helps when the way to the database is the slow part. Here the queue in front of the object is. *Domain 1, Agents and Workflows (1.1 Architecture and Runtime Selection). Read:* [Rules of Durable Objects](https://developers.cloudflare.com/durable-objects/best-practices/rules-of-durable-objects/#do-not-use-a-single-durable-object-as-a-global-singleton)

</details>

## Submission checklist

Submit through your **fork**, following [SUBMITTING.md](../SUBMITTING.md). ⛔ Do not open a pull request to the bootcamp repo.

- [ ] Your fork is synced with the bootcamp repo
- [ ] All code for this step is in `step-11-durable-objects/` and pushed to your fork
- [ ] No secrets are committed (`.dev.vars.example` only)
- [ ] The server is deployed to your own Cloudflare account and the `/mcp` URL works
- [ ] Tenant isolation: every Durable Object is named from the company and user (`org:<orgId>:user:<userId>`), never from tool input, and the cross-tenant suite still passes
- [ ] It works in claude.ai or Claude Desktop
- [ ] It works in ChatGPT (custom MCP server)
- [ ] Screenshots are committed in this step's folder as `claude.png` and `chatgpt.png` (add more files if you need them, and crop out anything private), showing a draft order built over several messages and submitted, plus the rate-limit error, in **Claude** and **ChatGPT**
- [ ] NOTES.md starts with this step's live `/mcp` URL
- [ ] **[Reflection](../docs/take-charge-of-your-own-learning.md#after-each-step-reflect):** `NOTES.md` ends with three lines in your own words: what you learned, what was hard and how you got past it, and what you will learn next on your own
- [ ] Tagged `step-11-done` and pushed (in GitHub Desktop: **History**, right-click the commit, **Create Tag…**, then **Push origin**)
- [ ] Submitted once through the [form](https://forms.gle/u1m8F7UjDJxk3J9M6), or your response there updated: fork URL, the last step you completed and its live server URL (see [SUBMITTING.md](../SUBMITTING.md#8-submit-your-work))

## References

- [Cloudflare Durable Objects](https://developers.cloudflare.com/durable-objects/)
- [Cloudflare: Model Context Protocol](https://developers.cloudflare.com/agents/model-context-protocol/)

---

← [Step 10: Skills over MCP](../step-10-skills-over-mcp/) · [Roadmap](../README.md#roadmap) · [Step 12: Background Work with Queues](../step-12-queues/) →
