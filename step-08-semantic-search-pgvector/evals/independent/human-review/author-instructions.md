# Question author instructions

## What you may read

- `evals/independent/corpus-participant.md` — the frozen policy documents with
  their document IDs and line numbers.
- `evals/independent/category-definitions.md` — the 11 categories and which
  outcomes each can carry.
- `evals/independent/dedup-policy.md` — what counts as a duplicate.
- The company context: Acme Distribution and Northwind Supply.

Do not read the operator manifest (`corpus-manifest.json`), existing evaluation
questions, model predictions, similarity scores, validator rules or previous
failure identifiers.

## What to write

Write original, realistic questions a business user might ask about sales
policies. Do not copy or paraphrase an existing evaluation case. Each question
must be answerable from the frozen corpus, or genuinely not answered by it.

Cover both companies. Aim for a mix of:

- direct questions and natural paraphrases;
- explicit negative questions;
- temporal and conditional questions;
- multi-condition questions and questions needing more than one rule;
- similar-but-unsupported questions that reuse policy words without being established;
- ambiguous questions and questions with a contradictory assumption;
- conversational wording.

Do not invent a policy to make a question answerable. If you need a fact the
corpus does not contain, rewrite or discard the question.

## What not to submit

- No expected answer, document, line, label or score.
- No model output or attempted solution.
- No question copied from another dataset.
- No personal or customer data.

## Required fields

Submit each question with `question-schema.json`: a stable ID, company,
category, question text, topic group, rule family, author ID, creation time and
optional short notes. Use the author ID the project owner assigned you
(`author-NN`).

`topicGroup` and `ruleFamily` describe the policy area for grouped splitting.
They must not reveal an expected answer. Questions on the same policy point
share a `topicGroup`.

## Quality checks before submitting

- The question sounds like a person, not a quiz template.
- It does not contain the answer.
- It is not a near-duplicate of another question from your company. The same
  wording for the other company is allowed and expected.
- It is grounded in a real rule or is genuinely unsupported.
- The company is correct for the corpus you used.

> **Roman Urdu:** Aap sirf policy ka matn (`corpus-participant.md`), categories aur duplicate ke qawaid dekh sakte hain. Operator ka manifest, purane sawal, model ke jawab aur scores bilkul nahi dekhne. Ek hi company ke andar milta-julta sawal na dein; doosri company ke liye wahi sawal dena bilkul theek hai.
