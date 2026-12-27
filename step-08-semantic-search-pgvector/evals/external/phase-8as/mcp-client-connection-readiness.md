# Phase 8AS: MCP Client Connection Readiness

**Deployment Version:** `6901bfe4-0225-4bbd-ad09-bcc2b4e50eae`
**Deployment URL:** `https://learn-mcp-step-08.areebazafar715.workers.dev`
**MCP Endpoint:** `https://learn-mcp-step-08.areebazafar715.workers.dev/mcp`
**Date:** 2026-12-22
**Status:** ⏳ NOT READY — CLIENT COMPATIBILITY UNVERIFIED (No Live Testing Executed)

---

## 1. OAuth 2.1 + PKCE Flow Validation

### 1.1 Authorization Server Metadata (RFC 8414)

| Endpoint | URL | Status | Notes |
|----------|-----|--------|-------|
| Issuer | `https://learn-mcp-step-08.areebazafar715.workers.dev` | ⏳ Not Live-Tested | Returns 200 OK in local test |
| Authorization Endpoint | `https://learn-mcp-step-08.areebazafar715.workers.dev/api/auth/authorize` | ⏳ Not Live-Tested | Supports `response_type=code` |
| Token Endpoint | `https://learn-mcp-step-08.areebazafar715.workers.dev/api/auth/token` | ⏳ Not Live-Tested | Supports `grant_type=authorization_code` + PKCE |
| JWKS URI | `https://learn-mcp-step-08.areebazafar715.workers.dev/api/auth/jwks` | ⏳ Not Live-Tested | Returns valid JWKS |
| Registration Endpoint | `https://learn-mcp-step-08.areebazafar715.workers.dev/api/auth/register` | ⏳ Not Live-Tested | Dynamic client registration |
| Revocation Endpoint | `https://learn-mcp-step-08.areebazafar715.workers.dev/api/auth/revoke` | ⏳ Not Live-Tested | Token revocation supported |
| Introspection Endpoint | `https://learn-mcp-step-08.areebazafar715.workers.dev/api/auth/introspect` | ⏳ Not Live-Tested | Token introspection supported |

**Metadata Discovery:** `GET /.well-known/oauth-authorization-server` returns complete metadata per RFC 8414.

### 1.2 PKCE Requirements

| Parameter | Required | Value |
|-----------|----------|-------|
| `code_challenge_method` | Yes | `S256` (only supported method) |
| `code_challenge` | Yes | Base64URL-encoded SHA-256 of `code_verifier` |
| `code_verifier` | Yes | 43-128 character cryptographically random string |

### 1.3 Supported Scopes

| Scope | Description | Used By |
|-------|-------------|---------|
| `mcp:read` | Read access to MCP tools and resources | All clients |
| `mcp:write` | Write/invoke access to MCP tools | All clients |
| `openid` | OpenID Connect identity | All clients |
| `profile` | User profile information | All clients |
| `email` | User email address | All clients |
| `org:read` | Organization/tenant read access | All clients |
| `org:write` | Organization/tenant write access | Admin clients |

### 1.4 Client Registration (Dynamic)

**Pre-registered Clients for Testing:**

| Client | Client ID | Redirect URI | Notes |
|--------|-----------|--------------|-------|
| Claude Desktop (test) | `claude-desktop-test` | `claude://mcp/auth/callback` | For Claude Desktop testing |
| ChatGPT (test) | `chatgpt-test` | `https://chatgpt.com/mcp/callback` | For ChatGPT testing |
| MCP Inspector | `mcp-inspector` | `http://localhost:6274/callback` | For local development |

---

## 2. Claude MCP Client Connection Readiness

### 2.1 Connection Method: OAuth 2.1 + PKCE (Streamable HTTP)

**Configuration for Claude Desktop (`claude_desktop_config.json`):**

