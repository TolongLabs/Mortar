# 0046. One page per booking shows the next step, the story and the details, and never sends mail

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

A booking holds a next step, a history and many facts. Shown together as equal cards, they hid what mattered: a new email could sit below the fold while one bank's delay showed in four places. A second, simpler page beside the full one gave staff two answers, because each page chose the next step by its own rule. Staff need one place that says one thing to do.

## Decision

`/bookings/:id` is the only page for a booking: one step to do now, what happened with new rows lit, and one line per detail that opens a side panel, with no page scroll at any window size. The flow behind the step stores its own small notes in a table called `flow_records` with IDs, numbers, dates, and short staff notes, and never stores draft text, IC numbers, or contact details. Bank drafts are built on request as `.eml` files marked unsent, with Copy Email and Download Papers beside them, and the server sends nothing.

## Consequences

- Mark As Sent reuses the existing application route, which locks per booking and refuses a second open application for the same bank, so a double click gives one record per bank.
- The buyer's yes is one transaction under the booking lock: it dismisses a waiting proposal and records one confirmed loan approval, and a second yes for another offer is refused with 409.
- A person still confirms every loan approval and every SPA signing (decision 0042), and Mortar still sends no email or WhatsApp (decision 0005).
- The eSPA details route answers 404 until a loan approval is confirmed, while a cash buyer sees it at once. Mortar checks these details before the ministry's portal makes the eSPA, and never drafts the SPA.
- The banks offered before submitting are the booking's own bank and the five most used across all bookings, with the banker last used. These are company contacts, not buyer data.
- Reminders are rows in the existing `tasks` table.
- Every route answers 404 for another desk and 403 for a wrong role.
- A newer offer from the same bank replaces the older one on the card, while older rows stay.
- One rule picks the step (`pickStep`): what waits for a person's check, then a buyer's concern, then the flow's card. The page cannot say two things at once.
- What is new is kept per profile on the device, so another device lights the same rows again.
- Details are one click away, never on the page itself. A new kind of fact is a line in Details, not another card.

## Alternatives

| Option                                       | Why not                                                              |
| -------------------------------------------- | -------------------------------------------------------------------- |
| A simple page beside the full one            | The two chose the next step by different rules and could disagree.   |
| Move or fold the cards of the full page      | Each kind of data kept its own card, so the eye still had to search. |
| Open the step in a dialog over the full page | The page behind it stays as busy, and a phone has no room for both.  |
| Send the drafts from Mortar                  | Decision 0005 says a person sends.                                   |
| Store the draft email text                   | It would hold buyer details; it is built on request instead.         |

## References

- [`docs/decisions/0005-existing-outreach-channels.md`](/docs/decisions/0005-existing-outreach-channels.md) (no email or WhatsApp is sent)
- [`docs/decisions/0042-papers-on-file-and-person-confirms.md`](/docs/decisions/0042-papers-on-file-and-person-confirms.md) (a person confirms)
- [`docs/USER-GUIDE.md`](/docs/USER-GUIDE.md) (what staff see)
- #865: the problem and the pass rule.
- [`docs/DESIGN.md`](/docs/DESIGN.md#case): how the page looks at each size.
