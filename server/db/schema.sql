-- Mortar database schema; mirrors packages/core/src/types.ts (camelCase there,
-- snake_case here). The server applies it idempotently on boot and on reset.
-- Insert order for seeding: bookings, loan_applications, messages, events,
-- playbooks, tasks, jev_answers, meta. `imports` starts empty.

create table if not exists meta (
  key text primary key,
  value jsonb not null
);

create table if not exists bookings (
  id text primary key,
  project text not null,
  unit text not null,
  price_rm integer not null,
  booking_date date not null,
  buyer jsonb not null,
  sales_owner text not null,
  loan_owner text not null,
  legal_firm text not null,
  demo_seed boolean not null default false
);
alter table bookings add column if not exists demo_seed boolean not null default false;
-- Do not mark legacy bookings as newly created when applying the migration.
alter table bookings add column if not exists created_at timestamptz;
-- Optional Loan Readiness answers given at booking.
alter table bookings add column if not exists financing text;
alter table bookings add column if not exists bank_applied text;
alter table bookings add column if not exists pre_approval text;
-- Sample-data mark on demo bookings, read by the Forecast's Bumiputera counts.
alter table bookings add column if not exists bumiputera boolean;

create table if not exists loan_applications (
  id text primary key,
  booking_id text not null references bookings (id) on delete cascade,
  bank text not null,
  banker text not null,
  demo_seed boolean not null default false
);
alter table loan_applications add column if not exists demo_seed boolean not null default false;
create index if not exists loan_applications_booking_idx on loan_applications (booking_id);

create table if not exists messages (
  id text primary key,
  booking_id text not null references bookings (id) on delete cascade,
  sender_role text not null check (sender_role in ('buyer', 'banker', 'solicitor', 'sales_agent')),
  sender_name text not null,
  language text not null check (language in ('en', 'ms', 'zh', 'mixed')),
  sent_at timestamptz not null,
  body text not null,
  origin text not null check (origin in ('fixture', 'live')),
  demo_seed boolean not null default false
);
alter table messages add column if not exists demo_seed boolean not null default false;
create index if not exists messages_booking_idx on messages (booking_id);

-- The order events were stored in. Two updates recorded for the same moment (a
-- back-dated day's noon, say) keep the order they were entered in; no
-- timestamp can do that, since the demo clock's time of day wraps at midnight.
create sequence if not exists events_seq;
create table if not exists events (
  id text primary key,
  booking_id text not null references bookings (id) on delete cascade,
  application_id text references loan_applications (id) on delete cascade,
  track text not null check (track in ('sales', 'loan', 'legal')),
  kind text not null,
  occurred_at timestamptz not null,
  recorded_at timestamptz not null,
  reported_by text not null,
  verified_by text,
  status text not null check (status in ('confirmed', 'provisional', 'disputed', 'superseded')),
  source text not null check (source in ('generator', 'story', 'staff', 'jev', 'document')),
  message_id text references messages (id) on delete set null,
  document text,
  note text,
  seq bigint not null default nextval('events_seq'),
  demo_seed boolean not null default false
);
alter table events add column if not exists demo_seed boolean not null default false;
-- The desk a passed_to event hands the case to; null on every other event.
alter table events add column if not exists target_desk text;
-- Numbers existing rows in storage order, once.
alter table events add column if not exists seq bigint not null default nextval('events_seq');
alter sequence events_seq owned by events.seq;
create index if not exists events_booking_idx on events (booking_id, occurred_at);
create index if not exists events_message_idx on events (message_id);
create index if not exists events_application_idx on events (application_id);

-- 'document' joins the sources once, on databases made before Upload A Document.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'events_source_check'
      and conrelid = 'events'::regclass and pg_get_constraintdef(oid) like '%document%') then
    alter table events drop constraint if exists events_source_check;
    alter table events add constraint events_source_check
      check (source in ('generator', 'story', 'staff', 'jev', 'document'));
  end if;
