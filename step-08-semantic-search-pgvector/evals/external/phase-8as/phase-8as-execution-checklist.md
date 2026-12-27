# Phase 8AS: Execution Checklist — Master Sign-Off

**Deployment Version:** `6901bfe4-0225-4bbd-ad09-bcc2b4e50eae`
**Deployment URL:** `https://learn-mcp-step-08.areebazafar715.workers.dev`
**Date:** 2026-12-22
**Status:** ❌ NOT READY — 3 CRITICAL BLOCKERS UNRESOLVED

---

## Overview

This master checklist tracks **ALL** Phase 8AS preparation and execution items. Each item references its source document. No item may be skipped. All items require explicit sign-off.

**Total Items:** 87
**Completion Target:** 100% before external validation sign-off

---

## Section A: MCP Client Connection Readiness (from mcp-client-connection-readiness.md)

| # | Item | Reference | Status | Sign-Off | Date | Notes |
|---|------|-----------|--------|----------|------|-------|
| A1 | OAuth metadata discoverable at `/.well-known/oauth-authorization-server` | §1.1 | ☐ | | | |
| A2 | Authorization endpoint accepts `response_type=code` + PKCE | §1.2 | ☐ | | | |
| A3 | Token endpoint returns access+refresh tokens on valid code | §1.3 | ☐ | | | |
| A4 | JWKS endpoint returns valid keys | §1.1 | ☐ | | | |
| A5 | Dynamic client registration works for test clients | §1.4 | ☐ | | | |
| A6 | PKCE enforcement verified (fails without challenge) | §1.2 | ☐ | | | |
| A7 | MCP endpoint returns 401 without auth | §4.1 | ☐ | | | |
| A8 | MCP endpoint returns 200 with valid token | §4.1 | ☐ | | | |
| A9 | Tools list returns exactly 6 tools with correct schemas | §2.2 | ☐ | | | |
| A10 | `search_policy` executes and returns structured results | §2.4 | ☐ | | | |
| A11 | `search_products` executes and returns structured results | §2.4 | ☐ | | | |
| A12 | Token refresh works when access token expires | §2.4 | ☐ | | | |
| A13 | Revocation endpoint invalidates tokens | §2.4 | ☐ | | | |
| A14 | Claude Desktop config documented and tested | §2.1 | ☐ | | | |
| A15 | ChatGPT custom MCP server config documented and tested | §3.1 | ☐ | | | |
| A16 | MCP 2026-07-28 protocol compliance verified | §4.1 | ☐ | | | |
| A17 | All 9 required MCP methods implemented | §4.2 | ☐ | | | |
| A18 | Capabilities correctly advertised | §4.3 | ☐ | | | |
| A19 | Tenant resolution flow verified (token → org_id → RLS) | §5.1 | ☐ | | | |
| A20 | Cross-tenant isolation: search returns only own org data | §5.2 | ☐ | | | |
| A21 | Cross-tenant isolation: resource access returns 404/403 | §5.2 | ☐ | | | |
| A22 | Role-based access control verified for all 6 tools | §5.3 | ☐ | | | |
| A23 | MCP Inspector connection tested | §7.1 | ☐ | | | |
| A24 | Manual OAuth flow tested end-to-end | §7.2 | ☐ | | | |
| A25 | MCP initialize tested with valid token | §7.3 | ☐ | | | |

**Section A Complete:** ☐ **Sign-Off:** _______________ **Date:** ___________

---

## Section B: Six-Scenario Client Test Execution (from six-scenario-client-test-execution.md)

