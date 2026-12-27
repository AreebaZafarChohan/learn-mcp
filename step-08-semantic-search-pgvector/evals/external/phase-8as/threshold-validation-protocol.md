# Threshold Validation Protocol — Phase 8AS

## Overview
This document describes the similarity threshold validation methodology and the findings from Phase 6/7/8 diagnostic runs. It establishes the rationale for the production threshold of **0.5** and records the failure of similarity scores alone to provide reliable policy abstention.

---

## Current Threshold Configuration
- **Production Policy Threshold:** 0.5 (`DEFAULT_POLICY_SIMILARITY_THRESHOLD`)
- **Production Product Threshold:** 0.45 (`DEFAULT_PRODUCT_SIMILARITY_THRESHOLD`)
- **Evaluation Baseline Threshold:** 0.3 (used for maximum recall in diagnostic reports)

---

## Threshold Calibration Findings (Phase 6N-J Historical)
Analysis of 104 real BGE-M3 retrieval cases (44 answerable, 60 unsupported):

| Threshold | Answerable Recall | Unsupported Rejection (Abstention) |
| --- | --- | --- |
| 0.30 | 100.0% | 0.0% |
| 0.45 | 100.0% | 20.1% |
| 0.50 | 90.9% | 46.7% |
| 0.60 | 80.0% | 66.8% |
| 0.70 | 55.7% | 76.4% |

### Key Observation
**The ranges overlap significantly.** No single threshold exists that achieves 100% answerable recall while providing 100% rejection of unsupported questions. Raising the threshold beyond 0.5 begins to discard legitimate policy answers (false negatives) before it adequately blocks irrelevant ones (false positives).

---

## Abstention Diagnostics
- **Dominant Failure:** Similarity-only abstention is ineffective because BGE-M3 similarity scores do not inherently measure "entailment" (whether the passage actually answers the question).
- **Corrective Strategy (Experimental):**
  - `src/evidence-validation.ts`: A rule-based grammar to check for necessary conditions (e.g., presence of "receipt", "approval", "window") before accepting a passage.
  - **Findings:** Improved rejection on off-topic and similar-but-unsupported cases, but introduced new false abstentions (Phase 6R: 12/44 false abstentions).

---

## Validation Routine (Post-Deploy)
After deployment, the operator should perform a threshold sweep using the diagnostic tool:
```bash
npm run eval:analyze-report -- --input local-report.json --thresholds 0.4,0.45,0.5,0.55
```

### Success Criteria
1. Answerable questions (within the expected fixture set) MUST be retrieved and cited at rank 1 or 2.
2. Completely off-topic questions (e.g., about "industrial ovens" or "cryptocurrency") MUST fall below the active threshold or be rejected by the evidence validator.
3. Zero cross-tenant leakage.

---

## Conclusion
The current similarity-only strategy is a baseline. Deployment proceeds with threshold **0.5**, acknowledging that it represents a trade-off between recall and safety, and that more sophisticated evidence validation remains experimental.
