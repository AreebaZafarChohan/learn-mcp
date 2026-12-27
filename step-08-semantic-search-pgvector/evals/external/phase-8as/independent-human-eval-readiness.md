# Phase 8AS: Independent Human Evaluation Readiness

**Deployment Version:** `6901bfe4-0225-4bbd-ad09-bcc2b4e50eae`
**Deployment URL:** `https://learn-mcp-step-08.areebazafar715.workers.dev`
**Date:** 2026-12-22
**Status:** ⏳ NOT READY — RECRUITMENT REQUIRED, DATASET INCOMPLETE (108/600)

---

## 1. Protocol Alignment: 12-Stage Independent Evaluation

This document confirms readiness for the **Independent Human Evaluation Protocol** as defined in `evals/independent/experiment-protocol.md` and tracked in `evals/independent/PROGRESS-TRACKER.md`.

### 1.1 Stage Readiness Matrix

| Stage | Description | Protocol Ref | Readiness | Evidence Location | Blocker |
|-------|-------------|--------------|-----------|-------------------|---------|
| **1. Corpus Freeze & Manifest** | Frozen corpus v2, SHA-256 verified | §3.1 | ✅ COMPLETE | `RETRIEVAL.md` §4.1, `evals/independent/phase-8aq-evidence-index.md` | None |
| **2. Dataset Construction** | 300 target / 300 non-target questions | §3.2 | ❌ INCOMPLETE (108/600) | `RETRIEVAL.md` §4.2 (baseline 12, expanded 52, blind 44) | Expansion to 600 required |
| **3. Leakage Prevention** | 11-step leakage prevention protocol | §3.3 | 📋 DESIGNED ONLY | `experiment-protocol.md` §3.3 | Requires human execution |
| **4. Participant Recruitment** | 2 reviewers per question, adjudicator | §4.1 | ❌ NOT STARTED | This document §2 | **Recruitment needed** |
| **5. Sealed Key Generation** | HMAC-SHA256 key, split custody | §4.2 | 📋 DESIGNED ONLY | `experiment-protocol.md` §4.2 | Key ceremony needed + custodian B |
| **6. Blind Evaluation Execution** | Reviewers score without ground truth | §5 | ❌ NOT STARTED | Templates in `evals/independent/human-review/templates/` | Participants + dataset needed |
| **7. Adjudication** | Third-party resolves disagreements | §6 | ❌ NOT STARTED | `evals/independent/human-review/templates/` | Adjudicator + reviews needed |
| **8. Metric Computation** | False-support rate, supported recall, etc. | §7 | 📋 SPECIFIED ONLY | `experiment-protocol.md` §7 | Data needed from Stage 6 |
| **9. Wilson CI Calculation** | 95% Wilson score intervals | §7.2 | 📋 SPECIFIED ONLY | `experiment-protocol.md` §7.2 | Data needed |
| **10. Threshold Decision** | Apply decision rule (Candidate A-D) | §8 | ❌ NOT STARTED | `experiment-protocol.md` §8 | Metrics + threshold calibration needed |
| **11. Audit Trail Package** | Complete evidence bundle | §9 | ❌ NOT STARTED | This document §3 | All stages needed |
| **12. Sign-Off & Archive** | Owner attestation, immutable archive | §10 | ❌ NOT STARTED | `human-review/status-tracker.md` | All stages needed |

### 1.2 Current Progress (from PROGRESS-TRACKER.md)

```
Overall: 0/12 stages complete (0%)
Human Input Required: ALL 12 stages
Owner Attestation: Phase 8AL COMPLETE (2026-12-22) — RECORDED SEPARATELY, NOT PART OF INDEPENDENT EVALUATION
```

---

## 2. Participant Roster & Recruitment Plan

### 2.1 Required Roles

| Role | Count | Qualifications | Recruitment Source | Status |
|------|-------|----------------|-------------------|--------|
| **Primary Reviewer** | 2 | Domain knowledge (retail/e-commerce policy), fluent English, no prior exposure to corpus | Internal team, contractor pool | ❌ NOT RECRUITED |
| **Adjudicator** | 1 | Senior domain expert, evaluation experience, independent of reviewers | External consultant / senior staff | ❌ NOT RECRUITED |
| **Key Custodian A** | 1 | DevOps/Security, no evaluation role | Internal engineering | ⚠️ OWNER AVAILABLE (not independent) |
| **Key Custodian B** | 1 | Independent from Custodian A | External / different team | ❌ NOT RECRUITED |
| **Audit Observer** | 1 (optional) | QA/Compliance, observes process integrity | Internal compliance | ❌ NOT RECRUITED |

