# Deterministic split rule

Owner decisions F7 and F19, 2026-12-20.

Splits are assigned **after independent reviews and adjudication, and before
any model prediction**. The split is planned from adjudicated labels, so it is
deterministic and recorded before the operator runs anything.

## Group definition

- A group is one `companyId` plus one `topicGroup`:
  `acme::discount-new-customer`.
- A group is entire **within one company**. Acme's `discount` group and
  Northwind's `discount` group are different groups because they rest on
  different rules. The same wording asked of both companies is legitimate (it
  tests tenant isolation) and may land in different splits.
- A group must carry **one rule family**. A group with two rule families is
  reported as a grouping error to be fixed by the owner, not silently split.
- No group is ever divided between calibration and held-out.

## Fixed seed and hash

- Seed: `stockroom-step08-split-v1` (in `src/independent-eval.ts` as `SPLIT_SEED`).
- Digest: FNV-1a 64-bit over `<seed>|<companyId>|<topicGroup>`, lowercase hex.
  FNV-1a is used because it is pure and gives the same digest in Node and in
  Workers with no crypto import; the algorithm is recorded here so the plan can
  be reproduced later.
- Ties are broken by the group key string.

## Algorithm (`planSplits`)

1. Group the adjudicated questions and record each group's target-class counts
   (`supported`, `unsupported`, `excluded`). A group's **dominant class** is the
   class with the most questions; ties go `unsupported` → `supported` →
   `excluded`. A group that mixes classes is reported in the plan notes.
2. For each company, compute the calibration quota:
   `round(calibrationFraction × companyTotal)`. The default
   `calibrationFraction` is `1/3` (300 of 900 questions).
3. Allocate that quota across the three target classes by largest remainder, so
   the per-class quotas add up to the company quota and stratification by
   adjudicated outcome is applied where the groups allow.
4. Within each class, take groups in ascending digest order until the class
   quota is reached. Because a group is indivisible, a class may overshoot its
   quota; the overshoot is recorded in the plan notes.
5. Every remaining group goes to held-out.
6. The plan returns `{ seed, calibrationFraction, assignments, groups, notes }`.

Splitting a group is never done to hit an exact count. Any shortfall between the
planned calibration size and the quota is reported in `notes`.

## Balance

Balancing is reported, not forced:

- `validateSplitAssignments` requires both companies to appear in both splits.
  It refuses a question with no split, an assignment for an unknown question, a
  topic group crossing splits, and a topic group with two rule families.
- `reportDatasetTargets` separately reports the supported/unsupported counts,
  the per-company share of each class (expected 40–60%), the count for each
  eligible `category | outcome` pair in held-out, and every shortfall. It never
  throws for a shortfall, so an honest incomplete dataset is not hidden.

## Recorded file

The operator stores the plan as `splits.json`:

```json
{ "version": 1, "seed": "stockroom-step08-split-v1", "assignments": { "<questionId>": "calibration" } }
```

`npm run eval:independent:validate -- --dir <folder>` checks it with
`validateSplitAssignments`.

> **Roman Urdu:** Split ab review aur adjudication ke baad banta hai, magar kisi bhi model prediction se pehle. Group ka matlab hai ek company + ek topic group, aur wo group kabhi do hisson mein nahi tootega. Seed aur hash tay hain, is liye wahi plan dobara bhi ban sakta hai. Jo cheez zabardasti nahi ki jati: exact count poora karna ya outcome ka balance — jo kami reh jaye wo report ho jati hai, chhupai nahi jati.

## Related documents

- `category-definitions.md` — target classes.
- `scoring-map.md` — why calibration and held-out are reported separately.
- `experiment-protocol.md` — §8 records this decision.
