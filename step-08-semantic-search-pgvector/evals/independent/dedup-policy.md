# Deduplication policy

Owner decisions F3 and F8, 2026-12-20.

Duplicate checking protects against one question being asked twice. It must not
delete a question that tests tenant isolation.

## Normalization

`normalizeText`: Unicode NFKC, lowercase, punctuation to spaces, collapse runs
of whitespace, trim. Applied to the question text before every comparison.

## Exact duplicates

Two questions with the same normalized text **in the same company** are a
blocking error (`Duplicate normalized question`).

Two questions with the same normalized text **in different companies** are not
an error. Asking the same thing of Acme and Northwind is how the evaluation
checks that each company gets its own rule. They are reported as an
informational (`cross-company`) flag.

## Near duplicates

Two signals, on the same normalized text:

- **Token Jaccard** ≥ `0.9` — overlap of the word sets relative to their union.
- **5-token shingle containment** ≥ `0.8` — overlap of 5-word sequences relative
  to the smaller set. This catches a long question that contains a shorter one.

A pair is a near duplicate if **either** signal triggers.

| Scope | Effect |
| --- | --- |
| same company | **blocking** — `validateQuestionSubmissions` fails and lists the pair |
| cross company | informational — reported in the runner output and no failure |

The thresholds are operational defaults held as constants
(`NEAR_DUPLICATE_JACCARD`, `NEAR_DUPLICATE_SHINGLE_CONTAINMENT`) because the
protocol named the metrics without fixing the numbers beyond 0.9 for Jaccard.
The owner can change them; changing them is recorded here first.

## What the operator does with a flag

- A blocking same-company flag: return the pair to the author to rewrite or
  discard. Do not rewrite the question in the operator role.
- An informational cross-company flag: leave both questions; the balance report
  already records them. No action is required.
- Up to 20 blocking pairs are listed in the error; the count of the remainder is
  included.

## Implementation

`findDuplicateFlags` returns every exact and near pair with its scope, Jaccard
score, shingle containment and whether it blocks. `validateQuestionSubmissions`
uses it for blocking flags. The runner writes all pairs into
`independent-validation-report.json`.

> **Roman Urdu:** Ek hi company ke andar milta-julta sawal ghalti hai aur reject ho jata hai. Lekin agar wahi sawal doosri company se poocha gaya ho to wo ghalti nahi — wo to asal mein check hai ke har company ko apna rule mile. Is liye cross-company jode sirf report hote hain, rukawat nahi bante.

## Related documents

- `feasibility.md` — why near-duplicates are likely from this corpus.
- `human-review/author-instructions.md` — the author's own duplicate check.
