# Retrieval design for Stockroom

This is Step 08's design record for search by meaning. It describes what the
code does, what is measured, and what still needs a real database or the real
embedding model. Nothing here claims a measurement that was not run.

## Retrieval architecture and decision plan (Prompt 2 reconciliation)

This records the design the code follows. It does **not** claim the historical
plan-mode step was used: no preserved evidence confirms that.

- **Tenant-scoped retrieval:** the company comes from the verified token, membership and role are re-read from D1, and routing comes from the trusted tenant record. `forTenant` sets `app.tenant_id` per transaction.
- **Embedding generation:** `@cf/baai/bge-m3` returns exactly 1,024 numbers, validated before use. Tests select the deterministic embedder explicitly.
- **Vector similarity:** pgvector cosine distance (`<=>`) orders passages; `1 - distance` is the reported similarity.
- **Citation provenance:** every result carries the stored `document_id` and `line`.
- **Abstention:** `selectPassages` keeps `similarity >= threshold`, then caps at three. Below the threshold the tool returns `abstained: true`. The threshold is not yet defensible.
- **Product search:** the same tenant path searches product description embeddings.
- **Administrative ingestion:** owner/admin only, bounded document size, one rule per line, dimension validation, advisory lock and atomic replacement.
- **Retrieval evaluation:** in-memory, database-backed, fixed question sets, and a separate independent human-evaluation protocol.
- **Performance and cost:** measured storage and EXPLAIN on both databases; a scratch HNSW benchmark found no benefit at current scale (`evals/independent/prompt-8-hnsw-benchmark.md`); no vector index is used in production; AI cost is not measured.

## Where the data lives

| Object | Purpose | Tenant key |
| --- | --- | --- |
| `public.policy_documents` | One row per company document | `(org_id, document_id)` |
| `public.policy_passages` | One citable rule per row, with its vector | `(org_id, document_id, line)` |
| `public.products.description` | One plain sentence about a product | Existing `(org_id, product_id)` |
| `public.products.description_embedding` | The product description's vector | Existing `(org_id, product_id)` |

All four are business data in Neon. `policy_documents` and `policy_passages`
have forced row-level security with `USING` and `WITH CHECK` on
`app.tenant_id`, exactly like the sales tables. The product columns stay under
the `products` policy from migration 0006.

Every query in `src/retrieval.ts` also names `org_id = $1` explicitly. RLS is
the second guard, not the only one. The company is always the verified tenant
from `forTenant`, never a tool argument.

## The embedding model

- Model: `@cf/baai/bge-m3`, run by Workers AI.
- Dimensions: exactly 1,024, checked before any insert or search.
- Production binding: `AI`, added to `cloudflare.config.ts` in a separately
  approved phase. Until then retrieval tools report that Workers AI is not
  configured; they never fall back to a different model.
- Tests and CI: `EMBEDDING_PROVIDER=test` selects the deterministic embedder in
  `src/embeddings.ts`. It uses fixed token hashing and L2 normalization, always
  returns 1,024 numbers, and gives identical vectors for identical text.
- The question and the passages must use the same model. Similarity between
  vectors from two different models is meaningless even when their lengths
  match.

## Threshold and abstention

`DEFAULT_POLICY_SIMILARITY_THRESHOLD` is 0.5 and
`DEFAULT_PRODUCT_SIMILARITY_THRESHOLD` is 0.45. These are starting values, not
measured ones. A deployment may override them with
`POLICY_SIMILARITY_THRESHOLD` / `PRODUCT_SIMILARITY_THRESHOLD` once those text
bindings are approved. An invalid setting is refused rather than silently
replaced.

The rule lives in one function, `selectPassages`: sort by similarity, keep
those at or above the threshold, cap the list. The SQL path and the in-memory
evaluation call it, so they cannot disagree. Below the threshold the tool
returns `abstained: true` and tells the model to say the policies do not cover
the question.

## The fixed question set

`evals/retrieval.json` holds 12 questions: six per company, five answerable and
one off-topic. `npm run eval:retrieval` uses the deterministic embedder by
default and reports found-in-top-three and correct abstentions. The same run is
a Vitest test, so the ordinary unit suite fails when either number drops.

`npm run eval:retrieval:real` uses Workers AI and is the run that tunes the
production threshold. It needs `WORKERS_AI_API_TOKEN` and
`CLOUDFLARE_ACCOUNT_ID` in the git-ignored `.dev.vars`.

The saved canonical real run (2026-12-25, `evals/independent/prompt-7-real-bge-m3-12-question-report.md`) found all 10 answerable questions in top one and top three, but returned passages for both off-topic questions at the recorded **0.3** threshold (0/2 correct abstentions). At production **0.5**, the recorded scores give 10/10 citations, 1/2 correct abstentions and 1 false positive; the offline sweep first reaches 10/10 and 2/2 together at **0.60**. The threshold decision is now closed by the new AI-assisted 80-question real BGE-M3 evaluation below: held-out results at the calibration-selected 0.60 did not generalize, so production stays at 0.5 and runtime behavior is unchanged. The diagnostics show the scores but do not fix them.

The eval proves ranking, the threshold, abstention and the per-company filter
in memory. It does not prove the SQL or RLS; those need a disposable database.

## Reading the evaluation diagnostics

Every question reports its top three candidates **before** the threshold
removes anything:

- rank, document ID, line, similarity and a short content excerpt;
- best, second-best and third-best scores;
- the best-versus-second margin, or `n/a` when there is no second candidate.

Answerable questions also report the expected document and line, the actual
top-ranked document and line, whether the expected document and line appeared
in the top three, whether the existing citation rule passed, and whether it was
a false negative. Off-topic questions report whether retrieval abstained, the
best candidate, and whether it was a false positive.

A high similarity score means the vectors are close. It does **not** mean the
passage answers the question: a real but irrelevant passage can be cited
correctly. Citation presence and relevance are different checks.

The diagnostics never change a retrieval decision. The threshold, ranking,
top-three rule and PASS/FAIL criteria are the same as before. With only 12
questions, the observed scores suggest a possible threshold range but cannot
establish a generally reliable threshold.

## The expanded evaluation dataset

`evals/retrieval.json` stays the original 12-question baseline with its own
0.3 threshold. `evals/expanded-retrieval.json` is a separate 52-question set:

- 11 answerable paraphrases per company, including one second paraphrase in a
  shared topic group;
- 10 off-topic questions per company;
- 5 similar-but-unsupported questions per company.

Each record has a stable ID, company, expected outcome, exact document and line
for answerable questions, a category and a short rationale. A paraphrase must
be answerable and must cite a real rule. Off-topic and similar-but-unsupported
questions expect abstention. The similar questions reuse policy vocabulary but
ask something the cited rules do not establish, such as whether a credit check
guarantees approval.

The split is deterministic and grouped:

1. Questions are grouped by `topicGroup`, which names the policy line or topic
   they share.
2. Within each company and category, the sorted groups alternate between
   `calibration` and `held-out`.

This keeps related paraphrases in one subset and balances companies,
categories and answerable/abstain outcomes. It is still a small hand-written
set, and the split is a fixed assignment rather than a random sample.

Metrics are reported per split, per company and per category: answerable
citation accuracy, correct abstention rate, false-positive rate and
false-negative rate. A false positive is an abstention question that returned
passages; a false negative is an answerable question whose expected document
and line did not clear the threshold.

More questions do not themselves improve retrieval. A threshold that works on
a small sample is not necessarily reliable, and a high similarity score still
does not prove that a passage supports the answer or that its citation is
valid.

## Evidence sufficiency, an experimental prototype

Similarity answers "are these texts close?", not "does this passage establish
the claim?". A passage can be the nearest one and still fail to state the
requested condition or outcome. The real expanded evaluation showed exactly
that: every answerable question found its rule, but every abstention question
also returned passages.

### The rubric

| Grade | Meaning |
| --- | --- |
| **A. Directly supported** | A passage explicitly states the requested policy, including the condition and the outcome, and the citation points at that line. |
| **B. Related but insufficient** | A passage shares vocabulary or the broad topic but does not establish the requested claim. |
| **C. Contradicted** | A passage explicitly states a condition inconsistent with the requested claim. |
| **D. Not covered** | No retrieved passage provides sufficient evidence. |

Examples from the real failures:

- "Does a credit check guarantee approval?" is **B**: the rule says when a
  check is required, not that approval follows.
- "Can an opened item be returned without a receipt?" is **B**: the rule names
  a receipt; it does not address the no-receipt case.
- "Can the late fee be waived?" is **B**: the fee is stated, the waiver is not.
- "Can I pay with cryptocurrency?" is **B/D**: ordinary credit or payment
  passages are nearby, but no rule addresses crypto.
- "Do you install industrial ovens?" is **D**: it is outside the sales
  policies, however close a generic business passage scores.

### The prototype

`src/evidence-validation.ts` is an experimental, deterministic checker. It
takes a question and candidate passages with document/line references and
returns one of `supported`, `insufficient`, `contradicted` or `not_covered`,
with a reason and the supporting, related or conflicting references.

- It ignores similarity scores entirely; a 0.999 vector cannot make it
  supported.
- It uses a small, declared registry of claims it understands: ten positively
  checkable policy claims and six unsupported-claim patterns.
- It requires the passage text to state the requested condition and outcome.
- It drops candidates from another company when both company IDs are present.
- It returns `insufficient` when evidence is ambiguous or content is missing,
  and `not_covered` when nothing relevant was retrieved.
- It never receives an evaluation's expected label.

`src/evidence-eval.ts` compares, for offline analysis only, the similarity-only
outcome, the validator outcome and the expected label, per split, company and
category.

### Bounded refinements

- A yes/no question whose exact policy rule explicitly says "no" is a grounded
  negative (`answersNegative`), not a bare contradiction. A what question with
  the same passage is not treated as answered.
- The credit-check guarantee rule fires only on approval-certainty wording, not
  on every mention of a credit check.
- Damaged-goods replacement compares the question's reporting window with the
  window in the rule. A report after it, a wider window, or no window is
  insufficient.
- A small exact-phrase synonym list covers: send back → return; first-time
  buyer/customer → new customer; save → discount; invoices due, normal terms or
  standard terms → credit terms; pays after the due date → late payment. Word
  boundaries are required, so substrings such as "saving" or "send backward" do
  not match.

### Known limitations

- This is a rule grammar over the sample corpus, **not natural-language
  understanding**. Wording it does not list falls back to `insufficient` or
  `not_covered`.
- The rules were written after seeing the failure examples, so the held-out
  split is not a clean blind test of the rules.
- It has no multi-hop reasoning, no general negation, and no way to judge
  arbitrary policy language.
- `supported` means "one of the declared rules matched", not "the answer is
  proven".
- Deterministic candidate selection uses the test embedder; the validator's
  assessment is content-based, but the candidate set it sees is only as good as
  that retrieval.