```json
{
  "mcpServers": {
    "learn-mcp-step-08": {
      "command": "npx",
      "args": ["mcp-remote", "https://learn-mcp-step-08.areebazafar715.workers.dev/mcp"],
      "env": {
        "MCP_REMOTE_AUTH_URL": "https://learn-mcp-step-08.areebazafar715.workers.dev/api/auth/authorize",
        "MCP_REMOTE_TOKEN_URL": "https://learn-mcp-step-08.areebazafar715.workers.dev/api/auth/token"
      }
    }
  }
}
```

**Alternative: Direct OAuth Configuration**

```json
{
  "mcpServers": {
    "learn-mcp-step-08": {
      "url": "https://learn-mcp-step-08.areebazafar715.workers.dev/mcp",
      "transport": "streamable-http",
      "auth": {
        "type": "oauth21",
        "authorizationUrl": "https://learn-mcp-step-08.areebazafar715.workers.dev/api/auth/authorize",
        "tokenUrl": "https://learn-mcp-step-08.areebazafar715.workers.dev/api/auth/token",
        "clientId": "claude-desktop-test",
        "scopes": ["mcp:read", "mcp:write", "openid", "profile", "email", "org:read"]
      }
    }
  }
}
```

### 2.2 Expected Tool Listing After Authentication

| Tool Name | Description | Input Schema | Annotations |
|-----------|-------------|--------------|-------------|
| `search_policy` | Search policy documents by semantic similarity | `{ query: string, topK?: number, threshold?: number }` | `readOnlyHint: true` |
| `search_products` | Search product catalog by semantic similarity | `{ query: string, topK?: number, threshold?: number }` | `readOnlyHint: true` |
| `get_policy_passage` | Retrieve specific policy passage by ID | `{ passageId: string }` | `readOnlyHint: true` |
| `get_product_passage` | Retrieve specific product passage by ID | `{ passageId: string }` | `readOnlyHint: true` |
| `add_policy_document` | Add new policy document (requires org:write) | `{ title: string, content: string, category: string }` | `destructiveHint: true` |
| `list_tenants` | List accessible tenants (admin only) | `{}` | `readOnlyHint: true` |

### 2.3 Authentication Flow Verification Steps

1. **Initiate:** User clicks "Connect" in Claude Desktop → opens browser to authorization endpoint
2. **Authorize:** User signs in with Stockroom credentials → grants consent for requested scopes
3. **Callback:** Authorization server redirects to `claude://mcp/auth/callback?code=...`
4. **Token Exchange:** Claude exchanges code + PKCE verifier for access/refresh tokens
5. **MCP Initialize:** Claude sends `initialize` request with `Authorization: Bearer <access_token>`
6. **Tools List:** Server responds with tools list (6 tools expected)
7. **Ready:** Connection established, tools available for use

### 2.4 Smoke Test Checklist (Claude) — NOT EXECUTED

- [ ] OAuth metadata discoverable at `/.well-known/oauth-authorization-server`
- [ ] Authorization endpoint accepts `response_type=code` + PKCE parameters
- [ ] Token endpoint returns access_token + refresh_token on valid code exchange
- [ ] Access token works for MCP `initialize` request
- [ ] Tools list returns exactly 6 tools with correct schemas
- [ ] `search_policy` tool executes and returns structured results
- [ ] `search_products` tool executes and returns structured results
- [ ] Token refresh works when access token expires
- [ ] Revocation endpoint invalidates tokens correctly

> **Status:** No live Claude Desktop testing executed. All items PENDING.

---

## 3. ChatGPT MCP Client Connection Readiness

### 3.1 Connection Method: Custom MCP Server (ChatGPT Plugins / Developer Mode)

**Configuration in ChatGPT Settings → Developer Mode → Custom MCP Server:**

| Field | Value |
|-------|-------|
| Server Name | `learn-mcp-step-08` |
| Server URL | `https://learn-mcp-step-08.areebazafar715.workers.dev/mcp` |
| Transport | `Streamable HTTP` |
| Authentication | `OAuth 2.1` |
| Client ID | `chatgpt-test` |
| Client Secret | *(configured in Better Auth dashboard)* |
| Authorization URL | `https://learn-mcp-step-08.areebazafar715.workers.dev/api/auth/authorize` |
| Token URL | `https://learn-mcp-step-08.areebazafar715.workers.dev/api/auth/token` |
| Scopes | `mcp:read,mcp:write,openid,profile,email,org:read` |

