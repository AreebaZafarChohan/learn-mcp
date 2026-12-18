import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { beforeAll, describe, expect, it } from "vitest";
import worker from "../src/index";
import { MCP_PATH, routeFor } from "../src/routing";
import {
  TEST_ORIGIN,
  TEST_RESOURCE,
  createTestAuth,
  workerEnv,
} from "./support/harness";

/**
 * The Worker's route table, exercised through the real `fetch` export.
 *
 * The MCP endpoint is live and protected. These tests prove that an
 * unauthenticated request never reaches an MCP server, that the refusal is the
 * token guard's JSON-RPC 401 with the RFC 9728 challenge, and that the rest of
 * the Worker is the authorization server and its pages.
 */

const testEnv = workerEnv();

async function callWorker(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  const request = new Request(`${TEST_ORIGIN}${path}`, init);
  const ctx = createExecutionContext();
  const response = await worker.fetch(
    request as Request<unknown, IncomingRequestCfProperties>,
    testEnv,
    ctx,
  );
  await waitOnExecutionContext(ctx);
  return response;
}

/** The MCP `initialize` request a client sends first. */
function initializeRequest(): RequestInit {
  return {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2026-07-28",
        capabilities: {},
        clientInfo: { name: "route-test", version: "1.0.0" },
      },
    }),
  };
}

beforeAll(async () => {
  // Better Auth checks its schema before answering, so the tables must exist
  // even though these tests only reach metadata and the token-refusal path.
  await createTestAuth();
}, 120_000);

describe("the route table", () => {
  it("serves exactly the MCP path through the protected handler and hands everything else to a known handler", () => {
    expect(routeFor(MCP_PATH)).toEqual({ kind: "mcp" });
    expect(routeFor("/login")).toEqual({ kind: "login" });
    expect(routeFor("/consent")).toEqual({ kind: "consent" });
    expect(routeFor("/mcp/")).toEqual({ kind: "auth" });
    expect(routeFor("/")).toEqual({ kind: "auth" });
    expect(routeFor("/.well-known/oauth-protected-resource")).toEqual({
      kind: "auth",
    });
    expect(routeFor("/oauth2/token")).toEqual({ kind: "auth" });
  });
});

describe("the protected MCP endpoint", () => {
  /** Asserts the token guard's refusal shape: JSON-RPC error, no result, no session. */
  async function expectRefusedByGuard(response: Response): Promise<void> {
    expect(response.status).toBe(401);
    expect(response.headers.get("www-authenticate")).toContain("Bearer");
    // The guard always sets this on a successful `initialize`; its absence is
    // what proves no MCP server ran.
    expect(response.headers.get("mcp-session-id")).toBeNull();
    const body = (await response.json()) as {
      jsonrpc?: string;
      id?: unknown;
      result?: unknown;
      error?: { code?: number; message?: string };
    };
    expect(body.jsonrpc).toBe("2.0");
    expect(body.id).toBeNull();
    expect(body.result).toBeUndefined();
    expect(body.error?.code).toBe(-32000);
  }

  it("refuses an unauthenticated initialize with the guard's JSON-RPC 401", async () => {
    const response = await callWorker(MCP_PATH, initializeRequest());

    await expectRefusedByGuard(response);
  });

  it("refuses an initialize whose bearer token fails verification", async () => {
    const init = initializeRequest();
    const response = await callWorker(MCP_PATH, {
      ...init,
      headers: { ...init.headers, authorization: "Bearer not-a-jwt" },
    });

    await expectRefusedByGuard(response);
  });

  it("closes every method, not just POST", async () => {
    for (const method of ["GET", "HEAD", "DELETE", "PUT"]) {
      const response = await callWorker(MCP_PATH, { method });
      expect(response.status).toBe(401);
    }
  });

  it("protects a trailing-slash path too, by never claiming it as MCP", async () => {
    // `/mcp/` is not the resource identifier, so it goes to the authorization
    // server, which knows no such route. Either way it is not a tool call.
    const response = await callWorker("/mcp/", initializeRequest());
    expect(response.status).toBe(404);
  });
});

describe("the authorization server routes", () => {
  it("serves the protected-resource metadata for the MCP resource", async () => {
    const response = await callWorker("/.well-known/oauth-protected-resource");

    expect(response.status).toBe(200);
    const metadata = (await response.json()) as {
      resource?: string;
      authorization_servers?: string[];
      bearer_methods_supported?: string[];
    };
    expect(metadata.resource).toBe(TEST_RESOURCE);
    expect(metadata.authorization_servers).toEqual([TEST_ORIGIN]);
    expect(metadata.bearer_methods_supported).toEqual(["header"]);
  });

  it("serves the same document under the resource's path", async () => {
    const response = await callWorker(
      "/.well-known/oauth-protected-resource/mcp",
    );

    expect(response.status).toBe(200);
    expect(((await response.json()) as { resource?: string }).resource).toBe(
      TEST_RESOURCE,
    );
  });

  it("refuses a non-GET method on the protected-resource metadata", async () => {
    const response = await callWorker("/.well-known/oauth-protected-resource", {
      method: "POST",
    });

    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET, HEAD");
  });
});
