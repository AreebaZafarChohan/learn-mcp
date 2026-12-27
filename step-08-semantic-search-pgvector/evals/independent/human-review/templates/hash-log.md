# Blank hash log

The operator records one row per artifact. This log holds hashes only; it never
holds the answer key itself. Store it outside the repository beside the sealed
key, and give a copy to the project owner.

| Artifact | SHA-256 | Recorded at (UTC) | Recorded by | Notes |
| --- | --- | --- | --- | --- |
| `policies.ts` corpus (`sourceCorpusHash`) | `e4e55f2a852b62175052a5c56b1660e69ee8d72b08a1759b45560007f1ce61a0` | 2026-12-20 | operator | Matches `corpus-manifest.json` v2 |
| `corpus-manifest.json` (v2) | `943f641d2591dbf37a13851f0fb1cedfa083e9638c8c096aa6ebd256f21cdcaa` | 2026-12-20 | operator | Supersedes v1 (`b76ec4d6efd1a6120a0d3156f43282e471cdedb881ab6908c74279bc4d66e67f`); corpus hashes unchanged |
| Step 08 freeze commit | `ab2d98af0f3724c8e141b2632a0e16718eb6b83a` | 2026-12-21 | owner | On `main`; local only, not pushed; verified as an ancestor of HEAD |
| `questions.json` | `<sha256>` |  | operator |  |
| `reviews.json` | `<sha256>` |  | operator | After adjudication |
| `splits.json` | `<sha256>` |  | operator | Seed recorded in file |
| `key.json` (sealed) | `<sha256>` |  | custodian | Never released before the prediction hash |
| `predictions.json` | `<sha256>` |  | operator | Locked and hashed before key release |

## Order of rows matters

The `key.json` hash is recorded when the key is sealed, not when it is scored.
The `predictions.json` hash must be recorded **before** the release record is
signed. A key opened before that invalidates the run.

The `scripts/validate-independent.ts` runner also writes the SHA-256 of every
submission file it reads into `independent-validation-report.json`; compare
those values with this log.

> **Roman Urdu:** Is log mein sirf hashes likhe jate hain, key khud nahi. Tarteeb bohot ahem hai: pehle predictions ka hash, us ke baad hi key kholne ka record. Agar key pehle khul gayi to poora run bekaar.