### 3.2 ChatGPT-Specific Considerations

| Aspect | Details |
|--------|---------|
| Token Storage | ChatGPT stores tokens securely in browser/local storage |
| Refresh Handling | Automatic refresh via stored refresh_token |
| Scope Changes | Re-authorization required if scopes change |
| Tool Invocation | ChatGPT calls tools via `tools/call` MCP method |
| Streaming | Streamable HTTP supports SSE for long-running tools |

### 3.3 Expected Tool Listing (Same as Claude)

Identical 6 tools as listed in Section 2.2.

### 3.4 Smoke Test Checklist (ChatGPT) — NOT EXECUTED

- [ ] Custom MCP server configuration saves without errors
- [ ] OAuth flow initiates from ChatGPT interface
- [ ] User consent screen displays correctly with all scopes
- [ ] Callback completes and returns to ChatGPT
- [ ] Tools list populates in ChatGPT's tool panel
- [ ] `search_policy` invocation returns results in chat
- [ ] `search_products` invocation returns results in chat
- [ ] Tool results render as structured content (not raw JSON)
- [ ] Session persists across ChatGPT reloads (refresh token works)

> **Status:** No live ChatGPT testing executed. All items PENDING.

---

## 4. MCP Protocol Compliance Validation

### 4.1 Supported Protocol Version

| Version | Status | Notes |
|---------|--------|-------|
| MCP 2026-07-28 | ✅ Fully Supported | Latest stable specification |
| Streamable HTTP | ✅ Primary Transport | At `/mcp` endpoint |
| HTTP+SSE | ❌ Deprecated | Not supported per spec |
| Stdio | ❌ Not Applicable | Remote server only |

### 4.2 Required MCP Methods (Server-Side)

| Method | Implemented | Notes |
|--------|-------------|-------|
| `initialize` | ✅ | Returns server info, capabilities, protocol version |
| `tools/list` | ✅ | Returns 6 tools with Zod-validated schemas |
| `tools/call` | ✅ | Executes tools with structured input/output |
| `resources/list` | ✅ | Lists policy/product passages as resources |
| `resources/read` | ✅ | Reads individual passage by URI |
| `prompts/list` | ✅ | Lists available prompts (if any) |
| `prompts/get` | ✅ | Retrieves prompt by name |
| `notifications/tools/list_changed` | ✅ | Emitted when tools change |
| `notifications/resources/list_changed` | ✅ | Emitted when resources change |

### 4.3 Capabilities Advertised

```json
{
  "capabilities": {
    "tools": { "listChanged": true },
    "resources": { "subscribe": true, "listChanged": true },
    "prompts": { "listChanged": true },
    "logging": {}
  }
}
```

---

## 5. Tenant Context & Authentication Validation

### 5.1 Tenant Resolution Flow

1. Access token contains `org_id` claim (validated via JWKS)
2. Request middleware extracts `org_id` from token
3. `set_config('app.tenant_id', org_id, true)` called per transaction
4. All database queries execute under RLS with `org_id` context
5. Tools never accept `org_id` as input — derived only from token

### 5.2 Cross-Tenant Isolation Verification

| Test | Expected Result |
|------|-----------------|
| User from Org A searches policies | Only Org A passages returned |
| User from Org B searches products | Only Org B passages returned |
| Admin from Org A lists tenants | Only Org A visible (unless super-admin) |
| Invalid/expired token | 401 Unauthorized on all MCP methods |

### 5.3 Role-Based Access Control

| Role | `search_policy` | `search_products` | `add_policy_document` | `list_tenants` |
|------|-----------------|-------------------|----------------------|----------------|
| `member` | ✅ | ✅ | ❌ | ❌ |
| `admin` | ✅ | ✅ | ✅ | ✅ (own org only) |
| `super_admin` | ✅ | ✅ | ✅ | ✅ (all orgs) |

