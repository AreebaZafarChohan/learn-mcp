# Phase 8AS: Six-Scenario Client Test Execution Documentation

**Deployment Version:** `6901bfe4-0225-4bbd-ad09-bcc2b4e50eae`
**Deployment URL:** `https://learn-mcp-step-08.areebazafar715.workers.dev`
**MCP Endpoint:** `https://learn-mcp-step-08.areebazafar715.workers.dev/mcp`
**Date:** 2026-12-22
**Status:** ⏳ NOT EXECUTED — All 6 Scenarios PENDING (No Live Client Testing)

---

## Overview

This document defines the **10 test cases (CT-1 through CT-10)** covering **6 core scenarios** for external validation. Each test case includes:
- **Scenario** and **Test Case ID**
- **Preconditions** and **Test Steps**
- **Expected Results** with acceptance criteria
- **Evidence Columns** for recording: Actual Result, Screenshot/Log Reference, Pass/Fail, Notes
- **Client** (Claude Desktop / ChatGPT / Both)

The 6 scenarios map to the retrieval and tenancy capabilities built in Step 08.

---

## Scenario Mapping

| Scenario | Description | Test Cases | Priority |
|----------|-------------|------------|----------|
| **S1: Authenticated Semantic Search (Policy)** | User searches policy documents via MCP tools | CT-1, CT-2 | Critical |
| **S2: Authenticated Semantic Search (Products)** | User searches product catalog via MCP tools | CT-3, CT-4 | Critical |
| **S3: Cross-Tenant Isolation** | Users cannot access other tenants' data | CT-5, CT-6 | Critical |
| **S4: Abstention Behavior** | Low-confidence queries return abstention message | CT-7, CT-8 | High |
| **S5: Evidence Citation** | Results include document IDs and passage references | CT-9 | High |
| **S6: Admin Operations** | Admin users can add documents, list tenants | CT-10 | Medium |

---

## Test Case Definitions

### CT-1: Policy Search - Basic Query (Claude + ChatGPT)

| Field | Value |
|-------|-------|
| **Scenario** | S1: Authenticated Semantic Search (Policy) |
| **Client** | Both (Claude Desktop, ChatGPT) |
| **Preconditions** | - User authenticated as `member` in Org A (`org_001`)<br>- Org A has ≥5 policy passages indexed<br>- Valid access token with scopes: `mcp:read`, `org:read` |
| **Test Steps** | 1. Connect MCP client to deployment<br>2. Authenticate via OAuth 2.1 + PKCE<br>3. Invoke `search_policy` with: `{ "query": "return policy for defective items", "topK": 5, "threshold": 0.5 }`<br>4. Observe response |
| **Expected Results** | - HTTP 200 / MCP success response<br>- Returns 1-5 results (depending on corpus)<br>- Each result contains: `passageId`, `documentId`, `title`, `content` (snippet), `score`<br>- All results have `score ≥ 0.5`<br>- Results sorted by score descending<br>- Response includes text summary + structured content |
| **Actual Result** | [TO BE FILLED DURING EXECUTION] |
| **Screenshot/Log Ref** | [TO BE FILLED: claude.png / chatgpt.png / MCP Inspector log] |
| **Pass/Fail** | [TO BE FILLED] |
| **Notes** | [TO BE FILLED] |

---

### CT-2: Policy Search - Edge Cases (Claude + ChatGPT)

| Field | Value |
|-------|-------|
| **Scenario** | S1: Authenticated Semantic Search (Policy) |
| **Client** | Both (Claude Desktop, ChatGPT) |
| **Preconditions** | - Same as CT-1 |
| **Test Steps** | 1. Invoke `search_policy` with empty query: `{ "query": "", "topK": 3 }`<br>2. Invoke with very long query (500+ chars)<br>3. Invoke with `topK: 50` (exceeds default max)<br>4. Invoke with `threshold: 0.9` (very high) |
| **Expected Results** | - Empty query: Returns validation error (400) or empty results<br>- Long query: Truncates/handles gracefully, returns results<br>- `topK: 50`: Capped at server max (default 20), returns ≤20 results<br>- `threshold: 0.9`: Returns only high-confidence results (may be 0) |
| **Actual Result** | [TO BE FILLED DURING EXECUTION] |
| **Screenshot/Log Ref** | [TO BE FILLED] |
| **Pass/Fail** | [TO BE FILLED] |
| **Notes** | [TO BE FILLED] |

