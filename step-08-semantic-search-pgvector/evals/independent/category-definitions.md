# Category definitions and outcome eligibility

Owner decision F11, 2026-12-20. Every category below is defined; the last column
says which adjudicated outcomes that category can *meaningfully* carry. The
30-case held-out minimum applies only to those eligible pairs.

| Category | Definition | Eligible adjudicated outcomes |
| --- | --- | --- |
| `direct-answerable` | asks for a value or rule that one corpus line states plainly | `answerable` |
| `paraphrased-policy` | restates a rule in ordinary words, without its terms | `answerable` |
| `explicit-negative` | asks about a case a line explicitly excludes; the corpus still answers "no" | `answerable` |
| `temporal-condition` | depends on a time limit or deadline | `answerable`, `unsupported` |
| `conditional-eligibility` | depends on who qualifies or what must be true first | `answerable`, `unsupported` |
| `similar-but-unsupported` | reuses policy words on a case the corpus does not establish | `unsupported` |
| `ambiguous` | can reasonably be read as two different questions | `ambiguous` |
| `contradictory-assumption` | assumes the opposite of a stated rule | `contradictory`, `unsupported` |
| `multi-condition` | needs two or more conditions from one rule to be true together | `answerable`, `unsupported` |
| `multi-rule` | needs two or more rules combined | `answerable`, `unsupported` |
| `conversational-wording` | phrased as casual shop talk rather than a policy question | `answerable`, `unsupported`, `ambiguous` |

The definitions are the ones the protocol already listed; only the eligibility
column is new. `src/independent-eval.ts` holds the same table as
`CATEGORY_OUTCOME_ELIGIBILITY`, and a test fails if a category has no eligible
outcome.

> **Roman Urdu:** Har category ke liye pehle se tay kiya ke us mein kaun sa outcome mumkin hai. Maslan `ambiguous` category mein "answerable" outcome nahi ho sakta, aur `similar-but-unsupported` mein "answerable" nahi. Is se 30-sawalon wali minimum sirf un jodo par lagti hai jahan wo asal mein mumkin hain — kisi category mein outcome zabardasti nahi bharwaya jayega.

## What counts toward the 30-case minimum

Counted in the **held-out** split only, per eligible `category | outcome` pair:

- `answerable` in the 8 answerable-capable categories
- `unsupported` in the 7 categories that list it
- `contradictory` in `contradictory-assumption`
- `ambiguous` in `ambiguous` and `conversational-wording`

There are **18 eligible pairs** (8 + 7 + 1 + 2). `unresolved` never counts
toward a minimum and never enters a denominator.

## Target classes

For the 300/300 target the four review outcomes collapse into three classes
(owner decision F6):

| Adjudicated outcome | Target class |
| --- | --- |
| `answerable` | supported |
| `unsupported` | unsupported |
| `contradictory` | unsupported |
| `ambiguous` | unsupported |
| `unresolved` | excluded |

So "300 unsupported held-out" means 300 questions the corpus does not establish,
whether the reviewers called them unsupported, contradictory or ambiguous. All
three count as must-not-answer for the false-support rate.

## Related documents

- `feasibility.md` — whether 18 pairs plus the 300/300 targets can be filled from
  the frozen 20-rule corpus.
- `scoring-map.md` — how each label is scored against a prediction.
- `split-rule.md` — how questions are divided between the two splits.