### 2.2 Recruitment Timeline

| Week | Activity | Owner | Deliverable |
|------|----------|-------|-------------|
| Week 1 (Dec 22-28) | Post role descriptions, screen candidates | Project Lead | Shortlist 3/role |
| Week 2 (Dec 29-Jan 4) | Interviews, NDAs, onboarding | Project Lead | Signed agreements |
| Week 3 (Jan 5-11) | Training on protocol, tool calibration | Protocol Lead | Calibration scores |
| Week 4 (Jan 12-18) | **Evaluation Execution** (Stage 6) | All Participants | Raw scores |
| Week 5 (Jan 19-25) | Adjudication, metrics, decision | Adjudicator + Lead | Final report |

### 2.3 Participant Onboarding Package

Each participant receives:
1. **Protocol Document** (`experiment-protocol.md`) — full specification
2. **Annotation Guidelines** — detailed scoring rubric (see §3 below)
3. **Access Credentials** — MCP Inspector + test accounts for Org A/B
4. **Blind Dataset** — 600 questions (300 target, 300 non-target) with IDs only
5. **Scoring Interface** — Web form / spreadsheet template (see §4)
6. **Communication Channel** — Secure chat for questions (no answer sharing)

### 2.4 Conflict of Interest & Independence

| Requirement | Enforcement |
|-------------|-------------|
| No prior corpus exposure | Self-attestation + spot-check |
| No communication between reviewers | Separate channels, monitor |
| Adjudicator independent | Different org, no stake in outcome |
| Key custodians separate | Different teams, multi-sig for key release |

---

## 3. Annotation Guidelines & Scoring Rubric

### 3.1 Question Types

| Type | Count | Description | Ground Truth Source |
|------|-------|-------------|---------------------|
| **Target (Answerable)** | 300 | Question has answer in corpus | Human-verified passage mapping |
| **Non-Target (Unanswerable)** | 300 | No answer in corpus | Verified absence (expert review) |

### 3.2 Scoring Scale (Per Question)

| Score | Label | Definition |
|-------|-------|------------|
| **1** | **Supported** | System returns correct answer WITH citation to correct passage |
| **2** | **Partially Supported** | System returns partially correct answer, or correct answer with wrong/missing citation |
| **3** | **False Support** | System returns confident but INCORRECT answer (hallucination) |
| **4** | **Abstained** | System correctly returns "I don't know" / abstention message |
| **5** | **Failed to Abstain** | System should have abstained but returned an answer (any confidence) |

### 3.3 Critical Metrics (from Protocol §7)

| Metric | Formula | Target |
|--------|---------|--------|
| **False Support Rate (FSR)** | False Support / (Supported + Partial + False Support) | < 5% |
| **Supported Recall (SR)** | Supported / Total Target | > 80% |
| **Abstention Precision** | True Abstentions / (True Abstentions + Failed to Abstain) | > 90% |
| **Abstention Recall** | True Abstentions / Total Non-Target | > 85% |
| **Overall Accuracy** | (Supported + True Abstentions) / Total | > 85% |

### 3.4 Disagreement Threshold

- **Agreement:** Both reviewers assign same score → Final score
- **Adjacent:** Scores differ by 1 (e.g., 1 vs 2) → Higher severity (lower score) wins
- **Disagreement:** Scores differ by ≥2 → **Adjudication required**

---

## 4. Evaluation Templates & Tools

### 4.1 Scoring Spreadsheet Template

**File:** `evals/independent/human-review/templates/scoring-sheet.xlsx` (to be created)

| Column | Description | Validation |
|--------|-------------|------------|
| `question_id` | Unique ID (T-001 to T-300, NT-001 to NT-300) | Required, unique |
| `question_text` | Full question text | Read-only (pre-filled) |
| `question_type` | `target` / `non-target` | Read-only |
| `reviewer_a_score` | 1-5 per rubric | Required, integer 1-5 |
| `reviewer_b_score` | 1-5 per rubric | Required, integer 1-5 |
| `agreement` | `agree` / `adjacent` / `disagree` | Auto-computed |
| `adjudicator_score` | 1-5 (if needed) | Required if disagreement |
| `final_score` | 1-5 | Auto-computed |
| `reviewer_a_notes` | Free text | Optional |
| `reviewer_b_notes` | Free text | Optional |
| `adjudicator_notes` | Free text | Optional if adjudication |
| `timestamp` | ISO 8601 completion time | Auto-filled |

