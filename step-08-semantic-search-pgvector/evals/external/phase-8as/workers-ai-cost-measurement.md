# Workers AI Cost Measurement — Phase 8AS

## Overview
This document defines the methodology for estimating and monitoring costs associated with BGE-M3 embedding generation (via Workers AI) and storage (via pgvector/Neon) for the Step 08 MCP server.

---

## 1. Embedding Cost Methodology
- **Model:** `@cf/baai/bge-m3`
- **Unit:** Neurons (Workers AI billing metric)
- **Measurement Protocol:**
    1. Embed a controlled sample of the corpus (e.g., 50 policy passages, 50 product descriptions).
    2. Monitor usage via the Cloudflare dashboard reports.
    3. Calculate: `Cost_per_thousand = (Total_Neurons_Consumed / Sample_Size) * 1000`.

## 2. Storage Cost Estimation
- **Vector Payload:** 1,024 dimensions (1024 * 4 bytes = 4096 bytes per vector).
- **Overhead:** Tuple headers, document ID/line metadata, index entries, and TOAST storage.
- **Estimated Storage per Passage:** ~4.5 KB to 6.0 KB total.
- **Measurement Protocol:** 
    - Use pgsql catalog views:
    ```sql
    SELECT pg_size_pretty(pg_total_relation_size('public.policy_passages')) AS total_storage;
    ```

## 3. Operations & Incremental Cost
- **Ingestion (One-time):** Full pass over existing corpus.
- **Updates (Incremental):** Embedding only replaced documents (using `add_policy_document` logic which checks for changes).
- **Search (Runtime):** 
    - 1 embedding call per user query (Question embedding).
    - Database search cost (storage/compute units based on Neon tier).

## 4. Current Status
- **Usage Data:** No real-model usage logs have been collected to date.
- **Next Steps:** Upon production deployment, the operator must record baseline usage (after the first full ingestion) and report monthly consumption rates to ensure they align with the free daily allowance and anticipated business volumes.

---

## Data Collection Log (Placeholder)
| Operation | Date | Sample Size | Neurons Used | Est. Monthly Cost |
| --- | --- | --- | --- | --- |
| Initial Ingestion | TBD | TBD | TBD | TBD |
| Daily Query Baseline | TBD | TBD | TBD | TBD |