| # | Item | Reference | Status | Sign-Off | Date | Notes |
|---|------|-----------|--------|----------|------|-------|
| B1 | Test users created: member@org-a, member@org-b, admin@org-a | Pre-flight | ☐ | | | |
| B2 | OAuth clients registered for all test clients | Pre-flight | ☐ | | | |
| B3 | Corpus frozen and SHA-256 verified | Pre-flight | ☐ | | | |
| B4 | Evidence directory structure created | Evidence | ☐ | | | |
| B5 | Screenshot tool ready | Pre-flight | ☐ | | | |
| B6 | Network capture ready (HAR export) | Pre-flight | ☐ | | | |
| B7 | **CT-1**: Policy search basic query (Claude) | CT-1 | ☐ | | | |
| B8 | **CT-1**: Policy search basic query (ChatGPT) | CT-1 | ☐ | | | |
| B9 | **CT-2**: Policy search edge cases (Claude) | CT-2 | ☐ | | | |
| B10 | **CT-2**: Policy search edge cases (ChatGPT) | CT-2 | ☐ | | | |
| B11 | **CT-3**: Product search basic query (Claude) | CT-3 | ☐ | | | |
| B12 | **CT-3**: Product search basic query (ChatGPT) | CT-3 | ☐ | | | |
| B13 | **CT-4**: Product search category filtering (Claude) | CT-4 | ☐ | | | |
| B14 | **CT-4**: Product search category filtering (ChatGPT) | CT-4 | ☐ | | | |
| B15 | **CT-5**: Cross-tenant isolation search (Claude) | CT-5 | ☐ | | | |
| B16 | **CT-5**: Cross-tenant isolation search (ChatGPT) | CT-5 | ☐ | | | |
| B17 | **CT-5**: Cross-tenant isolation search (MCP Inspector) | CT-5 | ☐ | | | |
| B18 | **CT-6**: Cross-tenant resource access (Claude) | CT-6 | ☐ | | | |
| B19 | **CT-6**: Cross-tenant resource access (ChatGPT) | CT-6 | ☐ | | | |
| B20 | **CT-6**: Cross-tenant resource access (MCP Inspector) | CT-6 | ☐ | | | |
| B21 | **CT-7**: Abstention below threshold (Claude) | CT-7 | ☐ | | | |
| B22 | **CT-7**: Abstention below threshold (ChatGPT) | CT-7 | ☐ | | | |
| B23 | **CT-7**: Abstention below threshold (MCP Inspector) | CT-7 | ☐ | | | |
| B24 | **CT-8**: Abstention threshold boundary (Claude) | CT-8 | ☐ | | | |
| B25 | **CT-8**: Abstention threshold boundary (ChatGPT) | CT-8 | ☐ | | | |
| B26 | **CT-8**: Abstention threshold boundary (MCP Inspector) | CT-8 | ☐ | | | |
| B27 | **CT-9**: Evidence citation (Claude) | CT-9 | ☐ | | | |
| B28 | **CT-9**: Evidence citation (ChatGPT) | CT-9 | ☐ | | | |
| B29 | **CT-10**: Admin operations (Claude) | CT-10 | ☐ | | | |
| B30 | **CT-10**: Admin operations (ChatGPT) | CT-10 | ☐ | | | |
| B31 | All evidence JSON files saved with schema | Evidence | ☐ | | | |
| B32 | All screenshots saved (claude.png, chatgpt.png) | Evidence | ☐ | | | |
| B33 | All HAR logs saved | Evidence | ☐ | | | |
| B34 | Results summary template completed | Results | ☐ | | | |
| B35 | Overall Phase 8AS client testing verdict recorded | Results | ☐ | | | |

**Section B Complete:** ☐ **Sign-Off:** _______________ **Date:** ___________

---

## Section C: Independent Human Evaluation Readiness (from independent-human-eval-readiness.md)

