# Independent Human Review — Prompt 5: Search That Cites or Abstains

> **Classification correction:** This document is AI-assisted technical review, **NOT genuine independent human review**. Its wording such as "personally inspected" refers to automated/AI-assisted inspection, not a human reviewer. The reviewer declaration below is blank. Actual human review is **PENDING** on `evals/independent/human-review/prompt-05-human-reviewer-worksheet.md` and `evals/independent/human-review/prompt-05-human-reviewer-declaration.md`; AI-assisted technical analysis is preserved separately in `evals/independent/human-review/prompt-05-reviewer-worksheet.md`. Adjudicated findings are PENDING and the restricted answer key remains protected.

## 1. Review scope

This review inspects Prompt 5 only: the implementation of policy/product semantic
search, citation provenance, abstention behaviour, threshold configuration, the
experimental evidence-validation and support-gate modules, and the historical
evaluation evidence. No production code, thresholds, datasets, Cloudflare
resources or git state were changed.

## 2. Files personally inspected

- `src/retrieval.ts` (search SQL, `selectPassages`, `toPolicyMatch`/`toProductMatch`, thresholds, renderers)
- `src/evidence-validation.ts` (`assessEvidence`, claim rules, tenant filtering)
- `src/evidence-support-gate.ts` (`assessEvidenceWithSupportGuard`, `GUARDED_CONDITIONS`)
- `src/combined-decision.ts` (`decideRetrieval`, `casesFromDbReport`, `evaluateCombinedDecisions`)
- `src/embeddings.ts` (dimension validation, embedder selection)
- `test/retrieval.test.ts`
- `RETRIEVAL.md`
- `STEP08-STATUS.md`
- `src/mcp.ts` for tool registration and tenant context wiring (inspected via grep)

## 3. Review method

- Read-only inspection of source, tests and documentation.
- Ran no production DB calls, no Workers AI calls, no deploy.
- Relied on `STEP08-STATUS.md` and `RETRIEVAL.md` for historical evaluation numbers; did not re-execute evals.

## 4. Citation reliability assessment

**Directly inspected facts**
- `SEARCH_POLICY_PASSAGES_SQL` selects `document_id`, `line`, `content` from `public.policy_passages` with `WHERE org_id = $1`, ordered by cosine distance, limited to `$3`.
- `toPolicyMatch` coerces `documentId` via `String(row.documentId ?? "")` and `line` via `Number(row.line ?? 0)`. A missing/null `documentId` becomes `""`; a missing/null `line` becomes `0`, which the `policyPassageMatchSchema` (`.positive()`) would then reject at the schema boundary if validated. The renderer does not re-validate.
- `renderPolicySearchText` cites `[${documentId} line ${line}]` directly from the match object. If provenance is malformed (empty documentId, line 0), the citation string becomes misleading (e.g. `[ line 0]`). There is no guard rejecting empty documentId or non-positive line before rendering.
- Tenant isolation: `org_id = $1` explicit predicate plus forced RLS per `RETRIEVAL.md`; tool schemas (`searchSalesPolicyInputSchema`, etc.) reject identity fields. Company comes from verified token, not tool args.
- Product and policy search are separate SQL statements and separate result types (`PolicySearchResult` vs `ProductSearchResult`); renderers are distinct.

**Test evidence**
- `test/retrieval.test.ts` verifies params[0] === ORG and `org_id = $1` in SQL; confirms schema rejects injected identity fields.

**Judgement**
- Citation provenance is structurally traceable (document_id + line from DB row), but malformed/missing provenance can produce misleading citation strings because `toPolicyMatch` does not enforce non-empty documentId or positive line. This is a minor hardening gap.

## 5. Abstention assessment

**Directly inspected facts**
- `selectPassages` keeps `similarity >= threshold`, sorts, caps at limit. Returns `abstained: true` when empty. Single source of truth.
- `searchPolicyPassages` defaults threshold 0.5; `resolveSimilarityThreshold` refuses invalid settings.
- Abstention message explicitly instructs the model not to answer from general knowledge or cite anything.
- Historical evidence (RETRIEVAL.md): at threshold 0.3, 44/44 answerable citations but 0/60 correct abstentions. At 0.5, 40/44 answerable recall and 28/60 correct abstentions. Score ranges overlap (answerable min 0.494, unsupported max 0.793).

**Judgement**
- The mechanism abstains correctly given a threshold, but no threshold achieves both high recall and high rejection. Similarity alone cannot distinguish supported from unsupported. Abstention is NOT effective enough for production at current evidence.

## 6. Historical evidence interpretation

- 104 records = 52 questions × 4 tenant fixtures. 44 answerable, 60 unsupported.
- Threshold 0.30: 44/44 answerable recall, 0/60 correct abstentions (all unsupported accepted).
- Threshold 0.50: 40/44 answerable recall, 28/60 correct abstentions (32 false positives remain, 4 answerable misses).
- This does NOT demonstrate reliable abstention. Citation recall is excellent; abstention is poor. The failure is decision-level (similarity overlap), not retrieval-level.

## 7. Support-gate assessment

**Directly inspected facts**
- `evidence-support-gate.ts` is experimental, not wired to production. Wraps `assessEvidence` and downgrades `supported` → `insufficient` when question asks about receipt/approval/stacking conditions not stated in retrieved passages.
- `GUARDED_CONDITIONS` has two conditions (receipt, approval). Narrow and understandable.
- Risk of incorrect downgrade: legitimate answers mentioning receipt/approval in a question but whose passage does not contain the word could be downgraded. The guard tests candidate content only, not the supporting references' content specifically (uses `usable` = all non-empty candidates, not just supporting ones), which could mask a missing condition if any candidate mentions it.
- Evaluation: Phase 6R blind set showed validator 28/44 (63.6%), 3 false supports, 12 false abstentions. Not sufficient for production integration.

**Judgement**
- Support gate should remain experimental. Evidence insufficient to justify production integration (acceptance criteria in RETRIEVAL.md §Evidence sufficiency not met).

## 8. Risks and limitations

1. Abstention unreliable: no threshold separates supported/unsupported (score overlap).
2. Citation strings can be misleading if `documentId` empty or `line` ≤ 0 (no guard in `toPolicyMatch`/renderer).
3. Cross-tier Vitest suite previously blocked by missing scratch DB credentials (STEP08-STATUS notes it passed 6/6 on 2026-12-22).
4. Evidence validator is narrow rule grammar; 3 false supports on blind set.
5. Client testing and screenshots pending (NOTES incomplete).
6. Owner-attested human approval is not independently audited (STEP08-STATUS).

## 9. Findings and recommendations

- F1: Add a guard in `toPolicyMatch` (or renderer) to reject/omit passages with empty documentId or non-positive line. Minor.
- F2: Do not change production threshold from 0.5 without pre-registered calibration + held-out report.
- F3: Keep support gate experimental until acceptance criteria met.
- F4: Complete client testing and screenshots before final submission.
- F5: Obtain independent (non-owner-attested) human review with recorded declaration.

## 10. Final recommendation

**APPROVE WITH LIMITATIONS**

Architecture, tenant isolation, citation traceability and admin ingestion are sound. Abstention remains unreliable and is explicitly flagged as a limitation. Prompt 5's learning/engineering objective (cite or abstain mechanism exists and is honestly measured) is satisfied as an implementation, but production abstention behaviour is not yet defensible.

---

## Reviewer declaration

- Reviewer name or identifier:
- Reviewer role:
- Actual review date:
- Files and evidence personally reviewed:
- Review limitations:
- Decision:
- Reviewer comments:
