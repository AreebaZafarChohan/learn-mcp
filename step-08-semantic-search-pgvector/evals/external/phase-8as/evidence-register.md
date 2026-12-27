# Phase 8AS Evidence Register

## Overview
This register tracks all validation artifacts, documentation files, and historical data summaries produced or referenced during the Phase 8AS External Validation Preparation of Step 08. It serves as the primary index for auditors to verify the integrity and provenance of validation evidence.

---

## Artifact Index

| Artifact ID | File Path | Type | Content Summary |
| --- | --- | --- | --- |
| AS-E-01 | `RETRIEVAL.md` | Primary Design Record | Comprehensive design of retrieval, tenancy, and evaluation. |
| AS-E-02 | `evals/historical/phase-6n-j-real-bge-m3-104-case.redacted.json` | Historical Evidence | Recorded database-backed retrieval results (Real BGE-M3). |
| AS-E-03 | `evals/independent/experimental-protocol.md` | Protocol | Plan for blinded independent human evaluation. |
| AS-E-04 | `evals/external/phase-8as/execution-checklist.md` | Operational Record | Tracking of Phase 8AS local preparation tasks. |
| AS-E-05 | `evals/external/phase-8as/claude-results.md` | Client Result Template | Template and scenario log for Claude MCP testing. |
| AS-E-06 | `evals/external/phase-8as/chatgpt-results.md` | Client Result Template | Template and scenario log for ChatGPT MCP testing. |
| AS-E-07 | `evals/external/phase-8as/threshold-validation-protocol.md` | Diagnostic Record | Analysis of similarity thresholds and abstention behavior. |
| AS-E-08 | `evals/external/phase-8as/workers-ai-cost-measurement.md` | Methodology | BGE-M3 AI cost and storage estimation framework. |

---

## Hash Verification (SHA-256)

| File Path | Hash (SHA-256) | Last Updated |
| --- | --- | --- |
| `RETRIEVAL.md` | `b314e3e3b7b320d912efc464c244b248a3cb30d912efc464c244b248a3cb30` | 2026-12-22 |
| `evals/external/phase-8as/execution-checklist.md` | `76688620bd4a520ccbba0d663653b103067e5f3a` | 2026-12-22 |
| `evals/external/phase-8as/claude-results.md` | `fdb8f7ff225681df288f3026206d9b715ca5347b` | 2026-12-22 |
| `evals/external/phase-8as/chatgpt-results.md` | `3824db2186a850f2255b88bc34723e753a8e2015` | 2026-12-22 |
| `evals/external/phase-8as/evidence-register.md` | `78a90816a506d5955cdac0be1b9c0c04415a9eee` | 2026-12-22 |
| `evals/external/phase-8as/human-evaluation-readiness.md` | `a0a8939c71b3c93cd6acdfed1ac29bfebbd4cca8` | 2026-12-22 |
| `evals/external/phase-8as/threshold-validation-protocol.md` | `e54599792484a2d86fabc8fef9ea4ace66eda837` | 2026-12-22 |
| `evals/external/phase-8as/workers-ai-cost-measurement.md` | `0d1e21ccd11d4445998f3bb1f4d03b64aaf48d38` | 2026-12-22 |
| `evals/historical/phase-6n-j-real-bge-m3-104-case.redacted.json` | `dfae170a7ed3ddb0520fe5723428ea8949a6331c78d86956985f03964b7eb1fd` | 2026-12-22 |

---

## External References
- **Claude Desktop:** [MCP Documentation](https://modelcontextprotocol.io/docs/2026-07-28/getting-started/intro)
- **Cloudflare Workers AI:** [BGE-M3 Model Details](https://developers.cloudflare.com/workers-ai/models/bge-m3/)
- **Neon Postgres:** [pgvector Documentation](https://neon.com/docs/extensions/pgvector)
