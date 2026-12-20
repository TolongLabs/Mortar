# Data model and schema

The PostgreSQL schema in `server/db/schema.sql` mirrors the TypeScript interfaces in `packages/core/src/types.ts` (tables use `snake_case`, contract entities use `camelCase`). Row mappers in `server/db/mappers.ts` translate between database rows and contract types so route handlers never see `snake_case`.

Contents:

1.  [Data model and schema](#data-model-and-schema)
1.  [Table definitions](#table-definitions)
1.  [Locks and snapshot caching](#locks-and-snapshot-caching)
1.  [Event model and evidence lifecycle](#event-model-and-evidence-lifecycle)

## Data model and schema

`applySchema` (`server/db/reset.ts`) executes `server/db/schema.sql` idempotently on every server boot without seeding demo rows. Every domain table linked to bookings cascades on delete from `bookings(id)`, while imports and booking-removal traces survive booking deletion; linked document rows cascade with bookings, and Delete Demo Data explicitly removes reviews belonging to demo-booking events.

A `demo_seed` boolean column (`default false`) on `bookings`, `loan_applications`, `messages`, `events`, `documents`, `playbooks`, `tasks`, and `jev_answers` separates seed-owned fixtures from visitor records. Deleting demo data (`deleteDemoData` in `server/db/reset.ts`) removes seed records and all records attached to demo bookings, including visitor-created work on those bookings, while preserving visitor bookings and non-demo `meta` keys.

## Table definitions

Every table defined in `server/db/schema.sql`:

### `meta`

Key-value store (`key text primary key, value jsonb not null`). Stores simulation parameters (`seed`, `referenceDate`, `resetAt`, `resetAtWall`), `project_settings` (`ProjectSettings` layout and numbering), `session_secret` (generated once via `crypto.randomUUID()` for HMAC-SHA256 session cookies), `mcp_sign_in` (whether MCP sign-in is on), and `forecast_model_v1` (weekly case-free conversion model with 7-day TTL from `server/db/forecast-model.ts`).

### `bookings`

| Column                  | Type          | Meaning                                                                                                            |
| ----------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------ |
| `id`                    | `text`        | Primary key (`BK-0001`..`BK-0140`, `BK-9001`..`BK-9008`, or imported `BK-0141`..`BK-8999`).                        |
| `project`               | `text`        | Development project name.                                                                                          |
| `unit`                  | `text`        | Unit code (normalized by `layoutUnit` on import).                                                                  |
| `price_rm`              | `integer`     | Purchase price in MYR.                                                                                             |
| `booking_date`          | `date`        | Initial booking deposit date.                                                                                      |
| `buyer`                 | `jsonb`       | Contact details (`name`, `ic`, `phone`), `age`, `grossMonthlyIncomeRm`, `monthlyCommitmentsRm`, `propertiesOwned`. |
| `sales_owner`           | `text`        | Assigned Sales Admin name.                                                                                         |
| `loan_owner`            | `text`        | Assigned Loan Admin name.                                                                                          |
| `legal_firm`            | `text`        | Panel legal firm name.                                                                                             |
| `demo_seed`             | `boolean`     | Provenance flag (`false` by default).                                                                              |
| `created_at`            | `timestamptz` | Entry or import timestamp; nullable for legacy rows.                                                               |
| `renovation_package_id` | `text`        | Optional selected renovation package ID (`renovation_packages.id`). Nullable.                                      |

`withMaskedContact` (`server/db/mappers.ts`) masks `buyer.ic` and `buyer.phone` to their last four digits before sending bookings to the browser.

### `loan_applications`

| Column       | Type      | Meaning                                       |
| ------------ | --------- | --------------------------------------------- |
| `id`         | `text`    | Primary key (`LA-*`, `APP-*`).                |
| `booking_id` | `text`    | `references bookings (id) on delete cascade`. |
| `bank`       | `text`    | Panel bank name.                              |
| `banker`     | `text`    | Banker contact name.                          |
| `demo_seed`  | `boolean` | Provenance flag (`false` by default).         |

Indexed on `(booking_id)` (`loan_applications_booking_idx`). Application status is never stored as a column; `@mortar/core` derives it from confirmed events.

### `messages`

| Column        | Type          | Meaning                                                                  |
| ------------- | ------------- | ------------------------------------------------------------------------ |
| `id`          | `text`        | Primary key (`MSG-*`).                                                   |
| `booking_id`  | `text`        | `references bookings (id) on delete cascade`.                            |
| `sender_role` | `text`        | Constrained to `'buyer'`, `'banker'`, `'solicitor'`, or `'sales_agent'`. |
| `sender_name` | `text`        | Display name of sender.                                                  |
| `language`    | `text`        | Constrained to `'en'`, `'ms'`, `'zh'`, or `'mixed'`.                     |
| `sent_at`     | `timestamptz` | When the message was sent (in `+08:00`).                                 |
| `body`        | `text`        | Message text.                                                            |
| `origin`      | `text`        | Constrained to `'fixture'` or `'live'`.                                  |
| `demo_seed`   | `boolean`     | Provenance flag (`false` by default).                                    |

Indexed on `(booking_id)` (`messages_booking_idx`).

### `events`

| Column               | Type          | Meaning                                                                         |
| -------------------- | ------------- | ------------------------------------------------------------------------------- |
| `id`                 | `text`        | Primary key (`EV-*`).                                                           |
| `booking_id`         | `text`        | `references bookings (id) on delete cascade`.                                   |
| `application_id`     | `text`        | `references loan_applications (id) on delete cascade`. Nullable.                |
| `track`              | `text`        | Constrained to `'sales'`, `'loan'`, or `'legal'`.                               |
| `kind`               | `text`        | Domain event kind (e.g., `'booked'`, `'loan_submitted'`, `'spa_signed'`).       |
| `occurred_at`        | `timestamptz` | When the underlying event occurred.                                             |
| `recorded_at`        | `timestamptz` | When the event was recorded in Mortar.                                          |
| `reported_by`        | `text`        | Reporter name.                                                                  |
| `verified_by`        | `text`        | Staff verifier name. Nullable.                                                  |
| `status`             | `text`        | Constrained to `'confirmed'`, `'provisional'`, `'disputed'`, or `'superseded'`. |
| `source`             | `text`        | Constrained to `'generator'`, `'story'`, `'staff'`, `'jev'`, or `'document'`.   |
| `message_id`         | `text`        | `references messages (id) on delete set null`. Nullable.                        |
| `document`           | `text`        | Document kind (e.g., `'payslip'`, `'epf_statement'`). Nullable.                 |
| `note`               | `text`        | Optional note or date text. Nullable.                                           |
| `seq`                | `bigint`      | Storage order drawn from `events_seq` (`owned by events.seq`).                  |
| `demo_seed`          | `boolean`     | Provenance flag (`false` by default).                                           |
| `source_document_id` | `text`        | `references documents (id) on delete set null`. Nullable.                       |

Indexed on `(booking_id, occurred_at)` (`events_booking_idx`), `(message_id)` (`events_message_idx`), `(application_id)` (`events_application_idx`), and partial `(source_document_id) where source_document_id is not null` (`events_source_document_idx`). Every ordered read (`caseData`, `eventsForBooking`) sorts by `occurred_at, seq` so same-day updates keep insertion order.

### `documents` and `document_files`

Metadata lives in `documents` and raw binary payloads live in `document_files` so list and snapshot queries never load `bytea` data (`server/db/documents.ts`).

| Column (`documents`) | Type          | Meaning                                                                                                                   |
| -------------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------- |
| `id`                 | `text`        | Primary key (`DOC-*`).                                                                                                    |
| `booking_id`         | `text`        | `references bookings (id) on delete cascade`. Nullable while unlinked.                                                    |
| `file_name`          | `text`        | Sanitized upload file name.                                                                                               |
| `mime`               | `text`        | Sniffed MIME type (`application/pdf`, `image/jpeg`, `image/png`, or DOCX).                                                |
| `size`               | `integer`     | Byte size.                                                                                                                |
| `sha256`             | `text`        | Hex SHA-256 digest used to deduplicate linked uploads.                                                                    |
| `uploaded_by`        | `text`        | Uploader display name.                                                                                                    |
| `uploaded_by_id`     | `text`        | Uploader profile ID (`StaffProfile.id`), used to scope unlinked visibility.                                               |
| `uploaded_at`        | `timestamptz` | Wall-clock upload timestamp.                                                                                              |
| `method`             | `text`        | Extraction method (`pdf-text`, `ocr` or `docx`, with `+ai` suffix when Gemini assisted); `failed` when extraction failed. |
| `doc_type`           | `text`        | Detected document type. Nullable.                                                                                         |
| `auto_event_id`      | `text`        | ID of the auto-applied confirmed event, if any.                                                                           |
| `auto_applied_at`    | `timestamptz` | Wall-clock time of auto-application (starts the 24-hour Undo window).                                                     |
| `undone_at`          | `timestamptz` | Wall-clock time the auto-update was undone. Nullable.                                                                     |
| `undone_by`          | `text`        | Staff member who undid the auto-update. Nullable.                                                                         |
| `dismissed_at`       | `timestamptz` | Wall-clock time an unlinked document was dismissed. Nullable.                                                             |
| `removed_at`         | `timestamptz` | Wall-clock time `document_files` bytes were purged; the stub metadata row remains. Nullable.                              |
| `unlinked_at`        | `timestamptz` | Wall-clock time a dismissed proposal returned the file to unlinked (restarts 72 h purge).                                 |
| `demo_seed`          | `boolean`     | Provenance flag (`false` by default).                                                                                     |

`documents` has indexes `documents_booking_idx` on `(booking_id)`, partial `documents_unlinked_idx` on `(uploaded_at) where booking_id is null and removed_at is null`, and partial `documents_sha256_idx` on `(sha256) where booking_id is not null and removed_at is null`. `document_files` holds `(document_id text primary key references documents (id) on delete cascade, bytes bytea not null)`.

### `event_reviews`

Append-only log of staff review decisions (`confirm`, `dispute`, `dismiss`, or document undo) on AI proposals: `id bigint generated always as identity primary key`, `event_id text not null`, `from_status text not null`, `to_status text not null`, `reviewer text not null`, `at timestamptz not null`. Indexed on `(event_id, at)` (`event_reviews_event_idx`). It carries no foreign key to `events` so the audit trail survives if an event is removed.

### `playbooks`

Structured institutional guidance records: `id text primary key`, `title`, `situation`, `evidence`, `action`, `rationale`, `limits`, `outcome`, `author`, `reviewer`, `reviewed_on date`, `status` (`'draft'`, `'approved'`, `'superseded'`, or `'retired'`), `tags text[] not null default '{}'`, and `demo_seed boolean`.

### `tasks`

| Column               | Type          | Meaning                                                                           |
| -------------------- | ------------- | --------------------------------------------------------------------------------- |
| `id`                 | `text`        | Primary key (`TSK-*`).                                                            |
| `booking_id`         | `text`        | `references bookings (id) on delete cascade`.                                     |
| `action`             | `text`        | Next-action key (`request_document`, `chase_banker`, etc.).                       |
| `title`              | `text`        | Task title.                                                                       |
| `owner_role`         | `text`        | Constrained to `'sales'`, `'sales_admin'`, `'loan_admin'`, or `'legal'`.          |
| `owner_name`         | `text`        | Assigned staff member name.                                                       |
| `due_on`             | `date`        | Due date (`YYYY-MM-DD`).                                                          |
| `status`             | `text`        | Constrained to `'open'`, `'done'`, or `'cancelled'`.                              |
| `origin`             | `text`        | Constrained to `'jev'` or `'staff'`.                                              |
| `created_at`         | `timestamptz` | Creation timestamp.                                                               |
| `completed_at`       | `timestamptz` | Completion timestamp. Nullable.                                                   |
| `manager_flagged_by` | `text`        | Manager name if flagged for follow-up. Nullable.                                  |
| `manager_flagged_at` | `timestamptz` | Timestamp when Manager flagged the task (may reuse an older open task). Nullable. |
| `result`             | `text`        | One-line close-out outcome recorded when marked `done`. Nullable.                 |
| `demo_seed`          | `boolean`     | Provenance flag (`false` by default).                                             |

Indexed on `(booking_id)` (`tasks_booking_idx`).

### `imports`

One row per spreadsheet import batch: `id text primary key`, `source text`, `reported_by text not null`, `created_at timestamptz not null`, `booking_ids text[] not null`, `undone_at timestamptz`, `undone_by text`, `removed jsonb`. An undone import keeps its row with `undone_at`, `undone_by`, and a minimal `removed` array (`id`, `unit`, `project`, `buyerName`, `priceRm`, never IC or phone). Because `imports.booking_ids` retains every ID ever imported, `importBookings` never reuses an undone `BK-nnnn` number.

### `booking_removals`

Minimal audit record written when an untouched booking is individually deleted (`DELETE /api/bookings/:id`): `booking_id text primary key`, `unit text not null`, `project text not null`, `buyer_name text not null`, `price_rm integer not null`, `removed_by text not null`, `removed_at timestamptz not null`. Buyer IC, phone, and financial dossier are excluded.

### `jev_answers`

Historical store of Jev evaluations: `id bigint generated always as identity primary key`, `kind text not null` (`'extract'`, `'next_action'`, `'playbooks'`, or `'signals'`), `subject_id text not null`, `input_hash text not null`, `answer jsonb not null`, `source text not null` (`'live'` or `'precomputed'`), `latency_ms integer`, `created_at timestamptz not null default now()`, `demo_seed boolean`. Indexed on `(kind, subject_id, created_at desc)` (`jev_answers_key_idx`).

### `schema_migrations`

Records one-time idempotent data migrations (`name text primary key`), including `demo_provenance_v1` and `renovation_demo_packages_v1`.

### `layout_plans` and `unit_layouts`

CAD floor-plan and unit-mapping tables (`server/db/schema.sql`, `server/db/index.ts`):

- `layout_plans`: `name text primary key`, `plan jsonb not null` (parsed room polygons and doors from `@mortar/core/cad`), `filename text not null`, `uploaded_at timestamptz not null default now()`.
- `unit_layouts`: `id bigint generated always as identity primary key`, `source text not null` (`'settings'` or `'site-plan'`), `block text`, `from_unit text`, `to_unit text`, `unit text`, `layout text not null`. Rows with `source = 'settings'` store block and unit-number range rules; rows with `source = 'site-plan'` store per-unit mappings parsed from a site-plan DXF.

### `renovation_packages`

Renovation packages configured by a Manager in Settings (`server/db/schema.sql`): `id text primary key`, `name text not null`, `price_rm integer not null check (price_rm >= 0)`, `pack_id text not null`, `finish_id text not null` (referencing entries in `frontend/public/interior/manifest.json`). On initial schema creation, `renovation_demo_packages_v1` seeds `RP-1` (`Scandi Light`, RM 38,000) and `RP-2` (`Modern Warm`, RM 45,000) once.

### `flow_records`

The simple booking flow's own notes (`server/src/flow/routes.ts`, `server/db/flow.ts`), read through the flow routes and never the snapshot:

| Column       | Type          | Meaning                                                                                                                                                                                                         |
| ------------ | ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`         | `text`        | Primary key (`FL-*`).                                                                                                                                                                                           |
| `booking_id` | `text`        | `references bookings (id) on delete cascade`.                                                                                                                                                                   |
| `kind`       | `text`        | Constrained to `'bank_draft'`, `'offer'`, `'offer_decision'`, `'spa_draft_review'`, `'espa_details'`, `'espa_tick'`, `'buyer_ready'`, `'signer_signed'`, `'signer_unticked'`, `'option'`, `'option_confirmed'`. |
| `data`       | `jsonb`       | The record by kind (below); `not null default '{}'`.                                                                                                                                                            |
| `created_at` | `timestamptz` | When the record was made.                                                                                                                                                                                       |
| `created_by` | `text`        | Staff member who made it.                                                                                                                                                                                       |
| `demo_seed`  | `boolean`     | Copied from the booking on insert (`false` by default).                                                                                                                                                         |
| `seq`        | `bigint`      | Storage order (`generated always as identity`); equal times keep insert order.                                                                                                                                  |

Indexed on `(booking_id, kind, created_at)` (`flow_records_booking_idx`). `data` holds, by kind:

- `bank_draft`: `bank`, `banker` and `bankerEmail` (the banker company contact).
- `offer`: `bank`, `amountRm`, `ratePct`, `monthlyRm`, `acceptBy`, `nameUnit`, `documentId`, `aiRead`, `source` and `receivedAt` for a `FlowOffer`; a staff edit is a new row whose `data` also carries `replaces` with the older offer id, and the older row stays stored.
- `offer_decision`: `offerId`, `choice`, `until` and `note`.
- `spa_draft_review`: `verdict` (`approved`, `sent_back` or `resent`) and `note`.
- `espa_tick`: `key` (one of the 11 detail keys), `ticked`, `by` (`mortar` or `person`), `documentId`, `requested`, `prev` (the key's tick state before this write, or null), `prevDetailsId` (the `espa_details` row that held the value before) and, on an undo, `isUndo`. It never holds a value. The newest tick of a key decides its state: no value is `not_found` (or `requested`), a value with a tick or no tick is `ticked`, a value with `ticked: false` is `todo`. Undo reads the earlier value from `prevDetailsId`.
- `espa_details`: `buyer` (`address`, `postcode`, `city`, `state`, `country`, `citizenship`, `race`) and `witness` (`name`, `ic`, `mobile`, `email`).
- `buyer_ready`: `by` (staff member who confirmed the buyer completed iDsaya setup).
- `signer_signed`: `who` (`'buyer'`, `'buyer_witness'`, or `'developer'`), `on` (`IsoDate`), `source` (`'ticked'`), and `by`.
- `signer_unticked`: `who` (`'buyer'`, `'buyer_witness'`, or `'developer'`) and `by`.
- `option`: `paidSen` (integer or `null`), `slipDocumentIds` (`string[]`), `slipDate` (`IsoDate` or `null`), `reference` (string or `null`, with digit runs of 6 or more masked before storage), `endsOn` (`IsoDate` or `null`), and `by` (staff member who wrote the snapshot). Every write (slip upload, hand edit, or end-date update) appends a complete snapshot copied from the latest `option` record plus the change.
- `option_confirmed`: `optionId` (the confirmed `option` record ID), `paidSen` (integer sen confirmed), and `by` (Sales Admin or Manager who confirmed). The deposit counts as confirmed while the latest `option_confirmed.paidSen` matches the latest `option` record's `paidSen`.

Kinds other than `espa_details` and `option` hold only ids, numbers, dates, enums and short staff notes (never draft text or document text); `espa_details` holds buyer address, citizenship, race, and witness contact and identity details, and `option` holds masked `reference` strings (treated as potential personal data, never logged or returned in errors). Race and citizenship are never sent to any AI or logged, and sensitive `espa_details` values (`address`, `postcode`, `citizenship`, `race`, `witness.name`, `witness.ic`, `witness.mobile`, `witness.email`) are added as known values across AI masking paths and omitted from server errors and logs. Insert copies the booking's `demo_seed`, so Delete Demo Data removes a demo booking's flow rows with the booking, visitor work on a demo booking included. A flow row counts as activity for a booking delete: `deleteBooking` and `undoImport` (`server/db/index.ts`) refuse while one exists for the booking.

### OAuth tables

MCP sign-in state (`server/db/oauth.ts`). Codes and tokens are stored as SHA-256 hashes. Turning sign-in on or off writes `connection_events` with kind `mcp_sign_in`. `bun run db:reset` empties these tables; Delete Demo Data leaves them.

| Table            | Holds                                                                                                                    |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `oauth_clients`  | Registered apps: `name`, `redirects`, `refresh` and `created_at`.                                                        |
| `oauth_requests` | Pending authorization requests: validated `params`, `expires_at` (10 minutes) and `decided_at`.                          |
| `oauth_grants`   | One per Allow: `client_id`, `profile_id`, `resource`, `scope`, `connected_at`, `last_used_at` and `revoked_at`.          |
| `oauth_codes`    | Code `hash`, `grant_id`, `redirect_uri`, PKCE `challenge`, `expires_at` (60 seconds) and `used_at`.                      |
| `oauth_tokens`   | Token `hash`, `grant_id`, `kind` (`access` or `refresh`), `expires_at` and `used_at` (set when a refresh token rotates). |

## Locks and snapshot caching

`createDatabase` (`server/db/index.ts`) coordinates concurrent writes with PostgreSQL transaction advisory locks and row locks:

- `20261214`: Serializes OAuth client registration so the 1,000-client cap holds.
- `20_260_917`: Weekly forecast model refresh lock (`forecastModel`) and demo reset coordination.
- `IMPORT_LOCK` (`20_260_918`): Serializes `importBookings` so concurrent imports never collide on unit reservations or `BK-nnnn` IDs.
- `MESSAGE_LOCK` (`20_260_919`, keyed with `hashtext(messageId)`): Serializes `replaceProposal` per message.
- `BOOKING_APPLICATIONS_LOCK` (`20_260_920`, keyed with `hashtext(bookingId)`): Prevents duplicate undecided applications to the same bank.
- `RENOVATION_LOCK` (`20_260_921`) and `LAYOUTS_LOCK` (`20_260_922`): Serialize full-table replacements of `renovation_packages` and `unit_layouts`.
- `20260927` (keyed with `hashtext` of booking, action, role, and owner): Deduplicates open tasks and manager flags.

`createDatabase` wraps all methods in `forgetOnWrite` (`server/db/snapshot-cache.ts`). Every read method listed in `SNAPSHOT_READS` preserves the shared 10-second (`SNAPSHOT_TTL_MS`) snapshot cache; every other method drops it on completion, and raw SQL writers (`addDemoData`, `deleteDemoData`) call `db.forgetSnapshot()` explicitly. `server/src/app.ts` also caches serialized `scopeSnapshot` JSON bodies per built snapshot and profile ID (`cacheBodies`).

## Event model and evidence lifecycle

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="../assets/diagrams/event-lifecycle-dark.svg" />
    <img src="../assets/diagrams/event-lifecycle-light.svg" alt="How an update becomes a fact. An update Mortar AI read starts as provisional. A person confirms it, or staff record one by hand, and it becomes confirmed, which moves the booking's stage. A confirmed event can be disputed, which stalls the case. A dismissed proposal, or an event replaced by later evidence, is superseded and kept for audit." width="100%" />
  </picture>
</p>

Events represent facts observed on one of three parallel tracks: `'sales'`, `'loan'`, or `'legal'`. Every event maintains an explicit verification state (`EvidenceStatus`):

- `confirmed`: Verified by authorized staff, auto-applied from a sure document match (`source: 'document'`), or emitted by baseline generation. Only confirmed events advance the booking funnel stage (`summarizeCases` in `packages/core/src/sim/cases.ts`).
- `provisional`: Unverified proposal emitted by Jev message extraction (`source: 'jev'`) or uncertain document reading (`source: 'document'`). Provisional events appear on case pages for human confirmation.
- `disputed`: Contested by staff during review. Disputed events do not advance case state and raise `Disputed Evidence Awaits Review` on open cases; other confirmed evidence can still advance the case.
- `superseded`: Dismissed during review, replaced by a re-extraction of the same message, or undone from an automatic document update (`undoDocumentEvent`). Superseded events remain in the ledger for auditability without influencing case state.

Only a pending proposal (`source` in `'jev'` or `'document'`, `status` in `'provisional'` or `'disputed'`) may be reviewed (`isPendingProposal` in `server/src/app.ts`). `db.reviewEvent` checks this under booking and event `for update` locks and throws `EventSettledError` (`409`) if the proposal already settled. Every review or document undo appends a record to `event_reviews` (`from_status`, `to_status`, `reviewer`, `at`). When a proposal with a `source_document_id` is dismissed (`to_status = 'superseded'`), `reviewEvent` sets `documents.booking_id = null` and `unlinked_at` to wall-clock now so the 72-hour unlinked purge clock restarts.