end $$;

-- A booking document (docs/TRD.md, Data Retention). Metadata only: the bytes live
-- in `document_files`, so no list or snapshot query can carry them by accident.
-- `booking_id` is null while the file is unmatched (visible to its uploader and
-- Managers only); a stub row (`removed_at`) outlives its deleted bytes.
create table if not exists documents (
  id text primary key,
  booking_id text references bookings (id) on delete cascade,
  file_name text not null,
  mime text not null,
  size integer not null,
  sha256 text not null,
  uploaded_by text not null,
  uploaded_by_id text not null,
  uploaded_at timestamptz not null,
  method text,
  doc_type text,
  auto_event_id text,
  auto_applied_at timestamptz,
  undone_at timestamptz,
  undone_by text,
  dismissed_at timestamptz,
  removed_at timestamptz,
  unlinked_at timestamptz,
  demo_seed boolean not null default false
);
create index if not exists documents_booking_idx on documents (booking_id);
create index if not exists documents_unlinked_idx on documents (uploaded_at) where booking_id is null and removed_at is null;
create index if not exists documents_sha256_idx on documents (sha256) where booking_id is not null and removed_at is null;
-- A paper that came before the step it belongs to: kept on its booking and read again once that step lands.
alter table documents add column if not exists waiting_booking_id text references bookings (id) on delete set null;
alter table documents add column if not exists waiting_for text;
create index if not exists documents_waiting_idx on documents (waiting_booking_id) where waiting_booking_id is not null;
create table if not exists document_files (
  document_id text primary key references documents (id) on delete cascade,
  bytes bytea not null
);
alter table events add column if not exists source_document_id text references documents (id) on delete set null;
create index if not exists events_source_document_idx on events (source_document_id) where source_document_id is not null;

-- Every staff review of a Jev proposal (confirm, dispute, dismiss), append-only:
-- who moved which update from what to what, and when. No foreign key, so the
-- trail outlives the event and a reset from an older build can still truncate
-- `events`.
create table if not exists event_reviews (
  id bigint generated always as identity primary key,
  event_id text not null,
  from_status text not null,
  to_status text not null,
  reviewer text not null,
  at timestamptz not null
);
create index if not exists event_reviews_event_idx on event_reviews (event_id, at);

create table if not exists playbooks (
  id text primary key,
  title text not null,
  situation text not null,
  evidence text not null,
  action text not null,
  rationale text not null,
  limits text not null,
  outcome text not null,
  author text not null,
  reviewer text not null,
  reviewed_on date not null,
  status text not null check (status in ('draft', 'approved', 'superseded', 'retired')),
  tags text[] not null default '{}',
  demo_seed boolean not null default false
);
alter table playbooks add column if not exists demo_seed boolean not null default false;

create table if not exists tasks (
  id text primary key,
  booking_id text not null references bookings (id) on delete cascade,
  action text not null,
  title text not null,
  owner_role text not null check (owner_role in ('sales', 'sales_admin', 'loan_admin', 'legal')),
  owner_name text not null,
  due_on date not null,
  status text not null check (status in ('open', 'done', 'cancelled')),
  origin text not null check (origin in ('jev', 'staff')),
  created_at timestamptz not null,
  completed_at timestamptz,
  manager_flagged_by text,
  manager_flagged_at timestamptz,
  result text,
  demo_seed boolean not null default false
);
alter table tasks add column if not exists demo_seed boolean not null default false;
alter table tasks add column if not exists manager_flagged_by text;
-- When the Manager flagged the task: a flag can reuse an open task created earlier.
alter table tasks add column if not exists manager_flagged_at timestamptz;
-- What a task's close-out recorded, in one line: "No answer, try Tuesday".
alter table tasks add column if not exists result text;
create index if not exists tasks_booking_idx on tasks (booking_id);

