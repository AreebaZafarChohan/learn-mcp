# Phase 8AS: Evidence Register

**Deployment Version:** `6901bfe4-0225-4bbd-ad09-bcc2b4e50eae`
**Deployment URL:** `https://learn-mcp-step-08.areebazafar715.workers.dev`
**Date:** 2026-12-22
**Status:** ❌ REGISTER INITIALIZED — AWAITING EVIDENCE COLLECTION (0% COMPLETE)

---

## 1. Overview

This evidence register catalogs **ALL artifacts** produced during Phase 8AS external validation preparation and execution. Each entry includes:
- Unique Evidence ID
- Source Document & Checklist Item
- File Path
- SHA-256 Hash (computed at creation)
- Provenance (who/what created it, when, how)
- Verification Status

**Total Expected Evidence Items:** 139+ (per execution checklist)

---

## 2. Evidence Classification

| Class | Prefix | Description | Retention |
|-------|--------|-------------|-----------|
| **Protocol** | `PROTO-` | Protocol documents, templates, configs | Permanent |
| **Infrastructure** | `INFRA-` | Deployment configs, scripts, tooling | Permanent |
| **Measurement** | `MEAS-` | Raw metrics, logs, cost data | 2 years |
| **Test Execution** | `TEST-` | Test results, screenshots, HAR files | 2 years |
| **Human Evaluation** | `HUME-` | Scores, adjudications, agreements | Permanent |
| **Calibration** | `CAL-` | Threshold sweeps, validation reports | Permanent |
| **Cost** | `COST-` | Cost reports, dashboard exports | 2 years |
| **Audit** | `AUDIT-` | Access logs, key ceremonies, attestations | Permanent |

---

## 3. Phase 8AS Core Documents (Pre-Execution Evidence)

| Evidence ID | Class | Title | Source Doc | File Path | SHA-256 | Created | Provenance | Verified |
|-------------|-------|-------|------------|-----------|---------|---------|------------|----------|
| PROTO-001 | Protocol | MCP Client Connection Readiness | A | `evals/external/phase-8as/mcp-client-connection-readiness.md` | `PENDING` | 2026-12-22 | Claude Code (Phase 8AS prep) | ❌ NOT VERIFIED |
| PROTO-002 | Protocol | Six-Scenario Client Test Execution | B | `evals/external/phase-8as/six-scenario-client-test-execution.md` | `PENDING` | 2026-12-22 | Claude Code (Phase 8AS prep) | ❌ NOT VERIFIED |
| PROTO-003 | Protocol | Independent Human Evaluation Readiness | C | `evals/external/phase-8as/independent-human-eval-readiness.md` | `PENDING` | 2026-12-22 | Claude Code (Phase 8AS prep) | ❌ NOT VERIFIED |
| PROTO-004 | Protocol | Threshold Validation Protocol | D | `evals/external/phase-8as/threshold-validation-protocol.md` | `PENDING` | 2026-12-22 | Claude Code (Phase 8AS prep) | ❌ NOT VERIFIED |
| PROTO-005 | Protocol | Workers AI Cost Measurement Readiness | E | `evals/external/phase-8as/workers-ai-cost-measurement-readiness.md` | `PENDING` | 2026-12-22 | Claude Code (Phase 8AS prep) | ❌ NOT VERIFIED |
| PROTO-006 | Protocol | Phase 8AS Execution Checklist | F | `evals/external/phase-8as/phase-8as-execution-checklist.md` | `PENDING` | 2026-12-22 | Claude Code (Phase 8AS prep) | ❌ NOT VERIFIED |
| PROTO-007 | Protocol | Phase 8AS Evidence Register | F | `evals/external/phase-8as/phase-8as-evidence-register.md` | `PENDING` | 2026-12-22 | Claude Code (Phase 8AS prep) | ❌ NOT VERIFIED |

---

## 4. Reference Documents (Input Evidence)

