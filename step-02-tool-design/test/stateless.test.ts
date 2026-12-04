import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import {
  createExecutionContext,
  env,
  waitOnExecutionContext,
} from "cloudflare:test";
import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import worker from "../src/index";

const MCP_URL = new URL("http://localhost/mcp");

type StoredNote = {
  id: string;
  customer: string;
  body: string;
  createdAt: string;
};

type StoredMetadata = {
  customer: string;
  preview: string;
  createdAt: string;
};

type StructuredNote = {
  id: string;
  customer: string;
  body: string;
  createdAt: string;
};

type StructuredNoteSummary = {
  id: string;
  customer: string;
  preview: string;
  createdAt: string;
};

/**
 * Sends the client's HTTP requests through the Worker's `fetch` export.
 *
 * A deployed Worker always receives a `Host` header, which the MCP handler
 * validates; a request built inside the test runtime does not, so the test
 * sets it to the same localhost hostname used in the URL.
 */
async function fetchWorker(
  input: RequestInfo | URL,
  init?: RequestInit,
): Promise<Response> {
  const request = new Request(input, init);
  request.headers.set("host", "localhost");

  const ctx = createExecutionContext();
  const response = await worker.fetch(
    request as Request<unknown, IncomingRequestCfProperties>,
    env,
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return response;
}

async function connect(): Promise<Client> {
  const client = new Client({ name: "learn-mcp-step-02-test", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(MCP_URL, {
    fetch: fetchWorker,
  });
  await client.connect(transport);
  return client;
}

let client: Client | undefined;

beforeAll(async () => {
  client = await connect();
});

afterAll(async () => {
  await client?.close();
});

function mcpClient(): Client {
  if (!client) throw new Error("MCP client is not connected.");
  return client;
}

type ToolResult = Awaited<ReturnType<Client["callTool"]>>;

function textOf(result: ToolResult): string {
  const block = result.content.find((item) => item.type === "text");
  return block?.type === "text" ? block.text : "";
}

function structuredOf(result: ToolResult): Record<string, unknown> {
  const value = result.structuredContent;
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("Expected object structured content.");
  }
  return value as Record<string, unknown>;
}

function noteFrom(result: ToolResult): StructuredNote {
  const note = structuredOf(result).note;
  if (typeof note !== "object" || note === null) {
    throw new Error("Expected structured content to include a note.");
  }
  return note as StructuredNote;
}

function notesFrom(result: ToolResult): StructuredNoteSummary[] {
  const notes = structuredOf(result).notes;
  if (!Array.isArray(notes)) {
    throw new Error("Expected structured content to include notes.");
  }
  return notes as StructuredNoteSummary[];
}

function extractNoteId(text: string): string {
  const match = text.match(/note_[0-9a-f]{32}/);
  if (!match) throw new Error(`No note ID found in text: ${text}`);
  return match[0];
}

async function callTool(
  name: string,
  args: Record<string, unknown>,
): Promise<ToolResult> {
  return mcpClient().callTool({ name, arguments: args });
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function createTestNote(
  customer: string,
  body: string,
): Promise<{ id: string; text: string; note: StructuredNote }> {
  const result = await callTool("create_note", { customer, body });
  expect(result.isError).toBeFalsy();
  const text = textOf(result);
  const note = noteFrom(result);
  expect(note.id).toBe(extractNoteId(text));
  return { id: note.id, text, note };
}

async function clearNotes(): Promise<void> {
  let cursor: string | undefined;

  do {
    const page = await env.NOTES.list({
      prefix: "note:",
      ...(cursor !== undefined ? { cursor } : {}),
    });

    await Promise.all(page.keys.map((key) => env.NOTES.delete(key.name)));

    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor !== undefined);
}

beforeEach(clearNotes);

afterEach(() => {
  vi.restoreAllMocks();
});

describe("learn-mcp-step-02 MCP server", () => {
  it("advertises the four notes tools with tight input schemas", async () => {
    const { tools } = await mcpClient().listTools();
    const byName = new Map(tools.map((tool) => [tool.name, tool]));

    expect([...byName.keys()].sort()).toEqual([
      "create_note",
      "delete_note",
      "get_note",
      "list_notes",
    ]);

    for (const tool of tools) {
      expect(tool.description?.length ?? 0).toBeGreaterThan(0);
      expect(tool.title?.length ?? 0).toBeGreaterThan(0);
      expect(tool.outputSchema).toBeDefined();
    }

    expect(byName.get("list_notes")?.title).toBe("List notes");
    expect(byName.get("get_note")?.title).toBe("Get note");
    expect(byName.get("create_note")?.title).toBe("Create note");
    expect(byName.get("delete_note")?.title).toBe("Delete note");

    expect(byName.get("list_notes")?.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
    });
    expect(byName.get("get_note")?.annotations).toMatchObject({
      readOnlyHint: true,
      destructiveHint: false,
    });
    expect(byName.get("create_note")?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: false,
    });
    expect(byName.get("delete_note")?.annotations).toMatchObject({
      readOnlyHint: false,
      destructiveHint: true,
    });

    expect(byName.get("list_notes")?.inputSchema.required ?? []).toEqual([]);
    expect(byName.get("get_note")?.inputSchema.required).toEqual(["id"]);
    expect(byName.get("create_note")?.inputSchema.required).toEqual([
      "customer",
      "body",
    ]);
    expect(byName.get("delete_note")?.inputSchema.required).toEqual(["id"]);
  });

  it("creates a note, stores it in KV, and reads it back", async () => {
    const customer = "Karachi Foods";
    const body = "Called Ali; wants a price list on Friday.";

    const created = await callTool("create_note", { customer, body });
    expect(created.isError).toBeFalsy();

    const createdText = textOf(created);
    expect(createdText).toContain("Created note");
    expect(createdText).toContain(customer);

    const id = extractNoteId(createdText);
    expect(id).toMatch(/^note_[0-9a-f]{32}$/);

    const createdNote = noteFrom(created);
    expect(createdNote.id).toBe(id);
    expect(createdNote).toMatchObject({ customer, body });
    expect(Number.isNaN(Date.parse(createdNote.createdAt))).toBe(false);

    const stored = await env.NOTES.get<StoredNote>(`note:${id}`, "json");
    expect(stored).toMatchObject({ id, customer, body });
    expect(Number.isNaN(Date.parse(stored?.createdAt ?? ""))).toBe(false);

    const withMetadata = await env.NOTES.getWithMetadata<StoredNote, StoredMetadata>(
      `note:${id}`,
      "json",
    );
    expect(withMetadata.value).toMatchObject({ id, customer, body });
    expect(withMetadata.metadata?.customer).toBe(customer);
    expect(withMetadata.metadata?.preview).toContain("Called Ali");

    const got = await callTool("get_note", { id });
    expect(got.isError).toBeFalsy();
    const gotText = textOf(got);
    expect(gotText).toContain(id);
    expect(gotText).toContain(customer);
    expect(gotText).toContain(body);
    expect(noteFrom(got)).toEqual(createdNote);
  });

  it("lists summaries, filters by customer, sorts the scanned notes, and applies the limit", async () => {
    const first = await createTestNote(
      "Karachi Foods",
      "Called Ali; wants a price list on Friday.",
    );
    await delay(20);
    const second = await createTestNote(
      "Karachi Foods",
      "Asked about delivery times for next week.",
    );
    await delay(20);
    const third = await createTestNote(
      "Lahore Retail",
      "Wants a quote for ten units.",
    );

    const all = await callTool("list_notes", {});
    expect(all.isError).toBeFalsy();
    const allText = textOf(all);
    expect(allText).toContain("Showing 3 matching notes.");
    expect(allText).toContain(first.id);
    expect(allText).toContain(second.id);
    expect(allText).toContain(third.id);
    expect(allText.indexOf(third.id)).toBeLessThan(allText.indexOf(second.id));
    expect(allText.indexOf(second.id)).toBeLessThan(allText.indexOf(first.id));

    const allNotes = notesFrom(all);
    expect(allNotes).toHaveLength(3);
    expect(structuredOf(all)).toMatchObject({
      totalMatched: 3,
      scannedAll: true,
    });

    const karachi = await callTool("list_notes", { customer: "karachi foods" });
    expect(karachi.isError).toBeFalsy();
    const karachiText = textOf(karachi);
    expect(karachiText).toContain("Showing 2 matching notes.");
    expect(karachiText).toContain(first.id);
    expect(karachiText).toContain(second.id);
    expect(karachiText).not.toContain(third.id);
    expect(notesFrom(karachi).map((note) => note.id)).toEqual([second.id, first.id]);

    const oldest = await callTool("list_notes", {
      customer: "Karachi Foods",
      sort: "oldest",
    });
    expect(oldest.isError).toBeFalsy();
    const oldestText = textOf(oldest);
    expect(oldestText.indexOf(first.id)).toBeLessThan(oldestText.indexOf(second.id));
    expect(notesFrom(oldest).map((note) => note.id)).toEqual([first.id, second.id]);

    const limited = await callTool("list_notes", { limit: 2 });
    expect(limited.isError).toBeFalsy();
    expect(textOf(limited)).toContain("Showing 2 of 3 matching notes.");
    expect(notesFrom(limited)).toHaveLength(2);
    expect(structuredOf(limited)).toMatchObject({
      totalMatched: 3,
      scannedAll: true,
    });
  });

  it("returns a preview in list results and the full body from get_note", async () => {
    const body = "A".repeat(200);
    const created = await createTestNote("Preview Test", body);

    const listed = await callTool("list_notes", { customer: "Preview Test" });
    expect(listed.isError).toBeFalsy();
    const listText = textOf(listed);
    expect(listText).toContain(created.id);
    expect(listText).not.toContain(body);
    expect(listText).toContain(`${"A".repeat(77)}...`);

    const listedNotes = notesFrom(listed);
    expect(listedNotes).toHaveLength(1);
    expect(listedNotes[0]).toMatchObject({
      id: created.id,
      preview: `${"A".repeat(77)}...`,
    });
    expect(listedNotes[0].preview).not.toBe(body);

    const got = await callTool("get_note", { id: created.id });
    expect(got.isError).toBeFalsy();
    expect(textOf(got)).toContain(body);
    expect(noteFrom(got).body).toBe(body);
  });

  it("deletes a note, removes it from KV, and reports it as missing afterwards", async () => {
    const created = await createTestNote("Delete Test", "This note will be deleted.");

    const deleted = await callTool("delete_note", { id: created.id });
    expect(deleted.isError).toBeFalsy();
    const deletedText = textOf(deleted);
    expect(deletedText).toContain("Deleted note");
    expect(deletedText).toContain(created.id);
    expect(deletedText).toContain("Delete Test");

    expect(structuredOf(deleted).deleted).toBe(true);
    const deletedNote = noteFrom(deleted);
    expect(deletedNote.id).toBe(created.id);
    expect(deletedNote.customer).toBe("Delete Test");
    expect(deletedNote.body).toBe("This note will be deleted.");

    expect(await env.NOTES.get(`note:${created.id}`)).toBeNull();

    const got = await callTool("get_note", { id: created.id });
    expect(got.isError).toBe(true);
    expect(textOf(got)).toContain(`Note ${created.id} not found`);
    expect(textOf(got)).toContain("list_notes");
    expect(got.structuredContent).toBeUndefined();

    const listed = await callTool("list_notes", { customer: "Delete Test" });
    expect(textOf(listed)).toContain("No notes found.");
  });

  it("returns recoverable errors for missing notes and keeps serving", async () => {
    const missing = `note_${"0".repeat(32)}`;

    const got = await callTool("get_note", { id: missing });
    expect(got.isError).toBe(true);
    expect(textOf(got)).toContain(`Note ${missing} not found`);
    expect(textOf(got)).toContain("list_notes");
    expect(got.structuredContent).toBeUndefined();

    const deleted = await callTool("delete_note", { id: missing });
    expect(deleted.isError).toBe(true);
    expect(textOf(deleted)).toContain(`Note ${missing} not found`);
    expect(textOf(deleted)).toContain("nothing was deleted");
    expect(textOf(deleted)).toContain("list_notes");
    expect(deleted.structuredContent).toBeUndefined();

    // The hint points at a tool that still works after the error.
    const listed = await callTool("list_notes", {});
    expect(listed.isError).toBeFalsy();
    expect(textOf(listed)).toContain("No notes found.");
  });

  it("rejects invalid input with actionable messages and keeps serving", async () => {
    const badId = await callTool("get_note", { id: "not-a-note-id" });
    expect(badId.isError).toBe(true);
    expect(textOf(badId)).toContain("Note IDs look like");
    expect(textOf(badId)).toContain("list_notes");

    const blankCustomer = await callTool("create_note", {
      customer: "   ",
      body: "hello",
    });
    expect(blankCustomer.isError).toBe(true);
    expect(textOf(blankCustomer)).toContain("Customer is required");

    const longBody = await callTool("create_note", {
      customer: "X",
      body: "a".repeat(2001),
    });
    expect(longBody.isError).toBe(true);
    expect(textOf(longBody)).toContain("2,000 characters or fewer");

    const badLimit = await callTool("list_notes", { limit: 51 });
    expect(badLimit.isError).toBe(true);
    expect(textOf(badLimit)).toContain("Limit must be 50 or fewer");

    const badSort = await callTool("list_notes", { sort: "recent" });
    expect(badSort.isError).toBe(true);
    expect(textOf(badSort)).toContain("Sort must be 'newest' or 'oldest'");

    const stillWorks = await callTool("list_notes", {});
    expect(stillWorks.isError).toBeFalsy();
    expect(structuredOf(stillWorks)).toMatchObject({
      notes: [],
      totalMatched: 0,
      scannedAll: true,
    });
  });

  it("returns a recoverable error when KV fails", async () => {
    const getSpy = vi
      .spyOn(env.NOTES, "get")
      .mockRejectedValue(new Error("KV unavailable"));

    const readResult = await callTool("get_note", {
      id: `note_${"0".repeat(32)}`,
    });
    expect(readResult.isError).toBe(true);
    expect(textOf(readResult)).toContain("Could not read note");
    expect(textOf(readResult)).toContain("Try again");
    expect(textOf(readResult)).not.toContain("KV unavailable");
    getSpy.mockRestore();

    const putSpy = vi
      .spyOn(env.NOTES, "put")
      .mockRejectedValue(new Error("KV unavailable"));

    const writeResult = await callTool("create_note", {
      customer: "Storage Test",
      body: "This write should fail.",
    });
    expect(writeResult.isError).toBe(true);
    expect(textOf(writeResult)).toContain("Could not save the note");
    expect(textOf(writeResult)).toContain("Try again");
    expect(textOf(writeResult)).not.toContain("KV unavailable");
    putSpy.mockRestore();
  });

  it("returns a recoverable error when list_notes cannot read KV", async () => {
    const listSpy = vi
      .spyOn(env.NOTES, "list")
      .mockRejectedValue(new Error("KV unavailable"));

    const result = await callTool("list_notes", {});
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain("Could not read notes from storage");
    expect(textOf(result)).toContain("Try again");
    expect(textOf(result)).not.toContain("KV unavailable");
    expect(result.structuredContent).toBeUndefined();
    listSpy.mockRestore();
  });

  it("returns a recoverable error when delete_note cannot read the note from KV", async () => {
    const created = await createTestNote(
      "Delete Read Failure",
      "This note should survive a failed read.",
    );

    const getSpy = vi
      .spyOn(env.NOTES, "get")
      .mockRejectedValue(new Error("KV unavailable"));

    const result = await callTool("delete_note", { id: created.id });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(`Could not delete note ${created.id}`);
    expect(textOf(result)).toContain("Try again");
    expect(textOf(result)).not.toContain("KV unavailable");
    expect(result.structuredContent).toBeUndefined();
    getSpy.mockRestore();
  });

  it("returns a recoverable error when delete_note cannot delete from KV", async () => {
    const created = await createTestNote(
      "Delete Write Failure",
      "This note should survive a failed delete.",
    );

    const deleteSpy = vi
      .spyOn(env.NOTES, "delete")
      .mockRejectedValue(new Error("KV unavailable"));

    const result = await callTool("delete_note", { id: created.id });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toContain(`Could not delete note ${created.id}`);
    expect(textOf(result)).toContain("Try again");
    expect(textOf(result)).not.toContain("KV unavailable");
    expect(result.structuredContent).toBeUndefined();
    deleteSpy.mockRestore();

    // A failed delete must leave the note in place.
    expect(await env.NOTES.get(`note:${created.id}`)).not.toBeNull();
  });

  it("persists a note across separate client connections", async () => {
    const clientA = await connect();
    const clientB = await connect();

    try {
      const created = await clientA.callTool({
        name: "create_note",
        arguments: { customer: "Cross Client", body: "Stored in shared KV." },
      });
      expect(created.isError).toBeFalsy();
      const createdNote = noteFrom(created);
      expect(createdNote.id).toBe(extractNoteId(textOf(created)));

      const got = await clientB.callTool({
        name: "get_note",
        arguments: { id: createdNote.id },
      });
      expect(got.isError).toBeFalsy();
      expect(textOf(got)).toContain("Stored in shared KV.");
      expect(noteFrom(got)).toEqual(createdNote);
    } finally {
      await clientA.close();
      await clientB.close();
    }
  });

  it("keeps 20 concurrent creates separate and visible in KV", async () => {
    const customers = Array.from(
      { length: 20 },
      (_, index) => `Concurrent ${index + 1}`,
    );

    const results = await Promise.all(
      customers.map((customer) =>
        callTool("create_note", {
          customer,
          body: `Note for ${customer}`,
        }),
      ),
    );

    expect(results).toHaveLength(customers.length);
    results.forEach((result) => {
      expect(result.isError).toBeFalsy();
      expect(noteFrom(result).id).toBe(extractNoteId(textOf(result)));
    });

    const structuredNotes = results.map((result) => noteFrom(result));
    const ids = new Set(structuredNotes.map((note) => note.id));
    expect(ids.size).toBe(20);
    expect(structuredNotes.map((note) => note.customer).sort()).toEqual(
      [...customers].sort(),
    );

    const listed = await callTool("list_notes", { limit: 50 });
    expect(listed.isError).toBeFalsy();
    const listText = textOf(listed);
    expect(listText).toContain("Showing 20 matching notes.");
    expect(notesFrom(listed)).toHaveLength(20);
    for (const customer of customers) {
      expect(listText).toContain(customer);
    }
  });
});
