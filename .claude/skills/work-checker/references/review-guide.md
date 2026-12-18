# The AI half: what to review

Work through the parts that fit the step, after the code half has run. For every finding, give the **quote**, the **file and line**, and **what the learner should check**. Write likely causes as guesses ("Likely because…; check…"). Read the rules from the step's README and `AGENTS.md` every time, never from memory.

## Always

- **Each code exception.** Open the file and line and say what you see. A rule hit can be a false alarm (a constant `Map`, an ID field that isn't a tool's input): say which it looks like, and leave the call to the learner.
- **The Submission checklist, item by item.** For each item, find the evidence in the files and quote it: a test name, a line in `NOTES.md`, a section of `TENANCY.md` or `SECURITY.md`, a migration. Mark it *evidence found*, *evidence missing* or *can't tell from the files*. Never tick it for the learner.
- **NOTES.md in the learner's own words.** The explanation of what they built, the choices they made and how to run it. Flag text that reads as pasted from Claude (the step asks for their words), quoting it.

## Where the company comes from (from step 4)

- Trace one tool from its input schema to the data. The company (`orgId`), user and role must come from the verified token through the tenant module, never from tool input, a header the client sets, or a previous request. Quote the line where the tenant is resolved.
- Membership and role are re-checked against the database on every request (from step 7). Quote the check.
- Keys, Durable Object names, cache entries and log fields start with the company (`org:<orgId>:...`) and are built with the tenant helper. Quote one, and flag any built by hand.

## The database (from step 5)

- Every business table carries `org_id`, and from step 6 has row-level security **forced**, with `USING` and `WITH CHECK` on `current_setting('app.tenant_id', true)`. Quote the policy for one table, and list any table without one.
- The company is set per transaction with `set_config(..., true)` through one helper. Flag any query that runs outside it.
- SQL is fixed and parameterized behind named tools: flag any string-built SQL or a tool that runs model-written SQL.
- The Worker reaches Neon only through Hyperdrive (from step 7), with caching off, and holds no connection string.

## Tests

- The cross-tenant suite (from step 7) acts as another company and expects a refusal or nothing back. Quote one test's arrange and assert lines. Flag a "cross-tenant" test that only checks the happy path, or that sets the company from its own input.
- From step 12, a removal or demotion mid-run is tested where the step asks (authority at run time).
- Tests that pass because they test nothing: empty bodies, `expect(true)`, mocks of the thing under test, skipped tests (`.skip`, `.only`).

## Tools (every step)

- Names, descriptions and schemas are written for the model: clear, specific, with tight inputs (required fields, enums, length limits). Quote one that is vague.
- Annotations are right: `readOnlyHint` on reads, `destructiveHint` on deletes. Destructive or money-spending tools confirm through elicitation from step 16 (sealed `requestState` bound to company, user, tool, arguments and expiry, with the two-call fallback).
- Errors are clear and recoverable, and results are small: paginated and summarized.

## Background work (steps 11 to 15)

- Every queue message, Workflow run, task and event carries the tenant envelope (`orgId`, `userId`, `requestId`), and the handler re-checks the user's current membership and role right before each consequential action. Quote the re-check.
- Queue consumers are idempotent, with a dead-letter queue.

## Steps 22 to 24

- Work marked "without AI" in the checklist: you can't tell how it was written; say so, and don't judge it.
- Every score matches its screenshot or the scorer's output: compare the numbers and quote both.
- Never open the mocks or the sample exam to check anything.

## Write-up rules

- Quotes are word for word, with file and line. If you can't find the words, it's a question.
- No grade, no "this will pass", no fixes. Leads, quotes and questions only.
