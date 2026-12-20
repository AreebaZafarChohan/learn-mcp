# Role packs: what each participant receives

Hand each participant a **copy** of the files listed for their role. Do not give
a path into the repository: the evaluation, retrieval and production source
files are in the same tree as the corpus.

| Role | Receives | Does not receive |
| --- | --- | --- |
| Question author | `corpus-participant.md`, `category-definitions.md`, `dedup-policy.md`, the company context, `author-question-form.md` (+ shape), their own `author-NN` ID | `corpus-manifest.json`, any existing `evals/*.json`, `src/`, `RETRIEVAL.md`, predictions, scores, other authors' submissions |
| Reviewer | `corpus-participant.md`, `category-definitions.md`, one question at a time, `reviewer-packet.md`, `review-form.md` (+ shape), their own `reviewer-NN` ID | The other reviewer's review, predictions, validator output, the answer key, `corpus-manifest.json` |
| Adjudicator | The disputed question, `corpus-participant.md`, both reviews for that question, `adjudication-form.md` (+ shape), their own `adjudicator-NN` ID | Predictions, validator output, the answer key, any other question's reviews |
| Key custodian | `answer-key-schema.json`, `hash-log.md`, `release-record.md`, the sealed key in outside storage | Predictions until release is recorded |
| Evaluation operator | `prediction-schema.json`, `splits.json`, `scoring-map.md`, frozen candidate inputs, `scripts/validate-independent.ts` | The answer key until the custodian records the release |

## Rules that make the packs real

- A participant who receives any file marked "does not receive" must stop and
  tell the project owner.
- Send the corpus as `corpus-participant.md`. The operator manifest contains
  operator-only tenant fixture references and hashes (version 2 has no live
  organization IDs) and is not participant material.
- `key.json` is never placed in a shared folder or beside `predictions.json`;
  the validation runner refuses that folder.
- Intake declarations and the participant roster stay with the project owner
  and are not part of any participant's pack.

> **Roman Urdu:** Har banda ko sirf uske role wali files ki **copy** dein, repo ka rasta na dein. Agar kisi ko koi aisi file mil jaye jo uske role ki nahi hai — jaise reviewer ko doosre reviewer ka review ya kisi ko bhi predictions — to usay foran owner ko batana chahiye. Yeh pack hi asli independence banate hain, sirf hash nahi.
