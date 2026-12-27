# Prompt 7 — README requirements traceability

Acceptance authority: the exact **Prompt 7 — Measure retrieval** text in this
step's `README.md` (line 134 and prompt block line 137), not a strategy-only
checklist. Checked against the working tree on 2026-12-25. No commit, tag, push,
deployment, paid API call or production threshold change was made. Two real
`@cf/baai/bge-m3` in-memory evaluations were executed and saved on 2026-12-25:
the canonical 12-question run and a new AI-assisted 80-question calibration /
held-out run.

## Overall status

**COMPLETE — THRESHOLD TUNING EVALUATED; PRODUCTION THRESHOLD STAYS 0.50.**

The fixed 12-question evaluation, `npm run eval:retrieval`, the deterministic CI
test, the product-code word-search experiment, the canonical real-model run and
the new AI-assisted 80-question real-model evaluation exist and pass where
expected. At the canonical dataset's recorded threshold **0.3**, all 10
answerable questions were cited correctly while both off-topic questions returned
passages (**0/2** correct abstentions). At production's **0.5** threshold the
canonical recorded scores give 10/10 citations and 1/2 correct abstentions. An
offline sweep at **0.60** reaches 10/10 and 2/2 with 0 false positives on that
small 12-question set, while 0.75 drops answerable recall to 9/10 and 0.80 to
7/10.

To test whether a threshold generalizes, an AI-assisted 80-question set (40
acme, 40 northwind; 48 answerable, 32 abstain; 36 concept groups) was locked
into 40 calibration and 40 held-out questions before inference. A ten-point
calibration sweep selected **0.60** using calibration labels only. On the single
held-out evaluation at 0.60, answerable citation recall was 22/24 (91.7%) but
correct abstentions were only **10/16 (62.5%)**, with 6/16 (37.5%) unsupported
false positives and 2/24 (8.3%) false abstentions. Answerable and
unsupported/abstain scores overlap across all 80 questions (answerable best
0.562–0.804 vs unsupported best 0.378–0.789). This matches the historical
104-case overlap and does not support a defensible threshold change. Production
remains at **0.5** and the experimental evidence gate is not wired in.
Threshold tuning is therefore closed with a documented negative generalisation
result; no production threshold or behaviour was changed.

## Exact README Prompt 7 requirements

