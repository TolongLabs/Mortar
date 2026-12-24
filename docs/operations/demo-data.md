# Demo data

How Add Demo Data and Delete Demo Data work, who may run them, how `MORTAR_DEMO_RESET` protects real data, and how to reset the live demo safely.

Contents:

1.  [Add Demo Data](#add-demo-data)
1.  [Delete Demo Data](#delete-demo-data)
1.  [Who may run them](#who-may-run-them)
1.  [The MORTAR_DEMO_RESET switch](#the-mortar_demo_reset-switch)
1.  [Resetting the live demo before a presentation](#resetting-the-live-demo-before-a-presentation)
1.  [Practising a booking created on stage](#practising-a-booking-created-on-stage)
1.  [What never to point at production](#what-never-to-point-at-production)

## Add Demo Data

`addDemoData` (`server/db/reset.ts`), called by `POST /api/admin/demo/add` and `bun run db:reset`, inserts the canonical synthetic dataset inside a single transaction under advisory locks:

- Returns early without duplicating rows if any `bookings` row already has `demo_seed = true`.
- Refuses with `409` (`DemoUnitConflictError`) if an open visitor booking (`demo_seed = false` with no confirmed `cancelled`, `lapsed`, or `spa_signed` event) already holds a story booking's unit.
- Writes `project_settings` in `meta` to `DEFAULT_PROJECT_SETTINGS` (Aster Heights, blocks A to C, floors 3 to 28, 12 units per floor, `skip-four` numbering).
- Inserts 140 generated bookings (`BK-0001` through `BK-0140`) plus 9 hand-written story bookings (`BK-9001` through `BK-9009`), their `loan_applications`, fixture `messages`, confirmed `events`, provisional Jev `events` derived from cached extractions, `playbooks`, and precomputed `jev_answers` from `server/fixtures/jev-cache.json`, all marked `demo_seed = true`.
- Writes `meta` keys `seed`, `referenceDate`, `resetAt`, and `resetAtWall`, clears `forecast_model_v1`, and calls `db.forgetSnapshot()`.

## Delete Demo Data

`deleteDemoData` (`server/db/reset.ts`), called by `POST /api/admin/demo/delete`, removes the demo dataset in one transaction:

- Deletes `jev_answers` marked `demo_seed` or keyed to demo bookings, messages, or events.
- Deletes `event_reviews` for events on demo bookings.
- Deletes `documents` (and cascading `document_files`) marked `demo_seed`, linked to demo bookings, or kept for one until a missing step is recorded (`waiting_booking_id`).
- Deletes `events` and `messages` marked `demo_seed`.
- Deletes `tasks` and `loan_applications` belonging to demo bookings.
- Deletes `bookings` and `playbooks` marked `demo_seed`.
- Deletes every row of `brief_visits`, so each profile's next opening of Today reads a [first brief](/docs/architecture/data.md#brief-visits).
- Deletes the four demo `meta` keys (`seed`, `referenceDate`, `resetAt`, `resetAtWall`) and `forecast_model_v1`, then calls `db.forgetSnapshot()`.

It also deletes every saved Mortar AI thread, whoever wrote it and whatever it is about, and the confirmation says so.

Visitor-created bookings (`demo_seed = false`), their attached records, unlinked visitor document uploads, and `project_settings` remain untouched, unless the Manager ticks **Also Remove Bookings People Added**, which removes those bookings, signed ones included, and their records. Any visitor-created tasks, messages, or updates attached directly to a demo booking are deleted with the demo booking so a subsequent Add Demo Data restores the canonical fixtures cleanly.

## Who may run them

Only a signed-in **Manager** profile (`Robert Khoo`) may run Add Demo Data or Delete Demo Data (`server/src/app.ts`, `frontend/src/components/settings/DemoDataCard.tsx`). Requests from Sales Admin, Loan Admin, or Legal Admin profiles receive `403` (`manager profile required`), and the buttons on `/settings` are disabled for non-Manager personas.

## The MORTAR_DEMO_RESET switch

`isResetEnabled` (`server/src/util.ts`) reads `MORTAR_DEMO_RESET` from the server environment. When unset, or set to anything other than `off`, `false`, `0`, or `no` (case-insensitively), demo data actions are enabled.

Any server holding real data must set `MORTAR_DEMO_RESET=off` (or `false`, `0`, `no`). Both `POST /api/admin/demo/add` and `POST /api/admin/demo/delete` then refuse all requests with `403` (`Demo Data is turned off on this server (MORTAR_DEMO_RESET=off)`).

## Resetting the live demo before a presentation

1. Open `/sign-in` on the live demo, pick **Robert Khoo** on **Choose A Desk** and select **Continue As Robert Khoo**. Every profile opens **Mortar AI** (`/ai`).
2. Open **Settings** (`/settings`) under **More** in the profile menu.
3. In the **Demo Data** card, click **Delete Demo Data** and confirm in the dialog. Wait for **Demo Data Deleted.** and the record counts to clear.
4. Click **Add Demo Data** and wait for **Demo Data Added.** and the counts to repopulate (149 bookings, plus applications, events, messages, playbooks, and Mortar AI answers).

Because `addDemoData` is idempotent and exits early when `demo_seed` rows already exist, always delete before adding when clearing edits made on demo bookings.

## Practising a booking created on stage

Delete Demo Data keeps a booking someone added, so its unit stays held, and a used `BK-nnnn` number is never given out again. A demo that imports a booking and walks it to signed therefore cannot repeat unless those go too.

In Settings, as **Robert Khoo**: click **Delete Demo Data**, tick **Also Remove Bookings People Added**, confirm, then click **Add Demo Data**. The next import is `BK-0141`. The box is off each time the dialog opens. This keeps the saved email senders, the connections and MCP sign-in.

From a terminal, `bun run db:reset --include-added` returns the bookings to the seed. On top of what `bun run db:reset` does, it deletes every booking with `demo_seed = false` with everything on it, every `imports` row and every `booking_removals` row, so the next import is `BK-0141`. It prints how many added bookings it removed. It cannot be undone, and it removes teammates' added bookings too. `MORTAR_DEMO_RESET=off` refuses it, and an unknown flag stops the command before it connects.

Like every `bun run db:reset`, it clears the saved email senders, so save the demo bank address again afterwards.

## What never to point at production

- **`TEST_DATABASE_URL`:** Database integration tests (`server/db/__tests__/integration.test.ts` and `server/src/documents/__tests__/`) write and delete test rows. Always point `TEST_DATABASE_URL` at a dedicated test database (`mortar-test` on Neon or a local Postgres 17 container), never the production database.
- **`bun run db:reset`:** Loads `.env` and runs `resetDemoData` against `DATABASE_URL`: Delete Demo Data, then Add Demo Data. It refuses to run when `MORTAR_DEMO_RESET` is `off`. If a visitor booking holds a story unit, Add Demo Data stops after the delete and the database has no demo rows until the clash is cleared. Never run it with `.env` pointing at production when real data is stored there.
- **Demo video recording (`scripts/demo/record.mjs`):** Creates tasks, confirms Jev proposals, and posts messages during capture. Always target an explicit disposable deployment (`DEMO_WEB`), never the live demo used by others.
