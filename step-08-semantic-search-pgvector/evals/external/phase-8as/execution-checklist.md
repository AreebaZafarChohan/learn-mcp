# Phase 8AS Execution Checklist

## Overview
This checklist defines the operational runbook and local preparation steps for **Phase 8AS External Validation Preparation** of Step 08 (`step-08-semantic-search-pgvector`). All tasks adhere to the strict protocol of performing local preparation and documentation without duplicating work already completed in Phase 8AR or introducing unauthorized code/state mutations.

---

## Pre-Execution Verification
- [x] Verify git status and ensure working tree is clean or tracked appropriately.
- [x] Confirm no unauthorized code mutations or prompt modifications have occurred.
- [x] Check existing status in `STEP08-STATUS.md` and retrieval design in `RETRIEVAL.md`.
- [x] Verify existing client testing runbook in `CLIENT-TESTING.md`.

---

## Phase 8AS Execution Tasks

### Task 1: Directory & Structure Setup
- [x] Create directory `evals/external/phase-8as/` for external validation documentation.

### Task 2: Documentation Generation
- [x] **Execution Checklist** (`evals/external/phase-8as/execution-checklist.md`): Defines steps, guardrails, and verification tasks.
- [x] **Claude Client Results** (`evals/external/phase-8as/claude-results.md`): Structured documentation template and recording protocol for Claude MCP client interaction.
- [x] **ChatGPT Client Results** (`evals/external/phase-8as/chatgpt-results.md`): Structured documentation template and recording protocol for ChatGPT custom MCP server interaction.
- [x] **Evidence Register** (`evals/external/phase-8as/evidence-register.md`): Consolidated table of all validation artifacts, hashes, and source references.
- [x] **Human Evaluation Readiness** (`evals/external/phase-8as/human-evaluation-readiness.md`): Protocol status for transitioning from automated preflight checks to blinded human review.
- [x] **Threshold Validation Protocol** (`evals/external/phase-8as/threshold-validation-protocol.md`): Documentation of similarity threshold behavior and abstention diagnostics.
- [x] **Workers AI Cost Measurement** (`evals/external/phase-8as/workers-ai-cost-measurement.md`): Methodology and estimation framework for BGE-M3 embedding generation and query costs.

---

## Post-Preparation Sign-Off
- [x] All Phase 8AS files created in `evals/external/phase-8as/`.
- [x] Complete local verification that no duplicate engineering steps were run.
- [x] Ready for review and subsequent operator approval.