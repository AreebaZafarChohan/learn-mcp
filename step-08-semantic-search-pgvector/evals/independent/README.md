# Independent abstention evaluation package

This directory prepares a genuinely independent evaluation of abstention. It
contains schemas, a frozen corpus manifest, decisions and instructions. It
contains **no independent questions and no reviewer labels**: those must be
created by people who did not build the system.

## Why independence is hard here

The same agent developed the validator rules and wrote the earlier blind
questions. Hashes prove artifacts did not change; they do not prove that a
person did not already know the rules. This package separates roles and seals
the answer key so that future work can be independent by process.

## Roles and visibility

| Material | Question author | Label reviewer | Adjudicator | Evaluation operator |
| --- | --- | --- | --- | --- |
| Frozen policy corpus (`corpus-participant.md`) | Yes | Yes | Yes | Yes |
| Category definitions | Yes | Yes | Yes | Yes |
| Existing evaluation questions | **No** | **No** | **No** | **No** |
| Model predictions or scores | **No** | **No** | **No** | Yes, sealed |
| Validator rules | **No** | **No** | **No** | **No** |
| Previous failure IDs | **No** | **No** | **No** | **No** |
| Reviewer labels | No | Own review only | Yes, after disagreement | **No until sealed** |
| `corpus-manifest.json` (tenant fixture references) | **No** | **No** | **No** | Yes |

Question authors write original, realistic user questions. They do not
paraphrase an existing case. Reviewers label from the frozen corpus and
question only. The adjudicator sees two reviews for a disputed question, never
predictions. The operator runs models only after questions and labels are
sealed.

**The manifest is operator-only.** `corpus-manifest.json` version 2 records
tenant fixture references alongside the hashes and is never handed to
participants; they receive `corpus-participant.md` instead (owner decision
F14). Shared operational fixtures use symbolic `organizationRef` names
(`DB_EVAL_FIXTURE_ORG_...`); real organization IDs stay only in local ignored
configuration. Version 2 supersedes v1
(`manifestSha256: b76ec4d6efd1a6120a0d3156f43282e471cdedb881ab6908c74279bc4d66e67f`)
without changing the policy corpus or any of its seven hashes.

## Dataset targets and feasibility

Declared targets: calibration 150 supported + 150 unsupported; held-out 300
supported + 300 unsupported; balanced companies; at least 30 held-out cases per
eligible category/outcome pair. Categories are defined in
`category-definitions.md`.

The frozen corpus has 20 rules, and **`feasibility.md` records that these
targets cannot be met from it without near-duplicate questions**. The targets
are not reduced; collection reports achieved counts and every shortfall, and no
claim is made that the confidence bounds were reached.

## Workflow

1. Freeze the corpus manifest and confirm the hashes.
2. Assign participants; collect intake declarations and keep the roster.
3. Collect original questions with `question-schema.json`; deduplicate under
   `dedup-policy.md`.
4. Give each question to two independent reviewers using `review-schema.json`.
5. Adjudicate disagreements only; `unresolved` is recorded with a reason.
6. **After adjudication and before any model run**, plan the split with
   `planSplits` (`split-rule.md`).
7. Seal the final labels and citations in the answer key
   (`answer-key-schema.json`); hash questions and key separately.
8. The operator records predictions with `prediction-schema.json`, locks them
   and hashes them.
9. Only then is the key released and scored with `scoring-map.md`.

Hashes alone do not guarantee independence. Access control, separate people and
the sealed-key procedure do.

## Sealed answer key

The answer key is kept outside the reviewer-visible directory, in storage only
the operator and a designated custodian can open. Its path is not placed in
this repository. The custodian releases it after the prediction hash is
recorded. Any unsealing before that invalidates the run. The validation runner
refuses a folder that contains both `predictions.json` and `key.json`.

## Files

- `corpus-manifest.json` — frozen company documents, rule counts and hashes,
  version 2. **Operator-only**; uses symbolic tenant fixture references and
  contains no live organization IDs. Supersedes v1
  (`manifestSha256: b76ec4d6efd1a6120a0d3156f43282e471cdedb881ab6908c74279bc4d66e67f`);
  v2 file SHA-256:
  `943f641d2591dbf37a13851f0fb1cedfa083e9638c8c096aa6ebd256f21cdcaa`.
- `corpus-participant.md` — the policy text participants may read; no
  identifiers.
- `question-schema.json` — author submission.
- `review-schema.json` — two reviews plus adjudication, including `unresolved`.
- `prediction-schema.json` — sealed operator output; each returned reference
  names `tenantCompanyId`.
- `answer-key-schema.json` — the sealed key's record shape.
- `participant-roster-schema.json` — who holds which role.
- `experiment-protocol.md` — dataset design, metrics, experiment matrix.
- `category-definitions.md` — the 11 categories and eligible outcomes.
- `scoring-map.md` — label-to-prediction mapping, denominators, exclusions.
- `split-rule.md` — the deterministic group-aware split.
- `dedup-policy.md` — normalization, duplicate and near-duplicate rules.
- `feasibility.md` — sample-size arithmetic and limitations.
- `FREEZE.md` — freeze record and the recorded Git anchor (push pending).
- `human-review/` — instructions, intake and checklist for participants.
- `human-review/templates/` — blank forms for every record.

## Status

Schemas, decisions and validation tooling are prepared locally. The Step 08
freeze commit is verified and recorded; it has not been pushed. The dataset
still needs human authors and reviewers and a sealed key. Until those exist,
the status is **HUMAN INPUT REQUIRED**.