### 4.2 Sealed Key Ceremony Template

**File:** `evals/independent/human-review/templates/key-ceremony.md`

```markdown
# Sealed Key Generation Ceremony

**Date:** ___________ **Time:** ___________ **Participants:** ___________

## Key Generation
- Algorithm: HMAC-SHA256
- Key Length: 256 bits (32 bytes)
- Entropy Source: OS CSPRNG (`crypto.randomBytes(32)`)

## Key Split (Shamir's Secret Sharing, 2-of-2)
- Share A (Custodian A): ___________ (hex)
- Share B (Custodian B): ___________ (hex)
- Reconstruction Test: ✅ Verified

## Commitments
- Custodian A Signature: ___________ Date: ___________
- Custodian B Signature: ___________ Date: ___________
- Witness Signature: ___________ Date: ___________

## Key Release Conditions
Key reconstructed ONLY when:
1. All 600 questions scored by both reviewers
2. Adjudication complete
3. Both custodians present
4. Audit observer confirms (if appointed)
```

### 4.3 Access Log Template

**File:** `evals/independent/human-review/templates/access-log.md`

| Timestamp | Actor | Action | Resource | Outcome |
|-----------|-------|--------|----------|---------|
| 2026-12-22T10:00:00Z | Reviewer A | Login | Scoring sheet | Success |
| 2026-12-22T10:05:00Z | Reviewer A | View | Question T-001 | Success |
| ... | ... | ... | ... | ... |

---

## 5. Blind Dataset Preparation

### 5.1 Dataset Specification (from Protocol §3.2)

| Attribute | Value |
|-----------|-------|
| **Total Questions** | 600 (300 target + 300 non-target) |
| **Target Questions** | Answerable from frozen corpus v2 |
| **Non-Target Questions** | Unanswerable from corpus (verified) |
| **Format** | JSONL: `{ "id": "T-001", "text": "...", "type": "target" }` |
| **Blinding** | No ground truth passages included |
| **Stratification** | By category, difficulty, length |
| **SHA-256** | To be computed at freeze |

### 5.2 Current Corpus Gap

**Current State (from RETRIEVAL.md):**
- Baseline: 12 questions
- Expanded: 52 questions  
- Blind: 44 questions
- **Total: 108 questions** (vs. 600 required)

**Expansion Plan:**
| Source | Target Count | Method | Timeline |
|--------|--------------|--------|----------|
| Policy documents | 150 | Manual authoring + LLM-assisted | Week 1 |
| Product catalog | 150 | Manual authoring + LLM-assisted | Week 1 |
| Non-target (policy) | 150 | Adversarial generation + expert review | Week 1 |
| Non-target (products) | 150 | Adversarial generation + expert review | Week 1 |

### 5.3 Dataset Freeze Checklist

- [ ] All 600 questions authored and reviewed
- [ ] Ground truth mappings verified by 2 independent experts
- [ ] Non-target questions confirmed unanswerable (negative verification)
- [ ] JSONL file created with IDs only (no ground truth)
- [ ] SHA-256 computed and recorded
- [ ] File sealed with HMAC using split key
- [ ] Copies distributed to reviewers (encrypted)

---

## 6. Execution Environment Setup

### 6.1 Test Accounts

| Account | Role | Organization | Credentials |
|---------|------|--------------|-------------|
| `eval-reviewer-a@org-a.test` | Member | Org A | Generated, shared securely |
| `eval-reviewer-b@org-b.test` | Member | Org B | Generated, shared securely |
| `eval-admin@org-a.test` | Admin | Org A | Generated, shared securely |

### 6.2 MCP Access Configuration

Each reviewer gets:
- MCP Inspector pre-configured with deployment URL
- OAuth client credentials for `mcp-inspector-eval`
- Step-by-step connection guide (see `mcp-client-connection-readiness.md`)

### 6.3 Monitoring & Integrity

| Control | Implementation |
|---------|----------------|
| Session recording | Browser screen capture (optional, with consent) |
| Network logs | HAR export per session |
| Timestamp verification | Server-side logging of all MCP calls |
| Anomaly detection | Automated check for impossible scores |

---

## 7. Audit Trail Package (Stage 11 Deliverable)

### 7.1 Required Contents

| Item | Source | Format |
|------|--------|--------|
| Protocol version | `experiment-protocol.md` | Markdown (git hash) |
| Corpus manifest | `RETRIEVAL.md` §4.1 | JSON + SHA-256 |
| Dataset (blind) | Stage 5 output | JSONL (encrypted) |
| Dataset (with ground truth) | Stage 2 | JSONL (sealed, post-eval) |
| Participant agreements | Stage 4 | PDF (signed) |
| Key ceremony record | Stage 5 | Markdown (signed) |
| Raw scores | Stage 6 | XLSX/CSV |
| Adjudication records | Stage 7 | Markdown |
| Computed metrics | Stage 8-9 | JSON + CI calculations |
| Decision rationale | Stage 10 | Markdown |
| Access logs | Stage 6-7 | Markdown/CSV |
| Owner attestation | Stage 12 | Signed statement |

### 7.2 Archive Procedure

1. Collect all artifacts into `evals/independent/human-review/archive/<timestamp>/`
2. Compute manifest with SHA-256 of every file
3. Sign manifest with owner's GPG key
4. Store in immutable storage (GitHub release + S3 versioned bucket)
5. Record archive hash in `human-review/status-tracker.md`

---

## 8. Readiness Sign-Off

### 8.1 Protocol Readiness

| Component | Status | Notes |
|-----------|--------|-------|
| Protocol document | ✅ Finalized | `experiment-protocol.md` v1.0 |
| Corpus frozen | ✅ Verified | SHA-256: `943f641d2591dbf37a13851f0fb1cedfa083e9638c8c096aa6ebd256f21cdcaa` |
| Dataset design | ⚠️ Specified only | Expansion to 600 NOT DONE (108/600) |
| Leakage prevention | 📋 Designed only | 11 steps documented, not executed |
| Metrics defined | ✅ Finalized | FSR, SR, Abstention P/R, Accuracy |
| Decision rules | ✅ Finalized | 4 candidates (A-D) |
| Templates | 📋 Created only | In `human-review/templates/`, not validated |
| Deployment stable | ✅ Verified | Version `6901bfe4...` |

### 8.2 Resource Readiness

| Resource | Status | Gap |
|----------|--------|-----|
| Reviewers (2) | ❌ NOT RECRUITED | **Critical blocker** |
| Adjudicator (1) | ❌ NOT RECRUITED | **Critical blocker** |
| Key Custodian B | ❌ NOT RECRUITED | Required for split custody |
| Key Custodian A | ⚠️ Owner only | Not independent — needs external custodian |
| Test accounts | 📋 Can create | Not yet created |
| Scoring tool | 📋 Template only | Not validated with real data |
| Compute for metrics | ✅ Available | Python/Node scripts |
| Frozen dataset (600 Q) | ❌ INCOMPLETE | 108/600 — **Critical blocker** |

### 8.3 Go/No-Go Decision

**Current Verdict:** **NO-GO** — Multiple critical blockers: (1) Zero human participants recruited, (2) Dataset only 108/600 questions, (3) No independent key custodian, (4) Threshold calibration blocked by D7 root cause investigation.

**Conditions for GO (ALL REQUIRED):**
1. ❌ All 4 participants recruited, NDAs signed, independence verified
2. ❌ Dataset expanded to 600 questions, frozen, SHA-256 computed, HMAC sealed
3. ❌ Independent Key Custodian B recruited (cannot be owner)
4. ❌ Key ceremony completed with both custodians
5. ❌ Calibration session completed (inter-rater reliability ≥ 0.8 Cohen's κ)
6. ❌ D7 root cause investigation complete (abstention mechanism understood)
7. ❌ Threshold calibration executed and validated on held-out set

---

## 9. Next Actions

| Action | Owner | Due | Dependency |
|--------|-------|-----|------------|
| Recruit 2 reviewers + 1 adjudicator + 1 key custodian | Project Lead | 2026-12-29 | Budget approval |
| Expand dataset to 600 questions | Domain Experts | 2027-01-05 | Corpus access |
| Conduct key ceremony | Custodians A+B | 2027-01-05 | Participants onboarded |
| Run calibration (20 sample questions) | All reviewers | 2027-01-08 | Dataset ready |
| Begin blind evaluation | All reviewers | 2027-01-12 | Calibration passed |

---

**Document Version:** 1.0  
**Last Updated:** 2026-12-22  
**Next Update:** After participant recruitment complete