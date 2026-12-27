# Abstention strategy and evidence sufficiency review

Status: **DESIGN INVESTIGATION COMPLETE. NO PRODUCTION CHANGE.**

## 1. Executive summary

Semantic retrieval is good at finding the right policy line. It is not a
support test. On the saved 104-case real BGE-M3 database report, the expected
line was in the top three for 44/44 answerable questions, yet all 60 unsupported
questions also returned passages. At threshold 0.3, correct abstentions were
0/60. Raising the threshold trades answerable recall for rejection and never
cleanly separates the classes.

The experimental evidence validator does check some conditions, but on the
newly authored Phase 6R set it scored 28/44 with 3 false supports and 12 false
abstentions. The combined gate scored 25/44 with 0 false supports and 17 false
abstentions. No strategy is production-ready.

Recommendation: keep production at threshold 0.5 and unchanged behavior. Do not
deploy an abstention strategy until an independently authored, sealed
evaluation supports one.

## 2. Verified implementation architecture

- `src/mcp-auth.ts`: verifies the bearer token, reads identity claims, resolves
  membership and role from D1, reads the trusted tenant-routing record, and
  attaches the tenant to the request.
- `src/identity.ts`: `resolveTenant` re-checks membership and role on every
  request; `tenantFromAuthInfo` validates the attached context.
- `src/tenant-router.ts`: maps the trusted shared/enterprise tier to the right
  Hyperdrive binding, failing closed.
- `src/tenant-db.ts`: `forTenant` is the business-database entry point.
- `src/sales-db.ts`: `runForTenant` starts one transaction, sets it read-only
  where requested, and sets `app.tenant_id` transaction-locally.
- `src/retrieval.ts`: `searchPolicyPassages` runs the pgvector query with
  `org_id = $1`, orders by cosine distance, limits to three, then
  `selectPassages` applies `similarity >= threshold`. `find_products` follows the
  same tenant pattern over product-description embeddings.
- `src/evidence-validation.ts`: `assessEvidence` applies a declared rule grammar
  to candidate content and returns `supported`, `insufficient`, `contradicted`
  or `not_covered`, with references.
- `src/combined-decision.ts`: experimental AND of similarity and evidence.
- `src/embeddings.ts`: BGE-M3 through the AI binding in production; the test
  embedder is selected only by `EMBEDDING_PROVIDER=test`.

The production threshold is 0.5 (`src/retrieval.ts`). The historical evaluation
threshold is 0.3 (`evals/retrieval.json`).

## 3. Root-cause matrix

| # | Failure mode | Location | Existing tests | Observed evidence | Uncertainty | Classification |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Similarity is not claim support | `retrieval.ts` threshold | `retrieval.test.ts` | 104-case sweep: overlap 0.494–0.812 vs 0.436–0.793 | Threshold may never separate | **Confirmed limitation** |
| 2 | Right passage, insufficient evidence | `evidence-validation.ts` | `evidence-validation.test.ts` | Blind set: 3 false supports, 12 false abstentions | Rule coverage is narrow | **Confirmed** |
| 3 | Citation exists but is not correct | retrieval result shaping | `retrieval.test.ts` | Unsupported cases cite real lines; answerable 44/44 exact | Human review of relevance absent | **Confirmed interpretation gap** |
| 4 | Conditions, exceptions, temporal limits missed | evidence rules | temporal tests added | After-window supports were fixed; no-window cases now reject | General conditions unparsed | **Confirmed partial** |
| 5 | Contradiction misread | grounded-negative rule | evidence tests | Clearance yes/no works; blind negatives 1/2 correct | Other contradiction forms untested | **Confirmed partial** |
| 6 | Cross-company contamination | `forTenant`, RLS, router | tenancy tests; cross-tier suite | DB run: 0 cross-tenant refs; live cross-tier 6/6 passed 2026-12-22 | In-memory leak counter is tautological; one live run is not general proof | **Not observed** |
| 7 | Several passages together do not establish the claim | evidence checks one rule at a time | combined tests | Stacking and sealed-receipt false supports | Aggregation rule absent | **Confirmed** |
| 8 | Question more specific than the policy | rule matcher | evidence tests | Many paraphrases rejected | Synonym expansion is fragile | **Confirmed** |
| 9 | Unsupported near-duplicates of supported rules | retrieval dataset design | expanded/blind sets | Unsupported questions retrieve real rules | Dataset has correlated examples | **Hypothesis/design limitation** |
| 10 | Validator false positives and negatives | `assessEvidence` | evidence/combined tests | Blind 28/44, 3 FS, 12 FA | Rules were informed by earlier failures | **Confirmed** |

## 4. Confirmed defects versus hypotheses

Confirmed:

- The threshold cannot separate the measured score distributions.
- Citations are real and exact but do not prove relevance.
- The validator has both false supports and false abstentions.
- The 104 cases are correlated: 52 questions repeated across four tenants.
- The in-memory cross-company counter cannot observe a leak because it filters
  the corpus to the question's company before ranking.

Hypotheses:

- Multi-passage aggregation would improve support decisions.
- Contradiction and exception parsing would reduce false supports.
- A larger top-k would recover some misses; only three candidates were stored.

Not confirmed:

- Any actual cross-tenant production leak. The database run found none, and the
  live cross-tier suite passed 6/6. Ordinary CI still excludes that suite, and
  one run is not a general proof.

## 5. Candidate strategy comparison

| Strategy | Benefit | False-positive risk | False-negative risk | Latency/cost | Compatibility | Evidence needed |
| --- | --- | --- | --- | --- | --- | --- |
| Similarity-only | Simple, high recall | High: 60/60 accepted at 0.3 | Zero measured at 0.3 | Baseline | Production today | A separating threshold, not found |
| Evidence sufficiency gate | Checks conditions | 3/44 blind false supports | 12/44 blind false abstentions | Local CPU, no AI call | Experimental | Independent dataset |
| Claim-to-passage support | Ties claim to exact line | Depends on extraction | Depends on grammar | Local CPU | Experimental | Fresh labels |
| Condition/exception checks | Catches temporal and conditional gaps | Partial | Conservative today | Local CPU | Experimental | More categories |
| Contradiction detection | Can answer explicit negatives | Only declared contradictions | Misses unparsed forms | Local CPU | Experimental | Broader tests |
| Citation ownership/line validation | Verifies the reference belongs to the tenant | No | No | One extra tenant read | Harness only | Keep it mandatory in evaluation |
| Combined multi-signal | Safest in 6R sample | 0 false supports | 17/44 false abstentions | Local CPU | Experimental | Recall fix before production |

No strategy adds a Workers AI call. An LLM judge would add latency and cost and
is not assumed reliable.

## 6. False-support and false-abstention trade-offs

At 0.3, every unsupported case is accepted. At 0.5, recall is about 0.909 but
false support is still about 0.533 on the saved artifact. The validator reduces
false support but rejects many supported paraphrases. Combined mode is the
conservative extreme and is not usable at 17/44 false abstentions.

## 7. Cost and latency implications

The rule-based validator is local JavaScript in the Worker: no extra Workers AI
request, modest CPU, and no additional storage. Citation-ownership checks add a
few tenant-scoped SELECTs per returned reference. A model-based judge would add
an inference call and must be separately priced and approved; it is not
recommended without evidence.

## 8. Tenant-isolation implications

Any strategy must operate on candidates already scoped by `forTenant` and must
never merge passages from another company. Citation ownership must be checked
inside the same tenant transaction. The same organization ID in shared and
enterprise databases is still two contexts.

The live cross-tier suite passed 6/6 on 2026-12-22. That is recorded evidence,
not a claim that ordinary CI covers it or that every access path is proven.

## 9. Historical dataset limitations

- The 104 cases are not 104 independent questions.
- There are no independent human labels.
- The held-out split informed rule development.
- The Phase 6R set is single-author and uses deterministic candidates.
- Product-code results do not transfer to policy search.
- Query vectors were not persisted in the historical artifact.

## 10. Proposed calibration and held-out protocol

Use `evals/independent/` unchanged: independently authored questions, two
blind reviewers, adjudication, grouped calibration/held-out split, sealed key,
prediction hash before release, 300 supported and 300 unsupported held-out
targets (or honest smaller bounds), per-company and per-category reporting, and
Wilson intervals. A 60-question pilot may estimate variance but cannot certify a
3% false-support bound.

## 11. Required fresh evidence and human inputs

- Independent questions and two reviews per question.
- Adjudication and a sealed key.
- Real BGE-M3 candidates for those questions.
- Owner approvals for Workers AI, Neon, storage and deployment.
- A pre-registered decision rule.

## 12. Recommended next implementation experiment

Do not add a new production rule yet. The next experiment is the
pre-registered pilot comparing four arms on identical frozen candidates:
similarity 0.3, similarity 0.5, evidence-only, and combined. Primary metric is
the false-support rate with its Wilson upper bound; guardrails are supported
recall, citation line accuracy, cross-company leakage and latency. Proceed only
when independent human data exists.

## 13. Production-readiness decision

**NOT READY.** Keep the production threshold at 0.5 and the current behavior.
No abstention strategy is justified by the available evidence.

## 14. Unresolved questions

- Can multi-passage aggregation reduce false supports without more false
  abstentions?
- Does a larger top-k change retrieval recall?
- Which condition and exception forms matter most?
- Is the corpus large enough for the planned statistical target?
- Would a model-based judge be reliable, affordable and tenant-safe?
