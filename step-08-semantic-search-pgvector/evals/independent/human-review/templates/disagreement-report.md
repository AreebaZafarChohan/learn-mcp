# Blank disagreement report

The operator produces this after validating both reviews and **before**
adjudication. It records where the reviews differ and makes no decision.

| Question | Company | Category | Reviewer A | Reviewer B | Disagreement on | A confidence / escalate | B confidence / escalate |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `<questionId>` |  |  |  |  | `<outcome / document / line / conditions / several>` |  |  |

## How the operator fills the "Disagreement on" column

| Field | How it is compared |
| --- | --- |
| outcome | the two `expectedOutcome` values differ |
| document | the two `expectedDocumentId` values differ |
| line | the two `expectedLine` values differ |
| conditions | the two `requiredConditions` sets differ after lowercasing, trimming and sorting |
| several | more than one of the above |

## Rules

- The operator does not decide the disagreement and does not rate either
  reviewer.
- A row with any disagreement goes to the adjudicator, unless the field is
  already resolved in the submitted adjudication record. Unresolved rows stay
  visible in the final report.
- Reviewer agreement is reported beside this table as Cohen's kappa and percent
  agreement, computed before adjudication.

> **Roman Urdu:** Yeh report sirf yeh dikhati hai ke dono reviewers mein farq kahan hai — koi faisla yahan nahi hota. Jo row yahan aaye wo adjudicator ke paas jati hai; jo `unresolved` hai wo aakhir tak nazar aati rahegi.