---

### CT-3: Product Search - Basic Query (Claude + ChatGPT)

| Field | Value |
|-------|-------|
| **Scenario** | S2: Authenticated Semantic Search (Products) |
| **Client** | Both (Claude Desktop, ChatGPT) |
| **Preconditions** | - User authenticated as `member` in Org A (`org_001`)<br>- Org A has ≥5 product passages indexed<br>- Valid access token with scopes: `mcp:read`, `org:read` |
| **Test Steps** | 1. Connect MCP client to deployment<br>2. Authenticate via OAuth 2.1 + PKCE<br>3. Invoke `search_products` with: `{ "query": "wireless headphones noise cancelling", "topK": 5, "threshold": 0.45 }`<br>4. Observe response |
| **Expected Results** | - HTTP 200 / MCP success response<br>- Returns 1-5 results<br>- Each result contains: `passageId`, `documentId`, `title`, `content` (snippet), `score`<br>- All results have `score ≥ 0.45`<br>- Results sorted by score descending<br>- Response includes text summary + structured content |
| **Actual Result** | [TO BE FILLED DURING EXECUTION] |
| **Screenshot/Log Ref** | [TO BE FILLED] |
| **Pass/Fail** | [TO BE FILLED] |
| **Notes** | [TO BE FILLED] |

---

### CT-4: Product Search - Category Filtering (Claude + ChatGPT)

| Field | Value |
|-------|-------|
| **Scenario** | S2: Authenticated Semantic Search (Products) |
| **Client** | Both (Claude Desktop, ChatGPT) |
| **Preconditions** | - Same as CT-3<br>- Products span multiple categories (electronics, clothing, home) |
| **Test Steps** | 1. Invoke `search_products` with query: `{ "query": "summer dresses", "topK": 10, "threshold": 0.4 }`<br>2. Verify results are primarily from clothing category<br>3. Invoke with query: `{ "query": "laptop stand", "topK": 10, "threshold": 0.4 }`<br>4. Verify results are primarily from electronics/home category |
| **Expected Results** | - Semantic search correctly identifies category-relevant results<br>- No cross-category contamination in top results<br>- Scores reflect semantic relevance, not keyword matching |
| **Actual Result** | [TO BE FILLED DURING EXECUTION] |
| **Screenshot/Log Ref** | [TO BE FILLED] |
| **Pass/Fail** | [TO BE FILLED] |
| **Notes** | [TO BE FILLED] |

---

### CT-5: Cross-Tenant Isolation - Search (Claude + ChatGPT)

| Field | Value |
|-------|-------|
| **Scenario** | S3: Cross-Tenant Isolation |
| **Client** | Both (Claude Desktop, ChatGPT) |
| **Preconditions** | - Two organizations exist: Org A (`org_001`), Org B (`org_002`)<br>- Org A has policy passages about "return policy"<br>- Org B has policy passages about "warranty policy"<br>- User authenticated as `member` in Org A |
| **Test Steps** | 1. Connect as Org A user<br>2. Invoke `search_policy` with: `{ "query": "warranty policy", "topK": 10 }`<br>3. Verify NO results from Org B are returned<br>4. Switch to Org B user (separate auth flow)<br>5. Invoke `search_policy` with: `{ "query": "return policy", "topK": 10 }`<br>6. Verify NO results from Org A are returned |
| **Expected Results** | - Org A user sees only Org A passages (0 results for "warranty" if Org A has none)<br>- Org B user sees only Org B passages (0 results for "return" if Org B has none)<br>- Zero cross-tenant leakage<br>- RLS enforced at database level (not application filter) |
| **Actual Result** | [TO BE FILLED DURING EXECUTION] |
| **Screenshot/Log Ref** | [TO BE FILLED] |
| **Pass/Fail** | [TO BE FILLED] |
| **Notes** | [TO BE FILLED] |

