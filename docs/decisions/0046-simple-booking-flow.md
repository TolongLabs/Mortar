# 0046. The simple booking flow is a separate page that stores its own notes and never sends mail

Superseded in part by [ADR 0048](/docs/decisions/0048-espa-signing-end.md).

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

The case page shows many things at once. Staff asked for one page that shows the single next thing to do. They want Mortar to handle the rest.

## Decision

Mortar adds a page at `/bookings/:id/flow` beside the case page. It stores its own small notes in a table called `flow_records` with IDs, numbers, dates, and short staff notes, and never stores draft text, IC numbers, or contact details. Bank drafts are built on request as `.eml` files marked unsent, with Copy Email and Download Papers beside them, and the server sends nothing.

## Consequences

- Mark As Sent reuses the existing application route, which locks per booking and refuses a second open application for the same bank, so a double click gives one record per bank.
- The buyer's yes is one transaction under the booking lock: it dismisses a waiting proposal and records one confirmed loan approval, and a second yes for another offer is refused with 409.
- A person still confirms every loan approval and every SPA signing (decision 0042), and Mortar still sends no email or WhatsApp (decision 0005).
- The eSPA details route answers 404 until a loan approval is confirmed, while a cash buyer sees it at once. Mortar checks these details before the ministry's portal makes the eSPA, and never drafts the SPA.
- The banks offered before submitting are the booking's own bank and the five most used across all bookings, with the banker last used. These are company contacts, not buyer data.
- Reminders are rows in the existing `tasks` table.
- Every route answers 404 for another desk and 403 for a wrong role.
- A newer offer from the same bank replaces the older one on the card, while older rows stay.
- The page uses the case page's shell: the Hero Card, then the next-step card with the Papers, Banks and Mortar Did This cards beside it.

## Alternatives

| Option                      | Why not                                                      |
| --------------------------- | ------------------------------------------------------------ |
| Change the case page itself | The old page and its data must stay.                         |
| Send the drafts from Mortar | Decision 0005 says a person sends.                           |
| Store the draft email text  | It would hold buyer details; it is built on request instead. |

## References

- [`docs/decisions/0005-existing-outreach-channels.md`](/docs/decisions/0005-existing-outreach-channels.md) (no email or WhatsApp is sent)
- [`docs/decisions/0042-papers-on-file-and-person-confirms.md`](/docs/decisions/0042-papers-on-file-and-person-confirms.md) (a person confirms)
- [`docs/USER-GUIDE.md`](/docs/USER-GUIDE.md) (what staff see)
