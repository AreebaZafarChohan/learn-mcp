# Corpus freeze record and Git anchor

Owner decision F1, 2026-12-20. Manifest v2 approved by the owner on 2026-12-20.

## What is frozen

- `evals/independent/corpus-manifest.json` version 2 — `frozenOn: 2026-12-20`,
  `sourceCorpusHash: e4e55f2a852b62175052a5c56b1660e69ee8d72b08a1759b45560007f1ce61a0`.
- Source: `evals/policies.ts` (the repository fixture, not a Neon snapshot).
- Six per-document content hashes (Acme and Northwind `discounts`, `returns`,
  `credit`), all verified to match on 2026-12-20. Version 2 preserves them
  exactly.
- Version 2 supersedes manifest v1
  (`manifestSha256: b76ec4d6efd1a6120a0d3156f43282e471cdedb881ab6908c74279bc4d66e67f`).
  The v1 file contained live organization IDs and is not kept in the public
  Step 08 tree. Version 2 replaces those two shared-fixture values with the
  symbolic references `DB_EVAL_FIXTURE_ORG_SHARED_ACME` and
  `DB_EVAL_FIXTURE_ORG_SHARED_NORTHWIND`; real mappings live only in local
  ignored configuration.
- Manifest v2 SHA-256:
  `943f641d2591dbf37a13851f0fb1cedfa083e9638c8c096aa6ebd256f21cdcaa`.
  The six document hashes and `sourceCorpusHash` are unchanged; nothing in
  `evals/policies.ts` was edited.

## The Git anchor is outstanding

Step 08 is currently **untracked** in Git: `git status` reports every file in
`step-08-semantic-search-pgvector/` as uncommitted. A hash proves the files did
not change since they were hashed. It does not prove the freeze date, because
there is no repository point to compare against.

**Required, by the owner (not by an agent):**

1. Review the complete sanitized Step 08 diff.
2. Commit it in GitHub Desktop.
3. Record the commit hash and date here, and tell the operator.

```
Freeze commit: ab2d98af0f3724c8e141b2632a0e16718eb6b83a
Branch:        main
Push status:   local only, not pushed
Recorded by:   owner (hash supplied; verified against HEAD)
Recorded on:   2026-12-21
```

The commit was verified as HEAD when recorded. It is now an ancestor of HEAD
(`379b36450acb4438edd249ad236627556df947bc`) on `main`. The freeze is anchored
locally; the push is still pending.

## Verification record, 2026-12-21

Read-only verification of the corpus and the local anchor. No value was
regenerated or replaced.

| Item | SHA-256 | Status |
| --- | --- | --- |
| `corpus-manifest.json` v2 | `943f641d2591dbf37a13851f0fb1cedfa083e9638c8c096aa6ebd256f21cdcaa` | Matches the file |
| Source corpus hash | `e4e55f2a852b62175052a5c56b1660e69ee8d72b08a1759b45560007f1ce61a0` | Matches `EVAL_POLICIES` |
| acme/discounts | `0f8f9cfab5042810e801e5f75e5438d8e5a58e206630e6f606be04d4bf3c04ca` | Matches manifest |
| acme/returns | `7bccf5dd60398e94ff8fa1be77fcb8a011c451b4de6bbdc988fc5aa6af3f76b1` | Matches manifest |
| acme/credit | `d2e887fdac1a2555e35219167feb8eeb291278ae8b62286789a6b896ac7ab7a4` | Matches manifest |
| northwind/discounts | `3eaa75442780262af8648bf6c0607b7799e25825f14eaf7a85060a8800fef5e5` | Matches manifest |
| northwind/returns | `dfc26a9c279cce8c6ef83b697e45fcf136b84cd3e9165aee053e98ff57bf02a5` | Matches manifest |
| northwind/credit | `52836cd738914849b00fd1e43638b8fc582736b00278f3948c28a24ae8136a20` | Matches manifest |
| `evals/policies.ts` (file) | `f9f4f3cb37f7db6295c505ce19b7d6b11f58d497449d8f42c66ebcd0d44569e6` | Recorded |
| `question-schema.json` | `12fae88cee71674fa09f7fd69b37e0c1b1f575038a398e07c36a260129c45926` | Recorded |
| `review-schema.json` | `98be4ea66fe0a8acdfe946d147388e9638fbc03faed6ed3e7d0a6a2f85738ac1` | Recorded |
| `prediction-schema.json` | `ff4b44a9d2d82a2e90dca8974d399fc762e98a0184df50c294a938f4b0d71b68` | Recorded |
| `answer-key-schema.json` | `1e44579af5e0d10eaa5a4b4d46cfc45603c1e587f2060bb041e4e354431c2df3` | Recorded |
| `participant-roster-schema.json` | `e0948aad6e7faec6cbde90171af94db599c8678a0b57b9a9cf29720b1062ab5b` | Recorded |
| `src/independent-eval.ts` | `61d11479e94252d64eaa98bd430db534718c3f61905b1ca2c1c47b2ef933d368` | Recorded |
| `src/evidence-validation.ts` | `1e8c8639c3476b8863315bd89206b32057386865de433f3caac5a4f8d40df925` | Recorded |
| `src/combined-decision.ts` | `579ef7786e9175d6f678763bd5c1ad96f137723a884f12a7dea91b0a041ecabc` | Recorded |

Method: corpus values were recomputed with the manifest's documented method
using Node SHA-256; file hashes are SHA-256 over file bytes. Git anchor
`ab2d98af0f3724c8e141b2632a0e16718eb6b83a` was verified as an ancestor of HEAD
`379b36450acb4438edd249ad236627556df947bc` on local `main`.

The owner-provided hash placeholders in the latest request were not filled.
No new anchor was created, and the existing record was not rewritten.

## What invalidates the freeze

Any change to `evals/policies.ts` or to `evals/independent/corpus-manifest.json`
invalidates the package. A new freeze means a new manifest version with
recomputed hashes, before any new questions are collected. An approved corpus
expansion goes through that route; an edit is never made in place. Manifest v2
is the current version and supersedes v1 without changing any corpus hash.

## How anyone re-checks it

Recompute, using the manifest's own method:

- per document: SHA-256 of lines `<1-based line>\t<rule>` joined by `\n`;
- corpus: SHA-256 of `JSON.stringify(EVAL_POLICIES)`.

All seven values must equal the manifest. This was done on 2026-12-20 with
Node's `crypto`, and all seven matched. Also verify the manifest file SHA-256
against the value above and `human-review/templates/hash-log.md`.
`answerKeySchema` also carries `corpusSourceHash`, and `validateAnswerKey`
refuses a key built from a different corpus hash, so a key cannot silently pair
with another freeze.

> **Roman Urdu:** Manifest ab version 2 hai; is mein live organization IDs ki jagah symbolic references (`DB_EVAL_FIXTURE_ORG_...`) hain aur asli mapping sirf local ignored config mein hai. `policies.ts` ke saare 7 hashes wahi hain. Step 08 ka freeze commit `ab2d98a` ab record ho chuka hai: yeh `main` par local commit hai aur abhi push nahi hua. `policies.ts` ya manifest mein koi bhi tabdeeli freeze ko khatam kar deti hai; tab naya manifest version aur nayi hashes chahiye.