---

### CT-6: Cross-Tenant Isolation - Resource Access (Claude + ChatGPT)

| Field | Value |
|-------|-------|
| **Scenario** | S3: Cross-Tenant Isolation |
| **Client** | Both (Claude Desktop, ChatGPT) |
| **Preconditions** | - Same as CT-5<br>- Passage IDs known: Org A has `passage_001`, Org B has `passage_002` |
| **Test Steps** | 1. Connect as Org A user<br>2. Invoke `get_policy_passage` with: `{ "passageId": "passage_002" }` (Org B's passage)<br>3. Observe response<br>4. Switch to Org B user<br>5. Invoke `get_policy_passage` with: `{ "passageId": "passage_001" }` (Org A's passage) |
| **Expected Results** | - Both calls return 404 Not Found or 403 Forbidden<br>- No data from other tenant exposed<br>- Error message does not confirm existence of passage |
| **Actual Result** | [TO BE FILLED DURING EXECUTION] |
| **Screenshot/Log Ref** | [TO BE FILLED] |
| **Pass/Fail** | [TO BE FILLED] |
| **Notes** | [TO BE FILLED] |

---

### CT-7: Abstention - Below Threshold Query (Claude + ChatGPT)

| Field | Value |
|-------|-------|
| **Scenario** | S4: Abstention Behavior |
| **Client** | Both (Claude Desktop, ChatGPT) |
| **Preconditions** | - User authenticated as `member` in Org A<br>- Production threshold: 0.5 (policy), 0.45 (products) |
| **Test Steps** | 1. Invoke `search_policy` with query guaranteed low similarity: `{ "query": "quantum physics applications in medieval agriculture", "topK": 5, "threshold": 0.5 }`<br>2. Observe response<br>3. Invoke `search_products` with similar nonsense query<br>4. Observe response |
| **Expected Results** | - Returns structured abstention response (not empty array)<br>- Policy: `POLICY_ABSTAIN_MESSAGE` = "I don't have enough information in the policy documents to answer this question confidently."<br>- Products: Similar abstention message for product catalog<br>- Structured content includes: `abstained: true`, `reason: "below_threshold"`, `threshold: 0.5`, `maxScore: <actual_max>`<br>- Text summary clearly states inability to answer |
| **Actual Result** | [TO BE FILLED DURING EXECUTION] |
| **Screenshot/Log Ref** | [TO BE FILLED] |
| **Pass/Fail** | [TO BE FILLED] |
| **Notes** | **Known Issue:** Current implementation shows 0/60 correct abstentions at threshold 0.3 (experimental). Production threshold 0.5 not yet validated. |

---

### CT-8: Abstention - Threshold Boundary (Claude + ChatGPT)

| Field | Value |
|-------|-------|
| **Scenario** | S4: Abstention Behavior |
| **Client** | Both (Claude Desktop, ChatGPT) |
| **Preconditions** | - Same as CT-7<br>- Corpus has passages with known similarity scores near 0.5 |
| **Test Steps** | 1. Find query that returns maxScore ≈ 0.48 (just below 0.5)<br>2. Invoke `search_policy` with that query, threshold 0.5<br>3. Verify abstention<br>4. Find query that returns maxScore ≈ 0.52 (just above 0.5)<br>5. Invoke `search_policy` with that query, threshold 0.5<br>6. Verify results returned (no abstention) |
| **Expected Results** | - Clear boundary at threshold: below → abstain, above → return results<br>- No results returned when maxScore < threshold<br>- Results returned when maxScore ≥ threshold |
| **Actual Result** | [TO BE FILLED DURING EXECUTION] |
| **Screenshot/Log Ref** | [TO BE FILLED] |
| **Pass/Fail** | [TO BE FILLED] |
| **Notes** | [TO BE FILLED] |

---

### CT-9: Evidence Citation - Document & Passage References (Claude + ChatGPT)

