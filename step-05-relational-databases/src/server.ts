import { env } from "cloudflare:workers";
import {
  McpServer,
  type CallToolResult,
  type McpRequestContext,
} from "@modelcontextprotocol/server";
import { z } from "zod";
import { canManageMembers, tenantFromAuthInfo } from "./identity";
import {
  databaseFailureMessage,
  failureForLog,
  withBusinessDatabase,
  type Queryable,
} from "./sales-db";
import { BUSINESS_QUESTION_IDS } from "./sales-questions";
import {
  answerBusinessQuestion,
  answerOutputSchema,
  compareDesigns,
  compareOutputSchema,
  describeSchema,
  describeSchemaInputSchema,
  describeSchemaOutputSchema,
  questionInputSchema,
  renderAnswerText,
  renderCompareText,
  renderSchemaText,
} from "./sales-tools";

const MEMBER_PAGE_DEFAULT = 20;
const MEMBER_PAGE_MAX = 100;

type MemberRow = {
  userId: string;
  name: string;
  email: string;
  role: string;
};

const memberSchema = z.object({
  userId: z.string(),
  name: z.string(),
  email: z.string(),
  role: z.string(),
});

function toolError(text: string): CallToolResult {
  return {
    isError: true,
    content: [{ type: "text", text }],
  };
}

/**
 * Runs one read-only tool against the business database.
 *
 * The database is opened, used inside a read-only transaction and closed by
 * `withBusinessDatabase`; this wrapper only turns a failure into a safe message.
 * The error object is never returned: `failureForLog` reduces it to a class name
 * and SQLSTATE, and `databaseFailureMessage` maps that code to text that names
 * no statement, parameter, host or secret.
 */
type BusinessRead<T> =
  | { ok: true; value: T }
  | { ok: false; message: string };

async function readBusinessData<T>(
  toolName: string,
  run: (queryable: Queryable) => Promise<T>,
): Promise<BusinessRead<T>> {
  try {
    return { ok: true, value: await withBusinessDatabase(env, run) };
  } catch (error) {
    console.error(
      `${toolName} could not read the business database`,
      failureForLog(error),
    );
    return { ok: false, message: databaseFailureMessage(error) };
  }
}

/**
 * Reads the company's members for `list_company_members`.
 *
 * The company ID is never accepted from the caller: it is the one already
 * proven for this request. Both queries are in one try/catch so a failure
 * returns no partial page.
 */
async function listCompanyMembers(
  db: D1Database,
  orgId: string,
  limit: number,
  offset: number,
): Promise<{ members: MemberRow[]; total: number }> {
  const countRow = await db
    .prepare("SELECT COUNT(*) AS total FROM member WHERE organizationId = ?")
    .bind(orgId)
    .first<{ total: number }>();

  const { results } = await db
    .prepare(
      "SELECT m.userId AS userId, u.name AS name, u.email AS email, m.role AS role " +
        "FROM member m JOIN user u ON u.id = m.userId " +
        "WHERE m.organizationId = ? " +
        "ORDER BY u.name COLLATE NOCASE ASC, m.userId ASC " +
        "LIMIT ? OFFSET ?",
    )
    .bind(orgId, limit, offset)
    .all<MemberRow>();

  return { members: results, total: Number(countRow?.total ?? 0) };
}

/**
 * Builds a fresh MCP server for one request.
 *
 * `createMcpHandler` calls this factory for every request, so nothing
 * registered here survives into the next call. Keep the function free of
 * module state: a shared `McpServer` would mix concurrent requests together.
 *
 * The tenant arrives in `ctx.authInfo`, attached by `mcp-auth.ts` only after
 * the token was verified and the membership read from D1. It is read once here
 * and closed over by every tool.
 */