| # | Item | Reference | Status | Sign-Off | Date | Notes |
|---|------|-----------|--------|----------|------|-------|
| C1 | Protocol document finalized (experiment-protocol.md v1.0) | §8.1 | ☐ | | | |
| C2 | Corpus frozen with verified SHA-256 | §8.1 | ☐ | | | |
| C3 | Dataset design specified (600 questions) | §8.1 | ☐ | | | |
| C4 | Leakage prevention 11 steps documented | §8.1 | ☐ | | | |
| C5 | Metrics defined (FSR, SR, Abstention P/R, Accuracy) | §8.1 | ☐ | | | |
| C6 | Decision rules finalized (4 candidates A-D) | §8.1 | ☐ | | | |
| C7 | Templates ready in human-review/templates/ | §8.1 | ☐ | | | |
| C8 | Deployment stable at target version | §8.1 | ☐ | | | |
| C9 | **Recruit 2 Primary Reviewers** | §2.1 | ☐ | | **BLOCKER** |
| C10 | **Recruit 1 Adjudicator** | §2.1 | ☐ | | **BLOCKER** |
| C11 | **Recruit Key Custodian B** | §2.1 | ☐ | | **BLOCKER** |
| C12 | NDAs signed for all participants | §2.2 | ☐ | | | |
| C13 | Onboarding package delivered to all | §2.3 | ☐ | | | |
| C14 | Conflict of interest attestations collected | §2.4 | ☐ | | | |
| C15 | Dataset expanded to 600 questions (300/300) | §5.2 | ☐ | | | |
| C16 | Ground truth mappings verified by 2 experts | §5.3 | ☐ | | | |
| C17 | Non-target questions confirmed unanswerable | §5.3 | ☐ | | | |
| C18 | Blind dataset JSONL created (IDs only) | §5.3 | ☐ | | | |
| C19 | Blind dataset SHA-256 computed and recorded | §5.3 | ☐ | | | |
| C20 | Blind dataset sealed with HMAC (split key) | §5.3 | ☐ | | | |
| C21 | Test accounts created for evaluators | §6.1 | ☐ | | | |
| C22 | MCP Inspector pre-configured for evaluators | §6.2 | ☐ | | | |
| C23 | Key ceremony completed (Shamir 2-of-2) | §4.2 | ☐ | | | |
| C24 | Calibration session run (20 questions) | §2.2 | ☐ | | | |
| C25 | Inter-rater reliability ≥ 0.8 Cohen's κ | §2.2 | ☐ | | | |
| C26 | Blind evaluation executed (Stage 6) | §1.1 | ☐ | | | |
| C27 | Adjudication completed (Stage 7) | §1.1 | ☐ | | | |
| C28 | Metrics computed with Wilson CIs (Stages 8-9) | §1.1 | ☐ | | | |
| C29 | Threshold decision applied (Stage 10) | §1.1 | ☐ | | | |
| C30 | Audit trail package assembled (Stage 11) | §7.1 | ☐ | | | |
| C31 | Archive created, signed, stored immutably (Stage 12) | §7.2 | ☐ | | | |
| C32 | Owner attestation recorded | §1.1 | ☐ | | | |

**Section C Complete:** ☐ **Sign-Off:** _______________ **Date:** ___________

---

## Section D: Threshold Validation Protocol (from threshold-validation-protocol.md)

