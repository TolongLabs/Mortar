/**
 * Demo data actions: `applySchema` runs `schema.sql` idempotently; `addDemoData`
 * inserts the canonical demo dataset in one transaction, the generator's 140
 * bookings, the story fixtures, the playbooks and the precomputed Jev cache,
 * then writes `meta`. The server boots empty; the Settings action calls this.
 */
import { SQL } from 'bun'
import {
  DEFAULT_PROJECT_SETTINGS,
  DEFAULT_SEED,
  DEMO_PROFILES,
  PLAYBOOKS,
  STORIES,
  seededLoanReadiness,
  demoDatasetAt,
  demoPaperEvents,
  demoShiftDays,
  shiftStoryDates,
  proposalFromExtraction,
  simNow,
  summarizeCases,
  todayInMalaysia,
  unitKey,
  uniqueUnits
} from '@mortar/core'
import { parseFloorPlan } from '@mortar/core/cad'
import type { CaseEvent, Extraction, IsoDate, JevCacheEntry, Message, SimulationMeta, StoryFixture } from '@mortar/core'
import { QUESTION_VERSION, extractJob, jevInputHash, nextActionJob, signalsJob } from '@mortar/jev'
import { newId } from '../src/util'
import { createChatStore } from './chats'
import { createDatabase, LAYOUTS_LOCK } from './index'
import { rowToMessage } from './mappers'

const SCHEMA_PATH = new URL('./schema.sql', import.meta.url)
const JEV_CACHE_PATH = new URL('../fixtures/jev-cache.json', import.meta.url)

/**
 * Applies `schema.sql`; safe to run on every boot (`create table if not exists`). Each boot also deletes the
 * saved threads past their unused days, so no timer has to wake the database for it.
 */
export async function applySchema(sql: SQL): Promise<void> {
  await sql.unsafe(await Bun.file(SCHEMA_PATH).text())
  await createChatStore(sql).purgeUnused(new Date())
}

/** `server/fixtures/jev-cache.json`, written by `bun run jev:precompute`; absent is fine. */
async function readJevCacheEntries(): Promise<JevCacheEntry[]> {
  const file = Bun.file(JEV_CACHE_PATH)
  if (!(await file.exists())) return []
  const parsed: unknown = await file.json()
  return Array.isArray(parsed) ? (parsed as JevCacheEntry[]) : []
}

/** Postgres array literal for `text[]` writes; tags carry arbitrary prose. */
function textArray(values: string[]): string {
  const quoted = values.map((v) => `"${v.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`)
  return `{${quoted.join(',')}}`
}

/**
 * The made-up floor plans and the units that use them, so the Sales Chart can walk into any unit. Plans or unit ranges
 * already in Mortar are a Manager's, and stay as they are.
 */
async function addFloorPlans(tx: SQL): Promise<void> {
  await tx`select pg_advisory_xact_lock(${LAYOUTS_LOCK})`
  const had = await tx`select exists(select 1 from layout_plans) or exists(select 1 from unit_layouts) as had`
  if (had[0]?.had) return
  for (const name of ['A', 'B']) {
    const filename = `layout-${name.toLowerCase()}.dxf`
    const plan = parseFloorPlan(await Bun.file(new URL(`../fixtures/layouts/${filename}`, import.meta.url)).text())
    await tx`insert into layout_plans (name, plan, filename) values (${name}, ${JSON.stringify(plan)}::text::jsonb, ${filename})`
  }
  for (const block of DEFAULT_PROJECT_SETTINGS.blocks!) {
    // B has two bedrooms, as most units do, and A has three.
    await tx`insert into unit_layouts (source, block, from_unit, to_unit, layout)
      values ('settings', ${block}, '01', '08', 'B'), ('settings', ${block}, '09', '12', 'A')`
  }
}

/** A story booking's unit is already held by an open visitor booking. */
export class DemoUnitConflictError extends Error {
  constructor(readonly unit: string) {
    super(`unit ${unit} is already held by an open booking; resolve it, then press Add Demo Data again`)
  }
}

