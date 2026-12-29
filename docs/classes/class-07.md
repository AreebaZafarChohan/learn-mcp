# Class 7: Search by meaning that cites or abstains

**Steps:** [Step 08](../../step-08-semantic-search-pgvector/README.md) · **3 hours** · [week by week](README.md) · [the semester timetable](../semester-edition.md)

**The job.** Stockroom's customers ask questions their tables can't answer: discount rules, returns, credit terms. You add pgvector to the same Neon database, embed two companies' policies with `bge-m3`, and build a search that cites the document and line or says it doesn't know. A fixed question set then measures retrieval on every change. This class ends milestone 2, so it closes with a defence rehearsal. The checking you learn: a search is measured, not admired; pick the threshold from the question set's numbers and prove one company's search never returns another's policy.

> This page is your workspace for the class: start here, work down it, and tick the boxes at the end. Every prompt you need today is below, copied from the steps; the step READMEs stay the reference for the reading, the full checklists and anything this page doesn't cover.

**Before class: read in the book** (at home, so class time goes on building). Read the starred lesson at least; the rest are each step's *Learn first* lessons.

⭐ **If you read only one:** [19.15 What if the policies do not answer the question?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/answers-that-cite-or-abstain/), because class 7 builds search that cites its source or says it doesn't know, and this lesson explains why abstaining is a feature.

