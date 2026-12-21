# 0049. The booking flow starts with an optional Option To Purchase step checked in whole sen, read without AI, confirmed by a person, and stored as snapshots

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

From 1 January 2027, Option To Purchase deposits for regulated sales may be at most 5% of the purchase price and are paid into the developer's Housing Development Account. Mortar never holds or moves money, yet staff need a place to file the buyer's bank slip, check the total against the 5% cap, confirm receipt, and record an option end date. Bookings that have no option record must continue moving through the flow unchanged.

## Decision

When an option record exists or staff open `Record Option Deposit`, the booking flow starts with an Option step where Sales Admin or Manager upload a bank slip (read from extracted plain text by `readSlip` with no AI) or enter the amount by hand, and a fixed whole-sen rule (`optionLimitSen`, `overOptionLimit`) blocks confirmation above 5% of the price. Sales Admin or Manager confirms the exact `optionId` and `paidSen` they saw under the booking lock, while they type and update the option end date by hand without Mortar computing it. Mortar stores each write as an append-only full `option` snapshot and each confirmation as an `option_confirmed` row in `flow_records`, masking runs of six or more digits in `reference` and leaving `Booking` unchanged. Only Sales Admin and Manager are sent the option record; Loan Admin and Legal Admin see the card's sentence and none of its amounts, slips, reference or dates.

## Consequences

- Whole-sen arithmetic (`Math.floor((Math.round(priceRm * 100) * 5) / 100)`) avoids rounding drift at the 5% boundary, and binding confirmation to `{ optionId, paidSen }` returns `409` if a slip or edit changes the total before confirmation.
- Plain-text extraction without AI keeps bank slip text out of AI models, logs, and storage, while unreadable or ambiguous slips leave `paidSen` as `null` so staff enter the true total by hand.
- Append-only `option` and `option_confirmed` rows in `flow_records` preserve an audit trail and leave bookings without an option record untouched, while preventing edits to the confirmed amount or slips after confirmation.
- Filing deposit slips without a `doc_type` paper kind keeps them separate from `papersOnFile`, and storing only a staff-typed `endsOn` date avoids assuming option duration rules in code.

## Alternatives

| Option                                     | Why not                                                                                                            |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| Use AI to read bank slips                  | Plain-text extraction keeps financial slip text off AI models and avoids model errors before a fixed limit check.  |
| Store the option deposit fields on Booking | Storing snapshots in `flow_records` preserves history and leaves `Booking`, imports, and existing cases untouched. |
| Compute the option end date automatically  | Staff enter the agreed date directly because Mortar does not enforce or compute option duration rules.             |

## References

- [`docs/decisions/0042-papers-on-file-and-person-confirms.md`](/docs/decisions/0042-papers-on-file-and-person-confirms.md): a person confirms key booking milestones.
- [`docs/decisions/0046-simple-booking-flow.md`](/docs/decisions/0046-simple-booking-flow.md): simple booking flow stored in `flow_records`.
- [`docs/architecture/api.md`](/docs/architecture/api.md): the four option flow endpoints and lock checks.
- [`docs/architecture/data.md`](/docs/architecture/data.md): `option` and `option_confirmed` schemas in `flow_records`.
- [`docs/USER-GUIDE.md`](/docs/USER-GUIDE.md): the Option step and `Record Option Deposit` on the booking page.
