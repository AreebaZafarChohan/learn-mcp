# Bad tool vs good tool: `save` and `create_note`

Prompt 6 asks for a deliberately bad tool in a separate file. The bad version lives in
[`src/bad-tool.ts`](src/bad-tool.ts) and is **not registered** by `src/server.ts`, so the
production server still exposes only the four notes tools. This note compares it with the
real `create_note` tool.

## The two definitions

### Bad: `save`

```typescript
server.registerTool(
  "save",
  {
    inputSchema: z.object({
      data: z.string().optional(),
    }),
  },
  async ({ data }) => ({
    content: [{ type: "text", text: data ? "Saved." : "ok" }],
  }),
);
```

### Good: `create_note`

```typescript
server.registerTool(
  "create_note",
  {
    title: "Create note",
    description:
      "Create a note about a customer and return the new note, including its ID. " +
      "Use it when the user asks to record, save or add a note. It does not update " +
      "or replace an existing note.",
    inputSchema: z.object({
      customer: z.string().trim().min(1).max(120).describe("The customer or account…"),
      body: z.string().trim().min(1).max(2000).describe("The note text…"),
    }),
    outputSchema: z.object({ note: noteSchema }),
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  async ({ customer, body }) => {
    // … stores the note in KV and returns the new note plus its ID …
  },
);
```

## What makes the bad version bad

| Design choice | `save` | `create_note` | Why it matters |
| --- | --- | --- | --- |
| **Name** | `save` — generic and says nothing about notes | `create_note` — uses the words a user is likely to say | Clients may search tool names for words from the request. `save` can match saving anything, or nothing. |
| **Description** | Missing | Says what it does, when to use it, what it returns, and what it does **not** do | The description is the model's contract. With no description, the model has to guess from the name and schema alone. |
| **Schema** | One optional string (`data?`), so `{}` is valid | Requires `customer` and `body`, trims them, and caps their length | A loose schema lets empty or malformed calls through, then forces the model to invent a shape for `data`. |
| **Output** | No output schema; returns `"Saved."` or `"ok"` | Returns `{ note: { id, customer, body, createdAt } }` plus a text summary with the ID | The model needs the ID to call `get_note` or `delete_note` later. A bare success gives it nothing to reference. |
| **Annotations** | None | `readOnlyHint: false`, `destructiveHint: false` | Hosts use annotations for permission and confirmation UI. Unset hints are treated conservatively. |
| **Errors** | No error design | Validation messages name the problem and the next step; KV failures are retryable | Recoverable errors let the model correct itself instead of ending the turn. |

## Why the good version gets called correctly more often

1. **The name is a search key.** `create_note` contains the user's likely words
   ("create", "note"), so tool search and the model can find it. `save` is a generic verb
   that could belong to any product.
2. **The description removes ambiguity.** It says when to use the tool, what it returns,
   and that it does not update an existing note. `save` leaves all of that unstated, so
   the model may pick it for reading, updating, or saving something unrelated.
3. **The schema prevents bad calls early.** `customer` and `body` are required and
   bounded, so a call cannot silently create an empty note. `save` accepts `{}` and makes
   the model guess what belongs in `data`.
4. **The output supports the next step.** Returning the new note's ID lets the model
   follow up without asking the user or listing everything again. `"ok"` and `"Saved."`
   break that chain.
5. **The annotations match the side effect.** The host knows `create_note` writes but is
   not destructive, so it can choose the right permission prompt. The bad tool gives the
   host nothing to work with.

The bad tool is intentionally kept out of `src/server.ts`. To try it, register
`registerBadNoteTool` on a scratch server; never add it to the production `createServer`
function.