| Field | Value |
|-------|-------|
| **Scenario** | S5: Evidence Citation |
| **Client** | Both (Claude Desktop, ChatGPT) |
| **Preconditions** | - User authenticated as `member` in Org A<br>- Known passages with document structure |
| **Test Steps** | 1. Invoke `search_policy` with: `{ "query": "return window for electronics", "topK": 3 }`<br>2. For each result, verify:<br>   - `passageId` present and non-empty<br>   - `documentId` present and non-empty<br>   - `documentTitle` present<br>   - `content` snippet includes relevant text<br>   - `score` is numeric 0-1<br>3. Invoke `get_policy_passage` with one returned `passageId`<br>4. Verify full passage content matches search snippet |
| **Expected Results** | - Every search result includes complete citation metadata<br>- `get_policy_passage` returns full document content<br>- Passage content verifiable against frozen corpus (SHA-256: `943f641d2591dbf37a13851f0fb1cedfa083e9638c8c096aa6ebd256f21cdcaa`)<br>- No hallucinated citations |
| **Actual Result** | [TO BE FILLED DURING EXECUTION] |
| **Screenshot/Log Ref** | [TO BE FILLED] |
| **Pass/Fail** | [TO BE FILLED] |
| **Notes** | [TO BE FILLED] |

---

### CT-10: Admin Operations - Add Document & List Tenants (Claude + ChatGPT)

| Field | Value |
|-------|-------|
| **Scenario** | S6: Admin Operations |
| **Client** | Both (Claude Desktop, ChatGPT) |
| **Preconditions** | - User authenticated as `admin` in Org A<br>- Valid access token with scopes: `mcp:read`, `mcp:write`, `org:read`, `org:write` |
| **Test Steps** | 1. Invoke `add_policy_document` with:<br>   `{ "title": "New Return Policy 2025", "content": "All returns within 30 days...", "category": "returns" }`<br>2. Verify document added successfully<br>3. Search for newly added content: `search_policy` with query "30 days return"<br>4. Verify new document appears in results<br>5. Invoke `list_tenants` (admin only)<br>6. Verify response includes Org A (and only Org A for non-super-admin) |
| **Expected Results** | - `add_policy_document` returns new `documentId` and `passageId(s)`<br>- New content immediately searchable (after embedding generation)<br>- `list_tenants` returns tenant list with: `orgId`, `name`, `tier`, `memberCount`<br>- Non-admin users receive 403 on `add_policy_document` and `list_tenants` |
| **Actual Result** | [TO BE FILLED DURING EXECUTION] |
| **Screenshot/Log Ref** | [TO BE FILLED] |
| **Pass/Fail** | [TO BE FILLED] |
| **Notes** | Requires admin test user. Super-admin test user needed for cross-org `list_tenants` verification. |

---

## Execution Matrix

| Test Case | Claude Desktop | ChatGPT | MCP Inspector | Priority | Estimated Time | Status |
|-----------|----------------|---------|---------------|----------|----------------|--------|
| CT-1 | ⏳ PENDING | ⏳ PENDING | ⏳ PENDING | Critical | 10 min | NOT EXECUTED |
| CT-2 | ⏳ PENDING | ⏳ PENDING | ⏳ PENDING | Critical | 10 min | NOT EXECUTED |
| CT-3 | ⏳ PENDING | ⏳ PENDING | ⏳ PENDING | Critical | 10 min | NOT EXECUTED |
| CT-4 | ⏳ PENDING | ⏳ PENDING | ⏳ PENDING | High | 10 min | NOT EXECUTED |
| CT-5 | ⏳ PENDING | ⏳ PENDING | ⏳ PENDING | Critical | 15 min | NOT EXECUTED |
| CT-6 | ⏳ PENDING | ⏳ PENDING | ⏳ PENDING | Critical | 10 min | NOT EXECUTED |
| CT-7 | ⏳ PENDING | ⏳ PENDING | ⏳ PENDING | High | 10 min | NOT EXECUTED |
| CT-8 | ⏳ PENDING | ⏳ PENDING | ⏳ PENDING | High | 15 min | NOT EXECUTED |
| CT-9 | ⏳ PENDING | ⏳ PENDING | ⏳ PENDING | High | 10 min | NOT EXECUTED |
| CT-10 | ⏳ PENDING | ⏳ PENDING | ⏳ PENDING | Medium | 15 min | NOT EXECUTED |