- The deterministic report can show false support and unnecessary abstention;
  it is diagnostic evidence, not a production score.

### Experimental versus production

Nothing in production uses the validator. `search_sales_policy`,
`find_products`, their thresholds, ranking and abstention are unchanged. The
prototype is not wired into any tool.

### Acceptance criteria before production integration

1. A pre-registered rule set, evaluated on a larger blinded question set.
2. Real-model calibration and held-out reports preserved, with no tuning on
   held-out labels.
3. Near-zero false support, and an explicit, acceptable unnecessary-abstention
   rate.
4. No dependence on evaluation labels or similarity scores for support.
5. Clear user-facing wording for each outcome.
6. Performance and cost review, including the fact that the validator adds no
   AI call.
7. A security review of candidate boundaries and reference handling.

Until then, production abstention is not fixed.

## Combined decision prototype

`src/combined-decision.ts` is experimental and is not wired into any tool. It
compares three decisions for one question:

| Mode | Accepts when |
| --- | --- |
| `similarity-only` | At least one candidate reaches the threshold |
| `evidence-only` | The evidence validator returns `supported`, or a yes/no question is answered negatively by its exact rule |
| `combined` | Both of the above |

The decision function never receives an expected label. It reports the best
and second-best scores, their margin, the validator outcome and the exact
supporting references.

The offline comparison reads a saved database-backed report and looks up each
candidate's content by document and line in the policy fixtures. A missing
reference is reported, never invented. Results are grouped by calibration and
held-out, but no rule is selected from held-out data.

Limitations:

- The evidence validator is a narrow rule grammar, not general reasoning.
- Only the top three candidates exist in the saved report.
- Saved candidates were filtered at the run's threshold, so lower-scoring
  passages cannot be analyzed.
- The mode comparison is diagnostic. It does not change the production
  threshold, ranking or abstention.

## Phase 6R: blind evidence evaluation

This is a second, newly authored evidence set: 44 unique question patterns, 22
per company, in `evals/blind-evidence-retrieval.json`. It is separate from the
12-question baseline, the 52-question expanded set and the saved Phase 6N-J
report. It was hand-written from the existing policy rules; it is not a
statistically randomized sample.

Category counts: direct answerable 6, paraphrased answerable 8, explicit
negative 2, temporal condition 4, credit approval 4, discount eligibility 2,
return/replacement 4, off-topic 6, similar-but-unsupported 4,
missing-or-ambiguous 4.

### Protocol and blindness

`npm run eval:evidence:blind` checks a manifest of SHA-256 hashes for
`src/evidence-validation.ts`, `src/combined-decision.ts` and the blind dataset
before running. Expected labels are used only after `assessEvidence` returns;
the validator receives company, question and candidate fields only.

This is **procedurally separated, not fully blind**. The same agent developed
the validator rules and wrote the questions, so prior knowledge cannot be
unseen. The results are generalization evidence with a stated limitation, not
an independent audit.

Candidates are selected locally from the policy fixtures with the
deterministic test embedder, top three by cosine similarity. That is not real
`bge-m3` retrieval. Similarity-only uses threshold 0.3; the validator and
combined modes reuse the existing decisions.

### Metrics and denominators

Each of the 44 patterns counts once; repeated tenant copies are removed by
normalized question text before metrics. There are no copies in this set, so
raw and unique counts are both 44.

- Supported cases: expected classification `supported`.
- Abstention cases: expected classification `abstain`.
- Negative cases: expected classification `negative`.
- Correct rate = correct / all patterns in the group.
- False-support rate = abstain cases accepted / abstain cases.
- False-abstention rate = supported cases rejected / supported cases.

### Results

| Mode | Correct | False support | False abstention | Negative correct |
| --- | --- | --- | --- | --- |
| Validator | **28/44 (63.6%)** | 3 | 12 | 1/2 |
| Similarity-only | 22/44 (50%) | 5 | 15 | 0/2 |
| Combined | 25/44 (56.8%) | 0 | 17 | 0/2 |

| Company | Validator | Similarity | Combined |
| --- | --- | --- | --- |
| acme | 14/22 | 11/22 | 13/22 |
| northwind | 14/22 | 11/22 | 12/22 |

| Category | Validator | Similarity | Combined |
| --- | --- | --- | --- |
| Direct answerable | 1/6 | 0/6 | 0/6 |
| Paraphrased answerable | 5/8 | 1/8 | 1/8 |
| Explicit negative | 1/2 | 0/2 | 0/2 |
| Temporal condition | 2/4 | 2/4 | 2/4 |
| Credit approval | 4/4 | 2/4 | 4/4 |
| Discount eligibility | 0/2 | 2/2 | 2/2 |
| Return/replacement | 1/4 | 3/4 | 2/4 |
| Off-topic | 6/6 | 6/6 | 6/6 |
| Similar-but-unsupported | 4/4 | 2/4 | 4/4 |
| Missing-or-ambiguous | 4/4 | 4/4 | 4/4 |

### Interpretation

The earlier 104/104 result on the Phase 6N-J artifact did not generalize to this
newly authored set: the validator classified 28 of 44 correctly. No mode
dominates. The validator has the highest total but still produces 3 false
supports and 12 false abstentions. Combining it with similarity removes false
supports in this sample but raises false abstentions to 17. Similarity alone is
worst overall.

The validator's abstention handling is strong on off-topic, similar-but-
unsupported and missing-or-ambiguous cases, and weak on direct paraphrases,
discount eligibility and return/replacement cases. Candidate selection with
the test embedder is also a confounder: a rule outside the top three cannot be
assessed.

This remains experimental and is not integrated into production.

## Database-backed evaluation (prepared, not run)

The in-memory evaluation measures ranking over fixture text. The
database-backed harness measures the real path: `searchPolicyPassages` running
inside `runForTenant`, so pgvector ordering, the transaction-local tenant
setting and RLS are exercised in PostgreSQL.

`npm run eval:retrieval:db` is the command. It runs a **preflight** by default
and opens no connection. `--execute` is a separate, explicit opt-in, and
`--dataset baseline|expanded` chooses the question set.

### Tenant mapping

| Target ID | Tier | Database | Organization | Company |
| --- | --- | --- | --- | --- |
| `shared:acme` | shared | `neondb` | `DB_EVAL_FIXTURE_ORG_SHARED_ACME` | acme |
| `shared:northwind` | shared | `neondb` | `DB_EVAL_FIXTURE_ORG_SHARED_NORTHWIND` | northwind |
| `shared:demo-company` | shared | `neondb` | `demo-company` (public placeholder) | acme |
| `enterprise:demo-company` | enterprise | `stockroom_enterprise` | `demo-company` (public placeholder) | northwind |

The target IDs are logical fixture names. The CLI accepts only these listed
target IDs, never an organization ID. The two operational shared-fixture
organization IDs come from the named environment variables (locally, the
git-ignored `.dev.vars`); no live organization ID is committed. Missing,
malformed, unexpected or ambiguous mappings are refused, and error messages
name variables or targets only, never values.

The mapping is a strict allowlist. Unknown tiers, organizations or target IDs
are refused. `demo-company` in the shared database and `demo-company` in the
enterprise database are different targets: matching organization IDs across
databases are not treated as the same tenant.

### Connections and roles

- Retrieval uses `RUNTIME_DATABASE_URL_SHARED_DB` or
  `RUNTIME_DATABASE_URL_ENTERPRISE_DB`, which must authenticate as
  `stockroom_app`.
- The harness rejects any connection whose current role is not
  `stockroom_app`, or which has `SUPERUSER`, `BYPASSRLS` or `CREATEROLE`.
- `TENANT_DATABASE_URL_*` owner connections belong to migrations and seeding.
  They are never used for runtime retrieval.
- `EXPECTED_NEON_PROJECT_ID` and `EXPECTED_NEON_BRANCH_ID` are checked against
  the connection's Neon settings.
- `CLOUDFLARE_ACCOUNT_ID` and `WORKERS_AI_API_TOKEN` are needed only when the
  CLI uses the real HTTP embedder; `EMBEDDING_PROVIDER=test` selects the
  deterministic one.

No values belong in this document. Only the names above.

### What it checks

For each target and question it reports the actual passages and scores, the
expected citation match, answerable false abstentions, unsupported false
positives, unexpected document/line references and cross-tenant references. It
groups results by target, tier and split, keeping shared organizations separate
from the enterprise organization.

Every returned reference is checked twice: against the target's expected
fixture inventory, and against the tenant's own rows inside the tenant
transaction.

### What it can and cannot prove

It can prove that the production search SQL runs under the runtime role with a
tenant context, and that the references it returns belong to that tenant's
expected inventory and rows.

It cannot prove general retrieval quality, and it does not use owner results as
proof that RLS works. A systemic RLS failure that exposes every row would not be
detected by a same-role check alone. It does not create marker documents. Its
expected inventory comes from the fixtures, not from the live database.

The real expanded run is recorded in the project conversation, not in this
file. It found every answerable citation but returned a passage for every
abstention question at threshold 0.3.

### Persisting the evidence

The full JSON report is written only when `--output` is supplied:

```powershell
npm run eval:retrieval:db -- --dataset expanded --execute --output "$env:TEMP\step-08-eval.json"
```

`--overwrite` is required to replace an existing file. The path must end in
`.json` and must not point at `.env`, `.dev.vars`, package or TypeScript
configuration, or inside `.git`, `.cloudflare` or `node_modules`. Parent
directories are created for the requested file, and the write goes through a
temporary file and a rename. A path outside the repository is the safe default.

The report holds no secrets: no connection strings, tokens or environment
values. It does hold the resolved organization IDs, target IDs, question text,
document IDs, line numbers, similarity scores and evaluation labels. Keep a
report file local and outside the repository, like the operator manifest.

Per question it records the target and tier, company and organization,
question ID, split and category, expected outcome and citation, abstention,
ranked passages with document/line/similarity, best/second/third scores, the
best-versus-second margin, expected-citation match, false-positive and
false-abstention flags, and unexpected or cross-tenant reference indicators.

### Offline threshold analysis

```powershell
npm run eval:analyze-report -- --input "$env:TEMP\step-08-eval.json"
npm run eval:analyze-report -- --input "$env:TEMP\step-08-eval.json" --thresholds 0.3,0.4,0.5,0.6
```

This reads the file only: no Workers AI, no Neon, no SQL and no retrieval
rerun. It reports, for each threshold and split: answerable recall, correct
abstention rate, false-positive rate and false-abstention rate.

A threshold is applied to the recorded candidates:

- A query returns a passage when `similarity >= threshold`.
- An answerable question succeeds only when its expected document and line are
  among the recorded passages at or above the threshold.
- An abstention question succeeds only when no recorded passage reaches it.
- Only the top three passages were recorded, so a correct rule ranked fourth
  counts as a miss.