- **Step 08:** [19.13 How does a search find a rule by its meaning?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/retrieval-from-zero/), [19.14 Where does a search by meaning go wrong?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/embeddings-and-pgvector-in-depth/), [19.15 What if the policies do not answer the question?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/answers-that-cite-or-abstain/), [19.16 How do you know the search still works?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/measuring-retrieval/), [Field guide F4, Embeddings and vectors from zero](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/field-guide-business-data-and-retrieval/#f4-embeddings-and-vectors-from-zero), [19.8 What if a query forgets its company filter?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/row-level-security/), [19.9 What if the last call's company is still set?](https://agentfactory.panaversity.org/building-ai-workers/business-data-and-retrieval/one-company-per-transaction/).

**New words:** **embedding**, a list of numbers that stands for a passage's meaning; `bge-m3` on Workers AI makes 1,024 of them; **pgvector**, the Postgres add-on that stores embeddings and finds the closest ones; **passage**, a short piece of a document, with its document name and line; **cosine distance**, how far apart two meanings are; smaller is closer; **threshold and abstain**, below a chosen closeness, the search returns no answer instead of a weak one; **question set**, fixed questions with known answers that measure retrieval in CI.

**By the end of this class, you can:**

- store passages and embeddings in the same Neon tables, under the same row-level security, as the rest of the business data
- build a search tool that cites document and line, or abstains when nothing is close enough
- measure retrieval with a question set in CI, choose a threshold from the results, and defend one tenant-isolation decision

**Have open:** your Claude project (a new thread for each step), GitHub Desktop, a terminal for secrets, the MCP Inspector, claude.ai or Claude Desktop and the Neon console.

**What you'll make** (some of it is finished at home):

*Step 08: Search by Meaning with pgvector: Answers That Cite or Abstain*

The step 7 multi-tenant sales server, now with search by meaning:

- A migration that enables pgvector and adds `policy_documents` and `policy_passages` (`org_id`, document, line, text, `embedding vector(1024)`), plus an embedding column on `products` for their descriptions, all with forced row-level security and the company in every key.
- Sales policies for two companies (discounts, returns, credit terms, each a short list of numbered rules, with one company's discount limit lower than the other's), loaded by `npm run embed`.
- `search_sales_policy` (read-only): returns up to three passages with document, line and similarity, or `abstained: true` with a message telling the model to say the policies don't cover it.
- `find_products` (read-only): finds products by meaning from their descriptions ("something for keeping vaccines cold"), scoped to the company.
- `add_policy_document` (admin only): splits a new document into one passage per rule, embeds it through the Worker's `AI` binding and stores it, replacing the previous version of that document.
- `evals/retrieval.json`: twelve questions, six per company (five the policies answer and one they don't), each with the expected document and line or `abstain`. `npm run eval:retrieval` reports found-in-top-three and abstention, and CI fails if either drops.
- A deterministic test embedder for unit tests and CI, so tests need no network, and the real model for the measured run.

## The plan for the 3 hours

| Start | Do | Where | Done when |
| --- | --- | --- | --- |
| 0:00 | Recall, then the concept talk: search by meaning that cites or abstains | — | — |
| 0:15 | Copy, plan retrieval, pgvector and the passages | Instructions 1 to 3 | Passages are under forced row-level security |
| 1:00 | Embed the documents | Instruction 4 | Embeddings stored with `bge-m3` |
| 1:30 | Search that cites or abstains | Instruction 5 | An answer cites document and line, and a question outside the documents abstains |
| 2:10 | AI-free challenge, then a defence rehearsal in pairs | Below | You found a failing test's cause without AI |
| 2:50 | Check and commit | Done today when | Pushed |

The times are a plan, not a rule: if a block runs over, finish its checks and move the next block home.

## Today, step by step

### Step 08: Search by Meaning with pgvector: Answers That Cite or Abstain

Today: instructions 1 to 5, in this order. The [step itself](../../step-08-semantic-search-pgvector/README.md) has the reading, the full submission checklist and everything for home.

> 🧭 **Work with the [Panaversity AI Method](../panaversity-ai-method.md).** Read Stockroom's ask and the submission checklist first, go through the prompts below with your agent, one at a time (they are your brief: it explains each one and runs it with you, or you paste it yourself), then improve, check and commit with the [end-of-step prompt](../panaversity-ai-method.md#a-prompt-for-the-end-of-each-step).

> 🏬 **Stockroom's ask:** Customers keep asking questions their tables can't answer: discount rules, return policies, what the catalog says about cold storage. Stockroom wants answers from each customer's own documents, with the source cited, and an honest "not covered" when nothing fits.

**1. Start a new thread for this step in your bootcamp's Claude project, then copy your step 7 code into `step-08-semantic-search-pgvector/`.**

```text
Copy my step-07 code into step-08-semantic-search-pgvector/ and set it up as a new step by following "Copying a step" in AGENTS.md, so it deploys as learn-mcp-step-08 with its own resources and my earlier steps keep working while they are graded. Before you create anything, list what you will copy, rename and create, and tell me anything I have to do by hand.
```

**2. Switch to plan mode and plan retrieval.**

```text
Read the book lessons 19.13 to 19.16 and field guide F4 linked in this step, and the Neon pgvector docs. Explain passages, embeddings, cosine distance, the threshold and abstaining in plain words. Then plan search by meaning for this server: the tables and migration, one passage per rule, the embeddings model (bge-m3 on Workers AI, 1,024 dimensions), how every search stays inside the signed-in company under row-level security (including the dedicated-tier company from step 7), the tools, and the question set. Don't write code yet.
```

**3. Add pgvector and the passages.**

```text
Write a migration that enables the vector extension and creates policy_documents and policy_passages (org_id, document_id, line, content, embedding vector(1024)) with the company in every key, and adds a description column to products (one plain sentence per sample product, written in the migration) and a description_embedding column for it. Force row-level security on the new tables with USING and WITH CHECK policies, exactly like step 6. Apply it to every tenant database with the step 7 migration script.
```

**4. Embed the documents.**

```text
Add the AI binding to cloudflare.config.ts and an embed() helper that calls @cf/baai/bge-m3 and fails loudly unless every vector has 1,024 numbers. Add a deterministic test embedder selected by an environment variable, and turn remote bindings off in the test config (remoteBindings: false), so unit tests and CI need no network and no Cloudflare login. Write short sales policies for two companies (discounts, returns, credit terms, as numbered rules, with a lower discount limit for one company), and an npm run embed script that splits them into one passage per rule, embeds them and loads them for each company. The embed script runs on my machine and calls Workers AI with an API token: keep the token in a git-ignored file and name it something cf doesn't read, such as WORKERS_AI_API_TOKEN, because cf uses a CLOUDFLARE_API_TOKEN it finds (in the environment or a .env file) for deploys too. Explain why the question and the passages must use the same model.
```

**5. Search that cites or abstains.**

```text
Add search_sales_policy: embed the question, find the three nearest passages for the signed-in company only (inside the step 6 transaction with the company set, never from tool input), and return each with document, line and similarity. Below a threshold, return no passages, abstained: true and a message telling the model to say the policies don't cover it. Add find_products, which searches product descriptions by meaning for the company. Both read-only, with descriptions that tell the model to cite what it uses. Add a test that one company's search never returns another company's passage.
```

### 🧠 AI-free challenge (20 minutes, every AI app closed)

The instructor shows a failing test's output. Find the cause from the output and your own code alone.

### 🎙️ Defence rehearsal

In pairs, take turns: show it working, follow one tool from its input schema through the tenant context to the data and back, explain one tenant-isolation decision, and name one change you made to what Claude proposed ([SUBMITTING, section 10](../../SUBMITTING.md#10-defend-your-project)). Your partner asks one question a grader would. You record the real defence at home, in one take.

## Done today when

Tick each box before you leave. A box you can't tick is the first thing you do at home.

- [ ] Answers cite document and line, and abstain below your threshold
- [ ] One company's search never returns another company's passage
- [ ] You found a failing test's cause from its output alone
- [ ] The work-checker skill has checked each step you worked on (`Use the work-checker skill to check my step NN before I commit.`)
- [ ] Today's work committed and pushed in GitHub Desktop

**Commit before you leave.** Ask the work-checker skill, in your step's thread, to check each step you worked on; anything it lists that you finish at home is fine. Then review **Changes** in GitHub Desktop, make one commit for today's work, naming the steps in its summary, and push. You tag a step `step-NN-done` when it is finished, usually at home.

## Home work after class 7

Plan about 3 to 5 hours, plus defence 2. Short of time? See [what to cut first](../semester-edition.md#your-home-work-budget). Each prompt below is exact: copy it as it is.

**1. Finish the work.** Step 08: instruction 6 (admin documents), instruction 7 (the question set in CI), instruction 8 (indexes, cost, deploy and test), a second AI's review, **the defence**, screenshots, tag `step-08-done` and push.

**2. Practice questions,** on its own page: [step 8](https://panaversity.github.io/learn-mcp/practice/step-08.html). Answer each one on your own first, then read the answer and the reasons. At the end, copy the `Practice:` line into the step's `NOTES.md`.

Or answer them in the **chat tab** of Claude Desktop with the practice-questions skill, when you want to ask about an answer. Each is shown one at a time; answer it on your own first, then Claude tells you if you were right, explains why, and answers your questions. At the end it gives you each step's `Practice:` line for its `NOTES.md`, which step 22's scorer reads.

```text
Practice questions for class 7.
```

Want more? The book's own lesson quizzes for the same steps:

```text
Use the practice-questions skill for the book's questions for step 08.
```

**3. Your notes and reflection.** Fill in each step's `NOTES.md` ([the layout](../notes-template.md)): the live `/mcp` URL first, your route and your hours, what the step asks for in it, and your reflection last: what you learned, what was hard and how you got past it, and what you will learn next on your own.

**4. Check each step before you commit it,** in that step's thread in your Claude project. Fix what it lists, then commit, tag the finished step `step-NN-done` and push in GitHub Desktop:

```text
Use the work-checker skill to check my step 08 before I commit.
```

**5. Read for the next class:** the lessons under **Before class** on [class 8](class-08.md)'s page.

**6. Submit milestone 2,** last, once everything above is committed, tagged and pushed: update the [form](https://forms.gle/u1m8F7UjDJxk3J9M6) with your fork's URL, `8` as the last step you completed and step 08's live `/mcp` URL, and your defence video's link ([SUBMITTING, section 8](../../SUBMITTING.md#8-submit-your-work)).

**Claude plan:** Claude Pro (Claude Code). Workers AI's daily free allowance covers small documents. **Free route:** run the question set in CI with a deterministic stand-in embedder, and save the free allowance for real runs.

---

← [Class 6](class-06.md) · [All classes](README.md) · [Class 8](class-08.md) →