| Evidence ID | Class | Title | Source | File Path | SHA-256 | Verified |
|-------------|-------|-------|--------|-----------|---------|----------|
| INFRA-001 | Infrastructure | Step 08 Status Dashboard | — | `STEP08-STATUS.md` | `PENDING` | ❌ NOT VERIFIED |
| INFRA-002 | Infrastructure | Client Testing Runbook | — | `CLIENT-TESTING.md` | `PENDING` | ❌ NOT VERIFIED |
| INFRA-003 | Infrastructure | Retrieval Design Document | — | `RETRIEVAL.md` | `PENDING` | ❌ NOT VERIFIED |
| INFRA-004 | Infrastructure | Independent Evaluation Progress Tracker | — | `evals/independent/PROGRESS-TRACKER.md` | `PENDING` | ❌ NOT VERIFIED |
| INFRA-005 | Infrastructure | Evidence Index (Phase 8AQ) | — | `evals/independent/phase-8aq-evidence-index.md` | `PENDING` | ❌ NOT VERIFIED |
| INFRA-006 | Infrastructure | Evidence-Backed Acceptance (Phase 8AQ) | — | `evals/independent/phase-8aq-evidence-backed-acceptance.md` | `PENDING` | ❌ NOT VERIFIED |
| INFRA-007 | Infrastructure | Technical Gap Closure (Phase 8AR) | — | `evals/independent/phase-8ar-technical-gap-closure.md` | `PENDING` | ❌ NOT VERIFIED |
| INFRA-008 | Infrastructure | Human Review Status Tracker | — | `evals/independent/human-review/status-tracker.md` | `PENDING` | ❌ NOT VERIFIED |
| INFRA-009 | Infrastructure | Experiment Protocol | — | `evals/independent/experiment-protocol.md` | `PENDING` | ❌ NOT VERIFIED |
| INFRA-010 | Infrastructure | Package.json (scripts, deps) | — | `package.json` | `PENDING` | ❌ NOT VERIFIED |
| INFRA-011 | Infrastructure | Cloudflare Config | — | `cloudflare.config.ts` | `PENDING` | ❌ NOT VERIFIED |
| INFRA-012 | Infrastructure | Retrieval Source Code | — | `src/retrieval.ts` | `PENDING` | ❌ NOT VERIFIED |
| INFRA-013 | Infrastructure | Embeddings Source Code | — | `src/embeddings.ts` | `PENDING` | ❌ NOT VERIFIED |
| INFRA-014 | Infrastructure | Step 08 README | — | `README.md` | `PENDING` | ❌ NOT VERIFIED |
| INFRA-015 | Infrastructure | Vitest Config | — | `vitest.config.ts` | `PENDING` | ❌ NOT VERIFIED |
| INFRA-016 | Infrastructure | Cross-Tier Isolation Tests | — | `test/tenancy/cross-tier-isolation.test.ts` | `PENDING` | ❌ NOT VERIFIED |
| INFRA-017 | Infrastructure | Identity Tests | — | `test/tenancy/identity.test.ts` | `PENDING` | ❌ NOT VERIFIED |
| INFRA-018 | Infrastructure | Human Review Templates (dir) | — | `evals/independent/human-review/templates/` | `PENDING` | ❌ NOT VERIFIED |
| INFRA-019 | Infrastructure | Deployment Version | — | `6901bfe4-0225-4bbd-ad09-bcc2b4e50eae` | N/A | ❌ NOT VERIFIED |
| INFRA-020 | Infrastructure | Frozen Corpus SHA-256 | — | `943f641d2591dbf37a13851f0fb1cedfa083e9638c8c096aa6ebd256f21cdcaa` | N/A | ❌ NOT VERIFIED |

---

## 5. Test Execution Evidence (To Be Generated)

### 5.1 Client Testing Evidence (Section B)