export function createServer(ctx: McpRequestContext): McpServer {
  const tenant = tenantFromAuthInfo(ctx.authInfo);

  const server = new McpServer(
    { name: "learn-mcp-step-05", version: "1.0.0" },
    {
      instructions:
        "Stockroom's sales assistant. The company, user and role come from " +
        "the signed-in connection: no tool accepts a company or user ID, and " +
        "a caller cannot choose another company.",
    },
  );

  server.registerTool(
    "list_company_members",
    {
      title: "List company members",
      description:
        "List the people in the company this connection belongs to, with their " +
        "name, email and role. Available to owners and admins only; a member's " +
        "call is refused. The company comes from the signed-in connection, so " +
        "there is no company ID parameter and no way to read another company's " +
        "members. Results are ordered by name, then by user ID, and paginated.",
      inputSchema: z
        .object({
          limit: z
            .number()
            .int("Limit must be a whole number.")
            .min(1, "Limit must be at least 1.")
            .max(MEMBER_PAGE_MAX, `Limit must be ${MEMBER_PAGE_MAX} or fewer.`)
            .optional()
            .describe(
              `Maximum members to return, 1–${MEMBER_PAGE_MAX}. Defaults to ${MEMBER_PAGE_DEFAULT}.`,
            ),
          offset: z
            .number()
            .int("Offset must be a whole number.")
            .min(0, "Offset cannot be negative.")
            .optional()
            .describe("Members to skip before returning results. Defaults to 0."),
        })
        .strict(),
      outputSchema: z.object({
        members: z.array(memberSchema),
        total: z.number().int(),
        limit: z.number().int(),
        offset: z.number().int(),
      }),
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
      },
    },
    async ({ limit, offset }) => {
      if (!canManageMembers(tenant.role)) {
        return toolError(
          "Listing company members requires the owner or admin role. " +
            "Ask a company owner or admin to list members.",
        );
      }

      const pageSize = limit ?? MEMBER_PAGE_DEFAULT;
      const pageOffset = offset ?? 0;

      let page: Awaited<ReturnType<typeof listCompanyMembers>>;
      try {
        page = await listCompanyMembers(
          env.AUTH_DB,
          tenant.orgId,
          pageSize,
          pageOffset,
        );
      } catch (error) {
        console.error("list_company_members could not read members from D1", error);
        return toolError(
          "Could not read the member list. Try again; if the problem " +
            "continues, the account database may be unavailable.",
        );
      }

      const lines: string[] = [];
      if (page.members.length === 0) {
        lines.push("No members found on this page.");
      } else {
        lines.push(
          `Showing ${page.members.length} of ${page.total} members ` +
            `(limit ${pageSize}, offset ${pageOffset}).`,
        );
        for (const member of page.members) {
          lines.push(
            `- ${member.name} | ${member.email} | ${member.role} | ${member.userId}`,
          );
        }
      }

      return {
        content: [{ type: "text", text: lines.join("\n") }],
        structuredContent: {
          members: page.members,
          total: page.total,
          limit: pageSize,
          offset: pageOffset,
        },
      };
    },
  );

  server.registerTool(
    "describe_schema",
    {
      title: "Describe the sales database design",
      description:
        "Describe how the company's sales data is organised: every table in " +
        "the staging and normalized designs, with its columns, types, " +
        "nullability, primary key, unique constraints and foreign keys. Use " +
        "this when the user asks what a table or column means, how the tables " +
        "relate, or why the data was normalized; it returns structure only, " +
        "never rows, counts or customer data. No company is accepted as a " +
        "parameter: the design comes from the signed-in connection.",
      inputSchema: describeSchemaInputSchema,
      outputSchema: describeSchemaOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
      },
    },
    async () => {
      const read = await readBusinessData("describe_schema", describeSchema);
      if (!read.ok) return toolError(read.message);

      return {
        content: [{ type: "text", text: renderSchemaText(read.value) }],
        structuredContent: { tables: read.value.tables },
      };
    },
  );

  server.registerTool(
    "answer_business_question",
    {
      title: "Answer a sales question",
      description:
        "Answer one of ten fixed sales questions about the company this " +
        "connection belongs to, using the price recorded on each order line at " +
        "the time of sale. Use it for questions about sales totals and " +
        "rankings, not for arbitrary queries: the question is picked from the " +
        "enum, and there is no way to pass SQL, a filter or a company ID. " +
        `Questions: ${BUSINESS_QUESTION_IDS.join(", ")}. Rankings return the ` +
        "top rows only and say so. Money is returned as fixed-scale decimal " +
        "strings. If the company has no data, the answer is empty rather than " +
        "someone else's.",
      inputSchema: questionInputSchema,
      outputSchema: answerOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
      },
    },
    async ({ question }) => {
      const read = await readBusinessData("answer_business_question", (db) =>
        answerBusinessQuestion(db, tenant.orgId, question),
      );
      if (!read.ok) return toolError(read.message);

      return {
        content: [{ type: "text", text: renderAnswerText(read.value) }],
        structuredContent: read.value,
      };
    },
  );

  server.registerTool(
    "compare_designs",
    {
      title: "Compare the flat and normalized designs",
      description:
        "Run one of the same ten sales questions against both the " +
        "un-normalized flat spreadsheet the client sent " +
        "(staging.flat_sales) and the normalized tables, then report the rows " +
        "where the two designs disagree and the data anomalies that explain " +
        "them. Use it when the user asks why a figure from the old spreadsheet " +
        "differs, whether the normalized design changed an answer, or what " +
        "problems the flat design caused. Both sides read the same company from " +
        "the signed-in connection; if that company has no flat copy, the tool " +
        "says so instead of comparing one side.",
      inputSchema: questionInputSchema,
      outputSchema: compareOutputSchema,
      annotations: {
        readOnlyHint: true,
        destructiveHint: false,
      },
    },
    async ({ question }) => {
      const read = await readBusinessData("compare_designs", (db) =>
        compareDesigns(db, tenant.orgId, question),
      );
      if (!read.ok) return toolError(read.message);

      return {
        content: [{ type: "text", text: renderCompareText(read.value) }],
        structuredContent: read.value,
      };
    },
  );

  return server;
}