| # | Item | Reference | Status | Sign-Off | Date | Notes |
|---|------|-----------|--------|----------|------|-------|
| D1 | Calibration/held-out/blind splits defined (200/200/200) | §2.1 | ☐ | | | |
| D2 | Calibration sweep script created (npm run eval:threshold:sweep) | §7.2 | ☐ | | | |
| D3 | Validation script created (npm run eval:threshold:validate) | §7.2 | ☐ | | | |
| D4 | Report script created (npm run eval:threshold:report) | §7.2 | ☐ | | | |
| D5 | Wilson CI calculation implemented | §3.1 | ☐ | | | |
| D6 | McNemar's test implemented | §4.1 | ☐ | | | |
| D7 | **Experimental threshold 0.3 root cause investigated** | §6.2 | ☐ | | **CRITICAL** |
| D8 | Score distributions plotted (target vs non-target) | §6.3 | ☐ | | | |
| D9 | Reliability diagram computed | §6.3 | ☐ | | | |
| D10 | selectPassages empty-handling verified | §6.3 | ☐ | | | |
| D11 | Abstention logic in searchPolicyPassages verified | §6.3 | ☐ | | | |
| D12 | Synthetic non-target queries tested | §6.3 | ☐ | | | |
| D13 | Calibration sweep executed on calibration set | §7.2 | ☐ | | | |
| D14 | Optimal thresholds identified (policy + product) | §7.2 | ☐ | | | |
| D15 | Held-out validation executed | §7.2 | ☐ | | | |
| D16 | Wilson CIs computed for all priority metrics | §3.2 | ☐ | | | |
| D17 | McNemar's test: p > 0.05 (no degradation) | §4.1 | ☐ | | | |
| D18 | Human evaluation overlap agreement measured | §7.2 | ☐ | | | |
| D19 | Freeze declaration signed (THRESHOLD_FREEZE.md) | §4.2 | ☐ | | | |
| D20 | Source code updated with frozen thresholds | §4.2 | ☐ | | | |
| D21 | Re-deployed and smoke tested | §7.2 | ☐ | | | |
| D22 | Go/No-Go decision for client testing recorded | §8.1 | ☐ | | | |

**Section D Complete:** ☐ **Sign-Off:** _______________ **Date:** ___________

---

## Section E: Workers AI Cost Measurement (from workers-ai-cost-measurement-readiness.md)

| # | Item | Reference | Status | Sign-Off | Date | Notes |
|---|------|-----------|--------|----------|------|-------|
| E1 | Token counting verified (tiktoken cl100k_base) | §2.2 | ☐ | | | |
| E2 | Batch processing verified (batchSize=32) | §2.2 | ☐ | | | |
| E3 | API call counter wrapper added to callWorkersAI | §5.2 | ☐ | | | |
| E4 | Latency tracker wrapper added to callWorkersAI | §5.2 | ☐ | | | |
| E5 | Cost calculator module created (src/cost-tracker.ts) | §5.2 | ☐ | | | |
| E6 | OpenTelemetry metrics module created (src/metrics.ts) | §5.3 | ☐ | | | |
| E7 | Counters: requests, tokens, cost, latency | §5.3 | ☐ | | | |
| E8 | Cloudflare Dashboard access verified | §5.1 | ☐ | | | |
| E9 | Current Workers AI pricing confirmed ($0.011/1M neurons) | §3.1 | ☐ | | | |
| E10 | Pre-validation baseline measured (cold/warm/throughput/error) | §6.1 | ☐ | | | |
| E11 | Cost guard implemented (MAX_COST_PER_RUN_USD = 1.00) | §8.2 | ☐ | | | |
| E12 | Cost warning implemented (WARNING_COST_PER_RUN_USD = 0.10) | §8.2 | ☐ | | | |
| E13 | Client testing cost tracked per CT case | §6.2 | ☐ | | | |
| E14 | Independent evaluation cost tracked (600 questions) | §6.3 | ☐ | | | |
| E15 | Cloudflare dashboard cross-reference completed | §7.2 | ☐ | | | |
| E16 | Variance < 10% between estimated and actual | §7.2 | ☐ | | | |
| E17 | Cost report generated and archived | §7.1 | ☐ | | | |
| E18 | No cost guard triggered during validation | §9.2 | ☐ | | | |
| E19 | Latency within SLA bounds | §9.2 | ☐ | | | |

**Section E Complete:** ☐ **Sign-Off:** _______________ **Date:** ___________

---

## Section F: Evidence Register & Documentation (from phase-8as-evidence-register.md)

