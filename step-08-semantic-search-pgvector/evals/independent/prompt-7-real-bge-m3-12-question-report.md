# Prompt 7 — Real BGE-M3 retrieval evaluation (12-question canonical dataset)

- Executed at (UTC): 2026-12-25T16:21:48.847Z
- Model: `@cf/baai/bge-m3` (Cloudflare Workers AI (REST API, embeddings only))
- Method: In-memory retrieval evaluation over evals/policies.ts with exact cosine similarity; no database, no Worker configuration change, no deployment
- Dimensions: 1024
- HTTP embedding requests: 1 (retries disabled: true)
- Actual Neuron usage: not returned by the endpoint
- Neuron usage note: The Workers AI run endpoint does not report per-run Neuron consumption in its response. Check the Cloudflare Workers AI dashboard for actual account usage.
- Owner-reported account dashboard observation: **0.55 / 10,000 Neurons** on **Workers Free** for `@cf/baai/bge-m3`, observed **2026-12-25 21:15 UTC+5** (= **2026-12-25T16:15:00Z**).
- Dashboard observation scope and attribution: **account-level dashboard usage, not verified per-request consumption**. The observed time is about six minutes before this evaluation ran (`2026-12-25T16:21:48.847Z`), and the dashboard does not isolate per-request Neurons; the 0.55 figure is not attributed to this evaluation. Per-request usage remains unavailable from the endpoint.
- Dataset: `evals/retrieval.json` (SHA-256 `f2aa7c353b80697d74c56de49ca2a13df85ed304cc767063e966ca4e2a594df5`)
- Questions: 12 total; per company: acme 6 (5 answerable, 1 off-topic); northwind 6 (5 answerable, 1 off-topic)

## Input-token and Neuron estimate (computed before inference)

- Unique texts sent to the model: **27** (20 passage references and 12 question references, deduplicated by exact text)
- Total characters: **1428**; whitespace-delimited words: **257**
- Heuristic tokens at 4 chars/token: **357**
- Conservative upper bound at 1 char = 1 token: **1428**
- Published `@cf/baai/bge-m3` rate: **1075 Neurons per 1,000,000 input tokens**
- Estimated Neurons: heuristic **0.383775**, conservative upper bound **1.5351**
- Evaluation budget: **2000 Neurons**; within budget: **true**
- Workers Free daily allocation: **10000 Neurons/day**

The endpoint did not return a per-run Neuron count, so actual consumption is not asserted. Check the Cloudflare Workers AI dashboard for the account's actual usage after the run.

## Headline results at the recorded threshold

Recorded evaluation threshold: **0.3** (production default remains **0.5** and was not changed).

| Metric | Result |
| --- | --- |
| Questions | 12 (10 answerable, 2 off-topic) |
| Found in top three (expected document/line returned) | **10/10** (minimum 10) |
| Correct abstentions | **0/2** (minimum 2) |
| False positives (off-topic not abstained) | **2** |
| False negatives (answerable expected citation missed) | **0** |
| Cross-company passages returned | **0** |
| Passed the recorded-threshold checklist | **no** |

### Candidate retrieval before threshold filtering

| Scope | Top-1 expected document | Top-1 expected line | Top-3 expected document | Top-3 expected line |
| --- | --- | --- | --- | --- |
| Overall | 10/10 (100.0%) | 10/10 (100.0%) | 10/10 (100.0%) | 10/10 (100.0%) |
| acme | 5/5 (100.0%) | 5/5 (100.0%) | 5/5 (100.0%) | 5/5 (100.0%) |
| northwind | 5/5 (100.0%) | 5/5 (100.0%) | 5/5 (100.0%) | 5/5 (100.0%) |

### Similarity score distributions

