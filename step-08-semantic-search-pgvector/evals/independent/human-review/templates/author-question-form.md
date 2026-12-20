# Blank author question form

This is a blank form. Fill one per question and give the rows to the evaluation
operator to assemble into `questions.json`. Do not add an expected answer,
document, line, label or score.

| Field | Entry |
| --- | --- |
| version | 1 |
| questionId | `<lowercase-letters-numbers-and-hyphens, 3-100 chars>` |
| companyId | `<acme / northwind>` |
| category | `<one of the 11 in category-definitions.md>` |
| question | `<the question text, 5-500 chars>` |
| topicGroup | `<policy area shared with other questions on the same point; must not reveal the answer>` |
| ruleFamily | `<the policy area, e.g. discounts / returns / credit>` |
| authorId | `<your author-NN ID>` |
| createdAt | `<YYYY-MM-DDTHH:MM:SSZ>` |
| notes | `<optional, max 500 chars>` |

## Before you submit

- I did not read the operator manifest, existing evaluation questions,
  predictions, scores or validator rules.
- The question is original and sounds like a person, not a quiz template.
- The question does not contain the answer.
- The company is right for the corpus text I used.
- For this company, this question is not a near-duplicate of another question
  (a similar wording for the other company is fine).
- The question is either stated by one of the corpus lines or genuinely not
  established by the corpus. I did not invent a policy.
- I have not written any expected label or citation on this form.

Machine-readable shape: `question-submission.shape.json` (empty values on
purpose; it is not valid until filled in).

> **Roman Urdu:** Yeh khali form hai — har sawal par ek bhar kar operator ko dein. Koi jawab, doc, line ya label is par na likhein. Submit karne se pehle oopar wali checklist khud par lagayein.
