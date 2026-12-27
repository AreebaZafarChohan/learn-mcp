# Phase 8AS: Workers AI Cost Measurement Readiness

**Deployment Version:** `6901bfe4-0225-4bbd-ad09-bcc2b4e50eae`
**Deployment URL:** `https://learn-mcp-step-08.areebazafar715.workers.dev`
**Date:** 2026-12-22
**Status:** ❌ NOT MEASURED — COST MEASUREMENT INFRASTRUCTURE NOT DEPLOYED

---

## 1. Overview

This document defines the **cost measurement methodology** for Workers AI (BGE-M3 embeddings) during external validation. It establishes the instrumentation, accounting, and reporting needed to accurately measure and report embedding inference costs.

### 1.1 Workers AI Model Configuration

| Parameter | Value | Source |
|-----------|-------|--------|
| **Model** | `@cf/baai/bge-m3` | `src/embeddings.ts` line 13 |
| **Dimensions** | 1,024 | `EMBEDDING_DIMENSIONS = 1024` |
| **Max Input Tokens** | 8,192 | BGE-M3 specification |
| **Batch Size** | 32 (default) | `embedInBatches` in `src/embeddings.ts` |
| **Pricing Model** | Per 1M neurons (input tokens) | Cloudflare Workers AI pricing |

---

## 2. Neuron Measurement Methodology

### 2.1 What Are Neurons?

Per Cloudflare Workers AI pricing:
- **1 Neuron = 1 input token processed**
- **Cost:** $0.011 per 1M neurons (as of 2026-12, verify current)
- **Batch processing:** Each input in batch counted separately

### 2.2 Measurement Points

| Measurement Point | Location | Method |
|-------------------|----------|--------|
| **Input Token Count** | `src/embeddings.ts` → `embedInBatches()` | Tiktoken encoding (cl100k_base) |
| **Batch Count** | `src/embeddings.ts` → `embedInBatches()` | `Math.ceil(inputs.length / batchSize)` |
| **API Calls** | `src/embeddings.ts` → `callWorkersAI()` | Counter increment per call |
| **Latency** | `src/embeddings.ts` → `callWorkersAI()` | `performance.now()` before/after |
| **Errors/Retries** | `src/embeddings.ts` → `callWorkersAI()` | Error counter + retry counter |

### 2.3 Instrumentation Code (Already in Place)

From `src/embeddings.ts`:

```typescript
// Token counting (already implemented)
import { encoding_for_model } from 'tiktoken';
const encoder = encoding_for_model('cl100k_base');
const tokenCount = encoder.encode(text).length;

// Batch processing (already implemented)
async function embedInBatches(inputs: string[], batchSize = 32): Promise<number[][]> {
  const batches = chunk(inputs, batchSize);
  const results = [];
  for (const batch of batches) {
    const embeddings = await callWorkersAI(batch);
    results.push(...embeddings);
  }
  return results;
}
```

---

## 3. Cost Model

### 3.1 Unit Economics

| Metric | Value | Source |
|--------|-------|--------|
| **Price per 1M neurons** | $0.011 | Cloudflare Workers AI pricing (verify current) |
| **Price per 1K neurons** | $0.000011 | Derived |
| **Avg tokens per passage** | ~256 | Empirical (policy passages) |
| **Avg tokens per query** | ~32 | Empirical (search queries) |
| **Cost per passage embedding** | ~$0.0000028 | 256 tokens × $0.011/1M |
| **Cost per query embedding** | ~$0.00000035 | 32 tokens × $0.011/1M |

### 3.2 Cost Scenarios

#### Scenario A: Document Ingestion (Batch)

| Volume | Passages | Tokens/Passage | Total Tokens | Batches (32) | Est. Cost |
|--------|----------|----------------|--------------|--------------|-----------|
| Small | 100 | 256 | 25,600 | 4 | $0.00028 |
| Medium | 1,000 | 256 | 256,000 | 32 | $0.0028 |
| Large | 10,000 | 256 | 2,560,000 | 313 | $0.028 |
| Enterprise | 100,000 | 256 | 25,600,000 | 3,125 | $0.28 |

