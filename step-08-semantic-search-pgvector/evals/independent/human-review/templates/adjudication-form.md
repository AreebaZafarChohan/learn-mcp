# Blank adjudication form

Complete this only when the two reviews disagree on outcome, document, line or
required conditions. Use the corpus only. Never look at predictions.

| Field | Entry |
| --- | --- |
| questionId | `<from the review packet>` |
| adjudicatorId | `<your adjudicator-NN ID, not a reviewer ID>` |
| resolvedReviewerIds | `<the two reviewer IDs>` |
| finalOutcome | `<answerable / unsupported / contradictory / ambiguous / unresolved>` |
| finalDocumentId | `<required for answerable and contradictory; empty otherwise>` |
| finalLine | `<required for answerable and contradictory; 1-based; empty otherwise>` |
| rationale | `<what the corpus says and which review it supports, 5-2000 chars>` |
| unresolvedReason | `<required only when finalOutcome is unresolved, 5-2000 chars>` |

## Checklist

- [ ] I read both reviews without changing them.
- [ ] I re-read the cited lines in the frozen corpus.
- [ ] I resolved only from the corpus, not from outside policy knowledge or the
      system's behaviour.
- [ ] Any cited document and line exists in the frozen corpus for this company.
- [ ] If the corpus or question is genuinely ambiguous, I chose `unresolved`
      and wrote the reason; I did not force agreement.
- [ ] My adjudicator ID differs from both reviewer IDs.

> **Roman Urdu:** Yeh form sirf tab bharein jab dono reviews mein koi farq ho — outcome, doc, line ya conditions mein. Faisla sirf corpus dekh kar karein. Agar corpus sach mein tay nahi karta to `unresolved` likhein aur wajah likhein; zabardasti ittefaq na banayein.
