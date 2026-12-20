# Blank reviewer packet

You receive this packet for **one** question at a time. The project owner fills
the two fields and hands you `corpus-participant.md` beside it.

| Item to label | Entry |
| --- | --- |
| questionId | `<filled by project owner>` |
| companyId | `<acme / northwind>` |
| category | `<filled by project owner>` |
| question | `<filled by project owner>` |

## Your job

1. Read the question and the frozen corpus only.
2. Choose one outcome: `answerable`, `unsupported`, `contradictory` or
   `ambiguous`.
3. If `answerable` or `contradictory`, give the document ID, the 1-based line
   number, and evidence text that quotes or closely follows that line.
4. List the conditions that must be true for your outcome.
5. Write a short rationale, set your confidence, and set `escalate` if you are
   guessing or the corpus is unclear.
6. Do not discuss this question with the other reviewer. Submit your review
   alone; do not revise it after seeing theirs.

Every review that disagrees on outcome, document, line **or** required
conditions goes to adjudication. Disagreement is expected and is not a mistake.

Your review entry (one review per question):

| Field | Entry |
| --- | --- |
| reviewerId | `<your reviewer-NN ID>` |
| companyId | `<same as the question>` |
| expectedOutcome | `<answerable / unsupported / contradictory / ambiguous>` |
| expectedDocumentId | `<document ID, or leave empty for unsupported/ambiguous>` |
| expectedLine | `<1-based line number, or leave empty for unsupported/ambiguous>` |
| requiredConditions | `<list up to 10 conditions>` |
| evidenceText | `<quote or close paraphrase of the cited line, or why no line applies>` |
| rationale | `<5-2000 chars>` |
| confidence | `<high / medium / low>` |
| escalate | `<true / false>` |

Machine-readable shape: `review-form.shape.json` (empty values on purpose).

> **Roman Urdu:** Ek waqt mein ek sawal. Sirf sawal aur corpus dekh kar apna faisla likhein, aur jo line cite karein uska matn evidence mein dein. Doosre reviewer se baat na karein. Agar aap ka faisla un se mukhtalif hai to yeh bilkul theek hai — adjudicator usay tay karega.