| Evidence ID | Class | Test Case | Client | File Path Pattern | Status |
|-------------|-------|-----------|--------|-------------------|--------|
| TEST-001 | Test Execution | CT-1 | Claude | `evals/external/phase-8as/evidence/CT-1-claude.json` | ⏳ |
| TEST-002 | Test Execution | CT-1 | ChatGPT | `evals/external/phase-8as/evidence/CT-1-chatgpt.json` | ⏳ |
| TEST-003 | Test Execution | CT-1 | Screenshot | `evals/external/phase-8as/screenshots/CT-1-claude.png` | ⏳ |
| TEST-004 | Test Execution | CT-1 | Screenshot | `evals/external/phase-8as/screenshots/CT-1-chatgpt.png` | ⏳ |
| TEST-005 | Test Execution | CT-1 | HAR Log | `evals/external/phase-8as/logs/CT-1-claude.har` | ⏳ |
| TEST-006 | Test Execution | CT-1 | HAR Log | `evals/external/phase-8as/logs/CT-1-chatgpt.har` | ⏳ |
| TEST-007 | Test Execution | CT-2 | Claude | `evals/external/phase-8as/evidence/CT-2-claude.json` | ⏳ |
| TEST-008 | Test Execution | CT-2 | ChatGPT | `evals/external/phase-8as/evidence/CT-2-chatgpt.json` | ⏳ |
| ... | ... | ... | ... | ... | ⏳ |
| TEST-060 | Test Execution | CT-10 | ChatGPT | `evals/external/phase-8as/evidence/CT-10-chatgpt.json` | ⏳ |
| TEST-061 | Test Execution | CT-10 | Screenshot | `evals/external/phase-8as/screenshots/CT-10-claude.png` | ⏳ |
| TEST-062 | Test Execution | CT-10 | Screenshot | `evals/external/phase-8as/screenshots/CT-10-chatgpt.png` | ⏳ |
| TEST-063 | Test Execution | CT-10 | HAR Log | `evals/external/phase-8as/logs/CT-10-claude.har` | ⏳ |
| TEST-064 | Test Execution | CT-10 | HAR Log | `evals/external/phase-8as/logs/CT-10-chatgpt.har` | ⏳ |
| TEST-065 | Test Execution | Summary | Both | `evals/external/phase-8as/evidence/CLIENT_TEST_SUMMARY.md` | ⏳ |

### 5.2 Cross-Tenant Isolation Evidence (MCP Inspector)

| Evidence ID | Class | Test Case | Client | File Path Pattern | Status |
|-------------|-------|-----------|--------|-------------------|--------|
| TEST-101 | Test Execution | CT-5 | MCP Inspector | `evals/external/phase-8as/evidence/CT-5-inspector.json` | ⏳ |
| TEST-102 | Test Execution | CT-6 | MCP Inspector | `evals/external/phase-8as/evidence/CT-6-inspector.json` | ⏳ |
| TEST-103 | Test Execution | CT-7 | MCP Inspector | `evals/external/phase-8as/evidence/CT-7-inspector.json` | ⏳ |
| TEST-104 | Test Execution | CT-8 | MCP Inspector | `evals/external/phase-8as/evidence/CT-8-inspector.json` | ⏳ |

---

## 6. Human Evaluation Evidence (To Be Generated)

| Evidence ID | Class | Stage | Description | File Path Pattern | Status |
|-------------|-------|-------|-------------|-------------------|--------|
| HUME-001 | Human Evaluation | 4 | Reviewer A NDA | `evals/independent/human-review/agreements/reviewer-a-nda.pdf` | ⏳ |
| HUME-002 | Human Evaluation | 4 | Reviewer B NDA | `evals/independent/human-review/agreements/reviewer-b-nda.pdf` | ⏳ |
| HUME-003 | Human Evaluation | 4 | Adjudicator NDA | `evals/independent/human-review/agreements/adjudicator-nda.pdf` | ⏳ |
| HUME-004 | Human Evaluation | 4 | Custodian B NDA | `evals/independent/human-review/agreements/custodian-b-nda.pdf` | ⏳ |
| HUME-005 | Human Evaluation | 5 | Key Ceremony Record | `evals/independent/human-review/key-ceremony.md` | ⏳ |
| HUME-006 | Human Evaluation | 5 | Share A (encrypted) | `evals/independent/human-review/keys/share-a.enc` | ⏳ |
| HUME-007 | Human Evaluation | 5 | Share B (encrypted) | `evals/independent/human-review/keys/share-b.enc` | ⏳ |
| HUME-008 | Human Evaluation | 6 | Reviewer A Scores | `evals/independent/human-review/scores/reviewer-a.xlsx` | ⏳ |
| HUME-009 | Human Evaluation | 6 | Reviewer B Scores | `evals/independent/human-review/scores/reviewer-b.xlsx` | ⏳ |
| HUME-010 | Human Evaluation | 6 | Calibration Scores | `evals/independent/human-review/scores/calibration.xlsx` | ⏳ |
| HUME-011 | Human Evaluation | 7 | Adjudication Records | `evals/independent/human-review/adjudication.md` | ⏳ |
| HUME-012 | Human Evaluation | 8 | Computed Metrics | `evals/independent/human-review/metrics.json` | ⏳ |
| HUME-013 | Human Evaluation | 9 | Wilson CIs | `evals/independent/human-review/wilson-cis.json` | ⏳ |
| HUME-014 | Human Evaluation | 10 | Threshold Decision | `evals/independent/human-review/threshold-decision.md` | ⏳ |
| HUME-015 | Human Evaluation | 11 | Audit Trail Package | `evals/independent/human-review/archive/<timestamp>/` | ⏳ |
| HUME-016 | Human Evaluation | 12 | Owner Attestation | `evals/independent/human-review/owner-attestation.md` | ⏳ |