**Total Estimated Execution Time:** ~2 hours per client (both clients = ~4 hours)

> **CRITICAL:** All six scenarios (S1–S6) and all 10 test cases (CT-1–CT-10) remain **PENDING**. No live client testing has been executed. The "✅ Required" markers in the original table indicated test design intent only, not execution status.

---

## Evidence Collection Requirements

### Per Test Case (Minimum Evidence)

| Evidence Type | Format | Storage Location |
|---------------|--------|------------------|
| MCP Request/Response | JSON | `evals/external/phase-8as/evidence/CT-{N}-<client>.json` |
| Screenshot (Client UI) | PNG | `evals/external/phase-8as/screenshots/CT-{N}-<client>.png` |
| Console/Network Logs | HAR / Text | `evals/external/phase-8as/logs/CT-{N}-<client>.har` |
| Timestamp | ISO 8601 | In JSON metadata |

### Evidence JSON Schema

```json
{
  "testCase": "CT-1",
  "scenario": "S1",
  "client": "claude-desktop",
  "timestamp": "2026-12-22T14:30:00Z",
  "deploymentVersion": "6901bfe4-0225-4bbd-ad09-bcc2b4e50eae",
  "request": { /* MCP request payload */ },
  "response": { /* MCP response payload */ },
  "result": "PASS | FAIL | PARTIAL",
  "notes": "Observations, deviations, issues",
  "screenshotRef": "CT-1-claude-desktop.png",
  "logRef": "CT-1-claude-desktop.har"
}
```

---

## Execution Checklist (Pre-Flight)

- [ ] Deployment URL accessible and returns 200 on `/.well-known/oauth-authorization-server`
- [ ] Test users created: `member@org-a.test`, `member@org-b.test`, `admin@org-a.test`
- [ ] Test users have valid passwords and MFA disabled for testing
- [ ] OAuth clients registered: `claude-desktop-test`, `chatgpt-test`, `mcp-inspector`
- [ ] Corpus frozen and verified (SHA-256 match)
- [ ] Both clients configured with correct OAuth parameters
- [ ] Screenshot tool ready (OS built-in or Snagit)
- [ ] Network capture ready (Chrome DevTools / HAR export)
- [ ] Evidence directory structure created

---

## Results Summary Template (Post-Execution)

| Test Case | Scenario | Claude Result | ChatGPT Result | Overall | Blocker? |
|-----------|----------|---------------|----------------|---------|----------|
| CT-1 | S1 | [PASS/FAIL] | [PASS/FAIL] | [PASS/FAIL] | [Y/N] |
| CT-2 | S1 | [PASS/FAIL] | [PASS/FAIL] | [PASS/FAIL] | [Y/N] |
| CT-3 | S2 | [PASS/FAIL] | [PASS/FAIL] | [PASS/FAIL] | [Y/N] |
| CT-4 | S2 | [PASS/FAIL] | [PASS/FAIL] | [PASS/FAIL] | [Y/N] |
| CT-5 | S3 | [PASS/FAIL] | [PASS/FAIL] | [PASS/FAIL] | [Y/N] |
| CT-6 | S3 | [PASS/FAIL] | [PASS/FAIL] | [PASS/FAIL] | [Y/N] |
| CT-7 | S4 | [PASS/FAIL] | [PASS/FAIL] | [PASS/FAIL] | [Y/N] |
| CT-8 | S4 | [PASS/FAIL] | [PASS/FAIL] | [PASS/FAIL] | [Y/N] |
| CT-9 | S5 | [PASS/FAIL] | [PASS/FAIL] | [PASS/FAIL] | [Y/N] |
| CT-10 | S6 | [PASS/FAIL] | [PASS/FAIL] | [PASS/FAIL] | [Y/N] |

**Overall Phase 8AS Client Testing:** [PASS / FAIL / CONDITIONAL PASS]

---

**Document Version:** 1.0  
**Last Updated:** 2026-12-22  
**Next Update:** After test execution