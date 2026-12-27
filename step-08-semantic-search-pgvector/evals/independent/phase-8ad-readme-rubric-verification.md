# Phase 8AD: README-based rubric decision verification

Status: **VERIFICATION COMPLETE. OWNER APPROVAL STILL REQUIRED.**

This checks the six proposed rubric decisions against the Step 08 README. It is
not an approval and does not change the frozen corpus or schema.

## README baseline

The README does decide these points:

- Prompt 5 (`README.md:125`): search returns the three nearest company passages,
  each with document, line and similarity; below a threshold it returns no
  passages, `abstained: true` and a message that the policies do not cover it.
- Prompt 5 also requires a test that one company's search never returns another
  company's passage.
- Key concepts (`README.md:69-70`): the threshold is the lowest accepted
  similarity; a citation is the document and line returned with every passage.
- Prompt 7 (`README.md:137`): the 12-question set records an expected document
  and line, or `abstain`; the threshold is tuned on it, and CI uses the test
  embedder.
- Prompt 8 (`README.md:143`): the client test includes a question the policies
  do not answer, and it must abstain.

The README does **not** define ambiguous, contradictory, unsupported,
condition-completeness, discount-cap precedence or multi-citation encoding.

## Six-decision matrix

| # | Proposed decision | README reference and short quote | Classification | Recommendation |
| --- | --- | --- | --- | --- |
| 1 | RI-08/RI-24: manager approval may exceed a customer-type discount cap | Prompt 3 (`README.md:56`) asks for policies with "one company's discount limit lower than the other's"; no approval-override rule. Key concepts (`69`) define only the similarity threshold. | **NOT SPECIFIED BY README** | Do not assume approval overrides a cap. Keep the outcome answerable ("approval required"), medium confidence, escalated. Owner documents the interpretation or asks the teacher. |
| 2 | RI-29: missing receipt/item condition makes the question ambiguous | Prompt 5 (`125`) requires abstention only "below a threshold"; `70` defines a citation. No rule covers missing conditions. | **NOT SPECIFIED BY README** | A conditional answer is defensible, but the taxonomy must be fixed. Owner should adopt: a material unstated condition that changes the answer makes the item `ambiguous`, or record why a conditional answer suffices. |
| 3 | RI-15/RI-31: a presupposed discount denied by the clearance rule is answerable ("none"), not contradictory | No README taxonomy for premise classification. Prompt 5 only defines threshold abstention and citation. | **NOT SPECIFIED BY README** | Answering "none" is practically useful and cites the exclusion, but the premise is also contradicted. Owner must choose the taxonomy or seek teacher clarification. |
| 4 | RI-04: "unopened" is treated as "sealed" | The README does not define sealed or unopened. | **NOT SPECIFIED BY README** | Ordinary-language mapping is reasonable; keep medium confidence and record the assumption. Owner may document it as a rubric note. |
| 5 | RI-09/RI-25: open-ended "anything extra" is answered only from corpus-stated extras | Prompt 5 (`125`) says return company passages; it does not guarantee an exhaustive answer to every possible extra | **NOT SPECIFIED BY README** | State the scope in the rationale and keep medium confidence. Owner should document that only corpus-stated extras are answered. |
| 6 | RI-16/RI-32: retain both citations for multi-document answers | Prompt 5 (`125`) and `57` require each returned passage to carry its document and line | **CONSISTENT WITH README** for the principle; **NOT SPECIFIED** for the encoding | Keep both citations. Until a schema version adds a `citations` array, use a fixed `additional-citation:<documentId>:<line>` condition plus rationale. Owner approves the convention. |

No decision was classified **REQUIRED BY README** or **CONFLICTS WITH README**.

## Unresolved matters

1. Whether approval authorizes exceeding a customer-type cap is a policy-text gap, not a README rule.
2. Whether a missing material condition is `ambiguous` or a conditional `answerable`.
3. Whether a false-premise yes/no question is `answerable` ("none") or `contradictory`.
4. Whether terminology such as unopened/sealed may be taken from ordinary language.
5. How far an open-ended question may be answered from a non-exhaustive corpus.
6. Whether the owner accepts a condition-string convention for multiple citations or schedules a schema version.

## Recommendation

The owner can approve these consistently with the README:

- RI-04's documented ordinary-language mapping, with medium confidence.
- RI-09/RI-25's scope note: only corpus-stated extras are answered.
- RI-16/RI-32's decision to keep both citations, with the `additional-citation` convention.

The owner should **not** approve without clarification:

- An assumption that manager approval overrides a discount cap (RI-08/RI-24).
- A final rule for RI-29 ambiguity without a documented rubric.
- A final answerable-versus-contradictory rule for RI-15/RI-31.

Those three need a documented owner interpretation or teacher clarification. None is decided by the README.
