# Phase 8AQ: Evidence-backed acceptance record

Status: **HUMAN APPROVAL RECORDED (OWNER-ATTESTED). TECHNICAL ACCEPTANCE FOR PROMPTS 5, 7 AND 8 REMAINS PARTIAL.**

The complete traceable index is `phase-8aq-evidence-index.md`.

## 1. Human approval evidence

| Field | Value |
| --- | --- |
| Human review | **COMPLETED (owner-attested)** |
| Approval outcome | **APPROVED** |
| Verification | **HUMAN VERIFIED (owner-attested, not independently audited)** |
| Review scope | Step 08 work, including Prompts 5, 7 and 8, as declared by the project owner |
| Reviewer role/ID | **NOT RECORDED** |
| Review date | **NOT RECORDED** |
| Consent/declaration | **NOT RECORDED** |
| Itemized findings | **NOT RECORDED** |

Source: `phase-8al-human-review-approval.md` (HA-01).

This approval is a human attestation about the project. It is not proof that the system's technical performance meets every README acceptance criterion.

## 2. Prompt 5 technical evidence

| Requirement | Evidence IDs | Result |
| --- | --- | --- |
| Tenant-scoped policy search with document, line and similarity | P5-01 | Implemented |
| Supported citations | P5-02 | 44/44 expected lines |
| Correct abstention | P5-03 | **0/60 at threshold 0.3** |
| Threshold 0.5 behaviour | P5-04 | Recall ≈0.909; false support ≈0.533 |
| Score separation | P5-05 | Overlapping ranges |
| Support-gate prototype | P5-06, P5-07 | 7 + 4 tests |
| Blind-set validator | P5-08 | 28/44, 3 false supports, 12 false abstentions |
| Blind-set combined | P5-09 | 25/44, 0 false supports, 17 false abstentions |
| Production unchanged | P5-10 | Threshold 0.5; guard not integrated |

Four different things are often confused:

- **Retrieval correctness:** did the expected policy line reach the top three? Here yes, 44/44.
- **Evidence sufficiency:** does that passage actually establish the claim? Only sometimes; the blind validator scored 28/44.
- **Citation correctness:** is the returned document and line real and tenant-owned? Here yes, with zero cross-tenant references.
- **Abstention correctness:** did the tool refuse unsupported questions? Here no, 0/60 at 0.3.

## 3. Prompt 7 measurement evidence

| Requirement | Evidence IDs | Result |
| --- | --- | --- |
| Reproducible metrics | P7-01 | 13 tests |
| Raw versus unique samples | P7-02 | 104 raw, 52 unique, 52 duplicates |
| Conflict and missing identity handling | P7-03 | Quarantined and counted |
| Four-arm offline comparison | P7-04, P7-05 | Executed; saved report is contaminated |
| CI baseline | P7-06 | 51 files, 863 passed, 10 todo |
| Typecheck and build | P7-07 | Passed |
| GitHub Actions | P7-08 | No runs |
| Statistical limitation | P7-09 | No threshold certification |

Deterministic CI proves code behavior with test embeddings. It does **not** establish a statistically defensible abstention threshold. The 60 unsupported cases give a Wilson upper bound near 6% even with zero false supports, well above the 3% target.

## 4. Prompt 8 deployment, index and cost evidence

| Level | Evidence | IDs |
| --- | --- | --- |
| Locally tested | Deploy preflight, typecheck, build, deterministic suite | P8-05, P7-06, P7-07 |
| Previously deployed and evidenced | Worker, D1 migrations, secret binding, OAuth metadata, `/get-session`, unauth `/mcp` 401 | P8-01 to P8-04 |
| Verified against live deployment | Worker URL, version ID, HTTP status checks | P8-01, P8-04 |
| Not independently reverified | Authenticated tool calls, company switching, real-model behaviour in the deployed session | Limitation |
| Requires real Claude/ChatGPT execution | All client scenarios and screenshots | P8-09, P8-10 |
| Index decision | HNSW not justified by current measurements | P8-07 |
| Cost | Workers AI cost unmeasured | P8-08 |

Deployment version verified through the Cloudflare deployments API: `6901bfe4-0225-4bbd-ad09-bcc2b4e50eae`.

D1 migrations: 6/6, list empty. OAuth metadata and `/get-session`: 200. Unauthenticated `/mcp`: 401 with `WWW-Authenticate`.

## 5. Complete evidence index

See `phase-8aq-evidence-index.md`. It has 32 stable rows across HA, CR, P5, P7 and P8, each with source, verification, result, limitation and provenance.

## 6. README acceptance matrix

| Prompt | README acceptance area | Human approval | Technical acceptance | Gap |
| --- | --- | --- | --- | --- |
| 5 | Search cites or abstains | **APPROVED (owner-attested)** | **PARTIAL** | Abstention does not reject unsupported questions |
| 7 | Measure retrieval | **APPROVED (owner-attested)** | **PARTIAL** | No defensible threshold; Actions not run |
| 8 | Indexes, cost, deploy and test | **APPROVED (owner-attested)** | **PARTIAL** | Client tests, screenshots and AI cost missing |

## 7. Owner-attested decisions

`[OWNER-DECISION]` The owner declares that the Step 08 work, including Prompts 5, 7 and 8, was reviewed and approved by a human reviewer.

Scope: human approval only. It does not convert Prompt 5, 7 or 8 technical acceptance to COMPLETE, and it does not supply client-test or independent-evaluation evidence.

## 8. Missing external evidence

- Claude and ChatGPT connection tests, tool calls and genuine screenshots.
- Authenticated deployment checks beyond metadata and 401.
- Independent human evaluation with participants, two reviews per question, adjudication and a sealed key.
- New independent data for threshold validation.
- Workers AI cost/usage data.
- Git push.

## 9. Final status of the three prompts

| Prompt | Status |
| --- | --- |
| 5 | **PARTIAL** |
| 7 | **PARTIAL** |
| 8 | **PARTIAL** |

Human approval: APPROVED (owner-attested). Technical acceptance: not complete.

## 10. Changed files

- `evals/independent/phase-8aq-evidence-index.md` (new)
- `evals/independent/phase-8aq-evidence-backed-acceptance.md` (new)
- `STEP08-STATUS.md`
- `evals/independent/PROGRESS-TRACKER.md`
- `evals/independent/human-review/status-tracker.md`

## 11. Step 07 and manifest preservation

Corpus manifest SHA-256 remains:

`943f641d2591dbf37a13851f0fb1cedfa083e9638c8c096aa6ebd256f21cdcaa`

Step 07 status is empty. No sealed material, production database, Cloudflare resource, credential or Git state was changed.