---

## 7. Calibration Evidence (To Be Generated)

| Evidence ID | Class | Description | File Path Pattern | Status |
|-------------|-------|-------------|-------------------|--------|
| CAL-001 | Calibration | Calibration Set (200 Qs) | `evals/external/phase-8as/datasets/calibration.jsonl` | ⏳ |
| CAL-002 | Calibration | Held-Out Set (200 Qs) | `evals/external/phase-8as/datasets/heldout.jsonl` | ⏳ |
| CAL-003 | Calibration | Blind Set (200 Qs) | `evals/external/phase-8as/datasets/blind.jsonl` | ⏳ |
| CAL-004 | Calibration | Calibration Sweep Results | `evals/external/phase-8as/calibration-sweep.json` | ⏳ |
| CAL-005 | Calibration | Optimal Thresholds | `evals/external/phase-8as/optimal-thresholds.json` | ⏳ |
| CAL-006 | Calibration | Held-Out Validation | `evals/external/phase-8as/heldout-validation.json` | ⏳ |
| CAL-007 | Calibration | Wilson CI Calculations | `evals/external/phase-8as/wilson-cis.json` | ⏳ |
| CAL-008 | Calibration | McNemar's Test Result | `evals/external/phase-8as/mcnemar-test.json` | ⏳ |
| CAL-009 | Calibration | Human Overlap Agreement | `evals/external/phase-8as/human-overlap.json` | ⏳ |
| CAL-010 | Calibration | Freeze Declaration | `evals/external/phase-8as/THRESHOLD_FREEZE.md` | ⏳ |
| CAL-011 | Calibration | Score Distributions Plot | `evals/external/phase-8as/plots/score-distributions.png` | ⏳ |
| CAL-012 | Calibration | Reliability Diagram | `evals/external/phase-8as/plots/reliability-diagram.png` | ⏳ |
| CAL-013 | Calibration | Root Cause Analysis | `evals/external/phase-8as/root-cause-analysis.md` | ⏳ |

---

## 8. Cost Measurement Evidence (To Be Generated)

| Evidence ID | Class | Description | File Path Pattern | Status |
|-------------|-------|-------------|-------------------|--------|
| COST-001 | Cost | Pre-Validation Baseline | `evals/external/phase-8as/cost/baseline.json` | ⏳ |
| COST-002 | Cost | Client Testing Cost Log | `evals/external/phase-8as/cost/client-testing.json` | ⏳ |
| COST-003 | Cost | Human Evaluation Cost Log | `evals/external/phase-8as/cost/human-eval.json` | ⏳ |
| COST-004 | Cost | Calibration Cost Log | `evals/external/phase-8as/cost/calibration.json` | ⏳ |
| COST-005 | Cost | Cloudflare Dashboard Export | `evals/external/phase-8as/cost/cloudflare-dashboard.csv` | ⏳ |
| COST-006 | Cost | Cost Accuracy Report | `evals/external/phase-8as/cost/accuracy-report.md` | ⏳ |
| COST-007 | Cost | Final Cost Report | `evals/external/phase-8as/cost/FINAL_COST_REPORT.md` | ⏳ |

---

## 9. Audit Evidence (To Be Generated)