- A sweep below the run's own threshold is refused: lower-scoring passages were
  never recorded, and a missing score is never treated as zero.

### Calibration discipline

1. Calibration data may choose a candidate threshold.
2. Freeze it before looking at held-out outcomes.
3. Report held-out results unchanged.
4. Do not tune repeatedly against held-out data.
5. A threshold that works on this dataset is not a general production
   guarantee.

The Phase 6N-F run did not persist per-question scores. Those missing scores
cannot be recovered from its aggregate report; a future approved run must
collect them again.

## Prompt 7 — Retrieval Measurement and Abstention Findings

### Datasets and provenance

| Evidence | Size | Source | Embedder | Candidates | Development use |
| --- | --- | --- | --- | --- | --- |
| Original baseline | 12 | Hand-written | Deterministic in CI; real BGE-M3 in Phase 6M-B | Fixture corpus | Used to find threshold behavior |
| Expanded in-memory | 52 | Hand-written | Deterministic and real BGE-M3 (Phase 6M-G) | Fixture corpus | Used for diagnostics |
| Phase 6N-J database report | 104 tenant cases | Expanded set repeated across four targets | Real BGE-M3 | Actual Neon retrieval through `stockroom_app` | Score and threshold analysis |
| Phase 6R blind set | 44 patterns | Hand-written for Phase 6R | Deterministic test embedder | Top-three fixture cosine | Generalization diagnostic |
| Prompt 7 AI-assisted 80 | 80 distinct questions | AI-assisted from the frozen 20-passage corpus; source-mapped | Real BGE-M3 (`@cf/baai/bge-m3`) | In-memory top-three fixture cosine | Calibration-only threshold selection and single held-out test |

The Prompt 7 AI-assisted 80-question set is **not human-authored and not independently validated**. Normalized exact-text overlap with the baseline 12, expanded 52, blind 44 and Prompt 5 ten questions is **0**. Phase 6R is **not fully independent**: the same agent developed the validator and wrote the questions. The Phase 6N-J report has not been rewritten.

### Phase 6N-J real database results

- 104 cases: 44 answerable, 60 unsupported.
- Answerable expected citation found: **44/44**.
- Unsupported questions correctly abstained: **0/60**.
- Expected document in top 1: **44/44**; in top 3: **44/44**.
- Expected line in top 1: **38/44**; in top 3: **44/44**.
- Missing expected candidate: **0**.
- Every unsupported question had at least one candidate.

Candidate retrieval is therefore strong for answerable questions. The failure is the decision to abstain, not missing evidence.

### Phase 6R generalization results

| Mode | Correct | False support | False abstention |
| --- | --- | --- | --- |
| Evidence validator | 28/44 | 3 | 12 |
| Similarity-only | 22/44 | 5 | 15 |
| Combined | 25/44 | 0 | 17 |

The validator is better overall than similarity alone but is not reliable. Combined mode removes false support in this sample and increases false abstentions. These are deterministic test-embedder candidates, not real BGE-M3 retrieval.

### Candidate recall evidence

Measured on the saved database report: top-3 line recall is 100%, top-1 line recall is 86% (38/44), and top-1 document recall is 100%. Not measured: recall with real BGE-M3 on the blind set, or whether a larger top-k would change decisions. Only three candidates were saved, so the effect of a fourth candidate cannot be reconstructed.

### Calibration and held-out methodology

The 104-case report has a frozen calibration/held-out split: 52 each. Thresholds from 0.3 upward are evaluated offline from recorded scores. Calibration may inform a choice; held-out is reported unchanged and was not used to select anything.

| Threshold | Cal recall | Cal abstention | Held-out recall | Held-out abstention |
| --- | --- | --- | --- | --- |
| 0.30 | 1.000 | 0.000 | 1.000 | 0.000 |
| 0.45 | 1.000 | 0.188 | 1.000 | 0.214 |
| 0.50 | 0.800 | 0.500 | 1.000 | 0.429 |
| 0.60 | 0.600 | 0.625 | 1.000 | 0.714 |
| 0.70 | 0.200 | 0.813 | 0.917 | 0.714 |
| 0.75 | 0.100 | 0.875 | 0.583 | 1.000 |
| 0.80 | 0.000 | 1.000 | 0.083 | 1.000 |

The answerable minimum is 0.494 and the unsupported maximum is 0.793, so the ranges overlap. No threshold achieves both high answerable recall and high unsupported rejection. Raising the threshold first removes answerable questions.

### AI-assisted 80-question real BGE-M3 evaluation (2026-12-25)

A new **AI-assisted** set (`evals/prompt-7-ai-assisted-80.json`, SHA-256
`46955ee644b87251d6c63a0badac8ef9bad7bf673adfe3c1354a64865cd32c2c`) has 80
distinct questions: 40 acme and 40 northwind; 48 answerable and 32 abstain
(24 answerable + 16 abstain per company); 36 concept groups; categories direct
8, paraphrase 12, material-condition 12, numerical-threshold 10, multi-condition
6, unsupported 8, off-topic 8, plausible-but-insufficient 8 and
adjacent-but-wrong-rule 8. Every question has a source mapping to the frozen
corpus. The dataset is AI-assisted, not human-authored or independently
human-validated; exact normalized-question overlap with the baseline 12, expanded
52, blind 44 and Prompt 5 ten is **0**.

The pre-registered split lock (`evals/prompt-7-ai-assisted-80.split-lock.json`,
SHA-256 `16e78fa42b8d4d8f0010612377ce22e663171319d8e15f922236e195221bf7f8`)
froze **40 calibration and 40 held-out questions** (18 concept groups each; no
concept group crosses splits) before any model call. Calibration label hash:
`ca7996b27166e78a916dfb8985e559446c2a67795402c85561ba3327325039d2`;
held-out label hash:
`4856f38430c43cc202888d154ada4595a6b71473e453f1311afdf5aeee5fd084`.

Preflight (`evals/independent/prompt-7-ai-assisted-80-preflight.json`) measured
99 unique texts (19 unique passage texts + 80 question texts), 7,203
characters and 1,207 words. Heuristic `ceil(7203/4) = 1,801 tokens → 1.936
Neurons`; conservative `7,203 tokens → 7.743 Neurons`; both under the
2,000-Neuron cap. No local embedding cache was reused.

The single real-model execution (`scripts/eval-prompt7-ai-assisted-80.ts
--execute`, completed `2026-12-25T18:24:13.849Z`) used only
`@cf/baai/bge-m3`: 2 HTTP requests (batches 64 + 35 texts), `maxAttempts: 1`,
no retries, 1,024 dimensions, 99/99 vectors returned, embedding-set SHA-256
`259b71afc2c63a6a107557dbc0a14797871debcf5bdaf1099f82435cd0599508`. It changed
no database, tenant data, Worker configuration, deployment, historical artifact
or production threshold.

Calibration-only sweep over exactly 0.30, 0.40, 0.45, 0.50, 0.55, 0.60, 0.65,
0.70, 0.75 and 0.80 selected **0.60** (23/24 correct citations, 12/16 correct
abstentions, 4/16 false positives, 85.4% balanced accuracy). The held-out split
was scored once at 0.60:

| Metric | Calibration at 0.60 | Held-out at 0.60 |
| --- | --- | --- |
| Questions (answerable / abstain) | 40 (24 / 16) | 40 (24 / 16) |
| Correct citations / answerable recall | 23/24 (95.8%) | 22/24 (91.7%) |
| False abstentions | 1/24 (4.2%) | 2/24 (8.3%) |
| Wrong citations | 0 | 0 |
| Correct abstentions | 12/16 (75.0%) | 10/16 (62.5%) |
| False positives / unsupported FPR | 4/16 (25.0%) | 6/16 (37.5%) |
| Precision (correct / questions returning any passage) | 85.2% (23/27) | 78.6% (22/28) |
| Balanced accuracy | 85.4% | 77.1% |
| Top-1 and top-3 expected document / line | 24/24, 24/24 | 24/24, 24/24 |
| Retained passages (0/1/2/3) | 13/22/5/0 | 12/23/5/0 |

All-80 score distributions overlap: answerable best **0.562–0.804** (mean
0.684, median 0.684) vs unsupported/abstain best **0.378–0.789** (mean 0.557,
median 0.572); expected answerable passage 0.553–0.804, and expected passage in
top three for 48/48 answerable questions. On held-out, 6/16 false supports were
all plausible-but-insufficient (3/4) or adjacent-but-wrong-rule (3/4); off-topic
(4/4) and unsupported (4/4) abstained correctly. At production 0.50,
calibration gives 24/24 citations but only 4/16 correct abstentions (75.0%
false-positive rate).

**Decision:** threshold-only abstention did not generalize defensibly from this
held-out evidence. Production stays at **0.50** and no threshold or gate change
was wired. This is consistent with the historical 104-case overlap and means
Prompt 7's threshold tuning is closed with a negative result. Evidence:
`evals/independent/prompt-7-ai-assisted-80-real-bge-m3-report.md` and
`evals/independent/prompt-7-ai-assisted-80-real-bge-m3-results.json`.

Owner-reported account dashboard observation for the real-model runs:
**Workers Free**, `@cf/baai/bge-m3`, **0.55 / 10,000 Neurons**, observed
**2026-12-25 21:15 UTC+5** (`2026-12-25T16:15:00Z`). This is account-level
dashboard usage, **not verified per-request consumption**, and predates both
runs (canonical at `16:21:48.847Z`, 80-question at `18:24:13.849Z`); it is not
attributed to either evaluation.

### Decision modes compared

Similarity-only has high recall but almost no rejection. The validator trades many false abstentions for far fewer false supports. Combined mode is the conservative extreme: no false supports in the blind sample, but 17/44 false abstentions. No mode is production-ready.

### Retrieval failure versus decision failure

- Retrieval failure: not dominant on the real database artifact; the expected line was always in the top three.
- Decision failure: dominant; every unsupported question was accepted at 0.3.
- Unsupported acceptance: also present in the validator (3 blind false supports).

### Dominant bottleneck

The dominant limitation is **similarity threshold and evidence interpretation**: BGE-M3 similarity scores do not separate supported from unsupported questions. Embedding quality and candidate retrieval are not shown to be the bottleneck for answerable questions, and the top-k limit is unproven because only three candidates were recorded. Dataset coverage and independence also limit every conclusion.

### Production decision

The production threshold stays **0.5** and `search_sales_policy` behavior is
unchanged. The new held-out real BGE-M3 result at the calibration-selected 0.60
did not generalize (37.5% false positives, 8.3% false abstentions), matching the
score overlap in the 104-case artifact and the canonical 12-question run's
unsupported score range. No measured threshold is defensible enough to deploy.

**Similarity-only abstention is not adequately supported by the current evaluation evidence.**