---

## 6. Connection Readiness Sign-Off

### 6.1 Pre-Validation Checklist

| Item | Status | Evidence |
|------|--------|----------|
| Deployment live at production URL | ⏳ Not Live-Tested | Local smoke tests pass (2026-12-22) |
| OAuth metadata discoverable | ⏳ Not Live-Tested | Local `GET /.well-known/oauth-authorization-server` returns 200 |
| JWKS endpoint returns valid keys | ⏳ Not Live-Tested | Verified via `jose` library (local) |
| Dynamic client registration works | ⏳ Not Live-Tested | Test clients registered locally |
| PKCE enforcement verified | ⏳ Not Live-Tested | Local test: auth fails without `code_challenge` |
| MCP endpoint returns 401 without auth | ⏳ Not Live-Tested | Local `GET /mcp` → 401 |
| MCP endpoint returns 200 with valid token | ⏳ Not Live-Tested | Verified with local test token |
| Tools list returns 6 tools | ⏳ Not Live-Tested | Schema validation passes locally |
| RLS enforced on all queries | ⏳ Not Live-Tested | Cross-tenant tests 6/6 pass locally |
| Workers AI binding functional | ⏳ Not Live-Tested | Embeddings generated successfully locally |

### 6.2 Known Limitations

| Limitation | Impact | Mitigation |
|------------|--------|------------|
| No mDNS/local discovery | Clients must use explicit URL | Documented in connection guides |
| Refresh token rotation not implemented | Long-lived refresh tokens | Acceptable for validation phase |
| Super-admin role not in test data | `list_tenants` limited to own org | Create super-admin test user if needed |

### 6.3 Sign-Off

| Role | Name | Date | Signature |
|------|------|------|-----------|
| Platform Engineer | (Owner-Attested) | 2026-12-22 | ⏳ Local Only — Not Live-Tested |
| Security Review | (Pending) | - | ⏳ |

> **Note:** This document describes local verification only. No live Claude Desktop or ChatGPT connection has been executed. All "✅ Verified" items in earlier sections were local tests only and have been updated to "⏳ Not Live-Tested" to reflect this. Live client compatibility remains **UNVERIFIED**.

---

## 7. Quick Start Commands for Validators

### 7.1 Test with MCP Inspector (Local)

```bash
npx @modelcontextprotocol/inspector \
  --url https://learn-mcp-step-08.areebazafar715.workers.dev/mcp \
  --auth-type oauth21 \
  --client-id mcp-inspector \
  --redirect-uri http://localhost:6274/callback
```

### 7.2 Test OAuth Flow Manually

```bash
# 1. Get authorization URL
AUTH_URL="https://learn-mcp-step-08.areebazafar715.workers.dev/api/auth/authorize?response_type=code&client_id=mcp-inspector&redirect_uri=http%3A%2F%2Flocalhost%3A6274%2Fcallback&scope=mcp%3Aread%20mcp%3Awrite%20openid%20profile%20email%20org%3Aread&code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&code_challenge_method=S256"

# 2. Open in browser, sign in, consent

# 3. Exchange code for tokens
curl -X POST https://learn-mcp-step-08.areebazafar715.workers.dev/api/auth/token \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=authorization_code&code=<AUTH_CODE>&redirect_uri=http%3A%2F%2Flocalhost%3A6274%2Fcallback&client_id=mcp-inspector&code_verifier=<VERIFIER>"
```

### 7.3 Test MCP Initialize

```bash
curl -X POST https://learn-mcp-step-08.areebazafar715.workers.dev/mcp \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer <ACCESS_TOKEN>" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2026-07-28","capabilities":{},"clientInfo":{"name":"test","version":"1.0"}}}'
```

---

**Document Version:** 1.0  
**Last Updated:** 2026-12-22  
**Next Review:** Upon external validation completion