| # | Item | Reference | Status | Sign-Off | Date | Notes |
|---|------|-----------|--------|----------|------|-------|
| F1 | Evidence register created with all 87 items | Evidence Register | ☐ | | | |
| F2 | SHA-256 computed for all evidence files | Evidence Register | ☐ | | | |
| F3 | Provenance chain documented for each artifact | Evidence Register | ☐ | | | |
| F4 | All 7 Phase 8AS documents present and complete | This doc | ☐ | | | |
| F5 | Cross-reference index created (item → document → evidence) | Evidence Register | ☐ | | | |
| F6 | Archive manifest signed and stored | Evidence Register | ☐ | | | |

**Section F Complete:** ☐ **Sign-Off:** _______________ **Date:** ___________

---

## Section G: Overall Phase 8AS Sign-Off

### G.1 Section Completion Summary

| Section | Items | Complete | % | Blocker? |
|---------|-------|----------|-----|----------|
| A: MCP Client Connection | 25 | 0 | 0% | **YES (NOT LIVE-TESTED)** |
| B: Client Test Execution | 35 | 0 | 0% | **YES (ALL PENDING)** |
| C: Human Evaluation Readiness | 32 | 0 | 0% | **YES (C9-C11, C15)** |
| D: Threshold Validation | 22 | 0 | 0% | **YES (D7 CRITICAL)** |
| E: Cost Measurement | 19 | 0 | 0% | **YES (INFRA NOT DEPLOYED)** |
| F: Evidence Register | 6 | 0 | 0% | |
| **TOTAL** | **139** | **0** | **0%** | **5 BLOCKERS** |

### G.2 Blocker Resolution Required

| Blocker | Description | Owner | Target Date | Resolution |
|---------|-------------|-------|-------------|------------|
| **A1-A25** | MCP client connection NOT live-tested (all items PENDING) | Platform Engineer | 2026-12-29 | |
| **B1-B35** | All 6 scenarios / 10 test cases PENDING — no live execution | Validation Lead | 2027-01-12 | |
| **C9-C11** | Human participants not recruited (2 reviewers, 1 adjudicator, key custodian) | Project Lead | 2026-12-29 | |
| **C15** | Dataset only 108/600 questions | Domain Experts | 2027-01-05 | |
| **D7** | Abstention mechanism root cause unknown (threshold 0.3 failed 0/60) | Retrieval Lead | 2026-12-26 | **CRITICAL** |
| **E1-E19** | Cost measurement infrastructure NOT deployed | Platform Engineer | 2027-01-05 | |

### G.3 Final Phase 8AS Verdict

**Current Verdict:** ❌ **NOT READY** — 3 critical blockers unresolved

**Conditions for READY:**
1. All 139 items ☐ complete
2. All 3 blockers ☐ resolved
3. Section A-D-E ☐ 100% (Sections C-F may be parallel)
4. Owner attestation ☐ signed

### G.4 Signatures

| Role | Name | Date | Signature |
|------|------|------|-----------|
| Platform Engineer | | | |
| Retrieval Lead | | | |
| Validation Lead | | | |
| Project Lead | | | |
| **Owner (Attestation)** | | | |

---

## Appendix: Quick Reference — Document Map

| Document | Purpose | Key Sections |
|----------|---------|--------------|
| `mcp-client-connection-readiness.md` | OAuth + MCP connection validation | §1-7 |
| `six-scenario-client-test-execution.md` | 10 test cases, 6 scenarios, evidence template | CT-1 to CT-10 |
| `independent-human-eval-readiness.md` | 12-stage protocol, participant roster, templates | §1-9 |
| `threshold-validation-protocol.md` | Calibration, Wilson CI, freeze protocol | §1-10 |
| `workers-ai-cost-measurement-readiness.md` | Neuron measurement, cost model, reporting | §1-10 |
| `phase-8as-execution-checklist.md` | **THIS FILE** — Master checklist | A-G |
| `phase-8as-evidence-register.md` | Evidence inventory with SHA-256 hashes | All |

---

**Document Version:** 1.0  
**Last Updated:** 2026-12-22  
**Next Update:** After each execution session