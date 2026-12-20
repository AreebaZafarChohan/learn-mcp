# Recruitment and role guide

Status: no participants have been recruited. No names are recorded.

## Why these roles are separate

The system under test was built by the same project that wrote the earlier evaluation questions. Independence comes from people, access control and sealed labels, not from hashes alone. One person may hold two roles only if the overlap is documented and does not put authorship, review and adjudication in the same hands.

## Roles

| Role | Responsibilities | Required independence | May access | Must not access | Deliverables | Disclosure |
| --- | --- | --- | --- | --- | --- | --- |
| Question author | Write original realistic questions from the frozen corpus | Not a reviewer or adjudicator for their own questions; no validator-rule or prediction access | Frozen corpus (`corpus-participant.md`), category definitions, company context | Operator manifest, existing evaluation questions, model predictions, scores, validator rules, prior failure IDs | Questions in `question-schema.json` | Prior exposure to this implementation or its evaluations |
| Label reviewer (two per question) | Independently label outcome, citation and conditions | Two distinct people per question; neither is the author or adjudicator | Corpus and question only | Predictions, validator output, the other review | Reviews in `review-schema.json` | Prior system exposure and conflicts |
| Adjudicator | Resolve reviewer disagreements from the corpus | Not a reviewer or author of that question | Question, corpus, the two reviews | Predictions and validator output | Adjudication record | Conflicts with reviewers or authors |
| Key custodian | Hold the sealed answer key until the prediction hash is recorded | Not the operator | Sealed key storage | Model predictions before release | Release record | Any operational role in the run |
| Evaluation operator | Run the frozen candidates and record sealed predictions | Not an author, reviewer or adjudicator | Prediction schema, frozen candidate inputs, system versions | Answer key until it is released | `prediction-schema.json` records | Vendor or employment conflicts |

## Eligibility and conflict disclosure

Before assignment, each participant should declare:

- prior exposure to the implementation, its validator rules, or its earlier evaluation questions;
- any relationship to an author, reviewer, adjudicator or operator on the same questions;
- any financial or employment conflict;
- whether they have seen model predictions for this system.

A person with prior exposure is not automatically excluded, but they cannot count as a blind reviewer for affected material. The project owner records the decision.

## Access assignment

The project owner gives each participant only the material for their role, as a
copy for that role and not a path into the repository. The sealed key stays
outside the repository. Reviewer-visible material never includes predictions,
and author-visible material never includes expected labels.

**The operator manifest is not participant material (F14).**
`corpus-manifest.json` (version 2) contains operator-only tenant fixture
references and hashes, not live organization IDs. Do not send it to any
participant; send `corpus-participant.md` instead.

## Participant IDs

The project owner assigns one ID per role, role-prefixed with a two- or
three-digit number: `author-01`, `reviewer-01`, `reviewer-02`, `adjudicator-01`,
`custodian-01`, `operator-01`. Record them in a roster
(`participant-roster-schema.json`). If one person holds two roles, give both IDs
the same private `personRef` and set `overlapApproved` on both only when the
owner has documented the overlap. `validateParticipantRoster` refuses an
author–adjudicator or reviewer–adjudicator overlap that is not approved.

> **Roman Urdu:** Har role ka apna ID hoga, jaise `author-01` ya `reviewer-02`. Agar ek hi shakhs do role le to dono IDs ko ek hi `personRef` dein, aur overlap sirf tab manzoor hoga jab owner ne likhit taur par approve kiya ho. Operator ka manifest kisi participant ko na dein — us mein tenant ke technical IDs hain.

## What is not collected

No names, phone numbers, email addresses or other personal details are required
by this package. Participant IDs are assigned by the project owner.
