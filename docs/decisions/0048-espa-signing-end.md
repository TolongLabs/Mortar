# 0048. The booking flow ends with HIMS eSPA signing, keeping the existing event kind and storing eSPA details as flow records

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

In Malaysia, Housing Development Act (Act 118) sales move to electronic Sale and Purchase Agreements (eSPA) made, signed, and stamped inside HIMS, the housing ministry's system, mandatory from 1 January 2027. An office signing session no longer matches the process: staff must collect extra buyer and witness details before Legal approves, key the case into HIMS, wait for the buyer to verify identity in the iDsaya app, and track three separate signers (buyer, buyer's witness, and developer) before dropping and confirming the signed eSPA.

## Decision

After Legal approves complete eSPA details, the simple booking flow steps through Keyed Into HIMS (which records the existing `spa_appointment_set` event, labelled Sent For Signing), Buyer Ready (iDsaya setup ticked by staff), Signing (three hand-ticked signers carrying a `source` field for a later email route), and Signed (signed eSPA upload and human confirmation). Mortar stores missing buyer and witness details as `espa_details` records in `flow_records` rather than widening `Booking`, and stores readiness and signer ticks as `buyer_ready`, `signer_signed`, and `signer_unticked` records.

## Consequences

- Keeping the `spa_appointment_set` event kind avoids a database migration and lets the forecast, Legal desk, and demo fixtures continue reading one event kind unchanged.
- Keeping buyer address, postcode, city, state, country, citizenship, race, and witness details in `flow_records` leaves `Booking` and the import spreadsheet unchanged while keeping race and citizenship out of AI prompts and logs.
- Missing any of the eleven stored buyer or witness fields blocks Legal approval (`409`), so incomplete cases cannot be keyed into HIMS.
- Staff tick each signer by hand and can untick within 24 hours before any `spa_signed` event exists, while the `source` field prepares the record shape for future HIMS email automation.

## Alternatives

| Option                                                   | Why not                                                                                           |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| Rename `spa_appointment_set` with a database migration   | Renaming breaks existing event logs, forecast queries, and fixtures when the meaning stays clear. |
| Widen `Booking` and the booking import sheet             | Intake spreadsheets lack witness and demographic fields, and adding them would block intake.      |
| Parse HIMS signing notification emails automatically now | HIMS has no public integration, and hand ticks unblock operations before email intake is wired.   |

## References

- [`docs/decisions/0046-simple-booking-flow.md`](/docs/decisions/0046-simple-booking-flow.md): simple booking flow superseded in part at the signing end.
- [`docs/architecture/api.md`](/docs/architecture/api.md): flow endpoints for eSPA details, Keyed Into HIMS, Buyer Ready, and Signers.
- [`docs/architecture/data.md`](/docs/architecture/data.md): `flow_records` schemas for `espa_details`, `buyer_ready`, `signer_signed`, and `signer_unticked`.
- [`docs/USER-GUIDE.md`](/docs/USER-GUIDE.md): eight-step booking flow and signer tracking for staff.
