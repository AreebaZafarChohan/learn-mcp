# Phase 8AE: Owner decision record

Status: **PARTIAL OWNER DECISION RECORD.** Three interpretations are approved; three questions remain pending.

This is documentation only. It is not teacher approval and not human adjudication.

## 1. Source files consulted

- `README.md` (Step 08)
- `evals/independent/phase-8ad-readme-rubric-verification.md`
- `evals/independent/ai-adjudication-report.md`
- `evals/independent/phase-8ab-reviewer-comparison.md`
- `evals/independent/PROGRESS-TRACKER.md`
- `evals/independent/review-schema.json`
- `evals/independent/corpus-participant.md`

No owner-only or sealed material was accessed.

## 2. Six-decision matrix

| ID | Affected items | Decision | Status | Authority |
| --- | --- | --- | --- | --- |
| A | RI-04 | `unopened` may be read as `sealed`; medium confidence; ordinary-language interpretation | **APPROVED INTERPRETATION** `[OWNER-DECISION]` | Owner, consistent with README silence |
| B | RI-09, RI-25 | Answer only extras explicitly supported by the frozen corpus; do not claim exhaustiveness | **APPROVED SCOPE INTERPRETATION** `[OWNER-DECISION]` | Owner, consistent with README |
| C | RI-16, RI-32 | Preserve both citations: primary `discounts:2`, additional `credit:2`; use `additional-citation:<documentId>:<line>` | **APPROVED REPORTING CONVENTION** `[OWNER-DECISION]` | Owner; schema unchanged |
| D | RI-08, RI-24 | Does manager approval override a customer-type discount cap? | **PENDING_OWNER_CLARIFICATION** | Not decided by README; no override assumed |
| E | RI-29 | Does a missing material condition make the question ambiguous, or is a conditional answer still answerable? | **PENDING_OWNER_CLARIFICATION** | Not decided by README |
| F | RI-15, RI-31 | Is a presupposed discount denied by the clearance rule answerable (“none”) or contradictory? | **PENDING_OWNER_CLARIFICATION** | Not decided by README |

## 3. Approved owner interpretations

### A. RI-04 terminology `[OWNER-DECISION]`

The owner approves interpreting `unopened` as `sealed` for this diagnostic item. This is an ordinary-language reading, not an explicit README requirement or corpus definition. Medium confidence is preserved. Limitation: the corpus never defines “sealed”.

### B. RI-09 and RI-25 open-ended scope `[OWNER-DECISION]`

The owner approves answering only additional information explicitly supported by the frozen participant corpus. The answer is not claimed to be exhaustive beyond that corpus, and no external policy detail may be assumed.

### C. RI-16 and RI-32 multiple citations `[OWNER-DECISION]`

The owner approves preserving both required citations:

- primary: `discounts:2`;
- additional: `credit:2`;
- representation: `additional-citation:credit:2`.

This is a reporting convention only. `review-schema.json` is unchanged. A future schema version may add a citations array if the convention proves insufficient.

## 4. Pending owner clarifications

### D. RI-08 and RI-24 `[OWNER-DECISION]` Status: PENDING_OWNER_CLARIFICATION

The question is whether manager approval overrides a customer-type discount cap. The README does not say it does. The current position is **no assumed override**; existing uncertainty and escalation remain. This is not a final policy rule.

### E. RI-29 `[OWNER-DECISION]` Status: PENDING_OWNER_CLARIFICATION

The question is whether a missing material condition (receipt or item condition) makes the item ambiguous, or whether a conditional answer remains answerable.

The original decisions stay separate:

- Reviewer 1: answerable, medium confidence, not escalated.
- Reviewer 2: answerable, medium confidence, escalated.
- AI adjudicator proposal: answerable, medium confidence, escalated, rubric clarification needed.

None is final.

### F. RI-15 and RI-31 `[OWNER-DECISION]` Status: PENDING_OWNER_CLARIFICATION

The question is whether a presupposed discount excluded by the clearance rule is answerable as “no discount” or classified as contradictory.

- Reviewer 1: answerable, medium confidence, escalated.
- Reviewer 2: answerable, high confidence, not escalated.
- AI adjudicator proposal: answerable, medium confidence, escalated, rubric clarification needed.

No final classification is forced.

## 5. Provenance and authority

- **README requirements:** threshold abstention, document-and-line citations, company-scoped search, fixed question set, client-tested unsupported question. The README does not decide the six rubric questions.
- **Owner-approved interpretations:** A, B and C, labelled `[OWNER-DECISION]`.
- **Pending owner clarifications:** D, E and F.
- **AI reviewer proposals:** `[AI-REVIEW-1]` and `[AI-REVIEW-2]`.
- **AI adjudicator proposals:** `[AI-ADJUDICATION]`, not human adjudication.
- **Teacher approval:** none claimed.

## 6. Impact on RI-01 to RI-32

| Decision | Items affected |
| --- | --- |
| A | RI-04 |
| B | RI-09, RI-25 |
| C | RI-16, RI-32 |
| D | RI-08, RI-24 |
| E | RI-29 |
| F | RI-15, RI-31 |

Ten items are directly affected. Twenty-two are unaffected. The approved decisions record interpretations or reporting conventions; they do not change the agreed outcomes (25 answerable, 4 unsupported, 2 contradictory, 1 ambiguous).

## 7. Decisions that cannot safely be applied yet

D, E and F. They require a documented owner interpretation or teacher clarification. Applying any of them silently would invent a policy or taxonomy rule.

## 8. Final status

**PARTIAL.** Three owner interpretations are recorded; three rubric questions remain pending. This record does not complete human review, human adjudication, human evaluation or production acceptance.