| ID | Exact README requirement | Status | Evidence | Remaining gap |
| --- | --- | --- | --- | --- |
| P7-R1 | Create `evals/retrieval.json` with twelve questions, six per company: five that the policies answer and one off-topic question, each with the expected document and line or `"abstain"` | **COMPLETE** | `evals/retrieval.json` (12 questions: 6 acme, 6 northwind; 5 answerable + 1 abstain per company); `test/retrieval-eval.test.ts` validates the shape and counts | None |
| P7-R2 | Add `npm run eval:retrieval` to report found-in-the-top-three and correct abstentions | **COMPLETE** | `package.json` script `eval:retrieval`; `scripts/eval-retrieval.ts`; `npm run eval:retrieval` reported found-in-top-3 **10/10** and correct abstentions **2/2** with the deterministic test embedder | None |
| P7-R3 | Run it with the real model | **COMPLETE** | `scripts/eval-retrieval-real.ts` executed on 2026-12-25 in memory over `evals/policies.ts` (20 policy passages, 12 questions, 27 unique texts) with `@cf/baai/bge-m3` via the Workers AI REST endpoint: one batched HTTP request, retries disabled, 1,024-dimension vectors; found-in-top-3 **10/10**, expected document/line top-1 and top-3 **10/10**, cross-company passages **0**; saved in `evals/independent/prompt-7-real-bge-m3-12-question-report.md` and `evals/independent/prompt-7-real-bge-m3-12-question-results.json`. Pre-inference estimate: **0.384** heuristic / **1.535** conservative Neurons, under the 2,000-Neuron cap. Dataset SHA-256 `f2aa7c353b80697d74c56de49ca2a13df85ed304cc767063e966ca4e2a594df5`; historical 104-case artifact SHA-256 unchanged (`DFAE170A7ED3DDB0520FE5723428EA8949A6331C78D86956985F03964B7EB1FD`) | None for the 12-question in-memory real-model run. The endpoint did not return actual per-run Neuron usage; check the Cloudflare dashboard. This run does not substitute for client testing |
| P7-R4 | Tune the threshold | **COMPLETE (decision: keep 0.50)** | Canonical 12-question sweep at 0.30, 0.45, 0.50, 0.60, 0.70, 0.75 and 0.80: at **0.30** citations **10/10**, correct abstentions **0/2**, false positives **2**; at **0.50** citations 10/10, correct abstentions 1/2, false positives 1; at **0.60** citations 10/10, correct abstentions 2/2, false positives 0; at **0.75** citations 9/10; at **0.80** citations 7/10. New AI-assisted 80-question real BGE-M3 set (`evals/prompt-7-ai-assisted-80.json`, SHA-256 `46955ee644b87251d6c63a0badac8ef9bad7bf673adfe3c1354a64865cd32c2c`; split lock SHA-256 `16e78fa42b8d4d8f0010612377ce22e663171319d8e15f922236e195221bf7f8`): 2 requests (64+35 texts), 99 vectors, `maxAttempts: 1`; sweep over exactly 0.30–0.80 on 40 calibration questions selected **0.60** (23/24 citations, 12/16 correct abstentions, 4/16 false positives, 85.4% balanced accuracy). Held-out evaluated once at 0.60: **22/24** citations (91.7% recall), **10/16** correct abstentions (62.5%), **6/16** unsupported false positives (37.5%), 2/24 false abstentions (8.3%), precision 22/28 (78.6%), balanced accuracy 77.1%. All-80 answerable best 0.562–0.804 vs unsupported/abstain best 0.378–0.789; expected passage in top three 48/48. Evidence saved in `evals/independent/prompt-7-ai-assisted-80-real-bge-m3-report.md` and `evals/independent/prompt-7-ai-assisted-80-real-bge-m3-results.json`; preflight in `evals/independent/prompt-7-ai-assisted-80-preflight.json`. Historical 104-case sweep remains overlapping (answerable best 0.494–0.812 vs unsupported best 0.436–0.793; at 0.3 correct abstentions 0/60; at 0.5 recall 40/44 and false support 32/60; at 0.6 citations 36/44, correct abstentions 40/60, false positives 20/60). Threshold-only abstention did not generalize defensibly; production `DEFAULT_POLICY_SIMILARITY_THRESHOLD` stays **0.50** | No production threshold change was made, by decision. Remaining future work beyond Prompt 7 is independent human validation and a non-threshold evidence-sufficiency approach, not further tuning of this threshold. `src/retrieval.ts` was not changed |
| P7-R5 | Make CI run it with the test embedder and fail if either number drops | **COMPLETE (local verification)** | The fail-on-drop Vitest coverage in `test/retrieval-eval.test.ts` runs `runRetrievalEval` with `deterministicTestEmbedder`, asserts `foundInTop3.passed >= minimum` and `abstention.passed >= minimum`, and fails when either drops. Local test passes. The untracked repo-root workflow `.github/workflows/step-08-ci.yml` is outside `step-08-semantic-search-pgvector/` and is excluded from the Step-08-only inclusion scope pending a separate repository-level decision. | The workflow has not run in GitHub Actions; verification here is local Vitest |
| P7-R6 | Try search by words beside search by meaning for three product-code questions, and add hybrid search only if the question set shows it helps | **COMPLETE (hybrid not added)** | `evals/product-code-search.json` (3 questions), `src/product-code-search.ts`, `test/product-code-search.test.ts`; `RETRIEVAL.md` product-code experiment records semantic **0/3**, lexical **3/3** with **0** false matches, hybrid **3/3** with **6** false matches. Lexical dominates hybrid, so no hybrid search was added and `find_products` is unchanged | None for the README requirement; the experiment used the deterministic test embedder, not BGE-M3, and is a small diagnostic |