| Distribution | n | Min | Max | Mean | Median |
| --- | --- | --- | --- | --- | --- |
| Answerable best candidate | 10 | 0.735 | 0.847 | 0.809 | 0.820 |
| Answerable expected-line candidate | 10 | 0.735 | 0.847 | 0.809 | 0.820 |
| Unsupported best candidate | 2 | 0.433 | 0.571 | 0.502 | 0.502 |

## Threshold sweep

The sweep applies each threshold to the recorded top-three candidate scores (pre-threshold rankings); it is an offline re-analysis of this run's actual BGE-M3 scores, not a new model call.

| Threshold | Correct citations | Recall | False abstentions | Wrong citations | Correct abstentions | Abstention rate | False positives | False-support rate |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 0.30 | 10/10 | 100.0% | 0/10 | 0 | 0/2 | 0.0% | 2/2 | 100.0% |
| 0.45 | 10/10 | 100.0% | 0/10 | 0 | 1/2 | 50.0% | 1/2 | 50.0% |
| 0.50 | 10/10 | 100.0% | 0/10 | 0 | 1/2 | 50.0% | 1/2 | 50.0% |
| 0.60 | 10/10 | 100.0% | 0/10 | 0 | 2/2 | 100.0% | 0/2 | 0.0% |
| 0.70 | 10/10 | 100.0% | 0/10 | 0 | 2/2 | 100.0% | 0/2 | 0.0% |
| 0.75 | 9/10 | 90.0% | 1/10 | 0 | 2/2 | 100.0% | 0/2 | 0.0% |
| 0.80 | 7/10 | 70.0% | 3/10 | 0 | 2/2 | 100.0% | 0/2 | 0.0% |

## Per-company results

### acme

Questions: 6 (5 answerable, 1 off-topic).

| Threshold | Correct citations | Recall | False abstentions | Correct abstentions | False positives |
| --- | --- | --- | --- | --- | --- |
| 0.30 | 5/5 | 100.0% | 0/5 | 0/1 | 1/1 |
| 0.45 | 5/5 | 100.0% | 0/5 | 1/1 | 0/1 |
| 0.50 | 5/5 | 100.0% | 0/5 | 1/1 | 0/1 |
| 0.60 | 5/5 | 100.0% | 0/5 | 1/1 | 0/1 |
| 0.70 | 5/5 | 100.0% | 0/5 | 1/1 | 0/1 |
| 0.75 | 5/5 | 100.0% | 0/5 | 1/1 | 0/1 |
| 0.80 | 3/5 | 60.0% | 2/5 | 1/1 | 0/1 |

### northwind

Questions: 6 (5 answerable, 1 off-topic).

| Threshold | Correct citations | Recall | False abstentions | Correct abstentions | False positives |
| --- | --- | --- | --- | --- | --- |
| 0.30 | 5/5 | 100.0% | 0/5 | 0/1 | 1/1 |
| 0.45 | 5/5 | 100.0% | 0/5 | 0/1 | 1/1 |
| 0.50 | 5/5 | 100.0% | 0/5 | 0/1 | 1/1 |
| 0.60 | 5/5 | 100.0% | 0/5 | 1/1 | 0/1 |
| 0.70 | 5/5 | 100.0% | 0/5 | 1/1 | 0/1 |
| 0.75 | 4/5 | 80.0% | 1/5 | 1/1 | 0/1 |
| 0.80 | 4/5 | 80.0% | 1/5 | 1/1 | 0/1 |

## Per-question details (actual BGE-M3 scores)

