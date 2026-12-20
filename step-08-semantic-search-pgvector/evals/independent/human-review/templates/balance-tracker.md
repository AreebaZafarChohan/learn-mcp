# Blank balance tracker

Fill from `reportDatasetTargets` (`evals/independent/src`:
`src/independent-eval.ts`) after the split is planned and the key is sealed.
Report shortfalls as they are; never split a group to hit a number.

## Targets against achieved

| Split | Target class | Target | Achieved | Shortfall |
| --- | --- | --- | --- | --- |
| calibration | supported | 150 |  |  |
| calibration | unsupported | 150 |  |  |
| calibration | excluded | (none) |  | — |
| held-out | supported | 300 |  |  |
| held-out | unsupported | 300 |  |  |
| held-out | excluded | (none) |  | — |

## Per-company share

Expected 40–60% of each class in each split.

| Split | Class | Acme | Northwind | Within 40–60%? |
| --- | --- | --- | --- | --- |
| calibration | supported |  |  |  |
| calibration | unsupported |  |  |  |
| held-out | supported |  |  |  |
| held-out | unsupported |  |  |  |

## Held-out eligible category/outcome pairs (minimum 30 each)

| Category | Outcome | Count | Shortfall |
| --- | --- | --- | --- |
| direct-answerable | answerable |  |  |
| paraphrased-policy | answerable |  |  |
| explicit-negative | answerable |  |  |
| temporal-condition | answerable |  |  |
| temporal-condition | unsupported |  |  |
| conditional-eligibility | answerable |  |  |
| conditional-eligibility | unsupported |  |  |
| similar-but-unsupported | unsupported |  |  |
| ambiguous | ambiguous |  |  |
| contradictory-assumption | contradictory |  |  |
| contradictory-assumption | unsupported |  |  |
| multi-condition | answerable |  |  |
| multi-condition | unsupported |  |  |
| multi-rule | answerable |  |  |
| multi-rule | unsupported |  |  |
| conversational-wording | answerable |  |  |
| conversational-wording | unsupported |  |  |
| conversational-wording | ambiguous |  |  |

The 18 rows match `CATEGORY_OUTCOME_ELIGIBILITY` in `src/independent-eval.ts`.
`unresolved` cases are listed separately in the unresolved register and never
appear here.

## Interpretation

With a 20-rule corpus, shortfalls are expected (`feasibility.md`). Recording
them is the correct outcome; they do not block a sealed run, they qualify what
can be claimed from it.