## Supplementary work (NOT a substitute for the README requirement)

The strategy A–E comparison and the `src/abstention-strategy.ts` module are
experimental offline work. They are **not wired into production**. Prompt 7's
real-model/threshold evaluation is now closed with the evidence below; the
experimental strategy comparison is not itself the README Prompt 7 requirement.

| Item | Status | Evidence | Limit |
| --- | --- | --- | --- |
| AI-assisted 80-question real BGE-M3 evaluation | Complete offline evaluation; threshold decision recorded | `evals/prompt-7-ai-assisted-80.json` (80 questions, 48 answerable / 32 abstain, 40 per company, 36 concept groups); `evals/prompt-7-ai-assisted-80.split-lock.json` (40 calibration / 40 held-out, 18 concept groups each, no group crosses splits); `scripts/eval-prompt7-ai-assisted-80.ts`; `evals/independent/prompt-7-ai-assisted-80-preflight.json`; `evals/independent/prompt-7-ai-assisted-80-real-bge-m3-results.json`; `evals/independent/prompt-7-ai-assisted-80-real-bge-m3-report.md` | Dataset is **AI-assisted**, not human-authored or independently human-validated; frozen corpus is only 20 fixture passages. Normalized exact-text overlap with baseline 12, expanded 52, blind 44 and Prompt 5 ten is **0**. Pre-inference estimate: 99 unique texts (19 passage + 80 question), 7,203 characters, 1,801 heuristic tokens = 1.936 Neurons; conservative 7,203 tokens = 7.743 Neurons, under the 2,000-Neuron cap. Held-out at selected 0.60 failed to generalize: 6/16 false positives, 2/24 false abstentions. Threshold decision: **keep 0.50**. |
| Owner dashboard observation | Recorded, account-level only | Workers Free, `@cf/baai/bge-m3`, **0.55 / 10,000 Neurons** observed **2026-12-25 21:15 UTC+5** (`2026-12-25T16:15:00Z`) | Not verified per-request consumption and **not attributable** to either evaluation: it predates the canonical run at `16:21:48.847Z` and the 80-question run at `18:24:13.849Z`; the endpoint returned no per-request Neuron count |
| Strategy A–E comparison | Complete as an experimental design record | `evals/independent/prompt-7-abstention-strategy-comparison.md`, `evals/independent/abstention-strategy-review.md` | No production strategy is recommended; production behavior unchanged |
| Strategy D module | Implemented as experimental only | `src/abstention-strategy.ts` (`decideAbstention`) | Not imported by `searchPolicyPassages`, `selectPassages` or any production tool; `search_sales_policy` remains similarity-threshold only |
| Tests for the experimental module | Verified | `test/prompt-7-abstention.test.ts`: **30 tests** (29 scenarios + structural metadata), covering supporting/unsupported claims, large margin without support, multiple relevant passages, malformed provenance, duplicate references, policy/product path separation, evaluator failure, invalid configuration and deterministic identical-input behavior | Unit-level contract only; not production integration and no new real-model measurement |
| Production threshold unchanged | Verified | `src/retrieval.ts` unchanged; `DEFAULT_POLICY_SIMILARITY_THRESHOLD === 0.5` asserted in test 29 | Any change requires explicit user approval and independent evidence |
| Historical artifact untouched | Verified | SHA-256 matches `DFAE170A7ED3DDB0520FE5723428EA8949A6331C78D86956985F03964B7EB1FD`; not modified | Historical copy only; does not turn it into a new run |

Note: the earlier version of this file claimed 17/17 requirements complete, but
those rows traced to a custom strategy checklist rather than the README Prompt 7
text and included a "full verification" claim before final verification. It has
been replaced by the matrix above.