/**
 * Fixture messages whose cached extraction proposes an event (and no event
 * already carries the message id) get a provisional `jev` event.
 */
/** The story bookings with their demo Loan Readiness answers. */
const storyBookings = (stories: StoryFixture[]) =>
  stories.map((s) => ({ ...s.booking, ...seededLoanReadiness(s.booking.id, s.applications) }))

/**
 * Jev's saved answers are matched by a hash of what they were asked about, and the dates are part of it.
 * The demo was moved by a pure shift, so each saved answer still describes the same case; its hash is
 * recomputed on the moved data (the way the snapshot does) and its text is kept. No AI call is made.
 */
async function rematchSavedAnswers(sql: SQL, tx: SQL, entries: JevCacheEntry[], referenceDate: IsoDate): Promise<void> {
  const data = await createDatabase(sql).caseData(tx)
  const summaries = new Map(summarizeCases(data, referenceDate).map((s) => [s.bookingId, s]))
  const byId = new Map<string, Message>()
  const byBooking = new Map<string, Message[]>()
  for (const row of await tx`select * from messages order by sent_at, id`) {
    const m = rowToMessage(row)
    byId.set(m.id, m)
    byBooking.set(m.bookingId, [...(byBooking.get(m.bookingId) ?? []), m])
  }
  for (const e of entries) {
    const messages = byBooking.get(e.subjectId) ?? []
    let state: unknown
    let version: number
    if (e.kind === 'next_action') {
      const summary = summaries.get(e.subjectId)
      if (!summary) continue
      state = nextActionJob({ summary, recentMessages: messages }).state
      version = QUESTION_VERSION.next_action
    } else if (e.kind === 'signals') {
      if (!summaries.has(e.subjectId)) continue
      state = signalsJob({ bookingId: e.subjectId, messages }).state
      version = QUESTION_VERSION.signals
    } else if (e.kind === 'extract') {
      const message = byId.get(e.subjectId)
      const summary = message && summaries.get(message.bookingId)
      if (!summary) continue
      state = extractJob({ message, summary }).state
      version = QUESTION_VERSION.extract
    } else continue
    await tx`update jev_answers set input_hash = ${jevInputHash(e.kind, state as never, version)}
      where kind = ${e.kind} and subject_id = ${e.subjectId} and demo_seed`
  }
}

