# 0050. eSPA details are a checklist that Mortar's document reader ticks and a person can untick, while Legal approval and signing stay with a person

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Before Legal approves, staff collect the buyer and witness details that HIMS needs ([0048](0048-espa-signing-end.md)). The buyer's address is already printed on the IC copy the buyer gave us, so typing it in again is slow and error prone. Mortar's script already records some document updates on its own when it reads them without AI, and AI readings stay proposals. Race and citizenship must never reach AI or a log. Legal approval, HIMS keying and signing are the steps where a wrong value costs the most.

## Decision

Each eSPA detail is a checklist item. When Mortar's script reads a buyer's IC copy without AI, it fills the address, postcode, city, state and country and ticks them, recording the document; a person can untick, Undo, type a value in, or delete it and ask for a new document. An unticked, missing or requested item keeps the booking's eSPA to-do open for the Sales Admin, Legal can approve only when every item is ticked, and race, citizenship and the witness's contact details are typed in by hand only.

## Consequences

- Staff check filled details by exception instead of retyping them, and every item can still be typed in when the reader finds nothing.
- A tick records who made it (`mortar` or `person`) and the source document, so the person who unticks or approves can open where a value came from.
- AI never ticks an item, so the "AI is advisory" invariant stands; Legal's Approve eSPA Details, HIMS keying, every loan approval and every signing still need a person ([0042](0042-papers-on-file-and-person-confirms.md)).
- The checklist shows IC and phone numbers masked to the last 4 characters and the address in full, only to the Sales Admin, Legal Admin and Manager, who may already open the document.
- A tick or untick can be undone within 24 hours, and no item changes after Legal approved the details.

## Alternatives

| Option                                           | Why not                                                                                        |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| A person confirms each filled item               | One click per detail brings back most of the typing cost it removes.                           |
| Let document AI fill and tick items              | AI readings stay proposals in Mortar, and IC values are masked before AI sees them.            |
| Keep the hand-typed form only                    | Staff retype what the IC copy already holds, which is where wrong address values come from.    |
| Widen the booking import sheet with eSPA columns | Intake sheets lack these fields, and it holds more buyer data per booking for no gain.         |
| Fill details from the WhatsApp agent first       | The agent is not merged yet; uploaded documents already reach Mortar's document reading today. |

## References

- [`docs/decisions/0048-espa-signing-end.md`](/docs/decisions/0048-espa-signing-end.md): the eSPA details and where they are stored.
- [`docs/decisions/0042-papers-on-file-and-person-confirms.md`](/docs/decisions/0042-papers-on-file-and-person-confirms.md): a person confirms every loan approval and SPA signing.
- `packages/core/src/documents/read.ts` and `server/src/documents/pipeline.ts`: the script reader and where an uploaded IC copy fills the checklist.