## Verification performed on this tree

| Check | Result |
| --- | --- |
| `npm run typecheck` | Passed |
| `npm run build` | Passed (Vite production bundle built) |
| `node scripts/eval-retrieval-real.ts` (dry run, no model call) | Preflight confirmed 27 unique texts, 1,428 characters, 20 passage and 12 question references, 0.384 heuristic / 1.535 conservative estimated Neurons, within the 2,000-Neuron cap |
| `node scripts/eval-retrieval-real.ts --execute` | **Real BGE-M3 run completed**: 1 batched request, retries disabled, 12 questions, recorded threshold 0.3, found-in-top-3 10/10, correct abstentions 0/2, false positives 2, false negatives 0, cross-company leaks 0; saved JSON and Markdown evidence |
| `node scripts/eval-prompt7-ai-assisted-80.ts` (dry run, no model call) | Preflight confirmed 99 unique texts (19 passage + 80 question), 7,203 characters, 1,207 words, 2 planned requests (64 + 35), 1,801 heuristic tokens → 1.936 Neurons and 7,203 conservative tokens → 7.743 Neurons, within the 2,000-Neuron cap; saved `evals/independent/prompt-7-ai-assisted-80-preflight.json` |
| `node scripts/eval-prompt7-ai-assisted-80.ts --execute` | **Real BGE-M3 run completed** at `2026-12-25T18:24:13.849Z`: 2 requests, `maxAttempts: 1`, no retries, 1,024 dimensions, 99/99 vectors; calibration-only sweep selected 0.60; held-out at 0.60: 22/24 citations, 10/16 correct abstentions, 6/16 false positives, 2/24 false abstentions, balanced accuracy 77.1%; saved JSON and Markdown evidence |
| Offline validation of the saved JSON and report | Passed: question/company counts, per-question candidate ordering, recorded-threshold metrics, all 7 sweep points, dataset/policies hashes, historical artifact hash and secret-absence checks; no production threshold changed |
| Offline validation of the AI-assisted 80-question JSON, preflight and report | Passed: dataset/split-lock/label-hash checks, 80 distinct questions, 48/32 and 40/40 company counts, 36 concept groups with no split crossing, all 10 sweep points, selected threshold 0.60 from calibration only, single held-out metrics (22/24, 10/16, 6/16, 2/24), 99/99 vectors, embedding set SHA-256, preflight budget, historical artifact SHA-256 unchanged, no credentials in evidence |
| `npm run eval:retrieval` (test embedder) | **PASS**: found in top 3 10/10, correct abstentions 2/2, false positives 0, cross-company passages 0 |
| `npm run eval:analyze-report` on the saved 104-case artifact at 0.3/0.5 | 0/60 correct abstentions at 0.3; at 0.5 recall 40/44 and false support 32/60; confirms score overlap |
| `npm run eval:evidence:blind` | Validator **28/44** (3 false support, 12 false abstention); similarity-only **22/44** (5, 15); combined **25/44** (0, 17). Deterministic test-embedder Phase 6R set, not a new real-model run |
| Full deterministic suite excluding environment-gated cross-tier suite (`npm run test:ci`) | **53 files passed; 916 passed, 10 todo** |

The earlier focused rows were re-verified before the real run; `npm run test:ci`
and `npm run eval:retrieval` were re-run after the evidence script was added.

No production code outside the experimental `src/abstention-strategy.ts` module
and its test file was changed. `scripts/eval-retrieval-real.ts` and
`scripts/eval-prompt7-ai-assisted-80.ts` are offline evaluation harnesses and
are not imported by the Worker. Production threshold remains 0.50 and runtime
behaviour is unchanged. The historical 104-case artifact SHA-256 remains
`DFAE170A7ED3DDB0520FE5723428EA8949A6331C78D86956985F03964B7EB1FD`.
