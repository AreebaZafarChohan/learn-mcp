# Workers AI cost measurement readiness

**Status:** ❌ NOT MEASURED — COST MEASUREMENT INFRASTRUCTURE NOT DEPLOYED  
**Deployment:** `6901bfe4-0225-4bbd-ad09-bcc2b4e50eae`  
**Date:** 2026-12-22

---

## Cost Status Breakdown

| Cost Component | Status | Notes |
|----------------|--------|-------|
| **Procedure defined** | ⚠️ PARTIAL | Document exists (`workers-ai-cost-measurement-readiness.md`) but 5/8 pre-validation items NOT READY |
| **Instrumentation deployed** | ❌ NO | No cost tracker, metrics emitter, or API call/latency wrappers deployed |
| **Usage data access** | ⚠️ ACCESS EXISTS, NOT CONFIGURED | Cloudflare dashboard access available but not set up for this validation |
| **Collected usage data** | ❌ NO | No live validation run executed; no usage data collected |
| **Verified billing data** | ❌ NO | No Cloudflare billing export cross-referenced |

> **CRITICAL:** Cost measurement requires deployed instrumentation AND a live validation run. Neither has occurred.

---

## Accessible evidence now

- No application-level Workers AI usage ledger exists.
- The HTTP embedder (`src/embeddings.ts`) records no request IDs, token counts, or Neuron counts beyond local token counting for batching.
- Cloudflare dashboard usage and billing data may exist for the account, but they were not accessed in this phase.
- No provider price list was consulted for current pricing, and no spend is claimed.
- **Cost calculator module (`src/cost-tracker.ts`) does not exist.**
- **OpenTelemetry metrics module (`src/metrics.ts`) does not exist.**
- **API call counter and latency tracker wrappers not implemented.**

---

## What can be collected (after instrumentation deployed)

For each future approved request:

- run ID and decision arm;
- model ID;
- UTC timestamp;
- number of input texts;
- total input characters;
- request latency;
- success or safe error category.

Provider-side data, if exported from Cloudflare:

- Neurons or model usage units;
- billed amount;
- time window matching the run.

---

## What cannot be measured locally

- Actual Neurons per request (requires provider-side data).
- Dollar cost without provider billing data.
- The share of the free allowance consumed.

---

## Repeatable method for a future approved run

1. **Deploy instrumentation first:** Implement and deploy `src/cost-tracker.ts`, `src/metrics.ts`, and API call/latency wrappers in `src/embeddings.ts`.
2. Wrap the embedder in the local runner with a JSONL logger that records the fields above. Never log text or vectors.
3. Start and end the run with UTC timestamps.
4. Hash the JSONL file and store the hash in the hash log.
5. Export the Cloudflare Workers AI usage for the same window, if available.
6. Join by time window and run ID.
7. Report requests, texts, characters, observed usage and billed amount separately.
8. Mark any field unavailable rather than estimating it.

This requires a local logging implementation and, for billing data, owner access to the Cloudflare dashboard. It does not require changing billing settings or credentials.

---

## Current conclusion

Actual Workers AI cost remains **unknown**. No estimate is presented as measured.

**Cost measurement is NOT READY for external validation.** The following must be completed first:
1. Deploy cost tracking instrumentation (cost-tracker.ts, metrics.ts, API wrappers)
2. Verify current Cloudflare Workers AI pricing
3. Configure Cloudflare dashboard analytics access for the validation window
4. Execute a live validation run (all 10 CT test cases across both clients)
5. Cross-reference application metrics with Cloudflare billing data
6. Generate verified cost report
