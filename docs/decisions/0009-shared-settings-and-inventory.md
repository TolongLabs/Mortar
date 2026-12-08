# 0009. Project settings are shared and Manager-owned, and inventory exposes held unit keys only

Contents:

1.  [Context](#context)
1.  [Decision](#decision)
1.  [Consequences](#consequences)
1.  [Alternatives](#alternatives)
1.  [References](#references)

## Context

Sales staff importing a spreadsheet or entering a unit must detect unit collisions across all sales owners so two bookings never claim the same unit. At the same time, Sales Admins must only read their own buyers' records, and project-wide numbering, floor ranges and unit layouts cannot diverge per user. A shared configuration and a minimal inventory endpoint bridge both needs without leaking unrelated bookings.

## Decision

`PUT /api/settings` stores one shared `ProjectSettings` object in `meta` and restricts edits to the `manager` persona (`403` for other roles). `GET /api/inventory` returns only `{ project, unit }` pairs for non-exited bookings so `ImportPage` and `POST /api/bookings/import` can normalize units via `layoutUnit` and check duplicates without exposing buyer names, prices or booking ids.

## Consequences

- Every staff member validates unit numbers against the same block list, floor bounds and `skip-four` numbering rules.
- Duplicate-unit checks work across sales owners without widening case access in `scopeSnapshot`.
- `addDemoData` in `server/db/reset.ts` resets stored project settings back to `DEFAULT_PROJECT_SETTINGS` so demo units match the layout.

## Alternatives

| Option                                      | Why not                                                                                             |
| ------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Per-user browser settings in `localStorage` | Each staff member would validate unit codes differently and break shared unit conflict detection.   |
| Expose full booking rows for unit checks    | Sharing cross-owner booking records would reveal buyer identities and pricing to other sales staff. |

## References

- [`docs/agents/notes.md`](/docs/agents/notes.md): Shared settings and inventory rules under Gotchas.
- [`server/src/app.ts`](/server/src/app.ts): `GET /api/settings`, `PUT /api/settings` and `GET /api/inventory`.
- [`packages/core/src/projectSettings.ts`](/packages/core/src/projectSettings.ts): `ProjectSettings` and `DEFAULT_PROJECT_SETTINGS`.
- [`packages/core/src/units.ts`](/packages/core/src/units.ts): `layoutUnit` and unit normalization.
