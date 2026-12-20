# Adjudication instructions

## Inputs

You receive:

- the question;
- the frozen policy corpus (`corpus-participant.md`);
- both independent reviews.

You never receive model predictions, similarity scores or validator output.

## Procedure

1. Read the question and both reviews without editing them.
2. Record exactly where they disagree: outcome, document, line, conditions or evidence text.
3. Re-read the cited policy lines in the frozen corpus.
4. Resolve only from the corpus. Do not use outside policy knowledge or the model's behavior.
5. Choose one of:
   - one reviewer's label, with its citation;
   - a new label and citation from the corpus;
   - **`unresolved`**, with a written `unresolvedReason`, when the corpus or
     question is genuinely ambiguous.
6. Write the rationale, name the reviewers you resolved, and choose the final
   outcome.

## Recording the outcome

Use the adjudication definition in `review-schema.json`.

- `finalOutcome` is one of `answerable`, `unsupported`, `contradictory`,
  `ambiguous`, or `unresolved`.
- When `finalOutcome` is `answerable` or `contradictory`, `finalDocumentId` and
  `finalLine` are required and must exist in the frozen corpus.
- When `finalOutcome` is `unresolved`, `unresolvedReason` is required and
  `finalDocumentId` / `finalLine` stay empty.

## Rules

- Do not force agreement. `unresolved` is a valid, expected result and is
  reported separately; it is excluded from scoring denominators.
- Do not change either reviewer's original record.
- Do not cite a document or line that is absent from the frozen manifest.
- If a review cites something outside the corpus, escalate to the project owner.
- Your adjudicator ID must differ from both reviewer IDs; use the ID the project
  owner assigned you (`adjudicator-NN`).

> **Roman Urdu:** Aap ka kaam sirf do reviews ke jhagre ko corpus ki roshni mein tay karna hai. Agar corpus sach mein tay nahi karta, to `unresolved` likhein aur wajah likhein — yeh kamzori nahi, theek nateeja hai. Kisi bhi reviewer ka record na badlein, aur model ki koi baat dekhe baghair faisla karein.