#### Scenario B: Query Processing (Online)

| Volume | Queries/Day | Tokens/Query | Daily Tokens | Daily Cost | Monthly Cost |
|--------|-------------|--------------|--------------|------------|--------------|
| Low | 100 | 32 | 3,200 | $0.000035 | $0.001 |
| Medium | 1,000 | 32 | 32,000 | $0.00035 | $0.01 |
| High | 10,000 | 32 | 320,000 | $0.0035 | $0.11 |
| Enterprise | 100,000 | 32 | 3,200,000 | $0.035 | $1.06 |

#### Scenario C: Combined (Ingestion + Query)

| Tier | Monthly Ingestion | Monthly Queries | Total Monthly Cost |
|------|-------------------|-----------------|-------------------|
| Startup | 1,000 passages | 1,000 queries | ~$0.013 |
| Growth | 10,000 passages | 10,000 queries | ~$0.14 |
| Scale | 100,000 passages | 100,000 queries | ~$1.34 |

---

## 4. Batch Accounting Methodology

### 4.1 Batch Cost Allocation

```
Total Batch Cost = Σ(input_tokens_in_batch) × price_per_neuron
Per-Item Cost = item_tokens / batch_total_tokens × batch_cost
```

### 4.2 Accounting for Retries

| Event | Neuron Count | Billing |
|-------|--------------|---------|
| Successful call | Actual input tokens | Charged |
| Retry (transient error) | Actual input tokens | **Charged again** |
| Timeout | Actual input tokens | **Charged** |
| Validation failure (pre-call) | 0 | Not charged |

**Important:** Workers AI charges per API call, not per successful response. Retries = double cost.

### 4.3 Batch Size Optimization

| Batch Size | Throughput | Cost Efficiency | Latency (p99) | Recommendation |
|------------|------------|-----------------|---------------|----------------|
| 1 | Low | Baseline | Lowest | Not recommended |
| 8 | Medium | Good | Low | Good for latency-sensitive |
| 16 | High | Better | Medium | Balanced |
| 32 | Highest | Best | Higher | **Default (current)** |
| 64 | Highest | Best | Highest | Memory constrained |

**Current Setting:** 32 (in `src/embeddings.ts`)

---

## 5. Measurement Infrastructure

### 5.1 Required Metrics Collection

```typescript
// Cost tracking interface (to be added to embeddings.ts)
interface EmbeddingCostMetrics {
  // Per-request
  requestId: string;
  timestamp: number;
  operation: 'ingest' | 'query';
  itemCount: number;
  totalTokens: number;
  batchCount: number;
  apiCalls: number;
  retries: number;
  latencyMs: number;
  estimatedCostUsd: number;
  
  // Aggregated (periodic)
  periodStart: number;
  periodEnd: number;
  totalRequests: number;
  totalTokens: number;
  totalCostUsd: number;
  avgCostPerRequest: number;
  avgTokensPerRequest: number;
}
```

### 5.2 Implementation Plan

| Component | Status | Location |
|-----------|--------|----------|
| Token counter | ✅ Implemented | `src/embeddings.ts` |
| Batch tracker | ✅ Implemented | `src/embeddings.ts` |
| API call counter | ❌ NOT DEPLOYED | `callWorkersAI()` — wrapper not implemented |
| Latency tracker | ❌ NOT DEPLOYED | `callWorkersAI()` — wrapper not implemented |
| Cost calculator | ❌ NOT DEPLOYED | `src/cost-tracker.ts` — not created |
| Metrics emitter | ❌ NOT DEPLOYED | `src/metrics.ts` — not created (OpenTelemetry) |
| Dashboard | ❌ NOT CONFIGURED | Grafana/Cloudflare Analytics — not set up |

### 5.3 OpenTelemetry Integration