### Product-code word-search experiment

The README asks to try word search beside meaning search for three product-code questions and add hybrid only if it helps.

The questions use real fixture product IDs, also observed in live product search:

| ID | Question | Code | Expected product | Provenance |
| --- | --- | --- | --- | --- |
| product-code-005-polite | Do you have P-005 in stock? | P-005 | Dish Soap 500ml | `0003_second_normal_form.sql`, observed live |
| product-code-007-lowercase | show me p-007 please! | P-007 | Hand Wash 250ml | `0003_second_normal_form.sql`, observed live |
| product-code-008-space | Can you look up P 008? | P-008 | Laundry Detergent 1kg | `0003_second_normal_form.sql`, observed live |

Methods, on the same 12 fixture products:

- **Semantic:** cosine similarity between the query and each product description, top three, using the deterministic test embedder. This is not BGE-M3.
- **Lexical:** NFKC, lowercase, every punctuation run becomes a space, then the code's tokens (`p`, `005`) must appear contiguously in the query tokens. No substring or fuzzy matching.
- **Hybrid:** exact lexical matches first by product ID, then semantic matches not already included, capped at three. The rule was fixed before the run.

| Method | Top-1 | Top-3 | False matches | Missing |
| --- | --- | --- | --- | --- |
| Semantic | 0/3 | 0/3 | 9 | 3 |
| Lexical | 3/3 | 3/3 | 0 | 0 |
| Hybrid | 3/3 | 3/3 | 6 | 0 |

Per question, semantic returned `P-001, P-002, P-003` and missed the requested code. Lexical returned only the requested product at rank 1. Hybrid returned the requested product at rank 1, followed by `P-001, P-002`.

Decision: the pre-registered criteria technically justify hybrid over semantic search, because all three codes were recovered at top 1 with fewer false matches than semantic. But lexical search alone is strictly better on false matches (0 versus 6) with the same top-1 and top-3 accuracy. Hybrid is therefore **not recommended for production** on this evidence. Three deterministic questions are a diagnostic, not proof of general quality in either direction.

Production `find_products` remains unchanged. No hybrid search was added.

### Remaining Prompt 7 work

README Prompt 7 is **COMPLETE with a documented negative threshold decision**:
the 12-question set, `npm run eval:retrieval`, the deterministic CI fail-on-drop
test, the product-code experiment, the canonical real BGE-M3 run and the
AI-assisted 80-question calibration/held-out real BGE-M3 evaluation all exist
and have evidence. The calibration-selected 0.60 failed to generalize on the
single held-out evaluation (22/24 citations, 10/16 correct abstentions, 6/16
false positives, 2/24 false abstentions), so threshold tuning is closed and
production stays at **0.50**. The Strategy A-E comparison and
`src/abstention-strategy.ts` are experimental offline work, not wired into
production. The exact requirement matrix is in `PROMPT-7-TRACEABILITY.md`.

Any future abstention strategy is separate future work beyond Prompt 7 and still
needs independent human-validated evidence: real-model candidate scores for an
independently authored set, a pre-registered rule evaluated without held-out
tuning, and a decision on whether evidence validation is worth its
false-abstention cost.

## Prompt 8 preflight: indexes, cost, deploy and test

This section began as a plan; the measured storage, EXPLAIN and cost results
recorded in its subsections were added afterwards. Items marked measured were
executed on the dates shown (storage and EXPLAIN on 2026-12-20).

Planning text in this section is retained as a historical design record.
Current deployment, client-testing and submission status is in
`STEP08-STATUS.md` and `CLIENT-TESTING.md`.

### SQL and indexes

The production policy query is `SEARCH_POLICY_PASSAGES_SQL`:

```sql
SELECT document_id AS "documentId", line, content,
       1 - (embedding <=> $2::vector) AS similarity
FROM public.policy_passages
WHERE org_id = $1
ORDER BY embedding <=> $2::vector
LIMIT $3
```

The migration creates two btree indexes: `policy_documents_org_idx` on
`policy_documents (org_id)` and `policy_passages_org_document_idx` on
`policy_passages (org_id, document_id)`. There is no vector index.

The distance operator is cosine (`<=>`), so a vector index would need
`vector_cosine_ops`. The query shape is logically index-compatible, but the
`org_id` predicate is not part of the vector ordering: a plain HNSW index is
global across companies, so a tenant-filtered scan may lose recall or the
planner may prefer the btree plus a sort. This is unproven and must be measured.

### EXPLAIN measurement plan

Run separately on `neondb` and `stockroom_enterprise`, as the runtime role,
inside a read-only transaction:

```sql
PREPARE policy_search(text, vector, int) AS
SELECT document_id, line, content, 1 - (embedding <=> $2::vector) AS similarity
FROM public.policy_passages
WHERE org_id = $1
ORDER BY embedding <=> $2::vector
LIMIT $3;

EXPLAIN (ANALYZE, BUFFERS)
EXECUTE policy_search('<real organization id>', '<real 1024-dimension bge-m3 query vector>', 3);
```

The vector must be a real 1,024-dimension query embedding from the same model,
not an invented array. Compare the plan before and after any proposed HNSW
index on the same data, then compare top-three recall on the question set. Add
HNSW only if a sequential scan dominates and latency matters.

### Storage measurement plan

Read-only, per database:

```sql
SELECT c.relname,
       pg_size_pretty(pg_total_relation_size(c.oid)) AS total,
       pg_size_pretty(pg_relation_size(c.oid)) AS heap,
       pg_size_pretty(pg_indexes_size(c.oid)) AS indexes,
       pg_size_pretty(CASE WHEN c.reltoastrelid = 0 THEN 0
                           ELSE pg_total_relation_size(c.reltoastrelid) END) AS toast
FROM pg_class c
WHERE c.oid IN ('public.policy_passages'::regclass,
               'public.policy_documents'::regclass,
               'public.products'::regclass);

SELECT indexrelid::regclass AS index,
       pg_size_pretty(pg_relation_size(indexrelid)) AS size
FROM pg_index
WHERE indrelid IN ('public.policy_passages'::regclass,
                   'public.policy_documents'::regclass,
                   'public.products'::regclass);
```

Report shared and enterprise separately. A vector is 1,024 × 4 bytes of raw
payload, but that arithmetic is **not** measured storage: heap, TOAST, indexes
and tuple overhead must come from the catalog above.

### Measured storage, 2026-12-20

Measured on `neondb` (shared) and `stockroom_enterprise` (enterprise), on the
Step 08 branch, through the `stockroom_app` runtime connection. The role was
verified as not superuser, `NOBYPASSRLS` and `NOCREATEROLE`. Only catalog
functions were read in read-only transactions; no business row was read, so no
tenant context was needed.

| Database | Relation | Total | Heap | Indexes | TOAST | Estimated rows |
| --- | --- | --- | --- | --- | --- | --- |
| `neondb` | `policy_documents` | 48 kB | 8 kB | 32 kB | 8 kB | -1 (never analyzed) |
| `neondb` | `policy_passages` | 240 kB | 8 kB | 32 kB | 200 kB | -1 (never analyzed) |
| `neondb` | `products` | 304 kB | 16 kB | 32 kB | 232 kB | 36 |
| `stockroom_enterprise` | `policy_documents` | 48 kB | 8 kB | 32 kB | 8 kB | -1 (never analyzed) |
| `stockroom_enterprise` | `policy_passages` | 136 kB | 8 kB | 32 kB | 96 kB | -1 (never analyzed) |
| `stockroom_enterprise` | `products` | 144 kB | 8 kB | 32 kB | 104 kB | -1 (never analyzed) |

Every relation has two btree indexes, each 16 kB: the primary key plus the
organization index for `policy_documents` and `policy_passages`, and the primary
key plus the organization/name index for `products`. **No vector index exists.**
The vector data is mostly in TOAST.

Previously verified exact tenant-scoped counts, not re-run here: shared has 9
policy documents, 30 passages and 36 products; enterprise has 3, 10 and 12.
The `reltuples` values above are estimates and must not be read as exact counts.

### EXPLAIN measurement, 2026-12-20

One approved Workers AI request embedded the representative question "Can a
customer return an opened product after using it?" with `@cf/baai/bge-m3`. It
returned exactly 1,024 finite numbers. The request used `maxAttempts: 1`, so it
could not retry. The vector was kept in memory and is not reproduced here.

Runtime role was `stockroom_app` on both databases, with `rolsuper`,
`rolbypassrls` and `rolcreaterole` all false. Tenant context was set
transaction-locally and verified. Shared used tenant `Q64…cdg5`; enterprise used
`demo-company`.

Both databases produced the same plan shape:

```text
Limit
  -> Sort (top-N heapsort)
       -> Result (One-Time Filter: tenant setting)
            -> Bitmap Heap Scan on policy_passages
                 -> Bitmap Index Scan on policy_passages_org_document_idx
```

| Evidence | Shared `neondb` | Enterprise `stockroom_enterprise` |
| --- | --- | --- |
| Scan type | Bitmap index scan on the tenant btree, then heap | Same |
| Vector index used | No vector index exists or was used | Same |
| Actual rows | 10 from the tenant scan; 3 after sort/limit | Same |
| Shared buffers | hit=63, read=11 | hit=63, read=11 |
| Planning time | 3.404 ms | 3.713 ms |
| Execution time | 7.759 ms | 8.612 ms |
| Returned references | returns:1, returns:2, credit:2 | Same |

The planner used the existing `(org_id, document_id)` btree for the tenant
predicate and sorted the small tenant result. It did not use a vector index,
because none exists, and it did not choose a sequential scan. One query is not
a representative benchmark.

Redaction limitation: PostgreSQL renders the vector parameter in the raw
plan's `Sort Key` line. Any saved plan must redact `'[…]'::vector`; this record
contains no vector values.

### HNSW conclusion

The measured production plan is already index-backed on the tenant key, with a
top-N sort over 10 rows. A scratch benchmark on `stockroom_scratch_shared`
(2026-12-26, 10 to 10,000 synthetic rows; full evidence in
`evals/independent/prompt-8-hnsw-benchmark.md`) tested HNSW with the production
query shape under forced RLS: PostgreSQL 18.7, pgvector 0.8.7, `m=8`,
`ef_construction=32`, default `hnsw.ef_search=40`.

- **10–100 total rows:** the planner did not use HNSW at all (same Seq Scan +
  sort plans); server execution was already 0.09–0.49 ms.
- **1,000 total rows:** HNSW was used only for the larger tenant (600 rows):
  execution 4.493 ms → 0.722 ms, buffers 4,017 → 596, planning 0.091 ms →
  1.413 ms; the 400-row tenant still used a sequential scan. The index cost
  8,200,192 bytes and 367 ms to build.
