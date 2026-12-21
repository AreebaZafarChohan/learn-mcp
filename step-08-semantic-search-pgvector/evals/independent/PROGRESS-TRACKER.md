# Independent human evaluation progress tracker

Status: **HUMAN INPUT REQUIRED**

This tracks the independent evaluation workflow. Preparation documents and
schemas do not count as completed human work. No participant, question, label,
adjudication, prediction or score is recorded here.

## Summary

| Measure | Value |
| --- | --- |
| Stages tracked | 12 |
| Human stages completed | **0** |
| Stages with preparation material | 12 |
| Stages requiring human input | 12 |
| Corpus freeze | Manifest frozen; freeze record incomplete |

## Corpus freeze

| Item | Status | Evidence |
| --- | --- | --- |
| Corpus manifest v2 | **FROZEN** | `corpus-manifest.json`, SHA-256 `943f641d2591dbf37a13851f0fb1cedfa083e9638c8c096aa6ebd256f21cdcaa` |
| Policy hashes | **VERIFIED** | Six per-document hashes plus the unchanged source corpus hash |
| Git freeze anchor | **RECORD INCOMPLETE** | Commit `ab2d98af0f3724c8e141b2632a0e16718eb6b83a` is verified HEAD and local-only; `FREEZE.md` still has the placeholder |
| Human input required | Yes | Owner records the commit hash in `FREEZE.md` |

## Workflow stages

| Stage | Status | Required evidence | Available now | Pending | Human input |
| --- | --- | --- | --- | --- | --- |
| Question author recruitment | **NOT STARTED** | Intake declarations and an owner-approved roster entry for each author | Recruitment guide, intake template, roster schema | Actual authors | Yes |
| Question authoring | **NOT STARTED** | Schema-valid original questions with topic groups, both companies, no labels | Author instructions, question schema, frozen corpus | Questions | Yes |
| Independent reviewer recruitment | **NOT STARTED** | Two distinct reviewers per question in the roster | Reviewer instructions, intake template | Reviewers | Yes |
| Reviewer intake and conflict checks | **NOT STARTED** | Declared prior exposure, conflicts, independence and consent per reviewer | Roster schema, intake template | Declarations and owner decisions | Yes |
| Two independent reviews | **NOT STARTED** | Two schema-valid reviews per question with no shared access | Review schema, reviewer instructions | Review records | Yes |
| Adjudication | **NOT STARTED** | Every disagreement resolved or explicitly unresolved with rationale | Adjudication schema and instructions | Adjudications | Yes |
| Answer-key sealing | **NOT COMPLETED** | Validated final labels and citations, stored outside the repo, hash recorded, custodian assigned | Answer-key schema, hash-log template | Key, hash and custodian | Yes |
| Calibration/held-out split | **NOT STARTED** | Deterministic grouped assignment after adjudication and before predictions | Split rule with fixed seed and hash | Adjudicated questions | Yes, owner runs and approves |
| Prediction locking | **NOT STARTED** | One sealed prediction per question, hashed before key release | Prediction schema, hash-log template | Operator run and prediction hash | Yes |
| Scoring and metrics | **NOT STARTED** | Scored from the sealed key with pre-registered denominators and Wilson intervals | Scoring map, metric definitions, validator code | Predictions and key | Yes, owner reviews |
| Final evaluation report | **NOT STARTED** | Calibration and held-out results, exclusions, uncertainty and owner sign-off | Reporting definitions | Everything above | Yes |
| Final human approval | **PENDING** | Signed release record after no-leak review | Release-record template | Approval | Yes |

## What preparation does not prove

The existence of schemas, templates, a split rule, a scoring map or validator
code proves only that the process is documented. It does not prove that a person
was recruited, that a question is independent, that a label is correct or that
the evaluation is complete.

## Next required human actions

1. Owner records the freeze commit in `FREEZE.md`.
2. Recruit and register authors, reviewers, an adjudicator, a custodian and an operator.
3. Collect original questions.
4. Complete two independent reviews per question.
5. Adjudicate disagreements.
6. Seal and hash the answer key.
7. Plan the split, lock predictions and score.
8. Review the final report and approve or reject it.