-- One row per spreadsheet import, so a batch can be undone as a whole while
-- none of its bookings has moved on. An undo keeps the row, stamped with who
-- undid it and when, so every removal leaves a trace (docs/TRD.md, Data Retention).
-- `removed` is that trace's content: each undone booking's id, unit, project,
-- buyer name and price, never its IC or phone, since the row itself is gone.
create table if not exists imports (
  id text primary key,
  source text,
  reported_by text not null,
  created_at timestamptz not null,
  booking_ids text[] not null,
  undone_at timestamptz,
  undone_by text,
  removed jsonb
);
alter table imports add column if not exists undone_at timestamptz;
alter table imports add column if not exists undone_by text;
alter table imports add column if not exists removed jsonb;

-- A minimal, durable trace for an individually removed booking.
create table if not exists booking_removals (
  booking_id text primary key,
  unit text not null,
  project text not null,
  buyer_name text not null,
  price_rm integer not null,
  removed_by text not null,
  removed_at timestamptz not null
);

-- Every Jev answer, live or precomputed. The latest row per key serves as the cache.
create table if not exists jev_answers (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('extract', 'next_action', 'playbooks', 'signals')),
  subject_id text not null,
  input_hash text not null,
  answer jsonb not null,
  source text not null check (source in ('live', 'precomputed')),
  latency_ms integer,
  created_at timestamptz not null default now(),
  demo_seed boolean not null default false
);
alter table jev_answers add column if not exists demo_seed boolean not null default false;

-- One-time provenance migration for the canonical demo already present on older
-- deployments. Imports start at BK-0141, so these booking ids are reserved.
create table if not exists schema_migrations (name text primary key);
do $$
begin
  if not exists (select 1 from schema_migrations where name = 'demo_provenance_v1') then
    update bookings set demo_seed = true where id ~ '^BK-(00(0[1-9]|[1-9][0-9])|0(1[0-3][0-9]|140)|900[1-8])$';
    update loan_applications set demo_seed = true
      where id ~ '^LA-(00(0[1-9]|[1-9][0-9])|0(1[0-3][0-9]|140))-[1-3]$'
        or id ~ '^APP-900[1-8]-[1-3]$';
    update messages set demo_seed = true where origin = 'fixture';
    update events set demo_seed = true where source in ('generator', 'story')
      or (source = 'jev' and message_id in (select id from messages where demo_seed));
    update playbooks set demo_seed = true where id ~ '^PB-0(0[1-9]|1[0-9]|2[0-7])$';
    update jev_answers set demo_seed = true where source = 'precomputed';
    insert into schema_migrations (name) values ('demo_provenance_v1');
  end if;
end $$;
create index if not exists jev_answers_key_idx on jev_answers (kind, subject_id, created_at desc);

-- The webhook address is kept server side only. An MCP key is never stored,
-- only its SHA-256 digest and the four characters used for its hint.
create table if not exists connections (
  kind text primary key check (kind in ('channel', 'mcp', 'slack')),
  secret text not null,
  hint text not null,
  profile_id text,
  updated_at timestamptz not null default now(),
  updated_by text not null
);

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'connections_kind_check'
      and conrelid = 'connections'::regclass and pg_get_constraintdef(oid) like '%slack%') then
    alter table connections drop constraint if exists connections_kind_check;
    alter table connections add constraint connections_kind_check
      check (kind in ('channel', 'mcp', 'slack'));
  end if;
end $$;

-- Connection changes record the actor and action only.
create table if not exists connection_events (
  id bigserial primary key,
  kind text not null,
  action text not null,
  profile_id text not null,
  at timestamptz not null default now()
);

-- Walk-in interiors (C2): one parsed floor plan per layout name, and which layout each unit uses.
-- source 'settings' rows are block + unit-number ranges (block, from_unit, to_unit); 'site-plan' rows are one unit each (unit).
create table if not exists layout_plans (
  name text primary key,
  plan jsonb not null,
  filename text not null,
  uploaded_at timestamptz not null default now()
);
create table if not exists unit_layouts (
  id bigint generated always as identity primary key,
  source text not null check (source in ('settings', 'site-plan')),
  block text,
  from_unit text,
  to_unit text,
  unit text,
  layout text not null
);