- **10,000 total rows:** HNSW was used for both tenants and buffers fell
  sharply (40,169 → 834 and 26,737 → 828 including reads), but execution time
  was not better (48.801 ms → 53.914 ms for 6,000 rows; 28.776 ms → 61.169 ms
  for 4,000 rows). The index cost 81,928,192 bytes and 4,647 ms to build, and
  tenant-filtered top-3 recall for the 4,000-row tenant fell to 1/3 (1 of 3)
  because the HNSW scan returns an approximate global candidate set and
  `org_id` is applied as a filter afterwards. Client p50/p95 were dominated by
  network jitter and showed no consistent win.

RLS kept cross-tenant leakage at zero in every run (no-tenant count 0,
wrong-org query 0 rows, other-org count 0), but it does not prevent the
tenant-filtered recall loss. **Decision: no HNSW index is added; HNSW is not
justified at current scale** (tens of passages per database, far below the
measured 1,000–10,000-row regime). Production migration 0009, runtime
retrieval and the 0.50 threshold are unchanged. Revisit only with real
tenant-dense embeddings, a tenant-aware recall mitigation and separate
approval.

### Workers AI cost methodology

- Model: `@cf/baai/bge-m3`; dimensions: 1,024.
- Known stored embeddings: 40 policy passages (4 tenants × 10) and 48 product
  descriptions (4 × 12), 88 total.
- Minimum requests at 8 texts per batch: `ceil(88 / 8)` = 11, assuming the
  8,000-character bound is not hit. The current script's per-document and
  per-product calls produced 20 requests across the four tenants.
- Incremental work: one replaced document of up to 100 rules needs up to 13
  batches; 12 product descriptions need 2.
- Actual usage is **unmeasured**: the endpoint did not return a per-request
  Neuron count, and no token or Neuron counts were logged. An
  order-of-magnitude estimate from the published BGE-M3 input-token rate is in
  "Storage and AI cost estimation" below; it is not measured consumption.
  Initial ingestion and future incremental updates are separate costs.

### Deployment prerequisites

Configuration in `cloudflare.config.ts`:

- Worker `learn-mcp-step-08`, entry `src/index.ts`, compatibility date
  `2026-12-19`.
- `AUTH_DB` → `learn-mcp-step-08-auth`.
- `HYPERDRIVE` → Step 08 shared Hyperdrive.
- `ENTERPRISE_HYPERDRIVE` → Step 08 enterprise Hyperdrive.
- `TENANT_KV` → `learn-mcp-step-08-tenants`.
- `AI` → Workers AI binding.
- `BETTER_AUTH_URL` and `MCP_RESOURCE_URL` → Step 08 workers.dev origin and
  `/mcp`.
- `BETTER_AUTH_SECRET` → secret, by name only.

Deployment command: `npm run deploy`. Before it: typecheck, tests, build, secret
set, bindings confirmed to be Step 08, migrations applied, and retrieval
behavior reviewed. No deployment was made, and no Cloudflare API was queried in
this phase.

### Deployment approval package

Presented for approval; nothing below has been executed.

1. **Worker:** `learn-mcp-step-08`.
2. **Production environment:** Cloudflare Workers Free, `workers.dev` origin, no custom domain configured.
3. **Expected configuration changes:** none for the Worker itself. `npm run deploy:preflight` passes all local checks. `BETTER_AUTH_SECRET` must be set as a deployed secret.
4. **Required bindings and secret names:** `AUTH_DB`, `HYPERDRIVE`, `ENTERPRISE_HYPERDRIVE`, `TENANT_KV`, `AI`, `BETTER_AUTH_URL`, `MCP_RESOURCE_URL`, `BETTER_AUTH_SECRET`.
5. **Database status:** Neon migrations 1–9 are applied to both Step 08 databases. D1 migrations `0001`–`0006` are applied to `learn-mcp-step-08-auth` (verified by the `cf d1 migrations apply` output in this phase).
6. **Rollback plan:** record the current Worker version before deploy; roll back to it if the smoke test fails. Take a D1 Time Travel bookmark before any D1 migration, and rely on Neon PITR for the business databases. Rotate the auth secret if it is exposed.
7. **Smoke-test plan:** unauthenticated `/mcp` returns 401 with `WWW-Authenticate`; protected-resource and authorization-server metadata return 200; OAuth sign-in works; `tools/list` shows the expected tools; a policy question returns a cited answer; an unsupported question abstains (currently expected to fail and must be recorded honestly); product search returns relevant products; two companies see only their own rules; a member cannot add a policy document.

Deployment also needs the live-client tests and genuine screenshots below.

### Client testing and submission

Historical planning snapshot (2026-12-25). Current status is recorded in
`STEP08-STATUS.md` and `CLIENT-TESTING.md`: limited operator-reported Claude
Desktop and ChatGPT evidence and canonical screenshots are recorded, the
reflection is complete, and the defence video, `step-08-done` tag and submission
form remain pending. Latest fresh ChatGPT CT-8 functional round (2026-12-27):
4/4 PASS on synthetic Org C fixtures; report-style captures only; native ChatGPT
screenshots NOT CAPTURED; direct identity NOT ESTABLISHED; overall CT-8 and
Prompt 8 remain PARTIAL.

Expected endpoint: `https://learn-mcp-step-08.<subdomain>.workers.dev/mcp`,
with OAuth sign-in. The server must be connected in both Claude (claude.ai or
Claude Desktop) and ChatGPT (custom MCP server / Plugins).

As of 2026-12-25: `NOTES.md` exists and starts with the live `/mcp` URL.
Required remaining: actual Claude and ChatGPT client testing (CT-1 to CT-10 in
`CLIENT-TESTING.md`); `claude.png` and `chatgpt.png` showing a cited policy
answer and an abstention; two users in different companies seeing only their
own data (a cross-company attempt refused); a member refused `add_policy_document`;
the defence video link in `NOTES.md`; the three-line personal reflection in
`NOTES.md`; the `step-08-done` tag; and the submission form. The deployment
was re-verified read-only on 2026-12-25 (metadata 200, `/get-session` 200,
unauthenticated `/mcp` 401); full traceability is in `PROMPT-8-TRACEABILITY.md`.

### Outstanding approvals

Any HNSW change, deployment, client testing, screenshots and submission each
need separate approval or external execution.

## Production readiness review

### Original README prompt status

