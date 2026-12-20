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
Freeze commit: <40-character commit hash>
Recorded by:   <owner>
Recorded on:   <YYYY-MM-DD>
```

Until that line is filled, the freeze is **owner-blocked**. Collection may be
prepared but the freeze is not anchored.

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

> **Roman Urdu:** Manifest ab version 2 hai; is mein live organization IDs ki jagah symbolic references (`DB_EVAL_FIXTURE_ORG_...`) hain aur asli mapping sirf local ignored config mein hai. `policies.ts` ke saare 7 hashes wahi hain. Lekin Step 08 abhi Git mein commit nahi hua, is liye "20 December ko freeze hua" ka koi repository saboot nahi. Aap GitHub Desktop se sanitized diff review kar ke commit karein aur commit hash mujhe dein — main usay yahan likh dunga. Jab tak yeh nahi hota, freeze owner-blocked hai. Aur yaad rahe: `policies.ts` ya manifest mein koi bhi tabdeeli freeze ko khatam kar deti hai; tab naya manifest version aur nayi hashes chahiye.