-- Walk-in interiors (C4): renovation packages a Manager edits in Settings; a booking may pick one.
-- pack_id / finish_id name entries in frontend/public/interior/manifest.json.
create table if not exists renovation_packages (
  id text primary key,
  name text not null,
  price_rm integer not null check (price_rm >= 0),
  pack_id text not null,
  finish_id text not null
);
alter table bookings add column if not exists renovation_package_id text;
-- Synthetic demo packages, once: a Manager who deletes them is not given them back on restart.
do $$
begin
  if not exists (select 1 from schema_migrations where name = 'renovation_demo_packages_v1') then
    insert into renovation_packages (id, name, price_rm, pack_id, finish_id) values
      ('RP-1', 'Scandi Light', 38000, 'scandi-light', 'scandi-light'),
      ('RP-2', 'Modern Warm', 45000, 'modern-warm', 'modern-warm')
    on conflict do nothing;
    insert into schema_migrations (name) values ('renovation_demo_packages_v1');
  end if;
end $$;

create table if not exists assistant_actions (
  id text primary key,
  kind text not null check (kind in ('propose_add_task', 'propose_complete_task', 'propose_review_update')),
  args jsonb not null,
  booking_id text not null references bookings (id) on delete cascade,
  requested_by text not null,
  channel text not null check (channel in ('web', 'slack')),
  conversation text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'cancelled', 'expired', 'failed')),
  created_at timestamptz not null,
  decided_at timestamptz,
  decided_by text,
  result text
);
create index if not exists assistant_actions_pending_idx
  on assistant_actions (channel, conversation, requested_by) where status = 'pending';

alter table messages add column if not exists channel text not null default 'manual'
  check (channel in ('manual', 'email', 'whatsapp'));

-- A database made before the WhatsApp channel carries the older check.
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'messages_channel_check'
      and conrelid = 'messages'::regclass and pg_get_constraintdef(oid) like '%whatsapp%') then
    alter table messages drop constraint if exists messages_channel_check;
    alter table messages add constraint messages_channel_check
      check (channel in ('manual', 'email', 'whatsapp'));
  end if;
end $$;

create table if not exists intake_senders (
  address text primary key,
  name text not null,
  role text not null check (role in ('buyer', 'banker', 'solicitor', 'sales_agent'))
);

-- Keep only a digest for deduplication, even after a rejection is discarded.
create table if not exists intake_deliveries (message_id text primary key);

create table if not exists intake_rejects (
  id text primary key references intake_deliveries(message_id),
  received_at timestamptz not null default now(),
  address text not null,
  subject varchar(200) not null,
  reason text not null check (reason in ('unknown_sender', 'no_booking', 'too_large'))
);

-- A banker's PDF-only mail that gave no offer is kept as a reject too ('not_read').
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'intake_rejects_reason_check'
      and conrelid = 'intake_rejects'::regclass and pg_get_constraintdef(oid) like '%not_read%') then
    alter table intake_rejects drop constraint if exists intake_rejects_reason_check;
    alter table intake_rejects add constraint intake_rejects_reason_check
      check (reason in ('unknown_sender', 'no_booking', 'too_large', 'not_read'));
  end if;
end $$;

alter table intake_rejects
  add column if not exists booking_id text,
  add column if not exists from_name text,
  add column if not exists held_body text;

create table if not exists slack_links (
  member_id text primary key,
  profile_id text not null
);

