# Independent reviewer instructions

## Your task

Label one question from the frozen policy corpus using `review-schema.json`.
Work alone.

You receive only the corpus (`corpus-participant.md`) and the question. You
must not see:

- model predictions or scores;
- the evidence validator's output;
- the other reviewer's review;
- the sealed answer key.

If any of those appear in your materials, stop and tell the project owner.

## Outcome labels

- **answerable:** the corpus states the requested condition and outcome.
- **unsupported:** the corpus is on the topic but does not establish the claim.
- **contradictory:** the corpus explicitly states the opposite condition.
- **ambiguous:** the question is unclear or could reasonably mean different things.

## Required evidence

For every **answerable** or **contradictory** label, give:

- the exact document ID;
- the exact 1-based line number;
- the required conditions;
- the supporting or contradicting policy text;
- a short rationale.

Quote or closely follow the cited line in `evidenceText`. The validator checks
that your evidence overlaps the text of the line you cited; evidence that does
not match the line is refused.

For **unsupported** or **ambiguous**, explain why no rule establishes it. A line
number is optional unless you are citing the passage that shows the gap.

## Uncertainty

Set `confidence` to high, medium or low. Set `escalate` to true when the corpus
is unclear, the question is ambiguous, or you would be guessing.

Do not guess to make the reviews agree. A disagreement is expected and goes to
adjudication.

## What counts as a disagreement

Two reviews disagree, and go to adjudication, when they differ in **any** of:
outcome, document, line, or the required conditions. Agreeing on the citation
but not on the conditions is a disagreement.

## Independence

Do not discuss the question with the other reviewer before submitting. Do not
revise after seeing their review. Use the reviewer ID the project owner
assigned you (`reviewer-NN`).

> **Roman Urdu:** Sirf corpus aur sawal dekh kar apna faisla likhein. Jo line cite karein, uska matn hi evidence mein aana chahiye — validator isay check karta hai. Agar aap dono reviewers ka outcome ya line to same ho magar conditions alag hon, tab bhi yeh disagreement hai aur adjudicator ke paas jayega. Doosre reviewer se baat kar ke apna review na badlein.
