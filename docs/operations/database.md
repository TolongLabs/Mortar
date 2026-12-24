# Database

The schema is applied on boot from `server/db/schema.sql`, the databases in use (local, test, production), how to reset, back up and inspect, and the retention rules in `docs/architecture/security-privacy.md`.

Contents:

1.  [Schema on boot](#schema-on-boot)
1.  [Databases in use](#databases-in-use)
1.  [Reset](#reset)
1.  [Back up and inspect](#back-up-and-inspect)
1.  [Retention rules](#retention-rules)

## Schema on boot

`applySchema` (`server/db/reset.ts`) executes `server/db/schema.sql` idempotently on every server boot (`server/src/index.ts`) without seeding demo rows: every statement is `create table if not exists` (or `add column if not exists`), so an empty database is a valid starting point.

The schema mirrors `packages/core/src/types.ts` (tables use `snake_case`, contract entities use `camelCase`); row mappers in `server/db/mappers.ts` translate between the two so route handlers never see `snake_case` (`docs/architecture/data.md`). Every domain table linked to bookings cascades on delete from `bookings(id)`, while `imports` and `booking_removals` traces survive booking deletion.

Tables in `server/db/schema.sql` include `meta` (simulation parameters, `project_settings`, the generated `session_secret`, `forecast_model_v1`), `bookings`, `loan_applications`, `messages`, `events` (with the `events_seq` ordering sequence), `playbooks`, `tasks`, `jev_answers`, `documents` and `document_files`, `imports`, `booking_removals`, `event_reviews`, and the MCP sign-in tables `oauth_clients`, `oauth_requests`, `oauth_grants`, `oauth_codes` and `oauth_tokens`. A `demo_seed` boolean column on the domain tables separates seed-owned fixtures from visitor records (`docs/architecture/data.md`).

Mutations run inside SQL transactions with per-booking or advisory locks (`server/db/index.ts`, `server/db/reset.ts`), and `createDatabase` caches the snapshot across reads (`SNAPSHOT_READS`), dropping it on any write (`docs/architecture/data.md`).

## Databases in use

| Database   | Where                                                                                                          | Connection string                                                                                                                                                           |
| ---------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local dev  | Postgres 17 container (`docker compose up -d`) or a Neon dev branch                                            | `DATABASE_URL` in `.env` (`postgres://mortar:mortar@localhost:5434/mortar` for the container)                                                                               |
| Test       | Postgres 17 container (`docker compose up -d`, `scripts/postgres-init.sql`) or empty service container in `CI` | `TEST_DATABASE_URL=postgres://mortar:mortar@localhost:5434/mortar_test` locally, `postgres://mortar:mortar@localhost:5432/mortar_test` in `CI` (`.github/workflows/ci.yml`) |
| Team test  | Separate Neon project `mortar-test` for local test runs                                                        | `TEST_DATABASE_URL` in the local shell, never in `.env` against production (`docs/DEVELOPMENT.md`)                                                                          |
| Production | Neon production branch, next to Render in Singapore                                                            | `DATABASE_URL` in the Render Environment tab for `mortar-server` (`docs/operations/deployment.md`)                                                                          |

Database integration tests (`server/db/__tests__/integration.test.ts` and `server/src/documents/__tests__/`) read `TEST_DATABASE_URL` only, never `DATABASE_URL`, and skip cleanly when it is unset. Never point `TEST_DATABASE_URL` at production and never run `bun run db:reset` with `.env` pointing at a database holding real data (`docs/operations/demo-data.md`).

## Reset

Fresh databases boot without demo rows. `bun run db:reset` runs `server/db/cli.ts`, which applies the schema, then `deleteDemoData` and `addDemoData` (`resetDemoData`), so work a visitor added to a demo booking goes too, and it also clears every MCP sign-in row and turns sign-in off; it refuses to run when `MORTAR_DEMO_RESET` is `off`. It adds: 140 generated bookings (`BK-0001` through `BK-0140`) plus 9 story bookings (`BK-9001` through `BK-9009`), their loan applications, messages, confirmed events, provisional Jev events, playbooks and precomputed Jev answers, all marked `demo_seed = true` (`docs/operations/demo-data.md`).

The same seed loads from the app: sign in as `Robert Khoo` (Manager) and select `Add Demo Data` in the `Demo Data` card on `/settings`. `addDemoData` exits early without duplicating rows when `demo_seed` rows already exist, and refuses with `409` when an open visitor booking holds a story booking's unit. When Mortar holds no floor plan and no unit range, it also loads the two floor plans in `server/fixtures/layouts/` for every block, so each unit can be walked into; plans a Manager uploaded stay as they are, and deleting demo data leaves both.

`deleteDemoData` (`POST /api/admin/demo/delete`) removes the demo bookings and every record attached to them, including visitor-created work on demo bookings, plus the four demo `meta` keys, `forecast_model_v1`, every profile's row in `brief_visits` and every saved Mortar AI thread. Visitor-created bookings, their records, unlinked visitor uploads and `project_settings` remain untouched. With `includeAdded: true` the visitor-created bookings and their records go too, with every `imports` and `booking_removals` row.

## Back up and inspect

The repository defines no backup schedule or backup destination: the database host keeps days of point-in-time history rather than years, so fulfilling the 7-year rule needs regular external backups retained for 7 years by operators (`docs/architecture/security-privacy.md`). Keep database exports outside the repository and use a controller-approved secure location; exports from a demo database hold synthetic data only.

To inspect a database, connect with any Postgres 17 client using the matching connection string:

```sh
psql "$DATABASE_URL"
```

Check the target before running anything: a `psql` session against production can read real buyer rows, and `bun run db:reset` against it would write demo rows into it. Demo video capture targets an explicit disposable deployment, never the live demo used by others (`docs/operations/demo-data.md`).

## Retention rules

Code enforces the boundary; time passes by operator policy (`docs/architecture/security-privacy.md`):

- **Limited booking deletion (code):** `DELETE /api/bookings/:id` refuses with `409` once the booking is a `demo_seed` row or has any event beyond its initial `booked` event, any message, task, loan application, non-demo Jev answer, event review or document. Deletion records a `booking_removals` row without contact or financial dossier fields.
- **Undo import (code):** `POST /api/imports/:id/undo` removes an import's bookings only while none has progressed, never reuses `BK-nnnn` IDs, and keeps each removed booking's ID, unit, project, buyer name and price (excluding IC and phone).
- **Saved threads (code):** `applySchema` deletes threads unused for 90 days at each server start, and so does opening the thread list. Opening an old one returns `404` and never revives it.
- **Demo data isolation (code):** `deleteDemoData` removes seed records and rows attached to demo bookings while preserving visitor-created bookings, unless a Manager ticks Also Remove Bookings People Added; servers holding real data must set `MORTAR_DEMO_RESET` to `off`, `false`, `0` or `no`.
- **Booking documents (code):** Linked documents prevent individual booking deletion and cascade with demo bookings; `purgeUnlinkedDocuments` deletes unlinked bytes 72 hours after upload, and a paper kept for a missing step 90 days after upload or 72 hours after its booking is cancelled or lapses, leaving a metadata stub.
- **7-year retention and backups (policy only):** every booking that became a transaction is kept for 7 years with its event log, applications, tasks and messages; the application runs no 7-year timer, so operators must keep external backups for 7 years.
