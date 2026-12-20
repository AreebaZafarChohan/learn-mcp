# Sample-size feasibility assessment

Owner decision F2, 2026-12-20. The frozen corpus is preserved: **20 rules, 10
per company**. No policy was invented. This document records what the declared
targets imply for that corpus, before any collection begins.

**Conclusion up front:** with 20 rules the declared targets (150 + 150
calibration, 300 + 300 held-out) cannot be reached without generating
near-duplicate questions, and the ≥30-per-category minimum cannot be met
honestly. Collection should still proceed; results must report achieved counts
and every shortfall, and must not claim the 2.5% / 1.3% confidence bounds.

## 1. What the targets imply

| Target | Value |
| --- | --- |
| Calibration supported / unsupported | 150 / 150 |
| Held-out supported / unsupported | 300 / 300 |
| Total questions | 900 |
| Rules in the frozen corpus | 20 (Acme 10, Northwind 10) |
| Questions per rule, pooled | **45** |
| Held-out questions per rule, pooled | **30** |
| Per company, held-out per rule | **30** (15 supported + 15 unsupported) |

Numbers from `experiment-protocol.md` §3 and `category-definitions.md`.

## 2. The category minimums consume almost all of held-out

There are **18 eligible `category | outcome` pairs** (see
`category-definitions.md`). At 30 cases each that is **540 held-out cases**:

- supported class: 8 answerable-capable pairs × 30 = 240
- unsupported class: 10 pairs (7 plain, 1 contradictory, 2 ambiguous) × 30 = 300

The held-out target is 600. So 540 of 600 are already prescribed, and only 60
remain free — all 60 would have to be `answerable` to reach 300 supported.
Clearing the pair minimums therefore implies about **27 minimum-mandated
held-out questions per rule per company**.

## 3. Why 20 rules cannot supply that

Each rule is one sentence. A reviewer or author writing an original question
must not repeat another question; `dedup-policy.md` blocks same-company pairs
whose token Jaccard is ≥0.9 or whose 5-word shingle containment is ≥0.8. Thirty
distinct, natural questions about a single sentence, none of them near
duplicates, is not realistically writable. The corpus is also close to
symmetric across companies (same three documents, same rule shapes, different
numbers), so cross-company questions will be near-identical by construction —
that is legitimate and informational, not an error, but it adds to the
similarity pressure.

Two outcomes only:

1. **Stop at the honestly achievable number.** Collect until questions stop
   being original. Report the achieved counts per category, company and outcome
   with intervals. This is the recommended path with the current corpus.
2. **Expand the corpus first.** The owner supplies authentic additional policy
   documents; the corpus is refrozen as a later manifest version with new
   hashes; nothing already in `evals/policies.ts` is edited. This is the only
   path that could approach 900. It is a separate owner decision and was not
   taken in this phase.

## 4. What the intervals actually say

With zero observed false supports, the Wilson 95% upper bound (in
`wilsonInterval`) is:

| Unsupported-class cases in the pool | Upper bound at 0 failures |
| --- | --- |
| 30 | 11.4% |
| 60 | 6.0% |
| 75 (calibration, one company) | 4.9% |
| 150 | 2.5% |
| 300 | 1.3% |

Consequences to state beside any result:

- The 300/300 held-out target is the smallest set that can show a **1.3%**
  upper bound. A 150/150 held-out set shows **2.5%**.
- Per company, the held-out target gives 150 unsupported-class cases each →
  **2.5%**, which does satisfy the proposed ≤3% per-company floor. The
  calibration target gives 75 per company → **4.9%**, which does not, which is
  why calibration is reported separately and never used as the safety result.
- A 30-case category minimum cannot by itself demonstrate ≤3% (it shows 11.4%).
  Clearing the minimums never proves the safety claim for a category.
- Any false support observed widens the interval immediately; the bound above is
  the best case of zero failures.

## 5. What may and may not be claimed

**May be claimed**

- The achieved counts and every rate, per split and per company, with Wilson
  intervals.
- That the dataset is independent and sealed, once it is.
- Every shortfall against the declared targets.

**May not be claimed**

- That the 150/150 and 300/300 targets were met if they were not.
- That the Phase 8E targets (≤1% false support, ≤3% upper bound, ≥85% recall)
  were achieved, unless the reported counts and intervals support it.
- That a 30-case category demonstrates the safety floor.

## 6. Status

This is the documented feasibility assessment required by F2. The targets in
`experiment-protocol.md` §3 remain as declared targets; they are not reduced
here and achievement is not asserted. `reportDatasetTargets` in
`src/independent-eval.ts` reports every shortfall instead of failing, so an
incomplete dataset is recorded as it is.

> **Roman Urdu:** Seedhi baat: 20 rules ke saath 900 sawal nahi ban sakte. Har rule par 45 sawal aate hain, aur ek hi jumle par 30 aise sawal banana ke koi do matlab mein same na hon — mumkin nahi. Is liye do raste hain: ya to jitne asal mein ban sakte hain utne par ruko aur jo kami hai wo saaf likho, ya phir pehle owner asli naye policy documents de kar corpus barhaye. Is report mein targets kam nahi kiye gaye — sirf yeh likha hai ke hum unhe poora hone ka dawa nahi karenge. Aur ek ahem baat: 30 sawalon wali category kabhi ≤3% ka saboot nahi ban sakti, us ka upper bound 11.4% hai. Saboot sirf poora 300 wala held-out set deta hai.
