/**
 * Browser client for Stockroom's optional Better Auth SSO plugin.
 *
 * This does not replace Claude/ChatGPT connector OAuth. It only authenticates
 * an employee upstream; Stockroom still issues its own `/mcp` token and checks
 * current D1 membership, role, scope and tenant on every request.
 */

import { ssoClient } from "@better-auth/sso/client";
import { createAuthClient } from "better-auth/client";

export function createStockroomSsoClient(baseURL: string) {
  return createAuthClient({
    baseURL,
    plugins: [ssoClient({ domainVerification: { enabled: true } })],
  });
}

export type StockroomSsoClient = ReturnType<typeof createStockroomSsoClient>;
