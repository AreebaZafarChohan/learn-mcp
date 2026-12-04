https://learn-mcp-step-02.areebazafar715.workers.dev/mcp

# Step 02: Designing Good Tools

## Deployment

- Worker: `learn-mcp-step-02`
- MCP endpoint: `https://learn-mcp-step-02.areebazafar715.workers.dev/mcp`
- KV binding: `NOTES`

## Prompt 7 manual client testing

Completed on 2026-12-04 in Claude (claude.ai / Claude Desktop) and ChatGPT (custom MCP connector), both pointed at the deployed `/mcp` endpoint above.

Results: **Claude 5/5 successful** and **ChatGPT 5/5 successful**. In each client the model picked the correct notes tool for every prompt and completed the full flow:

- `create_note`
- `list_notes`
- `list_notes` with oldest-first sorting
- `get_note`
- `delete_note`

Both test notes were deleted successfully. No tool-name or description changes were needed.

| # | Prompt (typed as a user would, no tool names) | Tool exercised | Claude | ChatGPT |
| --- | --- | --- | --- | --- |
| 1 | Add a note for Karachi Foods: Ali wants a price list on Friday. | `create_note` | Passed | Passed |
| 2 | What notes do we have for Karachi Foods? | `list_notes` (customer filter) | Passed | Passed |
| 3 | Show me the oldest notes first. | `list_notes` (`sort: "oldest"`) | Passed | Passed |
| 4 | What does the note with ID `<note-id>` say? | `get_note` | Passed | Passed |
| 5 | Delete the note with ID `<note-id>`. | `delete_note` | Passed | Passed |

For prompts 4 and 5, `<note-id>` was replaced with the ID returned by prompt 1 in the same client.

Evidence visible in the screenshots:

- Claude created note `note_657d05f1c204434ab745404f8081e1da` for Karachi Foods, then listed, read and deleted it.
- ChatGPT created note `note_ed7effac35b74c43bab8c94244eb3958` for Karachi Foods, then listed it, read it and deleted it.

## Screenshots

The required screenshots are saved in this step folder:

- `claude.png` — Claude showing the `get_note` request and response for note `note_657d05f1c204434ab745404f8081e1da`, followed by the successful `delete_note` confirmation.
- `chatgpt.png` — ChatGPT showing "Note added successfully" with note ID `note_ed7effac35b74c43bab8c94244eb3958`, followed by the Karachi Foods list result and "Total notes: 1".

The original numbered images remain in `assets/img/`:

- `claude1.png`, `claude2.png`, `claude3.png`
- `chatgpt1.png`, `chatgpt2.png`, `chatgpt3.png`, `chatgpt4.png`

`claude.png` is an exact copy of `claude3.png`. `chatgpt.png` is a crop of `chatgpt2.png` with the browser chrome, taskbar and left sidebar removed; the originals were left unchanged.

### Reflection

1. **What I learned:** I learned how to design a good MCP tool and how to verify that it works correctly.

2. **What was difficult:** The step was not particularly difficult overall. However, I initially struggled a little to find and connect the tools in MCP Inspector. Once I figured out where to find them, the process became easier.

3. **What I will learn next:** I want to explore MCP tool design and development in much greater depth. I'm genuinely enjoying this learning process and would love to understand how everything works under the hood.
