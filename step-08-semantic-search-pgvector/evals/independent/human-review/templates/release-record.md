# Blank key release record

Signed by the key custodian only after the prediction file is locked and its
SHA-256 is written in the hash log.

| Field | Entry |
| --- | --- |
| Run | Step 08 independent abstention evaluation |
| Prediction file SHA-256 | `<from hash-log.md>` |
| Prediction file contains every question | `<yes/no>` |
| Prediction file hash recorded at (UTC) | `<date-time>` |
| Prediction file hash recorded by | `<operator-NN>` |
| Custodian ID | `<custodian-NN>` |
| Key file SHA-256 | `<from hash-log.md>` |
| Released to | `<operator-NN>` |
| Released at (UTC) | `<date-time>` |
| Method of release | `<e.g. password manager entry, sealed archive>` |

## Declarations

- The prediction file was locked and hashed before this release.
- No prediction for this run was created or changed after the hash was
  recorded.
- The key was stored outside the repository and never shared with a reviewer,
  author or adjudicator.

> **Roman Urdu:** Yeh record sirf tab bhara jata hai jab predictions ka file lock ho kar us ka hash likh liya jaye. Is ke baad hi custodian key operator ko deta hai. Agar prediction ka hash likhne se pehle key khul gayi to run hi bekaar ho jata hai.
