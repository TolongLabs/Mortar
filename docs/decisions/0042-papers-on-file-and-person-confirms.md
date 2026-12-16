# 0042. A paper the buyer gave us is kept on file apart from what the bank has, and a person confirms every loan approval and SPA signing

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Loan papers reach staff in any order: a bank's offer can arrive before its application is recorded, and a loan agreement before the SPA. "The buyer gave it to us" and "the bank has it" are two facts, and a paper on file proves only the first. A paper that could be wrong, or that belongs to someone else, must not change a booking without a person.

## Decision

Mortar keeps a paper on the booking, up to a limit, when the step it depends on is not recorded yet, reads it again when that step lands, and shows it on the booking page for a person to Confirm or Dismiss. A loan approval, an SPA signing, a kept paper and a file that may hold more than one person's papers always wait for a person to confirm.

## Consequences

- A paper is kept for a step that has not come for up to 90 days, or 72 hours after its booking is cancelled or lapses, and the buyer is never asked twice for one on file.
- Staff confirm every loan approval and every SPA signing, even a clear one, which adds one click, and the person who confirms owns that fact.
- An agreement that says in usual English or Malay wording that a signature is missing is not read as signed; other wording still waits for the person who confirms, and a loan agreement kept for the SPA waits until a person confirms the signing.
- A second person with no label and no readable IC in the same file is not caught.
- Dismiss unlinks the file and restarts its 72-hour purge clock.

## Alternatives

| Option                                                | Why not                                                                               |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Apply a kept paper once its step lands, with no check | A paper read long ago could change a booking with no one looking.                     |
| Record a clear signed SPA by itself                   | A signing moves the forecast and the booking's last stage, and a file can be misread. |
| Keep a paper until its step comes, with no limit      | A step that never comes would keep a buyer's paper for ever.                          |
| Ask the buyer again for a missing paper               | The buyer has already given it.                                                       |

## References

- [`docs/architecture/mortar-ai.md`](/docs/architecture/mortar-ai.md): how `decide` and the upload pipeline judge a file.
- [`docs/USER-GUIDE.md`](/docs/USER-GUIDE.md): what staff see for a kept paper.