/** `at` is the one instant the seed day and its time of day both come from; `seedDay` overrides the day. */
export async function addDemoData(sql: SQL, seedDay?: IsoDate, at: Date = new Date()): Promise<SimulationMeta> {
  const referenceDate = seedDay ?? todayInMalaysia(at)
  // The demo as written for 18 September, every date moved up to the seed day: a pure shift.
  const dataset = demoDatasetAt(referenceDate)
  const stories = shiftStoryDates(STORIES, referenceDate)
  const resetAt = simNow(referenceDate, at)

  const bookings = [...dataset.bookings, ...storyBookings(stories)]
  const applications = [...dataset.applications, ...stories.flatMap((s) => s.applications)]
  const messages = stories.flatMap((s) => s.messages)
  const generatedEvents = [...dataset.events, ...stories.flatMap((s) => s.events)]
  const events = [
    ...generatedEvents,
    ...demoPaperEvents({ bookings, applications, events: generatedEvents }, referenceDate)
  ]

  const cacheEntries = await readJevCacheEntries()
  const extractionByMessage = new Map(
    cacheEntries.filter((e) => e.kind === 'extract').map((e) => [e.subjectId, e.answer as Extraction])
  )
  const summaryByBooking = new Map(
    summarizeCases({ bookings, applications, events, tasks: [] }, referenceDate).map((s) => [s.bookingId, s])
  )
  const messageIdsWithEvents = new Set(events.map((e) => e.messageId).filter((id) => id != null))

  const proposals: CaseEvent[] = []
  for (const message of messages) {
    const extraction = extractionByMessage.get(message.id)
    const summary = summaryByBooking.get(message.bookingId)
    if (!extraction || !summary || messageIdsWithEvents.has(message.id)) continue
    const proposal = proposalFromExtraction(
      extraction,
      message,
      summary,
      applications.filter((a) => a.bookingId === message.bookingId)
    )
    if (proposal) proposals.push({ ...proposal, id: newId('EV'), recordedAt: resetAt })
  }

  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(20_260_917)`
    await tx`select pg_advisory_xact_lock(20_260_918)`
    await tx`delete from meta where key = 'forecast_model_v1'`
    const seeded = await tx`select exists(select 1 from bookings where demo_seed) as seeded`
    if (seeded[0]?.seeded) return
    // Units held by open visitor bookings (no confirmed cancelled/lapsed/spa_signed). Raw strings,
    // so a held unit written differently from the demo layout is matched by `unitKey` below.
    const heldRows = await tx`select b.project, b.unit from bookings b
      where not b.demo_seed and not exists (select 1 from events e where e.booking_id = b.id
        and e.status = 'confirmed' and e.kind in ('cancelled', 'lapsed', 'spa_signed'))`
    const held = new Set(
      heldRows.map((r: { project: unknown; unit: unknown }) => unitKey(String(r.project), String(r.unit)))
    )
    const story = storyBookings(stories)
    const clash = story.find((b) => held.has(unitKey(b.project, b.unit)))
    if (clash) throw new DemoUnitConflictError(clash.unit)
    const reserved = dataset.bookings.filter((b) => held.has(unitKey(b.project, b.unit))).map((b) => b.unit)
    const placed = uniqueUnits(dataset.bookings, DEFAULT_PROJECT_SETTINGS, [...reserved, ...story.map((b) => b.unit)])
    // The demo bookings sit in the demo layout, so seeding restores it.
    await tx`insert into meta (key, value) values ('project_settings', ${JSON.stringify(DEFAULT_PROJECT_SETTINGS)}::text::jsonb)
      on conflict (key) do update set value = excluded.value`
    await addFloorPlans(tx)
    // Multi-row inserts: one round trip per chunk instead of one per row.
    const chunks = <T>(rows: T[]) => {
      const out: T[][] = []
      for (let i = 0; i < rows.length; i += 500) out.push(rows.slice(i, i + 500))
      return out
    }
    for (const chunk of chunks(
      [...placed, ...story].map((b) => ({
        id: b.id,
        project: b.project,
        unit: b.unit,
        price_rm: b.priceRm,
        booking_date: b.bookingDate,
        // Synthetic creation times follow the fixture's original recorded booking event.
        created_at: events.find((e) => e.bookingId === b.id && e.kind === 'booked')?.recordedAt ?? null,
        buyer: b.buyer,
        sales_owner: b.salesOwner,
        loan_owner: b.loanOwner,
        legal_firm: b.legalFirm,
        financing: b.financing ?? null,
        bank_applied: b.bankApplied ?? null,
        pre_approval: b.preApproval ?? null,
        bumiputera: b.bumiputera ?? null,
        demo_seed: true
      }))
    )) {
      await tx`insert into bookings ${tx(chunk)}`
    }
    for (const chunk of chunks(
      applications.map((a) => ({ id: a.id, booking_id: a.bookingId, bank: a.bank, banker: a.banker, demo_seed: true }))
    )) {
      await tx`insert into loan_applications ${tx(chunk)}`
    }
    for (const chunk of chunks(
      messages.map((m) => ({
        id: m.id,
        booking_id: m.bookingId,
        sender_role: m.senderRole,
        sender_name: m.senderName,
        language: m.language,
        sent_at: m.sentAt,
        body: m.body,
        origin: m.origin,
        demo_seed: true
      }))
    )) {
      await tx`insert into messages ${tx(chunk)}`
    }
    for (const chunk of chunks(
      [...events, ...proposals].map((e) => ({
        id: e.id,
        booking_id: e.bookingId,
        application_id: e.applicationId,
        track: e.track,
        kind: e.kind,
        occurred_at: e.occurredAt,
        recorded_at: e.recordedAt,
        reported_by: e.reportedBy,
        verified_by: e.verifiedBy,
        status: e.status,
        source: e.source,
        message_id: e.messageId,
        document: e.document,
        note: e.note,
        demo_seed: true
      }))
    )) {
      await tx`insert into events ${tx(chunk)}`
    }
    const uploaderId = (name: string) => {
      const profile = DEMO_PROFILES.find((p) => p.name === name)
      if (!profile) throw new Error(`story paper reported by ${name}, who has no profile`)
      return profile.id
    }
    // A story paper a person uploaded (source 'staff') is a stored made-up PDF (scripts/make-document-fixtures.mjs), kept the way an upload
    // keeps it (documents + document_files), so the flow attaches it to the bank email.
    for (const e of stories.flatMap((st) => st.events).filter((ev) => ev.source === 'staff' && ev.document)) {
      const bytes = new Uint8Array(
        await Bun.file(new URL(`../fixtures/whatsapp/${e.document}.typed.pdf`, import.meta.url)).arrayBuffer()
      )
      const id = `DOC-${e.id.slice(3)}`
      await tx`insert into documents ${tx({
        id,
        booking_id: e.bookingId,
        file_name: `${e.document}.pdf`,
        mime: 'application/pdf',
        size: bytes.length,
        sha256: new Bun.CryptoHasher('sha256').update(bytes).digest('hex'),
        uploaded_by: e.reportedBy,
        uploaded_by_id: uploaderId(e.reportedBy),
        uploaded_at: e.occurredAt,
        doc_type: e.document,
        demo_seed: true
      })}`
      await tx`insert into document_files (document_id, bytes) values (${id}, ${bytes})`
      await tx`update events set source_document_id = ${id} where id = ${e.id}`
    }
    for (const chunk of chunks(
      PLAYBOOKS.map((p) => ({
        id: p.id,
        title: p.title,
        situation: p.situation,
        evidence: p.evidence,
        action: p.action,
        rationale: p.rationale,
        limits: p.limits,
        outcome: p.outcome,
        author: p.author,
        reviewer: p.reviewer,
        reviewed_on: p.reviewedOn,
        status: p.status,
        tags: textArray(p.tags),
        demo_seed: true
      }))
    )) {
      await tx`insert into playbooks ${tx(chunk)}`
    }
    for (const chunk of chunks(
      cacheEntries.map((e) => ({
        kind: e.kind,
        subject_id: e.subjectId,
        input_hash: e.inputHash,
        answer: e.answer,
        source: 'precomputed' as const,
        latency_ms: e.latencyMs,
        demo_seed: true
      }))
    )) {
      await tx`insert into jev_answers ${tx(chunk)}`
    }
    // Keep the display time in the simulation's fixed reference timeline.
    await tx`insert into meta (key, value) values
      ('seed', to_jsonb(${DEFAULT_SEED}::int)),
      ('referenceDate', to_jsonb(${referenceDate}::text)),
      ('resetAt', to_jsonb(${resetAt}::text)),
      ('resetAtWall', to_jsonb(${new Date().toISOString()}::text))
      on conflict (key) do update set value = excluded.value`
    if (demoShiftDays(referenceDate) !== 0) await rematchSavedAnswers(sql, tx, cacheEntries, referenceDate)
  })

  return { seed: DEFAULT_SEED, referenceDate, resetAt }
}

/**
 * Removes the demo dataset and nothing else: every demo booking with the rows
 * attached to it (applications, messages, events, their reviews, tasks and the
 * Jev answers about them), the demo playbooks, the demo `meta` keys and every
 * saved thread, whoever wrote it and whatever it is about. Bookings a visitor
 * added, and every record attached to one, are untouched. Work
 * a visitor did *on* a demo booking goes with the demo case, so Add Demo Data
 * can restore the whole dataset afterwards.
 *
 * `includeAdded` is for `bun run db:reset --include-added` and the tick box in Settings: it also removes the
 * bookings a visitor added, signed ones included, with everything on them, their removal traces, and the import
 * rows that keep their numbers from being reused. `MORTAR_DEMO_RESET=off` keeps it off a real-data server.
 */
export async function deleteDemoData(sql: SQL, { includeAdded = false } = {}): Promise<void> {
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(20_260_917)`
    if (includeAdded) {
      // No import may land between the delete's steps, and an undo locks its import before its bookings.
      await tx`select pg_advisory_xact_lock(20_260_918)`
      await tx`select id from imports order by id for update`
    }
    // Bookings before threads, as every other delete takes them. A thread is a working note that may quote demo
    // cases anywhere in its text, so all of them go, in ID order, before a booking's delete can cascade into one.
    await tx`select id from bookings where demo_seed or ${includeAdded} order by id for update`
    if (includeAdded) {
      // Marked as demo rows first, so every delete below takes them with the records on them.
      await tx`update bookings set demo_seed = true where not demo_seed`
      await tx`delete from imports`
      await tx`delete from booking_removals`
    }
    const threads = await tx`select id from assistant_chats order by id for update`
    if (threads.length > 0)
      await tx`delete from assistant_chats where id in ${tx(threads.map((r: { id: string }) => r.id))}`
    // Jev answers and reviews first: they key off ids the deletes below remove.
    // A visitor's own message or update on a demo booking cascades away with
    // it, so its answers and reviews are matched by booking, not by flag.
    await tx`delete from jev_answers where demo_seed
      or subject_id in (select id from bookings where demo_seed)
      or subject_id in (select m.id from messages m join bookings b on b.id = m.booking_id where b.demo_seed)
      or subject_id in (select e.id from events e join bookings b on b.id = e.booking_id where b.demo_seed)`
    await tx`delete from event_reviews where event_id in
      (select e.id from events e join bookings b on b.id = e.booking_id where b.demo_seed)`
    // Documents of demo bookings go with them (bytes cascade); a visitor's own unmatched upload stays.
    await tx`delete from documents where demo_seed
      or booking_id in (select id from bookings where demo_seed)
      or waiting_booking_id in (select id from bookings where demo_seed)`
    await tx`delete from events where demo_seed`
    await tx`delete from messages where demo_seed`
    await tx`delete from tasks where booking_id in (select id from bookings where demo_seed)`
    await tx`delete from loan_applications where booking_id in (select id from bookings where demo_seed)`
    await tx`delete from intake_rejects where booking_id in (select id from bookings where demo_seed)`
    await tx`delete from bookings where demo_seed`
    await tx`delete from playbooks where demo_seed`
    // Every profile's last visit, so each gets a brief of the data added next.
    await tx`delete from brief_visits`
    // Only the four keys Add Demo Data writes; any other key is the app's.
    await tx`delete from meta where key in ('seed', 'referenceDate', 'resetAt', 'resetAtWall')`
    await tx`delete from meta where key = 'forecast_model_v1'`
  })
}

/**
 * `bun run db:reset`: the schema, then the demo exactly as seeded. Demo data
 * is deleted first, so work a visitor added to a demo booking goes too;
 * Add Demo Data alone does nothing while demo rows exist. A booking a visitor
 * added stays unless `includeAdded` is set.
 */
export async function resetDemoData(
  sql: SQL,
  referenceDate?: IsoDate,
  options?: { includeAdded?: boolean }
): Promise<SimulationMeta> {
  await applySchema(sql)
  await sql`truncate intake_rejects, intake_deliveries, intake_senders`
  await sql`truncate oauth_clients, oauth_requests, oauth_grants, oauth_codes, oauth_tokens`
  await sql`delete from meta where key = 'mcp_sign_in'`
  await deleteDemoData(sql, options)
  return addDemoData(sql, referenceDate)
}
