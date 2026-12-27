# Phase 6N-J report provenance

Status: **HISTORICAL, REDACTED COPY. This is not a newly executed evaluation.**

| Field | Value |
| --- | --- |
| Redacted artifact | `evals/historical/phase-6n-j-real-bge-m3-104-case.redacted.json` |
| Redacted SHA-256 | `dfae170a7ed3ddb0520fe5723428ea8949a6331c78d86956985f03964b7eb1fd` |
| Original artifact location | Local temp file `%TEMP%\step-08-phase-6n-j-real-evaluation.json` (not in the repository) |
| Original SHA-256 | `ab5b6d1f94e85dc192401e8720ad052640c57c053278aadc12ac4f7bf5c16509` |
| Original size | 156,956 bytes |
| Original file modified (UTC) | `2026-12-20T08:46:27Z` — file metadata, not a run log |
| Recovery date (UTC) | `2026-12-21T17:15:33Z` |
| Original command (project record) | `npm run eval:retrieval:db -- --dataset expanded --execute --output "$env:TEMP\step-08-phase-6n-j-real-evaluation.json"` |
| Embedding model/provider | `@cf/baai/bge-m3` through Cloudflare Workers AI HTTP |
| Dimensions | 1,024 |
| Recorded threshold | 0.3 |
| Targets / results | 4 / 104 |
| Answerable / unsupported | 44 / 60 |
| Corpus manifest at recovery | v2, SHA-256 `943f641d2591dbf37a13851f0fb1cedfa083e9638c8c096aa6ebd256f21cdcaa` |

## Redaction

Four organization identifier strings were replaced with symbolic fixture references of the form `DB_EVAL_FIXTURE_ORG_*` in target IDs and organization fields.

- No numeric value, document ID, line number, score, flag or count was changed.
- A structural comparison of all measurements before and after redaction returned equal.
- No original organization identifier remains in the redacted file.
- The identifier-to-symbol mapping is not stored in the repository.
- A scan for connection strings, tokens, credential variable names, API hosts, Neon hosts and passwords found zero matches.

## What is verified, derived or unrecorded

**Verified against the original artifact:** 4 targets, 104 results, 44 answerable and 60 unsupported cases; every recorded score and reference; the redaction left all measurements equal.

**Derived later from this artifact:** threshold sweeps such as the 0.50 figures (recall ≈0.909, false-support ≈0.533). These are offline analyses, not outputs of the original run.

**Reported historically but not re-executed:** the original BGE-M3 database retrieval.

**Not recorded in the artifact:** the exact run timestamp, query vectors, retry count, and the corpus hash in force at run time.

## Handling

The original file contains live organization identifiers and must remain local and unshared. The repository copy is the redacted artifact above. Re-check it with:

```powershell
Get-FileHash evals/historical/phase-6n-j-real-bge-m3-104-case.redacted.json -Algorithm SHA256
```

A hash proves the file did not change. It does not turn this historical report into a new measurement.