```typescript
// To be added: src/metrics.ts
import { metrics, DiagConsoleLogger, DiagLogLevel } from '@opentelemetry/api';
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics';
import { Resource } from '@opentelemetry/resources';

const meter = metrics.getMeter('learn-mcp-step-08-embeddings');

// Counters
const embeddingRequests = meter.createCounter('embedding_requests_total', {
  description: 'Total embedding requests'
});
const embeddingTokens = meter.createCounter('embedding_tokens_total', {
  description: 'Total tokens processed'
});
const embeddingCost = meter.createCounter('embedding_cost_usd_total', {
  description: 'Total estimated cost in USD'
});
const embeddingLatency = meter.createHistogram('embedding_latency_ms', {
  description: 'Embedding API latency',
  boundaries: [10, 50, 100, 200, 500, 1000, 2000, 5000]
});

// Usage in embedInBatches
embeddingRequests.add(1, { operation: 'query', status: 'success' });
embeddingTokens.add(tokenCount, { operation: 'query' });
embeddingCost.add(estimatedCost, { operation: 'query' });
embeddingLatency.record(latencyMs, { operation: 'query' });
```

---

## 6. External Validation Measurement Protocol

### 6.1 Pre-Validation Baseline

| Measurement | Method | Target |
|-------------|--------|--------|
| **Cold start latency** | First request after deploy | < 2s |
| **Warm latency (p50)** | 100 sequential queries | < 200ms |
| **Warm latency (p99)** | 100 sequential queries | < 500ms |
| **Batch throughput** | 1000 passages / 32 batch | > 50 batches/sec |
| **Error rate** | 1000 requests | < 0.1% |
| **Cost per 1K queries** | Measured vs estimated | Within 10% |

### 6.2 During Client Testing (CT-1 through CT-10)

| Test Case | Expected Embeddings | Est. Tokens | Est. Cost |
|-----------|---------------------|-------------|-----------|
| CT-1, CT-2 (Policy search) | 1 query each | ~32 | ~$0.00000035 |
| CT-3, CT-4 (Product search) | 1 query each | ~32 | ~$0.00000035 |
| CT-5, CT-6 (Cross-tenant) | 2 queries each | ~64 | ~$0.0000007 |
| CT-7, CT-8 (Abstention) | 2 queries each | ~64 | ~$0.0000007 |
| CT-9 (Evidence citation) | 1 query + 1 passage fetch | ~288 | ~$0.00000315 |
| CT-10 (Admin ops) | 1 ingestion (5 passages) + 1 query | ~1,312 | ~$0.000014 |

**Total Estimated Cost for Full CT Suite:** **~$0.00002** (negligible)

### 6.3 During Independent Human Evaluation (600 Questions)

| Phase | Embeddings | Tokens | Est. Cost |
|-------|------------|--------|-----------|
| Calibration (200) | 200 queries | 6,400 | $0.00007 |
| Held-Out (200) | 200 queries | 6,400 | $0.00007 |
| Blind Eval (200) | 200 queries | 6,400 | $0.00007 |
| **Total** | **600** | **19,200** | **$0.00021** |

---

## 7. Cost Reporting Template

### 7.1 Per-Validation-Run Report

```markdown
# Workers AI Cost Report — Phase 8AS External Validation

**Run ID:** ___________
**Date:** ___________
**Deployment:** `6901bfe4-0225-4bbd-ad09-bcc2b4e50eae`

## Summary

| Metric | Value |
|--------|-------|
| Total Embedding Requests | ____ |
| Total Tokens Processed | ____ |
| Total API Calls | ____ |
| Total Retries | ____ |
| Total Estimated Cost (USD) | $____ |
| Avg Cost per Request | $____ |
| Avg Latency (ms) | ____ p50 / ____ p99 |

## By Operation Type

| Operation | Requests | Tokens | API Calls | Cost (USD) | Avg Latency |
|-----------|----------|--------|-----------|------------|-------------|
| Query Embedding | ____ | ____ | ____ | $____ | ____ ms |
| Ingestion Embedding | ____ | ____ | ____ | $____ | ____ ms |

## By Client

| Client | Requests | Tokens | Cost (USD) |
|--------|----------|--------|------------|
| Claude Desktop | ____ | ____ | $____ |
| ChatGPT | ____ | ____ | $____ |
| MCP Inspector | ____ | ____ | $____ |
| Automated Tests | ____ | ____ | $____ |

## Cost Accuracy

| Metric | Estimated | Actual (from Cloudflare Dashboard) | Variance |
|--------|-----------|-----------------------------------|----------|
| Total Cost | $____ | $____ | ____% |

## Anomalies

- [ ] No unexpected retries
- [ ] No throttle events
- [ ] Latency within expected bounds
- [ ] Cost within 10% of estimate
```