create table if not exists oauth_clients (
  id text primary key, name text not null, redirects jsonb not null,
  refresh boolean not null, created_at timestamptz not null default now()
);
create table if not exists oauth_requests (
  id text primary key, client_id text not null references oauth_clients on delete cascade,
  params jsonb not null, expires_at timestamptz not null, decided_at timestamptz
);
create table if not exists oauth_grants (
  id text primary key, client_id text not null references oauth_clients,
  profile_id text not null, resource text not null, scope text not null,
  connected_at timestamptz not null default now(), last_used_at timestamptz, revoked_at timestamptz
);
create index if not exists oauth_grants_client on oauth_grants(client_id);
create table if not exists oauth_codes (
  hash text primary key, grant_id text not null references oauth_grants,
  redirect_uri text not null, challenge text not null, expires_at timestamptz not null, used_at timestamptz
);
create table if not exists oauth_tokens (
  hash text primary key, grant_id text not null references oauth_grants,
  kind text not null check (kind in ('access','refresh')), expires_at timestamptz not null, used_at timestamptz
);

-- The simple booking flow's own notes, one row each: a saved bank draft, an offer, a decision about an
-- offer, a Legal review of the SPA draft. `data` holds ids, numbers, dates, enums and short staff notes
-- only (never draft text, IC or contact details). Read through the flow routes, never the snapshot.
create table if not exists flow_records (
  id text primary key,
  booking_id text not null references bookings (id) on delete cascade,
  kind text not null check (kind in ('bank_draft', 'offer', 'offer_decision', 'spa_draft_review')),
  data jsonb not null default '{}',
  created_at timestamptz not null,
  created_by text not null,
  demo_seed boolean not null default false
);
-- Equal times keep the order the rows were stored in, so the newest offer of a bank is always the last one.
alter table flow_records add column if not exists seq bigint generated always as identity;
create index if not exists flow_records_booking_idx on flow_records (booking_id, kind, created_at);
-- One edit of an offer row only: a second edit made from the same current row cannot also land.
create unique index if not exists flow_records_replaces_idx on flow_records ((data->>'replaces')) where kind = 'offer' and data ? 'replaces';

-- When each profile last opened Today, and where the brief it opened starts.
create table if not exists brief_visits (
  profile_id text primary key,
  since timestamptz not null,
  seen_at timestamptz not null,
  first_visit boolean not null
);

-- Saved Mortar AI threads: working notes of one profile, not a sale record (docs/decisions/0051). One Today
-- thread per profile and Malaysian day, one booking thread per profile and booking. A turn carries the ids
-- of the bookings it depends on; `server/db/chats.ts` deletes the booking's threads and turns with any of them.
create table if not exists assistant_chats (
  id text primary key,
  profile_id text not null,
  day date,
  booking_id text references bookings (id) on delete cascade,
  created_at timestamptz not null,
  updated_at timestamptz not null,
  -- Opening a recent thread or saving a turn. Retention counts from here.
  used_at timestamptz not null,
  constraint assistant_chats_target_check check ((day is not null) <> (booking_id is not null))
);
create unique index if not exists assistant_chats_day_idx on assistant_chats (profile_id, day) where day is not null;
create unique index if not exists assistant_chats_booking_idx on assistant_chats (profile_id, booking_id) where booking_id is not null;
create index if not exists assistant_chats_profile_idx on assistant_chats (profile_id, used_at desc);
create table if not exists assistant_turns (
  id bigint generated always as identity primary key,
  chat_id text not null references assistant_chats (id) on delete cascade,
  question text not null,
  answer text not null,
  status text not null check (status in ('complete', 'stopped', 'cut_short', 'failed')),
  citations jsonb not null default '[]',
  booking_ids text[] not null default '{}',
  -- The proposal cards as sent; their state is read from `assistant_actions`.
  actions jsonb not null default '[]',
  created_at timestamptz not null
);
-- The web page's blocks as drawn, their free text scrubbed like the answer.
alter table assistant_turns add column if not exists blocks jsonb not null default '[]';
-- Up to 3 follow-up questions the model wrote after this answer, scrubbed like the answer.
alter table assistant_turns add column if not exists suggestions jsonb not null default '[]';
create index if not exists assistant_turns_chat_idx on assistant_turns (chat_id, id);
