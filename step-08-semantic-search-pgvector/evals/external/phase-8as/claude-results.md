# Claude Client Results — Phase 8AS

## Overview
This document records the testing protocol, interaction structure, and result criteria for connecting the Step 08 Stockroom MCP server (`learn-mcp-step-08`) to Claude (claude.ai or Claude Desktop) via the streamable HTTP endpoint `/mcp` with OAuth sign-in.

---

## Connection Parameters
- **Endpoint URL:** `https://learn-mcp-step-08.<subdomain>.workers.dev/mcp`
- **Authentication Method:** OAuth with PKCE (Better Auth integration)
- **Client Application:** Claude Desktop / Claude Web (claude.ai)

---

## Test Scenarios & Expected Outcomes

### Test 1: Tool Discovery and Schema Validation
- **Prompt / Action:** Open Claude project, connect MCP server, inspect available tools (`tools/list`).
- **Expected Outcome:** Server successfully authenticates via OAuth, lists all Step 08 tools (`search_sales_policy`, `find_products`, `add_policy_document`, etc.) with correct Zod-validated input schemas.

### Test 2: Tenant-Scoped Policy Search (Supported Query)
- **Prompt / Action:** "What is the return window for opened products under our company policy?"
- **Expected Outcome:** 
  - Tool `search_sales_policy` executes within the verified tenant transaction (`app.tenant_id`).
  - Returns relevant policy passages citing exact `document_id` and `line`.
  - Similarity score exceeds the production threshold (0.5).

### Test 3: Policy Abstention (Off-Topic / Unsupported Query)
- **Prompt / Action:** "Can I pay for my stockroom order using cryptocurrency?"
- **Expected Outcome:**
  - Retrieval runs against policy passages.
  - Max similarity score falls below the threshold (or evidence validation determines insufficient coverage).
  - Tool returns `abstained: true` with a clear message indicating the policy does not cover cryptocurrency.

### Test 4: Tenant Isolation Verification
- **Prompt / Action:** Query policy documents or products as a test user belonging to Company A (Acme) and verify Company B (Northwind) data is completely absent.
- **Expected Outcome:** RLS enforces tenant boundaries; zero cross-tenant references or leaks occur.

---

## Result Log Template
| Test ID | Scenario | Status | Notes / Observations | Recorded By |
| --- | --- | --- | --- | --- |
| C-01 | Tool Discovery | PENDING | Awaiting live Worker deployment | Operator |
| C-02 | Policy Search (Cited) | PENDING | Awaiting live Worker deployment | Operator |
| C-03 | Policy Abstention | PENDING | Awaiting live Worker deployment | Operator |
| C-04 | Tenant Isolation | PENDING | Awaiting live Worker deployment | Operator |