| Evidence ID | Class | Description | File Path Pattern | Status |
|-------------|-------|-------------|-------------------|--------|
| AUDIT-001 | Audit | Access Logs (All Phases) | `evals/independent/human-review/access-log.md` | ⏳ |
| AUDIT-002 | Audit | Key Ceremony Signatures | `evals/independent/human-review/key-ceremony.md` | ⏳ |
| AUDIT-003 | Audit | Participant Attestations | `evals/independent/human-review/attestations/` | ⏳ |
| AUDIT-004 | Audit | Archive Manifest | `evals/independent/human-review/archive/<timestamp>/MANIFEST.sha256` | ⏳ |
| AUDIT-005 | Audit | Owner Final Attestation | `evals/external/phase-8as/OWNER_ATTESTATION.md` | ⏳ |

---

## 10. SHA-256 Computation & Verification

### 10.1 Computation Method

```bash
# For each evidence file:
sha256sum <filepath> >> evals/external/phase-8as/SHA256SUMS.txt

# Verify all:
sha256sum -c evals/external/phase-8as/SHA256SUMS.txt
```

### 10.2 SHA256SUMS.txt Template

```text
# Phase 8AS Evidence Register - SHA-256 Manifest
# Generated: <timestamp>
# Deployment: 6901bfe4-0225-4bbd-ad09-bcc2b4e50eae

<sha256>  evals/external/phase-8as/mcp-client-connection-readiness.md
<sha256>  evals/external/phase-8as/six-scenario-client-test-execution.md
<sha256>  evals/external/phase-8as/independent-human-eval-readiness.md
<sha256>  evals/external/phase-8as/threshold-validation-protocol.md
<sha256>  evals/external/phase-8as/workers-ai-cost-measurement-readiness.md
<sha256>  evals/external/phase-8as/phase-8as-execution-checklist.md
<sha256>  evals/external/phase-8as/phase-8as-evidence-register.md
# ... additional files as generated ...
```

### 10.3 Verification Checklist

- [ ] All Phase 8AS core documents (PROTO-001 to PROTO-007) hashed
- [ ] All reference documents (INFRA-001 to INFRA-020) hashed
- [ ] All test execution evidence (TEST-*) hashed post-generation
- [ ] All human evaluation evidence (HUME-*) hashed post-generation
- [ ] All calibration evidence (CAL-*) hashed post-generation
- [ ] All cost evidence (COST-*) hashed post-generation
- [ ] All audit evidence (AUDIT-*) hashed post-generation
- [ ] SHA256SUMS.txt signed with owner's GPG key
- [ ] Manifest stored in immutable archive

---

## 11. Provenance Tracking

### 11.1 Provenance Fields (Per Evidence Item)

| Field | Description | Example |
|-------|-------------|---------|
| `created_by` | Agent/human who created | `Claude Code (Phase 8AS prep)` / `Reviewer A` / `threshold-sweep.ts` |
| `created_at` | ISO 8601 timestamp | `2026-12-22T14:30:00Z` |
| `tool_version` | Version of tool used | `Claude Fable 5.2` / `tsx 4.19.0` / `node 22.12.0` |
| `source_commit` | Git commit of source code | `6901bfe4...` |
| `deployment_version` | Deployment version | `6901bfe4-0225-4bbd-ad09-bcc2b4e50eae` |
| `dependencies` | Input evidence IDs | `[INFRA-003, INFRA-012, INFRA-013]` |
| `reproducible` | Can be regenerated? | `true` / `false` |
| `regeneration_command` | Command to regenerate | `npm run eval:threshold:sweep` |

### 11.2 Provenance Log (Append-Only)

| Evidence ID | Created By | Created At | Tool Version | Source Commit | Dependencies | Reproducible |
|-------------|------------|------------|--------------|---------------|--------------|--------------|
| PROTO-001 | Claude Code | 2026-12-22T... | Fable 5.2 | 6901bfe4 | [INFRA-003, INFRA-012] | true |
| PROTO-002 | Claude Code | 2026-12-22T... | Fable 5.2 | 6901bfe4 | [INFRA-002, INFRA-003] | true |
| ... | ... | ... | ... | ... | ... | ... |

---

## 12. Archive Procedure

### 12.1 Archive Structure

```
evals/independent/human-review/archive/
└── 2026-12-22T14-30-00Z-phase-8as/
    ├── MANIFEST.sha256              # Signed manifest
    ├── MANIFEST.sha256.sig          # GPG signature
    ├── PROTO/                       # All PROTO-* files
    ├── INFRA/                       # All INFRA-* files (copied)
    ├── TEST/                        # All TEST-* files
    ├── HUME/                        # All HUME-* files
    ├── CAL/                         # All CAL-* files
    ├── COST/                        # All COST-* files
    ├── AUDIT/                       # All AUDIT-* files
    ├── SHA256SUMS.txt               # Complete hash list
    └── README.md                    # Archive description
```