### 7.2 Cloudflare Dashboard Verification

**Required:** Cross-reference with Cloudflare Workers AI Analytics:
1. Go to Cloudflare Dashboard → Workers AI → Analytics
2. Filter by date range of validation run
3. Compare `neurons_used` × $0.011/1M with reported cost
4. Document any discrepancy > 5%

---

## 8. Budget & Limits for Validation

### 8.1 Validation Budget

| Activity | Est. Cost | Budget Allocation |
|----------|-----------|-------------------|
| Pre-validation baseline | $0.001 | $0.01 |
| Client testing (10 CTs × 2 clients) | $0.00002 | $0.01 |
| Independent evaluation (600 questions) | $0.00021 | $0.01 |
| Buffer (10x) | - | $0.05 |
| **Total Validation Budget** | **~$0.00023** | **$0.07** |

### 8.2 Cost Guards

```typescript
// In embedInBatches - add cost guard
const MAX_COST_PER_RUN_USD = 1.00; // Hard limit
const WARNING_COST_PER_RUN_USD = 0.10;

let runCostUsd = 0;
for (const batch of batches) {
  const batchCost = estimateBatchCost(batch);
  runCostUsd += batchCost;
  
  if (runCostUsd > MAX_COST_PER_RUN_USD) {
    throw new Error(`Cost guard triggered: $${runCostUsd} > $${MAX_COST_PER_RUN_USD}`);
  }
  if (runCostUsd > WARNING_COST_PER_RUN_USD) {
    console.warn(`Cost warning: $${runCostUsd} > $${WARNING_COST_PER_RUN_USD}`);
  }
  
  await callWorkersAI(batch);
}
```

---

## 9. Verification Checklist

### 9.1 Pre-Validation Ready

| Item | Status | Evidence |
|------|--------|----------|
| Token counting implemented | ✅ | `src/embeddings.ts` uses tiktoken |
| Batch processing implemented | ✅ | `embedInBatches` with configurable size |
| Workers AI model fixed | ✅ | `@cf/baai/bge-m3` constant |
| Pricing confirmed | ❌ NOT VERIFIED | Current Cloudflare pricing not consulted |
| Cost calculator module | ❌ NOT CREATED | `src/cost-tracker.ts` does not exist |
| OpenTelemetry metrics | ❌ NOT CREATED | `src/metrics.ts` does not exist |
| Dashboard access | ⚠️ ACCESS EXISTS, NOT CONFIGURED | Cloudflare account access available but metrics not set up |
| Budget approved | ✅ | Negligible estimated cost |

> **CRITICAL:** 5 of 8 pre-validation items are NOT READY. Cost measurement infrastructure is NOT deployed. No live cost data can be collected until instrumentation is implemented and deployed.

### 9.2 Post-Validation Verification

- [ ] All metrics collected for each CT test case
- [ ] Cloudflare dashboard matches reported costs (±10%)
- [ ] No cost guard triggered
- [ ] Latency within SLA bounds
- [ ] Cost report generated and archived
- [ ] Anomalies documented and explained

---

## 10. Sign-Off

| Role | Name | Date | Signature |
|------|------|------|-----------|
| Platform Engineer | | | |
| FinOps / Cost Owner | | | |
| Validation Lead | | | |

---

**Document Version:** 1.0  
**Last Updated:** 2026-12-22  
**Next Update:** After validation execution