# 0004. Booking intake imports spreadsheets beside existing systems and dates new bookings to the reference date

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Developer staff already enter new bookings in launch spreadsheets and existing property ERP or CRM tools. Requiring live bidirectional ERP integration before a team can track stalls would delay adoption, while allowing arbitrary future booking dates would break the simulation timeline. Staff also need an undo path when a sheet import lands with errors.

## Decision

Mortar imports bookings from CSV and XLSX spreadsheets beside existing systems via `POST /api/bookings/import`, defaulting `frontend/src/pages/ImportPage.tsx` to Upload A Sheet while keeping Demo Entry on a second tab. Every imported booking starts with a confirmed `booked` event recorded at `simNow(REFERENCE_DATE)`, and `server/src/app.ts` refuses rows dated after `REFERENCE_DATE` or holding an already-occupied unit.

## Consequences

- Sales Admin and Manager can bring launch spreadsheets straight into Mortar without waiting for ERP connectors.
- Each import batch receives an `IMP` id stored in `imports`, allowing whole-batch undo while preserving an audit row.
- Live ERP synchronization remains outside the current build, so duplicate manual entry in external tools stays an operational habit.

## Alternatives

| Option                                 | Why not                                                                                     |
| -------------------------------------- | ------------------------------------------------------------------------------------------- |
| Live bidirectional ERP synchronization | Custom connectors to IFCA, SAP or Salesforce exceed the prototype scope and block adoption. |
| Default Add Bookings to manual entry   | Direct form entry fills synthetic buyer finances, whereas real staff bring launch sheets.   |
| Accept future-dated booking sheet rows | A booking dated after `REFERENCE_DATE` cannot exist on the simulation's current desk clock. |

## References

- [`docs/PRD.md`](/docs/PRD.md): spreadsheet intake requirements and Out Of Scope ERP exclusion.
- [`docs/agents/notes.md`](/docs/agents/notes.md): booking import timing and Upload A Sheet default.
- [`packages/core/src/import.ts`](/packages/core/src/import.ts): `parseCsv`, `readBookingSheet` and `checkBookingDraft`.
- [`frontend/src/pages/ImportPage.tsx`](/frontend/src/pages/ImportPage.tsx): Upload A Sheet and Demo Entry tabs.
- [`server/src/app.ts`](/server/src/app.ts): `POST /api/bookings/import` and `POST /api/imports/:id/undo`.
