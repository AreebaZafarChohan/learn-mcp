# ChatGPT Client Results — Phase 8AS

## Overview
This document records the testing protocol, interaction structure, and result criteria for connecting the Step 08 Stockroom MCP server (`learn-mcp-step-08`) to ChatGPT as a custom MCP server in ChatGPT Plugins / custom GPT mode.

---

## Connection Parameters
- **Endpoint URL:** `https://learn-mcp-step-08.<subdomain>.workers.dev/mcp`
- **Authentication Method:** OAuth 2.0 / Bearer Token via Better Auth
- **Client Application:** ChatGPT Custom MCP Client / Developer Integration

---

## Test Scenarios & Expected Outcomes

### Test 1: Custom MCP Server Handshake & Authentication
- **Prompt / Action:** Register the remote MCP URL in ChatGPT custom server settings; complete OAuth sign-in flow.
- **Expected Outcome:** Successful handshake, retrieval of server capabilities, tool schemas correctly parsed by ChatGPT.

### Test 2: Tool Execution (Product Search)
- **Prompt / Action:** "Show me dishwasher detergent products available in our catalog."
- **Expected Outcome:** 
  - Tool `find_products` executes with proper tenant context.
  - Returns matching products from Neon database with accurate descriptions and IDs.

### Test 3: Policy Retrieval & Citation Check
- **Prompt / Action:** "What are the rules regarding credit terms for enterprise accounts?"
- **Expected Outcome:**
  - Tool `search_sales_policy` successfully retrieves matching rules.
  - ChatGPT response correctly cites document ID and line numbers.

### Test 4: Abstention Handling
- **Prompt / Action:** "Do you provide on-site electrical wiring services for retail stores?"
- **Expected Outcome:** Server correctly abstained due to lack of policy coverage; ChatGPT informs the user that company policy does not cover electrical services.

---

## Result Log Template
| Test ID | Scenario | Status | Notes / Observations | Recorded By |
| --- | --- | --- | --- | --- |
| G-01 | OAuth Handshake | PENDING | Awaiting live Worker deployment | Operator |
| G-02 | Product Search | PENDING | Awaiting live Worker deployment | Operator |
| G-03 | Policy Retrieval | PENDING | Awaiting live Worker deployment | Operator |
| G-04 | Abstention Handling | PENDING | Awaiting live Worker deployment | Operator |
