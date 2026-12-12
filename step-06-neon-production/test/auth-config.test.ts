import { describe, expect, it } from "vitest";
import { AuthConfigError, resolveAuthUrls } from "../src/auth-config";

/**
 * The URL policy is pure: it reads configuration and the incoming request
 * URL and either returns a pair of trusted URLs or throws. These tests pin
 * every branch of that policy, including the local-only loopback exception.
 */

const LOCAL_REQUEST = "http://localhost:8787/mcp";
const PUBLIC_REQUEST = "https://learn-mcp-step-06.example.workers.dev/mcp";

const PUBLIC_ORIGIN = "https://learn-mcp-step-06.example.workers.dev";

describe("resolveAuthUrls", () => {
  describe("an explicit https pair", () => {
    it("accepts one origin with the auth root and the /mcp resource", () => {
      expect(
        resolveAuthUrls(
          {
            BETTER_AUTH_URL: PUBLIC_ORIGIN,
            MCP_RESOURCE_URL: `${PUBLIC_ORIGIN}/mcp`,
          },
          PUBLIC_REQUEST,
        ),
      ).toEqual({
        origin: PUBLIC_ORIGIN,
        resource: `${PUBLIC_ORIGIN}/mcp`,
      });
    });

    it("accepts an explicit trailing slash on the auth URL", () => {
      expect(
        resolveAuthUrls(
          {
            BETTER_AUTH_URL: `${PUBLIC_ORIGIN}/`,
            MCP_RESOURCE_URL: `${PUBLIC_ORIGIN}/mcp`,
          },
          PUBLIC_REQUEST,
        ),
      ).toEqual({
        origin: PUBLIC_ORIGIN,
        resource: `${PUBLIC_ORIGIN}/mcp`,
      });
    });

    it("prefers explicit URLs over the request origin", () => {
      expect(
        resolveAuthUrls(
          {
            BETTER_AUTH_URL: "https://prod.example.com",
            MCP_RESOURCE_URL: "https://prod.example.com/mcp",
          },
          LOCAL_REQUEST,
        ),
      ).toEqual({
        origin: "https://prod.example.com",
        resource: "https://prod.example.com/mcp",
      });
    });
  });

  describe("pair completeness", () => {
    it("rejects a config with only BETTER_AUTH_URL", () => {
      expect(() =>
        resolveAuthUrls(
          { BETTER_AUTH_URL: PUBLIC_ORIGIN },
          PUBLIC_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });

    it("rejects a config with only MCP_RESOURCE_URL", () => {
      expect(() =>
        resolveAuthUrls(
          { MCP_RESOURCE_URL: `${PUBLIC_ORIGIN}/mcp` },
          PUBLIC_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });

    it("does not let a blank value stand in for the missing half", () => {
      expect(() =>
        resolveAuthUrls(
          {
            BETTER_AUTH_URL: "   ",
            MCP_RESOURCE_URL: `${PUBLIC_ORIGIN}/mcp`,
          },
          PUBLIC_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });
  });

  describe("origin and path validation", () => {
    it("rejects a mismatched pair of https origins", () => {
      expect(() =>
        resolveAuthUrls(
          {
            BETTER_AUTH_URL: "https://auth.example.com",
            MCP_RESOURCE_URL: "https://mcp.example.com/mcp",
          },
          PUBLIC_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });

    it("rejects an auth URL that is not the server root", () => {
      expect(() =>
        resolveAuthUrls(
          {
            BETTER_AUTH_URL: `${PUBLIC_ORIGIN}/auth`,
            MCP_RESOURCE_URL: `${PUBLIC_ORIGIN}/mcp`,
          },
          PUBLIC_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });

    it("rejects a resource URL that is not /mcp", () => {
      expect(() =>
        resolveAuthUrls(
          {
            BETTER_AUTH_URL: PUBLIC_ORIGIN,
            MCP_RESOURCE_URL: `${PUBLIC_ORIGIN}/api`,
          },
          PUBLIC_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });

    it("rejects a resource URL with a trailing slash", () => {
      expect(() =>
        resolveAuthUrls(
          {
            BETTER_AUTH_URL: PUBLIC_ORIGIN,
            MCP_RESOURCE_URL: `${PUBLIC_ORIGIN}/mcp/`,
          },
          PUBLIC_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });
  });

  describe("unsafe URL parts", () => {
    it.each([
      "https://user:pass@example.com",
      "https://user@example.com",
      "https://:pass@example.com",
      "https://@example.com",
    ])("rejects credentials in BETTER_AUTH_URL: %s", (authUrl) => {
      expect(() =>
        resolveAuthUrls(
          {
            BETTER_AUTH_URL: authUrl,
            MCP_RESOURCE_URL: "https://example.com/mcp",
          },
          PUBLIC_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });

    it("rejects credentials in MCP_RESOURCE_URL", () => {
      expect(() =>
        resolveAuthUrls(
          {
            BETTER_AUTH_URL: "https://example.com",
            MCP_RESOURCE_URL: "https://user:pass@example.com/mcp",
          },
          PUBLIC_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });

    it.each([
      "https://example.com/?x=1",
      "https://example.com/?",
      "https://example.com/#fragment",
      "https://example.com/#",
    ])("rejects a query or fragment in BETTER_AUTH_URL: %s", (authUrl) => {
      expect(() =>
        resolveAuthUrls(
          {
            BETTER_AUTH_URL: authUrl,
            MCP_RESOURCE_URL: "https://example.com/mcp",
          },
          PUBLIC_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });

    it.each([
      "https://example.com/mcp?x=1",
      "https://example.com/mcp?",
      "https://example.com/mcp#fragment",
      "https://example.com/mcp#",
    ])("rejects a query or fragment in MCP_RESOURCE_URL: %s", (resourceUrl) => {
      expect(() =>
        resolveAuthUrls(
          {
            BETTER_AUTH_URL: "https://example.com",
            MCP_RESOURCE_URL: resourceUrl,
          },
          PUBLIC_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });

    it.each([
      "ftp://example.com",
      "ws://example.com",
      "file://example.com",
    ])("rejects an unsupported protocol in BETTER_AUTH_URL: %s", (authUrl) => {
      expect(() =>
        resolveAuthUrls(
          {
            BETTER_AUTH_URL: authUrl,
            MCP_RESOURCE_URL: "https://example.com/mcp",
          },
          PUBLIC_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });

    it("rejects a relative URL", () => {
      expect(() =>
        resolveAuthUrls(
          {
            BETTER_AUTH_URL: "/auth",
            MCP_RESOURCE_URL: "https://example.com/mcp",
          },
          PUBLIC_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });
  });

  describe("loopback transport", () => {
    it.each([
      "http://localhost:8787",
      "http://127.0.0.1:8787",
      "http://[::1]:8787",
    ])(
      "accepts %s over http with the flag, a loopback request and a loopback host",
      (base) => {
        expect(
          resolveAuthUrls(
            {
              AUTH_ALLOW_LOOPBACK_URLS: "true",
              BETTER_AUTH_URL: base,
              MCP_RESOURCE_URL: `${base}/mcp`,
            },
            `${base}/mcp`,
          ),
        ).toEqual({
          origin: base,
          resource: `${base}/mcp`,
        });
      },
    );

    it("rejects http on loopback without the flag", () => {
      expect(() =>
        resolveAuthUrls(
          {
            BETTER_AUTH_URL: "http://localhost:8787",
            MCP_RESOURCE_URL: "http://localhost:8787/mcp",
          },
          LOCAL_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });

    it("rejects http on loopback when the request is not loopback", () => {
      expect(() =>
        resolveAuthUrls(
          {
            AUTH_ALLOW_LOOPBACK_URLS: "true",
            BETTER_AUTH_URL: "http://localhost:8787",
            MCP_RESOURCE_URL: "http://localhost:8787/mcp",
          },
          PUBLIC_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });

    it("rejects http://example.com even when the request is localhost", () => {
      expect(() =>
        resolveAuthUrls(
          {
            AUTH_ALLOW_LOOPBACK_URLS: "true",
            BETTER_AUTH_URL: "http://example.com",
            MCP_RESOURCE_URL: "http://example.com/mcp",
          },
          LOCAL_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });

    it("rejects a loopback URL on a non-loopback request", () => {
      expect(() =>
        resolveAuthUrls(
          {
            BETTER_AUTH_URL: "https://localhost:8787",
            MCP_RESOURCE_URL: "https://localhost:8787/mcp",
          },
          PUBLIC_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });
  });

  describe("local development fallback", () => {
    it("uses the request origin when both URLs are absent, with the flag and a loopback request", () => {
      expect(
        resolveAuthUrls(
          { AUTH_ALLOW_LOOPBACK_URLS: "true" },
          LOCAL_REQUEST,
        ),
      ).toEqual({
        origin: "http://localhost:8787",
        resource: "http://localhost:8787/mcp",
      });
    });

    it("falls back for an IPv6 loopback request", () => {
      expect(
        resolveAuthUrls(
          { AUTH_ALLOW_LOOPBACK_URLS: "true" },
          "http://[::1]:8787/mcp",
        ),
      ).toEqual({
        origin: "http://[::1]:8787",
        resource: "http://[::1]:8787/mcp",
      });
    });

    it("rejects the fallback without the flag", () => {
      expect(() => resolveAuthUrls({}, LOCAL_REQUEST)).toThrow(AuthConfigError);
    });

    it("rejects the fallback on a non-loopback request", () => {
      expect(() =>
        resolveAuthUrls({ AUTH_ALLOW_LOOPBACK_URLS: "true" }, PUBLIC_REQUEST),
      ).toThrow(AuthConfigError);
    });

    it("rejects the fallback when one explicit URL is present", () => {
      expect(() =>
        resolveAuthUrls(
          {
            AUTH_ALLOW_LOOPBACK_URLS: "true",
            BETTER_AUTH_URL: "http://localhost:8787",
          },
          LOCAL_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });

    it("treats the flag strictly: only the exact string \"true\" enables it", () => {
      expect(() =>
        resolveAuthUrls(
          { AUTH_ALLOW_LOOPBACK_URLS: "TRUE" },
          LOCAL_REQUEST,
        ),
      ).toThrow(AuthConfigError);
    });
  });
});
