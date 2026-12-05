https://learn-mcp-step-03.areebazafar715.workers.dev/mcp

# Step 03 notes

## Why MCP prompts are rarely used today

Prompts are still in the MCP spec and are not deprecated, but they are
user-controlled: a person has to pick one, often from a slash menu. Few clients
surface them, the model does not choose them, and a reusable procedure written
as a prompt is only useful if each client exposes it. Step 03 keeps
`summarize_notes` small for that reason.

## How a skill served over MCP differs (step 10)

- **Who picks it.** A prompt is picked by the user. A skill is chosen by the
  model from its description when a task matches it, and the client checks the
  skill and may ask the user to approve it, then asks again when the skill's
  text changes.
- **When it loads.** A prompt is inserted as a message when the user selects
  it. A skill lists short metadata first and loads its full instructions only
  when needed (progressive disclosure), through `skills/list`, `skills/get`
  and `resources/read`.
- **Why that works better across clients.** The skill lives on the server and
  is versioned next to the tools it describes, so one update reaches every
  connected client that supports the extension and users install nothing.
  Skills over MCP is still a Beta extension: Claude has public beta support
  from 24 November 2026, ChatGPT has partial support, so check the client
  support matrix. Where a client does not support the extension, the tools
  still work.

## Tool, resource or prompt?

| Feature | Primitive | Why |
| --- | --- | --- |
| `list_notes` | Tool | The model decides when to browse or filter. It takes `customer`, `limit` and `sort` and returns summaries plus the IDs that later tool calls need. `resources/list` is the host's attach list, has no filters, and shows at most 100 recent notes, so it cannot replace this. |
| `get_note` | Tool | The model decides when to read one note's full text by ID. A resource read is application-controlled, so the model cannot rely on it. This also keeps notes readable in clients that expose tools but not resources. |
| `create_note` | Tool | It writes to KV, changes state and returns the new ID. Resources are read-only and prompts send messages; neither can create a note. |
| `delete_note` | Tool | It is a destructive state change, so it belongs in a tool. User confirmation is a separate security safeguard covered later in step 16. |
| `note://{id}` | Resource | A note is read-only data at a stable address, chosen by the host or user to attach. `resources/list` shows up to 100 recent notes, and `resources/read` returns any known note's text; a missing note is a protocol not-found error. |
| `summarize_notes` | Prompt | A named message template the user picks to start a repeatable task. It does no work itself; it tells the model to use `list_notes`, `get_note` and `note://<id>`. The optional tag only steers the model's focus and is not stored. |

Resource list-changed notifications are not a fourth primitive. They are MCP
notifications (`notifications/resources/list_changed`) that tell clients the
resource list changed, sent through the handler's `notify` controls after a
successful `create_note` or `delete_note`. They reach only an open
`subscriptions/listen` stream on the same handler and isolate, and they are a
best-effort hint: `resources/list` and `resources/read` always re-read KV.

**Should anything move?** No. The duplication between the tools and the
resource is deliberate: the model controls the tools, while the host or user
controls the resource, and the step wants the same data reachable all three
ways. Clients that do not show resources still get `get_note`, and the
resource still lets a person attach a note without asking the model. The one
future evolution is not a move: in step 10 a skill can carry a richer reusable
procedure, while `summarize_notes` stays a small user-picked prompt.

## Deployment

- Worker: `learn-mcp-step-03`
- Endpoint: `https://learn-mcp-step-03.areebazafar715.workers.dev/mcp`
- KV binding: `NOTES`
- KV namespace ID: `2b54241037e64931ba716e74d284767c`
- Deployment Version ID: `0e8fcee0-5d6f-45b6-8b6e-b650b4875da0`

## Testing

- Automated tests: 22/22 passed.
- Typecheck: passed.
- MCP Inspector: all four tools were visible and `list_notes` executed successfully. The `note://{id}` resource template was visible and a resource read succeeded. `summarize_notes` was visible and retrieved successfully.
- Claude Desktop: connection and tool execution succeeded. Prompt execution was unavailable in the tested interface, so the MCP prompt was not run there.
- ChatGPT: connection and tool execution succeeded. No MCP prompt execution is claimed there.

## Evidence

- `claude.png`
- `chatgpt.png`
- `inspector-resources.png`
- `inspector-prompts.png`

## Reflection

**Learned:** I learned that MCP tools, resources, and prompts have different
responsibilities. Tools let the model perform actions, resources let the host
provide readable data, and prompts give users reusable instructions. I also
learned that client support for these primitives can differ.

**Hard:** Understanding why a resource URI was failing in MCP Inspector was
challenging. I resolved it by selecting the listed resource directly and
successfully reading the note.

**Next on my own:** I want to explore how MCP clients handle prompts and
resources differently, and learn more about building MCP servers with
authentication in Step 04.