The authoritative eight-prompt dashboard is
[`STEP08-STATUS.md`](STEP08-STATUS.md): **7 COMPLETE** (1, 2, 3, 4, 5, 6, 7) and
**1 PARTIAL** (8). Prompt 5 is complete with its abstention limitation
documented rather than solved (the experimental gate evaluation recorded
Option 2: keep the gate experimental, do not wire it into production). Prompt 7
is complete with a documented negative threshold result: the AI-assisted
80-question real BGE-M3 held-out evaluation did not support changing production
from 0.50. The summary is repeated in the
[Project completion dashboard](#project-completion-dashboard); this document
does not keep a second full matrix.

### Authentication and OAuth

- `resolveAuthUrls` requires both explicit HTTPS URLs in production, rejects credentials, query strings and fragments, requires the auth root and `/mcp`, and requires one origin.
- The loopback exception needs an explicit flag, a loopback request and a loopback host.
- The MCP OAuth plugin requires PKCE, restricts scopes and grants, issues no refresh token, and uses one-hour access tokens.
- Dynamic client registration is enabled for MCP clients and unauthenticated registration is allowed; scopes, resource, PKCE and grant types are constrained. CIMD is deliberately disabled and advertised as such because it needs an outbound fetch.
- Bearer tokens are verified for issuer, audience and expiry before tenant resolution.
- `BETTER_AUTH_SECRET` is required and length-checked. Its deployed value is **not verified** because the deployed hidden secret binding was not read.
- No hardcoded credential was found.

Residual risk: unauthenticated dynamic registration is an intentional public surface; abuse controls at the edge were not tested.

### Tenant isolation

- The organization comes only from the verified token claim.
- Membership and current role are re-read from D1 on every request.
- Routing comes from the trusted D1 record and fails closed.
- `forTenant` is the business-database entry point and sets `app.tenant_id` transaction-locally.
- RLS is forced on the business tables, and every retrieval statement also names `org_id = $1`.
- Tool schemas refuse organization and user fields.
- Database-backed evaluation returned zero unexpected and zero cross-tenant references.

Remaining gap: the cross-tier Vitest suite is blocked by missing scratch-database credentials, so its independent two-organization proof has not run.

### Retrieval and abstention

- Production SQL uses pgvector cosine distance and top-three ordering, with the tenant predicate.
- Embeddings are BGE-M3 at exactly 1,024 dimensions.
- Citations carry the exact document and line from PostgreSQL.
- Product search by meaning was smoke-tested successfully.
- The deterministic test embedder is bundled through `selectEmbedder`, but it is selected only by `EMBEDDING_PROVIDER=test`, which is not a declared production binding. Selecting it would require a configuration change.

Abstention evidence:

- Database-backed expanded run at threshold 0.3: 44/44 answerable citations, 0/60 correct abstentions.
- The saved artifact at threshold 0.5 still yields 32 false positives out of 60 and 4 answerable misses.
- The experimental evidence validator had 3 false supports and 12 false abstentions on the Phase 6R set (28/44 correct).
- No measured threshold achieves both high answerable recall and high unsupported rejection.

Production can return real but irrelevant passages. Citation presence does not prove relevance. No evidence validator is wired into production and no threshold was changed.

### Admin document ingestion

`add_policy_document` checks owner/admin before embedding or database access, bounds document size, splits one rule per line with stable line numbers, validates 1,024 dimensions, takes a transaction-scoped advisory lock, and replaces a document atomically. It skips an unchanged document. Failures roll back. Tests cover member refusal, splitting, dimensions, unchanged documents and atomic replacement. It has not been called through a live MCP client.

### Operational safety

- `.dev.vars` and Hyperdrive request files are Git-ignored; no secret was found in tracked source.
- Database and embedding errors are reduced to safe messages; no token, host or vector is logged.
- The HTTP embedding client has bounded batches, a 30-second default timeout and at most 3 attempts.
- The Worker's `AI` binding call has no application-level retry and no explicit application timeout; it relies on the runtime.
- The embedding script requires `--tier`, `--org`, an exact database identity and a branch identity, and refuses inherited credential conflicts.

### Configuration preflight

| Item | Local status |
| --- | --- |
| Worker name `learn-mcp-step-08` | Configured |
| Entry `src/index.ts` | Configured |
| Compatibility date `2026-12-19` | Configured |
| `AUTH_DB` → `learn-mcp-step-08-auth` | Configured with verified ID |
| `HYPERDRIVE` → Step 08 shared | Configured with verified ID |
| `ENTERPRISE_HYPERDRIVE` → Step 08 enterprise | Configured with verified ID |
| `TENANT_KV` → `learn-mcp-step-08-tenants` | Configured with verified ID |
| `AI` binding | Configured |
| `BETTER_AUTH_URL`, `MCP_RESOURCE_URL` | Step 08 origin and `/mcp` |
| `BETTER_AUTH_SECRET` | Binding declared; value **not verified** |
| `/mcp` route | Configured in `routing.ts` |

No Cloudflare API was queried. A binding name in configuration does not prove a deployed secret exists.

### Local validation

- `npm run typecheck`: passed.
- `npm run test:ci` (2026-12-25, after the Prompt 7 evidence): **53 test files passed, 916 tests passed, 10 todo** at 4 workers (`test/tenancy/cross-tier-isolation.test.ts` is environment-gated and excluded by this script).
- `npm run build`: passed.
- The built bundle contains no strings from the evidence, combined-decision, blind or offline-threshold modules. `EMBEDDING_PROVIDER` selection code is present, but no production binding declares it.

### Deployment blockers and next actions

1. Threshold tuning decision is closed: production stays **0.50**; threshold-only abstention did not generalize on the AI-assisted 80-question held-out real BGE-M3 set. Any future abstention strategy beyond Prompt 7 needs independent human validation.
2. Freeze any future threshold on calibration and report held-out once unchanged.
3. Deployment is complete; do not redeploy without new approval.
4. Complete remaining Prompt 8 client-evidence limitations (CT-8 PARTIAL; latest fresh ChatGPT functional round 4/4 PASS on synthetic fixtures, but native ChatGPT screenshots NOT CAPTURED and direct identity NOT ESTABLISHED; client evidence limited/operator-reported); record the defence video in `NOTES.md`, tag `step-08-done` and submit. Canonical screenshots and the reflection are complete.
5. Optionally unblock the cross-tier suite with disposable scratch databases.
6. Do not add HNSW without before/after evidence.

### Recommendation

**NOT READY — PROMPT 8 REMAINS PARTIAL; FINAL SUBMISSION ACTIONS PENDING.** The authentication, tenancy and citation paths are strong, Prompt 7 threshold tuning is closed with production kept at 0.50, limited operator-reported Claude/ChatGPT client evidence and canonical screenshots are recorded, and the remaining open work is the remaining client-evidence limitations (latest fresh ChatGPT functional round 4/4 PASS on synthetic fixtures; native ChatGPT screenshots NOT CAPTURED; direct identity NOT ESTABLISHED; CT-8 PARTIAL) plus the defence video, `step-08-done` tag and submission form.

## Abstention strategy investigation and independent evaluation design

This section compares candidate strategies and designs a future experiment. No
new production decision strategy was implemented.

### Evidence provenance

| Evidence | Query embeddings | Retrieval | Corpus | Decision evaluated |
| --- | --- | --- | --- | --- |
| Baseline 12 | Real BGE-M3 (Phase 6M-B); deterministic in CI | In-memory fixtures | Sample policies | Similarity threshold |
| Expanded 52 | Real BGE-M3 (Phase 6M-G); deterministic in CI | In-memory fixtures | Sample policies | Similarity threshold; later evidence rules |
| Phase 6N-J report | Real BGE-M3 | Real Neon, production SQL, runtime role | Four tenant targets | Similarity threshold |
| Prompt 7 AI-assisted 80 | Real BGE-M3 | In-memory top-three fixture cosine | Frozen 20-passage corpus | Calibration-only threshold choice; single held-out test |
| Phase 6R blind set | Deterministic test embedder | In-memory top-three fixture cosine | 44 patterns | Evidence-only, similarity-only, combined |
| Product-code experiment | Deterministic test embedder | In-memory product fixtures | 12 products | Semantic, lexical, hybrid |

These rows are not combined into one accuracy score. Only Phase 6N-J used real
database retrieval; the Prompt 7 AI-assisted 80 and canonical 12-question runs
are in-memory with real BGE-M3 embeddings.

### Failure taxonomy

Retrieval failures:

| Pattern | Cases | Evidence | Cause |
| --- | --- | --- | --- |
| Expected passage missing from top three | 0/44 in Phase 6N-J | Real model, real database | Candidate recall was complete for answerable cases |
| Expected passage retrieved but below rank 1 | 6/44 in Phase 6N-J | Real model, real database | Rank 2–3, not a miss |
| Tenant-filtered recall limitation | Not established | Cross-tier suite blocked | Unproven |
| Semantic paraphrase mismatch | 12 validator false abstentions in Phase 6R | Deterministic candidates | Weak test embedder plus narrow grammar |
| Product-code lookup | Semantic 0/3, lexical 3/3 | Deterministic product fixtures | Codes carry no meaning in descriptions |

Decision failures:

| Pattern | Cases | Evidence | Cause |
| --- | --- | --- | --- |
| Unsupported question accepted | 60/60 at 0.3; 32/60 still at 0.5 | Real model, real database | Similarity overlap; threshold too low |
| Supported question rejected | 12/44 in Phase 6R | Deterministic candidates | Grammar coverage and candidate misses |
| Contradictory evidence misread | Clearance yes/no cases before Phase 6Q | Deterministic | Contradiction was treated as rejection; now grounded negative |
| Missing or ambiguous evidence accepted | All off-topic at threshold; validator false supports 3 | Mixed | Similarity does not measure sufficiency |
| Temporal/conditional mismatch | After-window false supports fixed in Phase 6Q; no-window cases now rejected | Deterministic | Rule conditions are narrow |
| Similarity mistaken for sufficiency | Dominant across every real run | Real and deterministic | Embedding closeness is not entailment |

### Strategy comparison

| Strategy | Expected benefit | Known failure | Existing evidence | Missing evidence | Risk | Future experiment? |
| --- | --- | --- | --- | --- | --- | --- |
| A. Similarity threshold | Simple, high recall | Almost no abstention; overlap | Real 104-case sweep | A separating threshold | Misleading answers | Only as a baseline |
| B. Evidence sufficiency | Checks conditions and contradictions | 3 false supports, 12 false abstentions | Phase 6R, 28/44 | Independent, larger, pre-registered set | Narrow grammar, overfit | Yes |
| C. Combined similarity and evidence | Removes false supports in the sample | 17 false abstentions | Phase 6R, 25/44 | Same as B, plus threshold trade-off | Low recall | Yes, with B |
| D. Lexical plus semantic | Exact codes recover perfectly | 6 false matches for hybrid; not a policy method | 3 product questions | Policy relevance | Misapplied evidence | No for policy |
| E. Reranking or multi-stage | Could separate hard negatives | More latency and inference cost | None | Everything | Cost, tenancy, latency | Only after B |

The evidence validator is not independent of the retrieval model: it consumes
retrieved candidates. Lexical evidence from product codes says nothing about
policy abstention.

### Independent evaluation protocol

A genuinely independent evaluation would:

1. Have the policy corpus frozen and hashed by its maintainer before questions
   are written.
2. Use question writers who have not seen the validator rules or model
   predictions.
3. Have two reviewers label each case independently, with a third adjudicating
   disagreements, without seeing predictions.
4. Seal labels and expected citations in a manifest until predictions are
   locked.
5. Split by `topicGroup` and rule family before assigning calibration and
   held-out, with a pre-registered hash or rule.
6. Balance acme and northwind and include supported, unsupported,
   contradictory, temporal, conditional, ambiguous, multi-condition and
   multi-rule cases, plus realistic wording and hard negatives.
7. Ensure each major category has both answerable and unanswerable cases where
   meaningful.
8. Reject near-duplicate questions across the split with normalized text and
   token-overlap checks.
9. Record expected document, line and outcome for every case.
10. Define metrics before any model run.
11. Report per-company and per-category results with uncertainty intervals.
12. Preserve hashes of the corpus, questions, labels, manifest and predictions.

This must be newly written, not a rewording of the Phase 6R 44.

### Acceptance criteria for a future candidate

Proposed, not validated:

| Criterion | Proposed target | Why |
| --- | --- | --- |
| False-support rate on held-out abstain cases | ≤1%, upper 95% CI ≤3% | Safety-critical: an unsupported policy answer can cause financial harm |
| Supported-question recall | ≥85%, lower 95% CI ≥75% | Usability; too many false abstentions make the tool useless |
| Correct abstention rate | ≥95% | The README's abstain requirement |
| Citation correctness | 100% of accepted answers cite an existing supporting line | A citation must be checkable |
| Citation line accuracy | ≥95% | Wrong lines defeat verification |
| Cross-company leakage | Exactly 0 | Any leak fails |
| Per-company consistency | Both companies meet the floors | One company must not hide another's failure |
| Latency | p95 added decision latency ≤500 ms | Interactive MCP use |
| Extra Workers AI cost | No extra call, or a measured bounded budget | Cost must not grow silently |

False support is the safety-critical metric because a confident but unsupported
policy answer can cause a wrong refund or discount. Recall matters, but it must
not be bought with silent wrong answers.

Sample size matters: with zero observed false supports, the Wilson 95% upper
bound is roughly 1.3% at 300 abstain cases and 2.5% at 150. A 44-case set cannot
distinguish a 1% from a 10% failure rate. A credible held-out claim needs
hundreds of cases per class, not dozens.

### One recommended future experiment

Hypothesis: a frozen evidence-sufficiency rule, used with similarity as a
conservative combined gate, reduces false support versus similarity-only
without dropping supported recall below an agreed floor on a newly authored
independent set.

- Candidate path: experimental `assessEvidence` plus `combined-decision`, never
  production.
- Dataset: the protocol above, with sealed labels and a pre-registered split.
- Baseline: similarity-only at 0.3 and 0.5.
- Primary metric: false-support rate on held-out abstain cases, with its upper
  confidence bound.
- Guardrails: supported recall, correct abstention, citation-line accuracy,
  zero cross-company leaks, per-company consistency, latency and AI cost.
- Sample size: at least 300 held-out abstain and 300 supported cases, with a
  separate calibration set, to bound false support near 1–3%.
- External needs: Workers AI for real query embeddings and Neon for real
  database retrieval; neither would run without separate approval.
- Justify implementation only if the false-support upper bound meets the
  safety target, recall clears the floor and there are no leaks.
- Abandon if false support is not materially lower than the similarity
  baseline or supported recall falls below the agreed floor.

### Decision

**READY FOR A CONTROLLED EXPERIMENT** on the evidence-sufficiency hypothesis,
with the independence, dataset and sample-size prerequisites above. No current
strategy is ready for production, and no experiment ran in this phase.

## Independent evaluation package

`evals/independent/` holds the reviewer package for the abstention experiment:

- `README.md` — roles, visibility, sealed-key control and workflow.
- `corpus-manifest.json` — version 2; the frozen policy corpus, per-document SHA-256 hashes and the shared/enterprise tenant fixtures, frozen 2026-12-20. Uses symbolic organization references for the operational shared fixtures; supersedes v1 manifest SHA-256 `b76ec4d6efd1a6120a0d3156f43282e471cdedb881ab6908c74279bc4d66e67f`; corpus hashes unchanged; v2 manifest SHA-256 `943f641d2591dbf37a13851f0fb1cedfa083e9638c8c096aa6ebd256f21cdcaa`.
- `question-schema.json` — author submissions with no labels or scores.
- `review-schema.json` — two reviews plus adjudication.
- `prediction-schema.json` — sealed operator output with no expected labels.
- `experiment-protocol.md` — dataset targets, leakage prevention, metric definitions, confidence intervals and the four-candidate experiment matrix.

`src/independent-eval.ts` validates future submissions: unique IDs and normalized text, known companies, valid document/line references, two distinct reviewers, required adjudication, sealed predictions, grouped split separation and both-company coverage. Its 13 tests use small schema fixtures, not a fabricated evaluation dataset.

**No independent questions, labels or predictions exist yet.** Human authors, two reviewers per question, an adjudicator and a sealed-key custodian are still required, so the package status is **HUMAN INPUT REQUIRED**.

## Project completion dashboard

The authoritative project dashboard is [`STEP08-STATUS.md`](STEP08-STATUS.md).

| Dimension | Status | Evidence | Blockers |
| --- | --- | --- | --- |
| Implementation (README prompts 1-8) | **PARTIAL** | 7 prompts complete, 1 partial; server, migrations, tools, evaluations and measurements exist | Prompt 8 remains PARTIAL: remaining limited client-evidence gaps (latest fresh ChatGPT functional round 4/4 PASS on synthetic fixtures; native ChatGPT screenshots NOT CAPTURED; direct identity NOT ESTABLISHED; CT-8 PARTIAL; identity not independently verified) and final submission artifacts; abstention limitation documented and Prompt 7 threshold decision closed (production stays 0.50) |
| Human evaluation | **NOT STARTED** | Independent package, schemas and protocol prepared; canonical tracker is `evals/independent/PROGRESS-TRACKER.md` | No participants, questions, reviews, adjudication, sealed key or blind evaluation |
| Final submission | **NOT READY** | Step 08 is deployed and smoke-checked; limited operator-reported client testing and canonical screenshots are recorded, and the reflection is complete; latest fresh ChatGPT functional round 4/4 PASS on synthetic fixtures (report-style captures only; native ChatGPT screenshots NOT CAPTURED; direct identity NOT ESTABLISHED); defence video recorded at https://youtu.be/__uJvuA-7Dc (2027-01-01); `step-08-done` tag and submission form pending | Remaining client-evidence limitations (CT-8 PARTIAL; native screenshots not captured; direct identity not established) and submission artifacts |

### The eight original README prompts

| # | Exact README title | Status | Evidence | Blockers |
| --- | --- | --- | --- | --- |
| 1 | Start a new thread for this step in your bootcamp's Claude project, then copy your step 7 code into `step-08-semantic-search-pgvector/`. | **COMPLETE** | Independent Worker identity and Step 08 D1, KV and Hyperdrive resources; typecheck and build pass | Deployment is tracked in prompt 8 |
| 2 | Switch to plan mode and plan retrieval. | **COMPLETE (owner-attested)** | Owner confirms plan mode was used; `RETRIEVAL.md` records the retrieval, tenancy, threshold and evaluation design | No preserved transcript; attested, not independently verified |
| 3 | Add pgvector and the passages. | **COMPLETE** | Migration 0009 applied and verified on both databases; forced RLS; `vector(1024)` columns | None |
| 4 | Embed the documents. | **COMPLETE** | `AI` binding, BGE-M3, dimension validation, deterministic test selection, real embeddings for the four tenant fixtures | None |
| 5 | Search that cites or abstains. | **COMPLETE (documented limitation)** | Tools implemented and tested: threshold abstention, citation provenance guard, `find_products`, cross-company isolation; real database run returned 44/44 answerable citations | Threshold-only retrieval cannot abstain reliably on unsupported questions (score overlap 0.494–0.812 vs 0.436–0.793); recorded as a known limitation, gate stays experimental per Option 2 |
| 6 | Let admins add documents. | **COMPLETE** | Admin gate, bounds, splitting, embedding validation, atomic replacement and member-refusal tests | No live MCP call |
| 7 | Measure retrieval. | **COMPLETE (threshold decision: keep 0.50)** | Baseline, expanded and database-backed evaluations measured; canonical 12-question real BGE-M3 evaluation saved on 2026-12-25 (`evals/independent/prompt-7-real-bge-m3-12-question-report.md`); AI-assisted 80-question real BGE-M3 calibration/held-out evaluation saved (`evals/independent/prompt-7-ai-assisted-80-real-bge-m3-report.md`); product-code experiment documented | Threshold tuning closed: held-out at selected 0.60 gave 22/24 citations, 10/16 correct abstentions, 6/16 false positives and 2/24 false abstentions; production stays at 0.50. Future independent validation/evidence-sufficiency work is beyond Prompt 7 |
| 8 | Indexes, cost, deploy and test. | **PARTIAL** | EXPLAIN and storage measured (2026-12-20); scratch HNSW benchmark at 10–10,000 synthetic rows measured 2026-12-26 (`evals/independent/prompt-8-hnsw-benchmark.md`) and HNSW was not adopted (not justified at current scale; no production index or threshold change); storage and Workers AI cost per 1,000 passages estimated; Worker deployed and read-only smoke checks re-passed 2026-12-25; local deterministic suite 53 files / 916 passed | Limited operator-reported Claude/ChatGPT client evidence recorded (CT-1 to CT-7 and CT-9 to CT-10 PASS limited; CT-8 PARTIAL; latest fresh ChatGPT functional round 4/4 PASS on synthetic fixtures, report-style captures only; native ChatGPT screenshots NOT CAPTURED; direct identity NOT ESTABLISHED; historical CT-1/CT-3 BLOCKED preserved); canonical screenshots and reflection complete; remaining gaps include client-evidence/identity verification limitations, native CT-8 screenshots, `step-08-done` tag and submission form; defence video recorded at https://youtu.be/__uJvuA-7Dc (2027-01-01) |

Prompt 2 is **COMPLETE on the owner's attestation** that plan mode was used; no transcript independently verifies it. Prompt 5 is **COMPLETE with a documented limitation**; the production threshold stays 0.5 and the experimental gate is not wired in. Prompt 7 is **COMPLETE with a documented negative threshold decision**; production stays at 0.50. Prompt 8 remains **PARTIAL**. No production threshold was changed.

## Historical real-model evidence and deterministic CI

### F-04: Phase 6N-J evidence preserved

The original 104-case report was recovered from the local temp artifact.

- Original SHA-256: `ab5b6d1f94e85dc192401e8720ad052640c57c053278aadc12ac4f7bf5c16509`.
- Repository copy: `evals/historical/phase-6n-j-real-bge-m3-104-case.redacted.json`, SHA-256 `dfae170a7ed3ddb0520fe5723428ea8949a6331c78d86956985f03964b7eb1fd`.
- Provenance: `evals/historical/phase-6n-j-provenance.md`.
- Four organization identifiers were replaced by symbolic fixture references. All numeric measurements compare equal; no original identifier remains.
- The copy has 4 targets, 104 results, 44 answerable and 60 unsupported. It is **historical evidence**, not a new run.
- The original file stays local because it contains live identifiers.

### F-03: deterministic CI

The untracked repo-root workflow `.github/workflows/step-08-ci.yml` (outside `step-08-semantic-search-pgvector/` and excluded from the Step-08-only inclusion scope pending a separate repository-level decision) is configured to run on Node 22:

```text
npm ci
npm run typecheck
npm run test:ci
npm run build
```

`npm run test:ci` runs Vitest and excludes only
`test/tenancy/cross-tier-isolation.test.ts`. That suite is environment-gated and
has its own `npm run test:cross-tier` command; it did not run. Ordinary CI needs
no Neon, Workers AI, Cloudflare or deployment credentials.

`test:ci` uses `--maxWorkers=4`. At the default 50 concurrent Workers, worker-pool
startup exhausted resources. Eight workers passed twice but later failed with
pool-start timeouts in four suites, so it is not a stable baseline. Four workers
completed all 53 files on 2026-12-25 (916 passed, 10 todo).

Earlier local baselines, all with 10 todo: Phase 8AK **855 passed**, Phase 8AM
**857 passed**, Phase 8AN **859 passed** (50 files each); Phase 8AO **863
passed** (51 files); Phase 8AR **868 passed** at 4 workers (51 files). The
workflow has not run in GitHub Actions; `gh run list` returned no runs.

The deterministic suite uses test embeddings. The Phase 6N-J report is
historical real BGE-M3 evidence; the canonical 12-question real BGE-M3
evaluation and the AI-assisted 80-question real BGE-M3 evaluation were saved on
2026-12-25. No further real-model evaluation is planned under Prompt 7; real-model
abstention remains unresolved and production stays at 0.50. The cross-tier suite
is excluded from `npm run test:ci` and was not run as part of this verification.

## Cross-tier isolation harness (F-05 readiness)

Test: `test/tenancy/cross-tier-isolation.test.ts`.

### Variables

Shell-level values, read by `vitest.config.ts` and never committed:

- `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE`
- `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_ENTERPRISE_HYPERDRIVE`
- `TEST_FIXTURE_OWNER_URL_SHARED`
- `TEST_FIXTURE_OWNER_URL_ENTERPRISE`
- `SCRATCH_EXPECTED_HOST`

Worker-runtime bindings injected by `vitest.config.ts`: `HYPERDRIVE`,
`ENTERPRISE_HYPERDRIVE`, `SCRATCH_EXPECTED_HOST`,
`TEST_FIXTURE_OWNER_URL_SHARED`, `TEST_FIXTURE_OWNER_URL_ENTERPRISE` and
`SCRATCH_HYPERDRIVE_CONFIGURED`.

`process.env` is not the Worker's environment. The test reads
`cloudflare:workers` `env`, never the shell directly.

### Safety checks

- Both Hyperdrive URLs count as supplied only when
  `SCRATCH_HYPERDRIVE_CONFIGURED=true`, which requires both explicit shell values.
- The expected host is an exact allowlist. Only the Worker-role URL may resolve
  to Miniflare's `<32-hex>.hyperdrive.local`.
- The database name must contain `test` or `scratch`; `neondb` is refused.
- Worker URLs must use `stockroom_app`; owner URLs must use `neondb_owner`.
- Owner URLs are only for fixture setup and cleanup.
- Missing bindings skip the suite. A supplied-but-invalid value fails closed.
- Errors carry a label and fixed category, never a host, user, password or URL.

The suite asserts each tenant reads only its own database, and that a shared
tenant cannot use an enterprise customer and an enterprise tenant cannot use a
shared customer for `create_order`.

### Run

After scratch databases exist and the owner approves live execution:

```powershell
npm run test:cross-tier -- --maxWorkers=1
```

Current status: on 2026-12-22 the suite ran against the scratch databases and
**passed 6/6 tests**. With no scratch configuration it still skips cleanly
(1 file, 6 tests skipped). The six executed tests are the isolation evidence;
a host-validation check alone is not.

## Phase 8AH local implementation notes

These are local, experimental additions. No production tool or threshold changed.

### Prompt 5: experimental support guard

`src/evidence-support-gate.ts` wraps the frozen `assessEvidence` output without editing the frozen validator or its blind-evaluation manifest. It downgrades a `supported` result to `insufficient` when:

- the question asks about a receipt and no retrieved passage mentions one;
- the question asks about approval and no passage states an approval requirement;
- the question assumes separate discount rules can be stacked.

It never upgrades a result, never changes a contradiction or grounded negative, and is not wired into `search_sales_policy`. Seven focused tests cover the sealed-receipt case, a valid opened return, stacked markdown, a direct support, a grounded negative, and approval with and without the approval line.

Limitation: this is a narrow post-check, not general evidence understanding, and it has not been validated on fresh real-model data. It can also abstain on a legitimate “no receipt is required” answer when no retrieved line mentions a receipt. That is conservative but lowers recall.

A separate experimental arm, `src/combined-support-decision.ts`, applies the guard after similarity. It has four tests and an offline analysis command, `npm run eval:evidence:analyze`. It is not production. On the saved real report it matches the base evidence modes, but that report informed rule development; the blind set is the honest generalization evidence and did not reach acceptance.

Decision (2026-12-25, see `evals/independent/experimental-gate-evaluation.md`):
**Option 2.** Do NOT wire the evidence gate or the combined decision into
production. The gate passes 12/12 at the unit level but fully passes only 3 of
12 production-readiness criteria, so it is kept as a documented experimental
research artifact. The production abstention gap (no threshold separates
answerable from unsupported questions) remains a known limitation.

### Prompt 7: reproducible retrieval metrics

`src/retrieval-metrics.ts` adds separate measures for:

- candidate recall: expected document at rank 1, document in top 3, expected line at rank 1, line in top 3, and missing expected candidates;
- threshold decisions: true positives, false positives, true negatives, missed answerable, wrong citations, precision, recall, false support, correct abstention and false abstention;
- Wilson score intervals for proportions.

The existing historical results are unchanged. The module does not run retrieval and has no database or model dependency. Thirteen focused tests cover ranking, wrong citations, threshold changes, interval width, tenant deduplication, composite identity, invalid thresholds and the combined summary.

### Prompt 8: production preflight

`npm run deploy:preflight` now also refuses a production `EMBEDDING_PROVIDER` binding, so the deterministic test embedder cannot be selected through configuration. The check is local and tested.

Deployment remains blocked on D1 migration verification, the deployed `BETTER_AUTH_SECRET`, owner approval, and Claude/ChatGPT testing.

## Vector index decision

No HNSW index is added. A scratch benchmark on `stockroom_scratch_shared`
(2026-12-26; `evals/independent/prompt-8-hnsw-benchmark.md`) measured HNSW at
10, 100, 1,000 and 10,000 synthetic rows and found it **not justified at
current scale**: the planner ignored it at 10–100 rows; at 1,000 rows it helped
server execution only for the larger tenant (4.493 ms → 0.722 ms) while costing
8,200,192 bytes and extra planning time; at 10,000 rows it was not faster in
execution time (48.801 → 53.914 ms and 28.776 → 61.169 ms), cost 81,928,192
bytes (4,647 ms to build), and reduced tenant-filtered recall@3 for the
smaller tenant to 1/3 because `org_id` is a post-filter on the global HNSW
candidate set. RLS kept cross-tenant leakage at zero.

The production tables hold tens of passages (30 shared and 10 enterprise in the
2026-12-20 measurement), so an exact scan is fast and exact. The decision rule
remains:

1. Measure the table size and query time on real, tenant-dense data.
2. Run `EXPLAIN (ANALYZE, BUFFERS)` on the real search SQL.
3. Add HNSW only when the plan shows a sequential scan dominating, measured
   latency and tenant-filtered recall improve, and the change is separately
   approved. Compare recall on the question set before and after, because HNSW
   trades exactness for speed.

The production query shape used for `EXPLAIN`:

```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT document_id, line, content, 1 - (embedding <=> $1::vector) AS similarity
FROM public.policy_passages
WHERE org_id = $2
ORDER BY embedding <=> $1::vector
LIMIT 3;
```

If an HNSW index is ever added, it must be inside the same tenant-scoped table
under forced RLS, and the question set must be re-run with a tenant-filtered
recall mitigation (for example pgvector iterative scans or tenant-aware
indexing) to show the change helped. Production migration 0009, runtime
retrieval and the 0.50 threshold are unchanged.

## Storage and AI cost estimation

Storage per passage:

```text
vector bytes = 1024 dimensions x 4 bytes = 4096 bytes
row overhead = content + document_id + line + tuple header + index entry + TOAST overhead
raw vector payload for 1000 passages = 1000 x 4096 = 4,096,000 bytes (about 4.1 MB decimal / 3.9 MiB)
```

Earlier text rounded this to "about 4.2 KB per passage" / "roughly 4.2 MB of
vectors" including overhead. That is an arithmetic estimate, not a measured
1,000-row table. Measured storage on 2026-12-20 (see "Measured storage" above)
was 240 kB total for 30 shared `policy_passages` rows and 136 kB total for 10
enterprise rows (heap + TOAST + two btree indexes, page-rounded at small size).
Exact storage for a larger table must come from `pg_total_relation_size` on
real data.

### Workers AI cost per 1,000 passages (estimate, not measured usage)

The published `@cf/baai/bge-m3` input-token rate used by the Prompt 7 harnesses
(checked 2026-12-25) is **1,075 Neurons per 1,000,000 input tokens**; Workers
Free includes **10,000 Neurons/day**. Heuristic tokens = `ceil(characters / 4)`;
conservative upper bound = 1 token per character.

The frozen corpus has 20 passage rows, 19 unique passage texts, 1,073 unique
characters (average 56.47 characters per unique text; 20 rows total 1,115
characters, average 55.75). Scaling the average unique text to 1,000 passages
gives about **56,474 characters**:

| Basis | Calculation | Per 1,000 passages |
| --- | --- | --- |
| Storage raw vectors | 1,000 × 1,024 × 4 bytes | **4,096,000 bytes** (plus text, tuple and index overhead) |
| Workers AI heuristic | `ceil(56,474 / 4) = 14,119 tokens` × 1,075 / 1,000,000 | **15.18 Neurons** |
| Workers AI conservative | `56,474 tokens` × 1,075 / 1,000,000 | **60.71 Neurons** |

Using the 20-row average (55.75 characters) gives 55,750 characters:
13,938 heuristic tokens = **14.98 Neurons**; conservative 59.93 Neurons. For
comparison, the 80 AI-assisted questions total 6,130 characters; 1,000 such
questions would be about 76,625 characters = 19,157 heuristic tokens =
**20.59 Neurons** (conservative 82.37 Neurons).

These are estimates from the published rate and the frozen text lengths. Actual
per-request Neuron usage is not returned by the endpoint and is unmeasured.
The owner-reported account dashboard observation (**0.55 / 10,000 Neurons**,
Workers Free, `@cf/baai/bge-m3`, observed 2026-12-25 21:15 UTC+5 =
`2026-12-25T16:15:00Z`) is account-level dashboard usage and predates both
recorded real-model runs, so it is not attributed to any single evaluation.
Check the dashboard for actual account usage; stop on HTTP 429 or exhausted free
quota and never retry a quota failure.

## Loading data

The embedding script requires an explicit tier and organization:

```text
npm run embed -- --tier shared --org <organization-id> --company acme
npm run embed -- --tier enterprise --org <organization-id> --company northwind
npm run embed -- --tier shared --org <organization-id> --products
npm run embed -- --tier shared --org <organization-id> --products --dry-run
```

Safety guards before any write:

- `--tier shared` reads `TENANT_DATABASE_URL_SHARED_DB`; `--tier enterprise`
  reads `TENANT_DATABASE_URL_ENTERPRISE_DB`. There is no `DATABASE_URL`
  fallback.
- The local `.dev.vars` is the required source for the selected tier's tenant
  URL. A conflicting shell value, or a tenant URL that exists only in the
  shell, is refused by `loadDevVarsStrict`.
- The connected `current_database()` must be `neondb` or
  `stockroom_enterprise` for the chosen tier.
- A real run also requires `EXPECTED_NEON_PROJECT_ID` and
  `EXPECTED_NEON_BRANCH_ID` from the Step 08 branch. A dry run may omit them and
  then reports the branch as unverified.
- The organization must already have rows in the target database.
- A policy document is skipped when its stored lines, text and vectors are
  unchanged. Products are embedded only when `description_embedding` is NULL.
- The dry run only reads: it takes no embedder and performs no write.

A real model run needs `CLOUDFLARE_ACCOUNT_ID` and `WORKERS_AI_API_TOKEN` for the
HTTP runner; `EMBEDDING_PROVIDER=test` selects the deterministic embedder
instead. The optional `EMBEDDING_BATCH_TEXTS` and `EMBEDDING_BATCH_CHARS`
control request batching; defaults are 8 texts and 8,000 characters, with local
upper bounds of 64 and 64,000.

`WORKERS_AI_TIMEOUT_MS` bounds each HTTP request (default 30,000 ms, maximum
120,000). `WORKERS_AI_MAX_ATTEMPTS` bounds retries (default 3, maximum 5).
Only HTTP 429, 500, 502, 503 and 504 and network or timeout failures are
retried, with exponential backoff and jitter. A `Retry-After` hint is honoured
up to 2,000 ms. Authentication and other permanent 4xx failures, malformed
successful responses and dimension mismatches are never retried.

The script never prints a connection string, host or token. It was not run
against a real database in this phase.

## What was not verified at that point (historical)

This list is from an earlier phase and is kept for context. Later measurements
in this document supersede it in part.

- At that time, migration 0009 had not been applied to any database. It is now
  applied to both Step 08 databases.
- At that time, the real `bge-m3` threshold had not been measured. It has since
  been measured, but no defensible threshold exists.
- At that time, no HNSW decision had been made because no `EXPLAIN` had run.
  EXPLAIN has since run, and a scratch benchmark at 10–10,000 synthetic rows
  (2026-12-26, `evals/independent/prompt-8-hnsw-benchmark.md`) measured HNSW
  and found it not justified at current scale; no HNSW index was added.
- At that time, no storage or Neuron cost had been measured. Storage is now
  measured; Workers AI cost remains unmeasured.