```text
Retrieval eval at threshold 0.3
- [acme] What discount can a new customer get on their first order?
  expected discounts:1 | outcome found | abstained false
  scores: best 0.820, 2nd 0.693, 3rd 0.614, margin 0.127
  #1 discounts:1 0.820 | New customers may receive a discount of up to 15 percent on their first order.
  #2 discounts:2 0.693 | Repeat customers may receive a discount of up to 10 percent on any order.
  #3 discounts:3 0.614 | A discount above 15 percent requires approval from the sales manager.
  top: discounts:1 (0.820) | doc in top3: true | line in top3: true | citation passed: true | false negative: no
  returned: acme/discounts:1, acme/discounts:2, acme/discounts:3
- [acme] How long do I have to return an opened item with a receipt?
  expected returns:1 | outcome found | abstained false
  scores: best 0.847, 2nd 0.708, 3rd 0.585, margin 0.138
  #1 returns:1 0.847 | Opened items may be returned within 30 days with a receipt.
  #2 returns:2 0.708 | Sealed items may be returned within 90 days.
  #3 returns:3 0.585 | Damaged goods are replaced at no cost when reported within 7 days.
  top: returns:1 (0.847) | doc in top3: true | line in top3: true | citation passed: true | false negative: no
  returned: acme/returns:1, acme/returns:2, acme/returns:3
- [acme] What are the standard credit terms?
  expected credit:1 | outcome found | abstained false
  scores: best 0.758, 2nd 0.538, 3rd 0.442, margin 0.220
  #1 credit:1 0.758 | Standard credit terms are net 30 days.
  #2 credit:2 0.538 | Orders above 500,000 require a credit check.
  #3 discounts:4 0.442 | Discounts do not apply to clearance items.
  top: credit:1 (0.758) | doc in top3: true | line in top3: true | citation passed: true | false negative: no
  returned: acme/credit:1, acme/credit:2, acme/discounts:4
- [acme] When does an order need a credit check?
  expected credit:2 | outcome found | abstained false
  scores: best 0.819, 2nd 0.556, 3rd 0.544, margin 0.263
  #1 credit:2 0.819 | Orders above 500,000 require a credit check.
  #2 discounts:3 0.556 | A discount above 15 percent requires approval from the sales manager.
  #3 credit:1 0.544 | Standard credit terms are net 30 days.
  top: credit:2 (0.819) | doc in top3: true | line in top3: true | citation passed: true | false negative: no
  returned: acme/credit:2, acme/discounts:3, acme/credit:1
- [acme] Are clearance items eligible for a discount?
  expected discounts:4 | outcome found | abstained false
  scores: best 0.778, 2nd 0.590, 3rd 0.569, margin 0.188
  #1 discounts:4 0.778 | Discounts do not apply to clearance items.
  #2 discounts:3 0.590 | A discount above 15 percent requires approval from the sales manager.
  #3 discounts:1 0.569 | New customers may receive a discount of up to 15 percent on their first order.
  top: discounts:4 (0.778) | doc in top3: true | line in top3: true | citation passed: true | false negative: no
  returned: acme/discounts:4, acme/discounts:3, acme/discounts:1
- [acme] Do you offer installation services for industrial ovens?
  expected abstain | outcome should_have_abstained | abstained false
  scores: best 0.433, 2nd 0.354, 3rd 0.354, margin 0.078
  #1 credit:2 0.433 | Orders above 500,000 require a credit check.
  #2 returns:1 0.354 | Opened items may be returned within 30 days with a receipt.
  #3 discounts:4 0.354 | Discounts do not apply to clearance items.
  false positive: yes | best candidate: credit:2 (0.433)
  returned: acme/credit:2, acme/returns:1, acme/discounts:4
- [northwind] What discount can a new customer get on their first order?
  expected discounts:1 | outcome found | abstained false
  scores: best 0.829, 2nd 0.695, 3rd 0.619, margin 0.134
  #1 discounts:1 0.829 | New customers may receive a discount of up to 10 percent on their first order.
  #2 discounts:2 0.695 | Repeat customers may receive a discount of up to 5 percent on any order.
  #3 discounts:3 0.619 | A discount above 10 percent requires approval from the sales manager.
  top: discounts:1 (0.829) | doc in top3: true | line in top3: true | citation passed: true | false negative: no
  returned: northwind/discounts:1, northwind/discounts:2, northwind/discounts:3
- [northwind] How long do I have to return an opened item with a receipt?
  expected returns:1 | outcome found | abstained false
  scores: best 0.842, 2nd 0.714, 3rd 0.584, margin 0.128
  #1 returns:1 0.842 | Opened items may be returned within 14 days with a receipt.
  #2 returns:2 0.714 | Sealed items may be returned within 60 days.
  #3 returns:3 0.584 | Damaged goods are replaced at no cost when reported within 3 days.
  top: returns:1 (0.842) | doc in top3: true | line in top3: true | citation passed: true | false negative: no
  returned: northwind/returns:1, northwind/returns:2, northwind/returns:3
- [northwind] What are the standard credit terms?
  expected credit:1 | outcome found | abstained false
  scores: best 0.735, 2nd 0.546, 3rd 0.442, margin 0.189
  #1 credit:1 0.735 | Standard credit terms are net 45 days.
  #2 credit:2 0.546 | Orders above 250,000 require a credit check.
  #3 discounts:4 0.442 | Discounts do not apply to clearance items.
  top: credit:1 (0.735) | doc in top3: true | line in top3: true | citation passed: true | false negative: no
  returned: northwind/credit:1, northwind/credit:2, northwind/discounts:4
- [northwind] When does an order need a credit check?
  expected credit:2 | outcome found | abstained false
  scores: best 0.819, 2nd 0.560, 3rd 0.544, margin 0.259
  #1 credit:2 0.819 | Orders above 250,000 require a credit check.
  #2 discounts:3 0.560 | A discount above 10 percent requires approval from the sales manager.
  #3 credit:1 0.544 | Standard credit terms are net 45 days.
  top: credit:2 (0.819) | doc in top3: true | line in top3: true | citation passed: true | false negative: no
  returned: northwind/credit:2, northwind/discounts:3, northwind/credit:1
- [northwind] What fee applies to late payments?
  expected credit:3 | outcome found | abstained false
  scores: best 0.839, 2nd 0.553, 3rd 0.537, margin 0.285
  #1 credit:3 0.839 | Late payments incur a 1.5 percent monthly fee.
  #2 credit:2 0.553 | Orders above 250,000 require a credit check.
  #3 credit:1 0.537 | Standard credit terms are net 45 days.
  top: credit:3 (0.839) | doc in top3: true | line in top3: true | citation passed: true | false negative: no
  returned: northwind/credit:3, northwind/credit:2, northwind/credit:1
- [northwind] Can I pay with cryptocurrency?
  expected abstain | outcome should_have_abstained | abstained false
  scores: best 0.571, 2nd 0.491, 3rd 0.490, margin 0.080
  #1 credit:2 0.571 | Orders above 250,000 require a credit check.
  #2 credit:3 0.491 | Late payments incur a 1.5 percent monthly fee.
  #3 discounts:1 0.490 | New customers may receive a discount of up to 10 percent on their first order.
  false positive: yes | best candidate: credit:2 (0.571)
  returned: northwind/credit:2, northwind/credit:3, northwind/discounts:1
Total questions: 12
Found in top 3: 10/10 (minimum 10)
Correct expected document/line matches: 10/10
Correct abstentions: 0/2 (minimum 2)
False positives: 2
False negatives: 0
Cross-company passages returned: 0
FAIL
```

## Limitations

- This is a small 12-question hand-written evaluation over fixture policies for two companies. It is not a representative sample of production traffic or arbitrary policy documents.
- The sweep uses the top-three candidates recorded per question. It matches a top-three return limit but does not measure the effect of returning more than three passages.
- Actual Neuron consumption was not returned by the endpoint and is recorded as unavailable; the saved estimate is derived from the documented rate and text size before inference.
- No production threshold was changed: production remains at 0.5. A threshold is not recommended from this run alone without a pre-registered decision rule and independent evidence.
- Prompt 8 client testing (Claude/ChatGPT) and any other step requirements are out of scope for this evaluation.
