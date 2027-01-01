https://learn-mcp-step-11.princesschohan755.workers.dev/mcp

# Step 11 - Per-User State with Durable Objects

**Deployed Worker:** https://learn-mcp-step-11.princesschohan755.workers.dev
**MCP endpoint:** https://learn-mcp-step-11.princesschohan755.workers.dev/mcp
**Deployed version ID:** `d5c8d652-74c9-42e6-be18-b8b687c6abca`

Route: On my own
Hours: in class ___ • at home ___ • total ___

## What I built and how to run it

- `src/user-state.ts` — `UserState` Durable Object, one per signed-in user (`org:<orgId>:user:<userId>` from `tenantUserObjectName` in `src/tenancy.ts`). Holds the draft order, the per-user write-call log, and a 24-hour draft-expiry alarm. All RPC methods are serialized through a mutex, so the rate-limit check-and-record is atomic.
- `src/draft-schemas.ts` + `src/server.ts` — four draft tools: `add_to_draft`, `view_draft`, `clear_draft`, `submit_draft`. `submit_draft` validates the draft and calls the existing `createOrder`, clearing the draft only after the order is saved.
- `enforceWriteRateLimit` in `src/server.ts` — at most 20 write-tool calls per user per minute, checked at the start of every write tool (`create_order`, `update_company_settings`, `update_company_playbook`, `invite_member`, `remove_member`, `add_policy_document`, `add_to_draft`, `clear_draft`, `submit_draft`), with a recoverable error giving retry-after seconds.
- `cloudflare.config.ts` — `USER_STATE` binding (`worker: "learn-mcp-step-11"`, `exportName: "UserState"`) and `exports.UserState = exports.durableObject({ storage: "sqlite" })`.
- Run locally: `npm install`, `npm run dev`; verify: `npm run typecheck`, `npm test`; deploy: `npm run deploy`.

## Verification done

- `npm run typecheck` — PASS.
- `npm test` — PASS (981 passed, 6 skipped, 10 todo), including `test/user-state.test.ts` (20 simultaneous `check_write_limit` calls allowed, 21st refused with `retryAfterMs`), `test/user-state-naming.test.ts` (cross-tenant object naming), and `test/stateless.test.ts` / `test/tenancy/identity.test.ts` (tool list, annotations, identity fields).
- Deployed `BETTER_AUTH_SECRET` verified via `npx cf workers secrets list`.
- Durable Object namespace verified via `npx cf durable-objects namespaces list`: `learn-mcp-step-11_UserState`, class `UserState`, `use_sqlite: true`.
- `POST /mcp` without a token returns `401` (auth gate active).

## Client evidence

- **Claude Desktop** (`claude.png`): draft built over several messages (C-001, P-001 × 2, P-002 × 3, date 2026-12-30), submitted → order ID `SO-2026-0051` returned, `view_draft` → `null` (draft cleared). Rate-limit: 22 sequential calls all succeeded (client sends them one at a time, window refills). See also `test/user-state.test.ts` (20 simultaneous allowed, 21st refused with `retryAfterMs`).
- **ChatGPT** (`chatgpt.png`): same flow — draft built over messages, submitted → order ID `SO-2026-0051`, `view_draft` → `null`. Rate-limit: 22 sequential calls all succeeded; client cap hit at 18/22 in the first run, second run completed 22/22. Live rate-limit error text not captured (client limitation); unit test proves the limit.
- **Rate-limit evidence:** `src/server.ts` `enforceWriteRateLimit` is called at the start of all 9 write tools (`create_order`, `update_company_settings`, `update_company_playbook`, `invite_member`, `remove_member`, `add_policy_document`, `add_to_draft`, `clear_draft`, `submit_draft`). `test/user-state.test.ts` PASS: 20 simultaneous `check_write_limit` calls allowed, 21st refused with `retryAfterMs`. README documents that some clients send "parallel" calls sequentially while the 60s window refills.
- Deployed `/mcp`: `https://learn-mcp-step-11.princesschohan755.workers.dev/mcp` (401 without token). DO namespace: `learn-mcp-step-11_UserState` (class `UserState`, sqlite).

## My decisions

1. I chose Cloudflare Durable Objects for per-user draft state because the MCP Worker is stateless, and draft orders need to persist across multiple messages and tool calls.

2. I used the verified company ID and user ID to name each Durable Object (`org:<orgId>:user:<userId>`). This keeps each user's state isolated across companies and prevents tenant identity from being controlled by tool inputs.

3. I used a mutex to serialize Durable Object operations so simultaneous write calls cannot bypass the rate-limit check through race conditions.

4. I implemented a limit of 20 write-tool calls per user per minute. I kept the rate-limit check at the start of every write tool, not only the draft tools.

5. I decided that `submit_draft` should clear the draft only after `createOrder` successfully saves the order. Testing showed that a failed submission should leave the draft intact.

6. I used a 24-hour alarm to automatically clear drafts that remain untouched, avoiding abandoned draft data staying indefinitely.

7. I kept final business orders in Neon and temporary draft state and rate-limit tracking in Durable Objects, because they serve different purposes.

8. I treated the live rate-limit test honestly: Claude and ChatGPT executed calls sequentially, so the live test did not trigger the limit. I used the passing simultaneous-call unit test as evidence instead.

## Practice

Practice: [your answers, given before you saw the key]

## Reflection

- What I learned: I learned how Durable Objects help keep a user's draft safe between messages, instead of losing it after every request. I also understood why keeping each company's data separate is so important.
- What was hard, and how I got past it: The most challenging part was getting the live setup and testing right. I faced issues with missing customer data and the rate-limit test, but I worked through them and used unit tests to verify the rate-limit behaviour when the clients couldn't trigger it.
- What I will learn next on my own: Next, I want to learn more about Cloudflare Queues and how they can help process background tasks without making users wait.
