# Blank participant roster

The project owner fills one row per role ID. No names, phone numbers or email
addresses are needed. `personRef` is a private label used only to detect one
person holding two IDs.

| participantId | role | personRef | independent | priorExposure | conflicts | consentMaterial | consentConfidentiality | overlapApproved |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `<author-01>` | author | `<optional>` | `<yes/no>` | `<yes/no>` | `<yes/no>` | `<yes/no>` | `<yes/no>` | `<no>` |
| `<reviewer-01>` | reviewer |  |  |  |  |  |  |  |
| `<reviewer-02>` | reviewer |  |  |  |  |  |  |  |
| `<adjudicator-01>` | adjudicator |  |  |  |  |  |  |  |
| `<custodian-01>` | custodian |  |  |  |  |  |  |  |
| `<operator-01>` | operator |  |  |  |  |  |  |  |

Minimum: one author, two reviewers, one adjudicator, one custodian and one
operator. The custodian and the operator must be different roles. If the same
person is an adjudicator and a reviewer or author, both rows need
`overlapApproved: true` and the owner's documented reason.

Machine file: `roster.json`, validated by
`participant-roster-schema.json`. Shape: `participant-roster.template.json`.