### 12.2 Archive Creation Script

```bash
#!/bin/bash
# archive-phase-8as.sh

TIMESTAMP=$(date -u +"%Y-%m-%dT%H-%M-%SZ")
ARCHIVE_DIR="evals/independent/human-review/archive/${TIMESTAMP}-phase-8as"

mkdir -p "${ARCHIVE_DIR}"/{PROTO,INFRA,TEST,HUME,CAL,COST,AUDIT}

# Copy all evidence
cp evals/external/phase-8as/*.md "${ARCHIVE_DIR}/PROTO/"
cp evals/external/phase-8as/evidence/* "${ARCHIVE_DIR}/TEST/" 2>/dev/null || true
cp evals/external/phase-8as/screenshots/* "${ARCHIVE_DIR}/TEST/" 2>/dev/null || true
cp evals/external/phase-8as/logs/* "${ARCHIVE_DIR}/TEST/" 2>/dev/null || true
cp evals/independent/human-review/* "${ARCHIVE_DIR}/HUME/" 2>/dev/null || true
cp evals/external/phase-8as/datasets/* "${ARCHIVE_DIR}/CAL/" 2>/dev/null || true
cp evals/external/phase-8as/*.json "${ARCHIVE_DIR}/CAL/" 2>/dev/null || true
cp evals/external/phase-8as/cost/* "${ARCHIVE_DIR}/COST/" 2>/dev/null || true
cp evals/independent/human-review/access-log.md "${ARCHIVE_DIR}/AUDIT/" 2>/dev/null || true

# Generate manifest
cd "${ARCHIVE_DIR}"
find . -type f -name "*.md" -o -name "*.json" -o -name "*.jsonl" -o -name "*.xlsx" -o -name "*.png" -o -name "*.har" -o -name "*.csv" -o -name "*.pdf" | sort | xargs sha256sum > SHA256SUMS.txt

# Sign manifest (requires GPG key)
gpg --armor --detach-sign SHA256SUMS.txt

# Create archive README
cat > README.md << EOF
# Phase 8AS Evidence Archive

**Archive Date:** ${TIMESTAMP}
**Deployment Version:** 6901bfe4-0225-4bbd-ad09-bcc2b4e50eae
**Git Commit:** $(git rev-parse HEAD)
**Created By:** $(whoami)

## Contents
$(find . -type f | wc -l) files, $(du -sh . | cut -f1)

## Verification
\`\`\`bash
sha256sum -c SHA256SUMS.txt
gpg --verify SHA256SUMS.txt.sig SHA256SUMS.txt
\`\`\`
EOF

echo "Archive created at ${ARCHIVE_DIR}"
```

---

## 13. Evidence Register Status Summary

| Category | Expected | Registered | Hashed | Archived | % Complete |
|----------|----------|------------|--------|----------|------------|
| Core Protocols (PROTO) | 7 | 7 | 0 | 0 | 0% |
| Reference Infra (INFRA) | 20 | 20 | 0 | 0 | 0% |
| Client Testing (TEST) | ~65 | 0 | 0 | 0 | 0% |
| Human Evaluation (HUME) | 16 | 0 | 0 | 0 | 0% |
| Calibration (CAL) | 13 | 0 | 0 | 0 | 0% |
| Cost (COST) | 7 | 0 | 0 | 0 | 0% |
| Audit (AUDIT) | 5 | 0 | 0 | 0 | 0% |
| **TOTAL** | **~133** | **27** | **0** | **0** | **0%** |

---

## 14. Sign-Off

### 14.1 Register Initialization

| Role | Name | Date | Signature |
|------|------|------|-----------|
| Evidence Custodian | | | |
| Platform Engineer | | | |

### 14.2 Archive Finalization (Post-Validation)

| Role | Name | Date | Signature |
|------|------|------|-----------|
| Evidence Custodian | | | |
| Validation Lead | | | |
| Owner (Attestation) | | | |

---

**Document Version:** 1.0  
**Last Updated:** 2026-12-22  
**Next Update:** After each evidence generation session