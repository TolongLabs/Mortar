/**
 * Integration tests against a dedicated test database, named by
 * `TEST_DATABASE_URL` and skipped when it is absent (CI points it at a Postgres
 * service container). They never read `DATABASE_URL`: the server's test
 * script loads `../.env`, which often points at production, and these tests
 * write and delete rows. The suite explicitly adds demo data to an empty test
 * database. It covers `applySchema`, the Add/Delete Demo Data actions,
 * and the round-trip of every writable path in `db/index.ts`; test rows carry
 * `W2TEST-` ids (imported bookings, which take real `BK-nnnn` numbers, carry
 * the `W2TEST Project`; the bank application tests use `CITEST-` ids) and are
 * deleted afterwards.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { SQL } from 'bun'
import { REFERENCE_DATE, summarizeCases, DEFAULT_PROJECT_SETTINGS, PROJECT_NAME, forecast } from '@mortar/core'
import type { Booking, BookingDraft, CaseEvent, Message, Task } from '@mortar/core'
import { resolveLayout } from '@mortar/core/cad'
import { QUESTION_VERSION, jevInputHash, nextActionJob, signalsJob } from '@mortar/jev'
import {
  BookingMovedOnError,
  EventSettledError,
  ImportMovedOnError,
  OpenApplicationError,
  UnitHeldError,
  TaskAssignmentChangedError,
  TaskClosedError,
  createDatabase
} from '../index'
import { addDemoData, applySchema, deleteDemoData, resetDemoData } from '../reset'
import { FORECAST_MODEL_TTL_MS, FORECAST_MODEL_KEY } from '../forecast-model'

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL

// Every query crosses the network to a real database: from CI's runners to the
// Singapore test database, one test's round trips outlast the default 5 s.
setDefaultTimeout(60_000)

describe.skipIf(!TEST_DATABASE_URL)('database integration', () => {
  // Guarded by skipIf: the callback body still runs during collection, so only
  // construct the client when the URL is present.
  const sql = TEST_DATABASE_URL ? new SQL(TEST_DATABASE_URL) : (null as unknown as SQL)
  const db = createDatabase(sql)

  // Demo fixtures are added explicitly; production boot leaves the account empty.
  beforeAll(async () => {
    await applySchema(sql)
    await addDemoData(sql)
  })

  test('lists all holds and only the newest 20 skipped emails', async () => {
    const intake = db.intake!
    const prefix = crypto.randomUUID()
    try {
      for (let i = 0; i < 21; i++) {
        await intake.reject(prefix + 'h' + i, 'demo@example.com', '', 'unknown_sender', {
          bookingId: 'BK-9001',
          fromName: 'Demo',
          body: 'Reply'
        })
        await intake.reject(prefix + 's' + i, 'demo@example.com', '', 'no_booking')
      }
      const { rejects } = await intake.list()
      expect(rejects.filter((r: { id: string }) => r.id.startsWith(prefix + 'h'))).toHaveLength(21)
      expect(rejects.filter((r: { held: boolean }) => !r.held)).toHaveLength(20)
      expect(rejects).not.toContainEqual(expect.objectContaining({ id: prefix + 's0' }))
    } finally {
      await sql`delete from intake_rejects where id like ${prefix + '%'}`
      await sql`delete from intake_deliveries where message_id like ${prefix + '%'}`
    }
  })

  test('one concurrent decision claims the pending action and keeps the audit result', async () => {
    const id = crypto.randomUUID()
    const now = new Date()
    const bookingId = (await db.snapshot()).bookings[0].id
    const scope = { requestedBy: 'manager', channel: 'web' as const, conversation: id }
    const cutoff = new Date(now.getTime() - 600000)
    try {
      await db.actions.insert({
        ...scope,
        id,
        kind: 'propose_add_task',
        bookingId,
        args: { title: 'Call buyer' },
        createdAt: now
      })
      const claim = () => db.actions.decide(id, 'manager', 'approved', now, cutoff)
      expect((await db.actions.decide(id, 'other', 'cancelled', now, cutoff)).status).toBe('forbidden')
      const decisions = await Promise.all([claim(), claim()])
      expect(decisions.map((row) => row.status).sort()).toEqual(['approved', 'used'])
      expect(decisions.find((row) => row.status === 'approved')).toMatchObject({ args: { title: 'Call buyer' } })
      await db.actions.finish(id, false, 'Task closed')
      const [record] = await sql`select status,result,decided_by from assistant_actions where id=${id}`
      expect(record).toMatchObject({ status: 'failed', result: 'Task closed', decided_by: 'manager' })
    } finally {
      await sql`delete from assistant_actions where id=${id}`
    }
  })

  test('a Slack action refuses a web approve and an unlinked approve, then claims once under concurrent approves', async () => {
    const id = crypto.randomUUID()
    const now = new Date()
    const member = 'UW2TEST'
    const bookingId = (await db.snapshot()).bookings[0].id
    const conversation = `T1:${member}`
    const cutoff = new Date(now.getTime() - 600000)
    try {
      await db.slackLinks!.set(member, 'manager')
      await db.actions.insert({
        requestedBy: 'manager',
        channel: 'slack',
        conversation,
        id,
        kind: 'propose_add_task',
        bookingId,
        args: { title: 'Call buyer' },
        createdAt: now
      })
      const [row] = await sql`select channel,conversation,requested_by,status from assistant_actions where id=${id}`
      expect(row).toMatchObject({ channel: 'slack', conversation, requested_by: 'manager', status: 'pending' })
      // A web approve carries no Slack conversation, so the Slack row is forbidden there.
      expect((await db.actions.decide(id, 'manager', 'approved', now, cutoff)).status).toBe('forbidden')
      expect((await sql`select status from assistant_actions where id=${id}`)[0]?.status).toBe('pending')
      // Without the member link, even the Slack approve is refused and claims nothing.
      await db.slackLinks!.set(member, null)
      expect((await db.actions.decide(id, 'manager', 'approved', now, cutoff, conversation)).status).toBe('forbidden')
      expect((await sql`select status from assistant_actions where id=${id}`)[0]?.status).toBe('pending')
      // Linked again, two concurrent Slack approves run once.
      await db.slackLinks!.set(member, 'manager')
      const claim = () => db.actions.decide(id, 'manager', 'approved', now, cutoff, conversation)
      const decisions = await Promise.all([claim(), claim()])
      expect(decisions.map((action) => action.status).sort()).toEqual(['approved', 'used'])
      expect(decisions.find((action) => action.status === 'approved')).toMatchObject({ args: { title: 'Call buyer' } })
    } finally {
      await db.slackLinks!.set(member, null)
      await sql`delete from assistant_actions where id=${id}`
    }
  })

  test('setDueOn checks requester, channel, kind, expiry and status in one statement', async () => {
    const addId = crypto.randomUUID()
    const completeId = crypto.randomUUID()
    const slackId = crypto.randomUUID()
    const expiredId = crypto.randomUUID()
    const now = new Date()
    const cutoff = new Date(now.getTime() - 600000)
    const bookingId = (await db.snapshot()).bookings[0].id
    const baseArgs = {
      bookingId,
      title: 'Call buyer',
      ownerName: 'Nurul Aina',
      ownerRole: 'sales_admin',
      action: 'call_buyer',
      dueOn: '2026-12-23'
    }
    try {
      await db.actions.insert({
        id: addId,
        requestedBy: 'manager',
        channel: 'web',
        conversation: addId,
        kind: 'propose_add_task',
        bookingId,
        args: baseArgs,
        createdAt: now
      })
      await db.actions.insert({
        id: completeId,
        requestedBy: 'manager',
        channel: 'web',
        conversation: completeId,
        kind: 'propose_complete_task',
        bookingId,
        args: { taskId: 'T-1' },
        createdAt: now
      })
      await db.actions.insert({
        id: slackId,
        requestedBy: 'manager',
        channel: 'slack',
        conversation: 'T1:U1',
        kind: 'propose_add_task',
        bookingId,
        args: baseArgs,
        createdAt: now
      })
      await db.actions.insert({
        id: expiredId,
        requestedBy: 'manager',
        channel: 'web',
        conversation: expiredId,
        kind: 'propose_add_task',
        bookingId,
        args: baseArgs,
        createdAt: new Date(cutoff.getTime() - 1000)
      })
      expect((await db.actions.setDueOn('missing', 'manager', '2026-12-25', cutoff)).status).toBe('missing')
      expect((await db.actions.setDueOn(addId, 'other', '2026-12-25', cutoff)).status).toBe('forbidden')
      expect((await db.actions.setDueOn(slackId, 'manager', '2026-12-25', cutoff)).status).toBe('forbidden')
      expect((await db.actions.setDueOn(completeId, 'manager', '2026-12-25', cutoff)).status).toBe('wrong_kind')
      expect((await db.actions.setDueOn(expiredId, 'manager', '2026-12-25', cutoff)).status).toBe('expired')

      const updated = await db.actions.setDueOn(addId, 'manager', '2026-12-25', cutoff)
      expect(updated).toMatchObject({ status: 'updated', args: { ...baseArgs, dueOn: '2026-12-25' } })

      // The person approved a card that still showed the old date: nothing is decided.
      const stale = await db.actions.decide(addId, 'manager', 'approved', now, cutoff, undefined, '2026-12-24')
      expect(stale).toEqual({ status: 'changed' })
      const [waiting] = await sql`select status from assistant_actions where id=${addId}`
      expect(waiting.status).toBe('pending')

      // Concurrent date change and approval: either the update lands first (and approval sees it),
      // or approval wins first (and the update is refused with used). Never a post-approval write.
      const [dueResult, decideResult] = await Promise.all([
        db.actions.setDueOn(addId, 'manager', '2026-12-29', cutoff),
        db.actions.decide(addId, 'manager', 'approved', now, cutoff)
      ])
      expect(decideResult.status).toBe('approved')
      if (dueResult.status === 'updated') {
        expect(decideResult).toMatchObject({ args: { dueOn: '2026-12-29' } })
      } else {
        expect(dueResult.status).toBe('used')
        expect(decideResult).toMatchObject({ args: { dueOn: '2026-12-25' } })
        expect('args' in dueResult).toBe(false)
        const [stored] = await sql`select args from assistant_actions where id=${addId}`
        expect(stored.args.dueOn).toBe('2026-12-25')
      }
      expect((await db.actions.setDueOn(addId, 'manager', '2026-12-30', cutoff)).status).toBe('used')
    } finally {
      await sql`delete from assistant_actions where id in (${addId}, ${completeId}, ${slackId}, ${expiredId})`
    }
  })

  afterAll(async () => {
    await sql`delete from event_reviews where event_id like 'W2TEST-%'`
    await sql`delete from events where booking_id = 'W2TEST-BK'`
    await sql`delete from tasks where booking_id = 'W2TEST-BK'`
    await sql`delete from messages where booking_id = 'W2TEST-BK'`
    await sql`delete from bookings where id = 'W2TEST-BK'`
    await sql`delete from booking_removals where booking_id like 'BK-%' and project = 'W2TEST Project'`
    await sql`delete from imports where id like 'W2TEST-%'`
    await sql`delete from jev_answers where subject_id like 'W2TEST-%'`
    await sql.end()
  })

  test('applySchema creates every table', async () => {
    await applySchema(sql)
    const rows = await sql`select tablename from pg_tables where schemaname = 'public' order by 1`
    const tables = rows.map((r: Record<string, unknown>) => String(r.tablename))
    for (const table of [
      'meta',
      'bookings',
      'loan_applications',
      'messages',
      'events',
      'playbooks',
      'tasks',
      'jev_answers',
      'event_reviews',
      'booking_removals'
    ]) {
      expect(tables).toContain(table)
    }
  })

  test('hasBookings is true once any booking exists', async () => {
    expect(await db.hasBookings()).toBe(true)
  })

  test('project settings and the signed-session secret round-trip through meta', async () => {
    await db.setProjectSettings({ ...DEFAULT_PROJECT_SETTINGS, blocks: ['A', 'B'] })
    expect(await db.getProjectSettings()).toMatchObject({ projectName: PROJECT_NAME, blocks: ['A', 'B'] })
    const first = await db.sessionSecret()
    expect(first).toBeTruthy()
    expect(await db.sessionSecret()).toBe(first)
  })

  test('manager flags persist, deduplicate atomically, and remain on the task history', async () => {
    await sql`insert into bookings (id, project, unit, price_rm, booking_date, buyer, sales_owner, loan_owner, legal_firm)
      select 'W2TEST-FLAG-CASE', project, 'W2TEST-FLAG-UNIT', price_rm, booking_date, buyer, sales_owner, loan_owner, legal_firm
      from bookings where id = 'BK-9001'`
    const task: Task = {
      id: 'W2TEST-FLAG-1',
      bookingId: 'W2TEST-FLAG-CASE',
      action: 'request_document',
      title: 'Manager follow-up',
      ownerRole: 'sales_admin',
      ownerName: 'Nurul Aina',
      dueOn: '2026-09-20',
      status: 'open',
      origin: 'staff',
      createdAt: '2026-09-18T12:00:00+08:00',
      completedAt: null,
      managerFlaggedBy: 'Robert Khoo'
    }
    try {
      const ordinary = await db.insertTask({ ...task, managerFlaggedBy: null })
      const [first, duplicate] = await Promise.all([
        db.flagManagerTask({
          ...task,
          id: 'W2TEST-FLAG-2',
          title: 'Flag existing ordinary task',
          createdAt: '2026-09-18T12:30:00+08:00'
        }),
        db.insertTask({ ...task, id: 'W2TEST-FLAG-3', managerFlaggedBy: null })
      ])
      expect(first.id).toBe(ordinary.id)
      expect(duplicate.id).toBe(first.id)
      expect(first.managerFlaggedBy).toBe('Robert Khoo')
      // The reused task keeps its own creation time; the flag carries when the Manager sent it.
      expect(ordinary.managerFlaggedAt).toBeNull()
      expect(first.createdAt).toBe(ordinary.createdAt)
      expect(first.managerFlaggedAt).toBe('2026-09-18T12:30:00+08:00')
      await db.updateTaskStatus(first.id, 'done', '2026-09-18T13:00:00+08:00')
      expect((await db.snapshot()).tasks.find((candidate) => candidate.id === first.id)?.managerFlaggedBy).toBe(
        'Robert Khoo'
      )
      const rejected = await db
        .flagManagerTask({ ...task, ownerRole: 'legal', ownerName: 'Legal Admin' })
        .catch((e: unknown) => e)
      expect(rejected).toBeInstanceOf(TaskAssignmentChangedError)
    } finally {
      await sql`delete from bookings where id = 'W2TEST-FLAG-CASE'`
    }
  })

  test('one snapshot is shared until a write through the database methods', async () => {
    const first = await db.snapshot()
    expect(await db.snapshot()).toBe(first)
    await db.setProjectSettings({ ...DEFAULT_PROJECT_SETTINGS, blocks: ['A', 'B'] })
    expect(await db.snapshot()).not.toBe(first)
  })

  test('persists weekly rate across stores, refreshes at seven days, and serializes concurrent refreshes', async () => {
    await sql`delete from meta where key = ${FORECAST_MODEL_KEY}`
    let wall = Date.parse('2026-12-15T04:00:00Z')
    const clock = () => new Date(wall)
    const first = await createDatabase(sql, clock).snapshot()
    const persisted = first.forecastModel!
    expect(persisted).toBeTruthy()
    // The rate is kept for the rest of the Malaysia day (it is rebuilt when the day changes, see real-dates-snapshot).
    wall += 3_600_000
    expect((await createDatabase(sql, clock).snapshot()).forecastModel).toEqual(persisted)

    // The next Malaysia day, long before the seven days are up: rebuilt.
    wall = Date.parse('2026-12-15T04:00:00Z') + 24 * 3_600_000
    const nextDay = await createDatabase(sql, clock).snapshot()
    expect(nextDay.forecastModel?.refreshedAt).toBe(clock().toISOString())
    expect(nextDay.forecastModel?.asOf).toBe('2026-12-16')

    wall = Date.parse('2026-12-15T04:00:00Z') + FORECAST_MODEL_TTL_MS
    const atExpiry = await createDatabase(sql, clock).snapshot()
    expect(atExpiry.forecastModel?.refreshedAt).toBe(clock().toISOString())
    wall += FORECAST_MODEL_TTL_MS
    const concurrent = await Promise.all(Array.from({ length: 4 }, () => createDatabase(sql, clock).snapshot()))
    expect(concurrent.every((snapshot) => snapshot.forecastModel?.refreshedAt === clock().toISOString())).toBe(true)
    expect(
      concurrent.every(
        (snapshot) => snapshot.forecastModel?.nextRefreshAt === concurrent[0]?.forecastModel?.nextRefreshAt
      )
    ).toBe(true)
  })

  test('booking evidence remains live between weekly model refreshes', async () => {
    const first = await createDatabase(sql).snapshot()
    const target = forecast(first, first.meta.referenceDate, { model: first.forecastModel }).perBooking[0]
    expect(target).toBeTruthy()
    const booking = first.bookings.find((candidate) => candidate.id === target!.bookingId)!
    const eventId = 'W2TEST-FORECAST-LIVE-EVENT'
    try {
      await db.insertEvent({
        id: eventId,
        bookingId: booking.id,
        applicationId: null,
        track: 'legal',
        kind: 'spa_signed',
        occurredAt: `${booking.bookingDate}T12:00:00+08:00`,
        recordedAt: `${first.meta.referenceDate}T12:00:00+08:00`,
        reportedBy: 'Test',
        verifiedBy: 'Test',
        status: 'confirmed',
        source: 'staff',
        messageId: null,
        document: null,
        note: null
      })
      const after = await createDatabase(sql).snapshot()
      expect(after.forecastModel).toEqual(first.forecastModel)
      expect(
        forecast(after, after.meta.referenceDate, { model: after.forecastModel }).perBooking.some(
          (row) => row.bookingId === booking.id
        )
      ).toBe(false)
    } finally {
      await sql`delete from events where id = ${eventId}`
      db.forgetSnapshot()
    }
  })

  test('demo add and delete invalidate the persisted weekly aggregate', async () => {
    await createDatabase(sql).snapshot()
    const priorModel = await sql`select value from meta where key = ${FORECAST_MODEL_KEY}`
    expect(priorModel).toHaveLength(1)
    await deleteDemoData(sql)
    db.forgetSnapshot()
    expect(await sql`select key from meta where key = ${FORECAST_MODEL_KEY}`).toHaveLength(0)
    await sql`insert into meta (key, value) values (${FORECAST_MODEL_KEY}, ${JSON.stringify(priorModel[0]!.value)}::jsonb)`
    await addDemoData(sql)
    db.forgetSnapshot()
    expect(await sql`select key from meta where key = ${FORECAST_MODEL_KEY}`).toHaveLength(0)
  })

  test('a reset (db:reset) clears work a visitor added to a demo booking', async () => {
    const [seeded] = await sql`select * from events where booking_id = 'BK-9001' and demo_seed limit 1`
    await sql`insert into events ${sql({ ...seeded, id: 'EV-VISITOR-RESET', kind: 'loan_approved', demo_seed: false, message_id: null })}`
    await resetDemoData(sql)
    db.forgetSnapshot()
    expect(await sql`select id from events where id = 'EV-VISITOR-RESET'`).toHaveLength(0)
    expect((await sql`select count(*)::int as n from bookings where id = 'BK-9001' and demo_seed`)[0]?.n).toBe(1)
  })

  test('Add Demo Data does not create duplicate seed rows', async () => {
    const before = await sql`select count(*)::int as n from bookings where demo_seed`
    await addDemoData(sql)
    const after = await sql`select count(*)::int as n from bookings where demo_seed`
    expect(after[0]?.n).toBe(before[0]?.n)
  })

  test('Add Demo Data restores the demo project layout, and the snapshot carries it', async () => {
    await deleteDemoData(sql)
    await db.setProjectSettings({ ...DEFAULT_PROJECT_SETTINGS, projectName: 'Somewhere Else', blocks: ['Z'] })
    await addDemoData(sql)
    db.forgetSnapshot()
    expect(await db.getProjectSettings()).toEqual(DEFAULT_PROJECT_SETTINGS)
    expect((await db.snapshot()).projectSettings).toEqual(DEFAULT_PROJECT_SETTINGS)
  })

  test('Add Demo Data brings a floor plan for every unit, and keeps the plans a Manager uploaded', async () => {
    const layouts = db.layouts!
    const planFor = async (unit: string) => {
      const found = resolveLayout(unit, await layouts.getRules(), await layouts.getSiteUnits())
      return found && layouts.getPlan(found.layout)
    }
    await deleteDemoData(sql)
    await sql`delete from layout_plans`
    await sql`delete from unit_layouts`
    await addDemoData(sql)
    for (const block of DEFAULT_PROJECT_SETTINGS.blocks!) {
      for (const unit of ['01', '08', '09', '12']) {
        expect((await planFor(`${block}-11-${unit}`))?.rooms.length).toBeGreaterThan(0)
      }
    }

    await sql`delete from layout_plans where name = 'B'`
    await layouts.setPlan('MINE', 'mine.dxf', (await layouts.getPlan('A'))!)
    await layouts.setRules([{ block: 'A', from: '01', to: '12', layout: 'MINE' }])
    await deleteDemoData(sql)
    await addDemoData(sql)
    expect((await layouts.listPlans()).map((p) => p.name)).toEqual(['A', 'MINE'])
    expect(await layouts.getRules()).toEqual([{ block: 'A', from: '01', to: '12', layout: 'MINE' }])
    await sql`delete from layout_plans`
    await sql`delete from unit_layouts`
  })

  test('deleting demo data wipes the demo bookings and everything attached, keeping visitor bookings', async () => {
    try {
      // A booking of the visitor's own, with the rows that hang off it.
      await sql`insert into bookings (id, project, unit, price_rm, booking_date, buyer, sales_owner, loan_owner, legal_firm)
        values ('W2TEST-VISITOR-BK', 'W2TEST Project', 'V-01-01', 500000, '2026-09-01',
          ${{ name: 'Test Visitor', ic: 'x', phone: 'x', age: 30, grossMonthlyIncomeRm: 5000, monthlyCommitmentsRm: 100, propertiesOwned: 0 }},
          'Sales', 'Loan', 'Firm')`
      await sql`insert into messages (id, booking_id, sender_role, sender_name, language, sent_at, body, origin)
        values ('W2TEST-VISITOR-MSG', 'W2TEST-VISITOR-BK', 'buyer', 'Test Visitor', 'en', now(), 'Visitor message', 'live')`
      await sql`insert into tasks (id, booking_id, action, title, owner_role, owner_name, due_on, status, origin, created_at)
        values ('W2TEST-VISITOR-TASK', 'W2TEST-VISITOR-BK', 'Call buyer', 'Visitor task', 'sales', 'Test Visitor', '2026-09-20', 'open', 'staff', now())`
      await sql`insert into loan_applications (id, booking_id, bank, banker)
        values ('W2TEST-VISITOR-APP', 'W2TEST-VISITOR-BK', 'Harbour Bank', 'Lim Wei Jie')`
      // Work the visitor did *on* a demo booking: a task, and a live Jev answer.
      await sql`insert into tasks (id, booking_id, action, title, owner_role, owner_name, due_on, status, origin, created_at)
        values ('W2TEST-ON-DEMO-TASK', 'BK-9001', 'Call buyer', 'Visitor task on a demo case', 'sales', 'Test Visitor', '2026-09-20', 'open', 'staff', now())`
      await sql`insert into jev_answers (kind, subject_id, input_hash, answer, source, latency_ms)
        values ('signals', 'BK-9001', 'w2test', '{"responsive":1}', 'live', 12)`
      // A review of a demo proposal: the trail goes with the demo case.
      await sql`insert into event_reviews (event_id, from_status, to_status, reviewer, at)
        values ('EV-9001-3', 'provisional', 'confirmed', 'W2TEST Visitor', now())`
      // An update the visitor recorded on a demo case, reviewed and read by Jev.
      await sql`insert into events (id, booking_id, track, kind, occurred_at, recorded_at, reported_by, status, source)
        values ('W2TEST-ON-DEMO-EV', 'BK-9001', 'sales', 'note', now(), now(), 'Test Visitor', 'provisional', 'staff')`
      await sql`insert into event_reviews (event_id, from_status, to_status, reviewer, at)
        values ('W2TEST-ON-DEMO-EV', 'provisional', 'confirmed', 'W2TEST Visitor', now())`
      await sql`insert into jev_answers (kind, subject_id, input_hash, answer, source, latency_ms)
        values ('extract', 'W2TEST-ON-DEMO-EV', 'w2test', '{}', 'live', 12)`
      await sql`insert into meta (key, value) values ('sessionSecret', to_jsonb('W2TEST-secret'::text))
        on conflict (key) do update set value = excluded.value`

      const address = 'w2test-intake@example.com'
      await db.intake!.save({ address, name: 'Demo', role: 'buyer' })
      for (const bookingId of ['BK-9001', 'W2TEST-VISITOR-BK']) {
        await db.intake!.reject('W2TEST-' + bookingId, address, '', 'unknown_sender', {
          bookingId,
          fromName: 'Demo',
          body: 'Reply'
        })
      }
      await deleteDemoData(sql)
      expect(await db.intake!.held('W2TEST-BK-9001')).toBeUndefined()
      expect(await db.intake!.held('W2TEST-W2TEST-VISITOR-BK')).toBeTruthy()
      expect(await db.intake!.sender(address)).toBeTruthy()

      // The visitor's own booking and everything attached to it survive.
      expect(await sql`select id from bookings where id = 'W2TEST-VISITOR-BK' and not demo_seed`).toHaveLength(1)
      expect(
        await sql`select id from messages where id = 'W2TEST-VISITOR-MSG' and booking_id = 'W2TEST-VISITOR-BK'`
      ).toHaveLength(1)
      expect(
        await sql`select id from tasks where id = 'W2TEST-VISITOR-TASK' and booking_id = 'W2TEST-VISITOR-BK'`
      ).toHaveLength(1)
      expect(
        await sql`select id from loan_applications where id = 'W2TEST-VISITOR-APP' and booking_id = 'W2TEST-VISITOR-BK'`
      ).toHaveLength(1)
      // Everything on a demo booking goes with it, visitor-authored or not.
      expect(await sql`select id from bookings where demo_seed`).toHaveLength(0)
      expect(await sql`select id from messages where demo_seed`).toHaveLength(0)
      expect(await sql`select id from events where demo_seed`).toHaveLength(0)
      expect(
        await sql`select id from loan_applications where booking_id in (select id from bookings where demo_seed)`
      ).toHaveLength(0)
      expect(await sql`select id from tasks where id = 'W2TEST-ON-DEMO-TASK'`).toHaveLength(0)
      expect(await sql`select id from tasks where booking_id = 'BK-9001'`).toHaveLength(0)
      expect(await sql`select id from events where booking_id = 'BK-9001'`).toHaveLength(0)
      expect(await sql`select id from jev_answers where subject_id = 'BK-9001'`).toHaveLength(0)
      expect(await sql`select id from event_reviews where reviewer = 'W2TEST Visitor'`).toHaveLength(0)
      expect(await sql`select id from jev_answers where subject_id = 'W2TEST-ON-DEMO-EV'`).toHaveLength(0)
      // Only the demo meta keys go; the app's own keys stay.
      const metaKeys = (await sql`select key from meta order by key`).map((row: Record<string, unknown>) =>
        String(row.key)
      )
      expect(metaKeys).toContain('sessionSecret')
      for (const key of ['seed', 'referenceDate', 'resetAt', 'resetAtWall']) expect(metaKeys).not.toContain(key)
    } finally {
      await sql`delete from intake_rejects where id in ('W2TEST-BK-9001','W2TEST-W2TEST-VISITOR-BK')`
      await sql`delete from intake_deliveries where message_id in ('W2TEST-BK-9001','W2TEST-W2TEST-VISITOR-BK')`
      await db.intake!.remove('w2test-intake@example.com')
      await sql`delete from event_reviews where reviewer = 'W2TEST Visitor'`
      await sql`delete from jev_answers where input_hash = 'w2test'`
      await sql`delete from meta where key = 'sessionSecret'`
      await sql`delete from bookings where id = 'W2TEST-VISITOR-BK'`
      await addDemoData(sql)
    }
  })

  test('deleting demo data twice is safe, and Add Demo Data restores the whole dataset', async () => {
    const seeded = async () => (await sql`select count(*)::int as n from bookings where demo_seed`)[0]?.n
    const before = await seeded()
    expect(before).toBe(149)
    // BK-9009's two seeded papers are stored files, and leave with the demo data.
    const papers = async () =>
      (
        await sql`select count(*)::int as n from documents d join document_files f on f.document_id = d.id
        where d.id in ('DOC-9009-2', 'DOC-9009-3') and d.demo_seed`
      )[0]?.n
    expect(await papers()).toBe(2)

    await deleteDemoData(sql)
    await deleteDemoData(sql)
    expect(await seeded()).toBe(0)
    expect(await papers()).toBe(0)
    expect(
      (await sql`select count(*)::int as n from document_files where document_id in ('DOC-9009-2', 'DOC-9009-3')`)[0]?.n
    ).toBe(0)

    await addDemoData(sql)
    expect(await seeded()).toBe(149)
    expect(await sql`select id from events where demo_seed`).not.toHaveLength(0)
    expect(
      await sql`select key from meta where key in ('seed', 'referenceDate', 'resetAt', 'resetAtWall')`
    ).toHaveLength(4)

    // Adding again while the dataset is in place changes nothing.
    await addDemoData(sql)
    expect(await seeded()).toBe(149)
  })

  test('booking insert maps jsonb and dates back to the contract', async () => {
    await sql`insert into bookings (id, project, unit, price_rm, booking_date, buyer, sales_owner, loan_owner, legal_firm)
      values ('W2TEST-BK', 'Test Project', 'X-01-01', 400000, '2026-09-01',
        ${{ name: 'Test Buyer', ic: 'x', phone: 'x', age: 30, grossMonthlyIncomeRm: 5000, monthlyCommitmentsRm: 100, propertiesOwned: 0 }},
        'Sales', 'Loan', 'Firm')`
    const booking = await db.getBooking('W2TEST-BK')
    expect(booking?.buyer.name).toBe('Test Buyer')
    expect(booking?.bookingDate).toBe('2026-09-01')
    expect(booking?.priceRm).toBe(400000)
  })

  test('messages, events and tasks round-trip through the Database interface', async () => {
    await db.insertMessage({
      id: 'W2TEST-MSG',
      bookingId: 'W2TEST-BK',
      senderRole: 'buyer',
      senderName: 'Test Buyer',
      language: 'ms',
      sentAt: '2026-09-17T21:05:00+08:00',
      body: 'Salam',
      origin: 'live'
    })
    expect((await db.getMessage('W2TEST-MSG'))?.language).toBe('ms')
    expect((await db.messagesForBooking('W2TEST-BK'))[0]?.sentAt).toBe('2026-09-17T21:05:00+08:00')

    await db.insertEvent({
      id: 'W2TEST-EV',
      bookingId: 'W2TEST-BK',
      applicationId: null,
      track: 'loan',
      kind: 'documents_requested',
      occurredAt: '2026-09-17T21:10:00+08:00',
      recordedAt: '2026-09-17T21:10:00+08:00',
      reportedBy: 'Jev',
      verifiedBy: null,
      status: 'provisional',
      source: 'jev',
      messageId: 'W2TEST-MSG',
      document: 'payslip',
      note: '90% Probability'
    })
    const reviewed = await db.reviewEvent('W2TEST-EV', 'confirmed', 'Tan Mei Ling', '2026-09-18T09:00:00+08:00')
    expect(reviewed?.status).toBe('confirmed')
    expect(reviewed?.verifiedBy).toBe('Tan Mei Ling')
    expect(await db.getEvent('W2TEST-EV')).toEqual(reviewed)
    expect(await db.getEvent('W2TEST-NONE')).toBeNull()
    expect(await db.replaceProposal('W2TEST-MSG', null)).toBeNull()
    expect((await db.eventsForMessage('W2TEST-MSG'))[0].status).toBe('confirmed')

    await db.insertTask({
      id: 'W2TEST-TSK',
      bookingId: 'W2TEST-BK',
      action: 'call_buyer',
      title: 'Call',
      ownerRole: 'sales',
      ownerName: 'Nurul Aina',
      dueOn: '2026-09-19',
      status: 'open',
      origin: 'staff',
      createdAt: '2026-09-18T09:00:00+08:00',
      completedAt: null
    })
    const done = await db.updateTaskStatus('W2TEST-TSK', 'done', '2026-09-18T12:00:00+08:00')
    expect(done?.completedAt).toBe('2026-09-18T12:00:00+08:00')
    expect(await db.updateTaskStatus('W2TEST-NONE', 'done', null)).toBeNull()
  })

  // Issue #75: the close-out's result and its follow-up land together.
  test('updateTaskStatus closes a task out with its result and raises the follow-up in one write', async () => {
    const task = {
      id: 'W2TEST-TSK-CLOSE',
      bookingId: 'W2TEST-BK',
      action: 'chase_banker',
      title: 'Call The Banker',
      ownerRole: 'loan_admin',
      ownerName: 'Tan Mei Ling',
      dueOn: '2026-09-18',
      status: 'open',
      origin: 'staff',
      createdAt: '2026-09-18T09:00:00+08:00',
      completedAt: null
    } as const
    await db.insertTask(task)
    const closed = await db.updateTaskStatus(task.id, 'done', '2026-09-18T12:00:00+08:00', 'No answer, try Tuesday', {
      ...task,
      id: 'W2TEST-TSK-NEXT',
      dueOn: '2026-09-22',
      createdAt: '2026-09-18T12:00:00+08:00',
      managerFlaggedBy: null
    })
    expect(closed).toMatchObject({ status: 'done', result: 'No answer, try Tuesday' })
    const next = (await db.snapshot()).tasks.find((t) => t.id === 'W2TEST-TSK-NEXT')
    expect(next).toMatchObject({ status: 'open', dueOn: '2026-09-22', ownerName: 'Tan Mei Ling', result: null })
  })

  // Issue #75: two close-outs at once must not both land; the first result stands.
  test('updateTaskStatus closes a task out once, even when two close-outs race', async () => {
    const task = {
      id: 'W2TEST-TSK-RACE',
      bookingId: 'W2TEST-BK',
      action: 'chase_banker',
      title: 'Call The Banker',
      ownerRole: 'loan_admin',
      ownerName: 'Lim Siew Wen',
      dueOn: '2026-09-18',
      status: 'open',
      origin: 'staff',
      createdAt: '2026-09-18T09:00:00+08:00',
      completedAt: null
    } as const
    // Its own owner, so the insert is not folded into the open follow-up above.
    expect((await db.insertTask(task)).id).toBe(task.id)
    const closeOut = (result: string, dueOn: string) =>
      db.updateTaskStatus(task.id, 'done', '2026-09-18T12:00:00+08:00', result, {
        ...task,
        id: `W2TEST-TSK-RACE-${dueOn}`,
        dueOn,
        createdAt: '2026-09-18T12:00:00+08:00',
        managerFlaggedBy: null
      })
    const outcomes = await Promise.allSettled([
      closeOut('No answer, try Tuesday', '2026-09-22'),
      closeOut('Buyer confirmed', '2026-09-23')
    ])
    const landed = outcomes.flatMap((o) => (o.status === 'fulfilled' ? [o.value] : []))
    const refused = outcomes.flatMap((o) => (o.status === 'rejected' ? [o.reason] : []))
    expect(landed).toHaveLength(1)
    expect(refused).toHaveLength(1)
    expect(refused[0]).toBeInstanceOf(TaskClosedError)
    const tasks = (await db.snapshot()).tasks
    expect(tasks.find((t) => t.id === task.id)?.result).toBe(landed[0]?.result)
    expect(tasks.filter((t) => t.id.startsWith('W2TEST-TSK-RACE-'))).toHaveLength(1)

    await expect(closeOut('Banker approved', '2026-09-24')).rejects.toBeInstanceOf(TaskClosedError)
    expect((await db.snapshot()).tasks.find((t) => t.id === task.id)?.result).toBe(landed[0]?.result)
  })

  test('jevGet serves the exact hash then the latest for the subject as stale', async () => {
    await db.jevPut({
      kind: 'signals',
      subjectId: 'W2TEST-BK',
      inputHash: 'h1',
      answer: { v: 1 },
      source: 'precomputed',
      latencyMs: 10
    })
    await db.jevPut({
      kind: 'signals',
      subjectId: 'W2TEST-BK',
      inputHash: 'h2',
      answer: { v: 2 },
      source: 'live',
      latencyMs: 20
    })
    expect(await db.jevGet('signals', 'W2TEST-BK', 'h1')).toEqual({ answer: { v: 1 }, stale: false })
    expect(await db.jevGet('signals', 'W2TEST-BK', 'h3')).toEqual({ answer: { v: 2 }, stale: true })
    expect(await db.jevGet('signals', 'W2TEST-NONE', 'h1')).toBeNull()
    const latest = await db.latestJevAnswers()
    expect(latest.find((r) => r.subjectId === 'W2TEST-BK')?.answer).toEqual({ v: 2 })
  })

  describe('snapshot staleness (H4)', () => {
    // A booking of its own, so its case state (no applications, no events) is
    // known exactly: the same fixture is fed to `summarizeCases` below to
    // compute the hash the real subject's current state should carry.
    const bookingId = 'JEVSTALE-BK'
    const messageId = 'JEVSTALE-MSG'
    const booking: Booking = {
      id: bookingId,
      project: 'JEVSTALE Project',
      unit: 'J-01-01',
      priceRm: 500000,
      bookingDate: '2026-09-01',
      buyer: {
        name: 'Stale Test Buyer',
        ic: '900514-00-0002',
        phone: '+60 00-000 0002',
        age: 32,
        grossMonthlyIncomeRm: 6000,
        monthlyCommitmentsRm: 0,
        propertiesOwned: 0
      },
      salesOwner: 'Sales',
      loanOwner: 'Loan',
      legalFirm: 'Firm'
    }

    // The hashes below are computed on the demo day, so the snapshot is read on the demo day too.
    const onDemoDay = () => createDatabase(sql, () => new Date('2026-09-18T04:00:00Z'))
    beforeAll(async () => {
      await deleteDemoData(sql)
      await addDemoData(sql, '2026-09-18')
    })

    afterAll(async () => {
      await sql`delete from jev_answers where subject_id = ${bookingId}`
      await sql`delete from messages where booking_id = ${bookingId}`
      await sql`delete from bookings where id = ${bookingId}`
    })

    test('next_action/signals answers are fresh only when their hash matches the subject; extract always reads fresh', async () => {
      await sql`insert into bookings (id, project, unit, price_rm, booking_date, buyer, sales_owner, loan_owner, legal_firm)
        values (${booking.id}, ${booking.project}, ${booking.unit}, ${booking.priceRm}, ${booking.bookingDate},
          ${booking.buyer}, ${booking.salesOwner}, ${booking.loanOwner}, ${booking.legalFirm})`
      await db.insertMessage({
        id: messageId,
        bookingId,
        senderRole: 'buyer',
        senderName: booking.buyer.name,
        language: 'en',
        sentAt: '2026-09-17T21:05:00+08:00',
        body: 'Any update on my loan?',
        origin: 'live'
      })

      // This booking carries no applications, events or other messages, so this
      // is exactly the state `db.snapshot()` derives for it from the database.
      const summary = summarizeCases(
        { bookings: [booking], applications: [], events: [], tasks: [] },
        REFERENCE_DATE
      )[0]
      const message = (await db.getMessage(messageId)) as Message
      const currentNextActionHash = jevInputHash(
        'next_action',
        nextActionJob({ summary, recentMessages: [message] }).state,
        QUESTION_VERSION.next_action
      )
      const currentSignalsHash = jevInputHash(
        'signals',
        signalsJob({ bookingId, messages: [message] }).state,
        QUESTION_VERSION.signals
      )

      // Fresh: next_action stored under the hash of the subject's current state.
      await db.jevPut({
        kind: 'next_action',
        subjectId: bookingId,
        inputHash: currentNextActionHash,
        answer: {
          bookingId,
          action: { value: 'wait', probabilities: {}, confidence: 0 },
          owner: { value: 'sales_admin', probabilities: {}, confidence: 0 },
          urgency: { score: 0, confidence: 0 }
        },
        source: 'precomputed',
        latencyMs: 10
      })
      // Stale: signals stored under a hash the case has since moved on from
      // (a made-up hash can never match the freshly computed one).
      await db.jevPut({
        kind: 'signals',
        subjectId: bookingId,
        inputHash: 'no-longer-the-current-state',
        answer: {
          bookingId,
          responsiveness: { score: 1, confidence: 0 },
          hesitation: { score: 1, confidence: 0 }
        },
        source: 'precomputed',
        latencyMs: 10
      })
      // extract is keyed by an immutable message, so it stays fresh even under a hash that cannot match.
      await db.jevPut({
        kind: 'extract',
        subjectId: messageId,
        inputHash: 'not-the-hash-jobs-ts-would-compute',
        answer: {
          messageId,
          event: { value: 'no_update', probabilities: {}, confidence: 0 },
          document: { value: 'none', probabilities: {}, confidence: 0 },
          owner: { value: 'none', probabilities: {}, confidence: 0 },
          withdrawalRisk: 0,
          needsAction: 0
        },
        source: 'precomputed',
        latencyMs: 10
      })

      const snapshot = await onDemoDay().snapshot()
      const nextAction = snapshot.nextActions.find((n) => n.bookingId === bookingId)
      const signals = snapshot.signals.find((s) => s.bookingId === bookingId)
      const extraction = snapshot.extractions.find((e) => e.messageId === messageId)
      expect(nextAction?.meta.stale).toBe(false)
      expect(signals?.meta.stale).toBe(true)
      expect(extraction?.meta.stale).toBe(false)

      // And the reverse pairing also holds: freshness tracks the hash, not the kind.
      await sql`delete from jev_answers where subject_id = ${bookingId}`
      await db.jevPut({
        kind: 'signals',
        subjectId: bookingId,
        inputHash: currentSignalsHash,
        answer: { bookingId, responsiveness: { score: 1, confidence: 0 }, hesitation: { score: 1, confidence: 0 } },
        source: 'precomputed',
        latencyMs: 10
      })
      await db.jevPut({
        kind: 'next_action',
        subjectId: bookingId,
        inputHash: 'no-longer-the-current-state',
        answer: {
          bookingId,
          action: { value: 'wait', probabilities: {}, confidence: 0 },
          owner: { value: 'sales_admin', probabilities: {}, confidence: 0 },
          urgency: { score: 0, confidence: 0 }
        },
        source: 'precomputed',
        latencyMs: 10
      })
      const secondSnapshot = await onDemoDay().snapshot()
      expect(secondSnapshot.signals.find((s) => s.bookingId === bookingId)?.meta.stale).toBe(false)
      expect(secondSnapshot.nextActions.find((n) => n.bookingId === bookingId)?.meta.stale).toBe(true)
    })
  })

  describe('event order', () => {
    // Rows of its own under `FXORD-`, so other work sharing the database is never touched.
    const bookingId = 'FXORD-BK'
    const staffEvent = (id: string, kind: CaseEvent['kind']): CaseEvent => ({
      id,
      bookingId,
      applicationId: null,
      track: 'loan',
      kind,
      // Two updates back-dated to one day land at the same time.
      occurredAt: '2026-09-16T12:00:00+08:00',
      recordedAt: '2026-09-18T09:30:00+08:00',
      reportedBy: 'Tan Mei Ling',
      verifiedBy: 'Tan Mei Ling',
      status: 'confirmed',
      source: 'staff',
      messageId: null,
      document: 'payslip',
      note: null
    })

    afterAll(async () => {
      await sql`delete from events where booking_id = ${bookingId}`
      await sql`delete from bookings where id = ${bookingId}`
    })

    test('equal times come back in the order they were stored, and applySchema stays idempotent', async () => {
      await applySchema(sql)
      const sequences =
        await sql`select count(*)::int as n from pg_class where relkind = 'S' and relname like 'events_seq%'`
      expect(sequences[0].n).toBe(1)
      await sql`insert into bookings (id, project, unit, price_rm, booking_date, buyer, sales_owner, loan_owner, legal_firm)
        values (${bookingId}, 'FXORD Project', 'FX-01-01', 500000, '2026-09-01',
          ${{ name: 'Test Buyer', ic: 'x', phone: 'x', age: 30, grossMonthlyIncomeRm: 5000, monthlyCommitmentsRm: 100, propertiesOwned: 0 }},
          'Sales', 'Loan', 'Firm')`
      // Entered in this order; the ids sort the other way.
      await db.insertEvent(staffEvent('FXORD-EV-Z', 'documents_requested'))
      await db.insertEvent(staffEvent('FXORD-EV-A', 'documents_received'))

      const own = await db.eventsForBooking(bookingId)
      expect(own.map((e) => e.id)).toEqual(['FXORD-EV-Z', 'FXORD-EV-A'])
      expect(typeof own[0].seq).toBe('number')
      expect(own[1].seq ?? 0).toBeGreaterThan(own[0].seq ?? 0)
      const all = (await db.caseData()).events.filter((e) => e.bookingId === bookingId)
      expect(all.map((e) => e.id)).toEqual(['FXORD-EV-Z', 'FXORD-EV-A'])
    })
  })

  describe('insertApplication', () => {
    // Rows of its own under `CITEST-`, so other work sharing the database is never touched.
    const bookingId = 'CITEST-BK'
    const submitted = (id: string, applicationId: string): CaseEvent => ({
      id,
      bookingId,
      applicationId,
      track: 'loan',
      kind: 'loan_submitted',
      occurredAt: '2026-09-15T12:00:00+08:00',
      recordedAt: '2026-09-18T09:30:00+08:00',
      reportedBy: 'Tan Mei Ling',
      verifiedBy: 'Tan Mei Ling',
      status: 'confirmed',
      source: 'staff',
      messageId: null,
      document: null,
      note: 'Full set of documents'
    })

    afterAll(async () => {
      await sql`delete from events where booking_id = ${bookingId}`
      await sql`delete from loan_applications where booking_id = ${bookingId}`
      await sql`delete from bookings where id = ${bookingId}`
    })

    test('stores the application and its submission, read back through the contract', async () => {
      await sql`insert into bookings (id, project, unit, price_rm, booking_date, buyer, sales_owner, loan_owner, legal_firm)
        values (${bookingId}, 'CITEST Project', 'CI-01-01', 500000, '2026-09-01',
          ${{ name: 'Test Buyer', ic: 'x', phone: 'x', age: 30, grossMonthlyIncomeRm: 5000, monthlyCommitmentsRm: 100, propertiesOwned: 0 }},
          'Sales', 'Loan', 'Firm')`
      const application = { id: 'CITEST-APP-1', bookingId, bank: 'Harbour Bank', banker: 'Lim Wei Jie' }
      await db.insertApplication(application, submitted('CITEST-EV-1', application.id))

      expect(await db.getApplication('CITEST-APP-1')).toEqual(application)
      expect(await db.getApplication('CITEST-APP-NONE')).toBeNull()
      const [event] = await sql`select * from events where id = 'CITEST-EV-1'`
      expect(event.application_id).toBe('CITEST-APP-1')
      expect(event.kind).toBe('loan_submitted')
      expect(event.status).toBe('confirmed')
      expect(new Date(event.occurred_at as string).toISOString()).toBe('2026-09-15T04:00:00.000Z')
    })

    test('stores neither row when the submission cannot be written', async () => {
      // The event id is already taken, so its insert fails inside the transaction.
      const application = { id: 'CITEST-APP-2', bookingId, bank: 'Crestline Bank', banker: 'Aida Rahman' }
      // Settled by hand, like the undo test below: `expect(...).rejects` hangs Bun 1.3.14's runner.
      const outcome = await db.insertApplication(application, submitted('CITEST-EV-1', application.id)).then(
        () => 'stored',
        () => 'refused'
      )
      expect(outcome).toBe('refused')
      expect(await db.getApplication('CITEST-APP-2')).toBeNull()
    })
  })

  describe('importBookings and undoImport', () => {
    // A project of its own, so the units never meet real ones; afterAll removes it.
    const project = 'W2TEST Project'
    const draft = (unit: string): BookingDraft => ({
      project,
      unit,
      priceRm: 600000,
      bookingDate: '2026-09-01',
      buyer: {
        name: 'Test Buyer',
        ic: '900514-00-0001',
        phone: '+60 00-000 0001',
        age: 36,
        grossMonthlyIncomeRm: 8000,
        monthlyCommitmentsRm: 0,
        propertiesOwned: 0
      },
      salesOwner: 'Unassigned',
      loanOwner: 'Tan Mei Ling',
      legalFirm: 'Unassigned'
    })
    const booked =
      (tag: string) =>
      (booking: Booking): CaseEvent => ({
        id: `W2TEST-EV-${tag}-${booking.id}`,
        bookingId: booking.id,
        applicationId: null,
        track: 'sales',
        kind: 'booked',
        occurredAt: '2026-09-01T09:00:00+08:00',
        recordedAt: '2026-09-18T09:00:00+08:00',
        reportedBy: 'Tan Mei Ling',
        verifiedBy: 'Tan Mei Ling',
        status: 'confirmed',
        source: 'staff',
        messageId: null,
        document: null,
        note: 'Imported From W2TEST'
      })
    test('deleteBooking keeps a minimal trace and refuses progressed bookings', async () => {
      const [untouched, progressed] = await db.importBookings(
        { id: 'W2TEST-DELETE', source: null, reportedBy: 'Test Staff', createdAt: '2026-09-18T10:00:00+08:00' },
        [draft('DELETE-1'), draft('DELETE-2')],
        (booking) => ({ ...booked('DELETE')(booking), note: null })
      )
      expect(await db.deleteBooking(untouched.id, 'Test Staff', '2026-09-18T10:10:00+08:00')).toBe(true)
      expect(await db.getBooking(untouched.id)).toBeNull()
      const [trace] = await sql`select booking_id, unit, project, buyer_name, price_rm, removed_by, removed_at
        from booking_removals where booking_id = ${untouched.id}`
      expect(trace).toMatchObject({
        booking_id: untouched.id,
        unit: untouched.unit,
        project,
        buyer_name: 'Test Buyer',
        price_rm: 600000,
        removed_by: 'Test Staff'
      })
      expect(JSON.stringify(trace)).not.toContain('900514-00-0001')
      expect(JSON.stringify(trace)).not.toContain('+60 00-000 0001')

      await db.insertEvent({
        ...booked('PROGRESS')(progressed),
        id: 'W2TEST-DELETE-PROGRESS',
        kind: 'buyer_contacted',
        note: null
      })
      // `expect(...).rejects` hangs Bun 1.3.14's runner; settle the rejection directly.
      const outcome = await db.deleteBooking(progressed.id, 'Test Staff', '2026-09-18T10:11:00+08:00').then(
        () => 'removed',
        (e: unknown) => (e instanceof BookingMovedOnError ? 'moved-on' : `other: ${String(e)}`)
      )
      expect(outcome).toBe('moved-on')
      expect(await db.getBooking(progressed.id)).not.toBeNull()
      await sql`delete from booking_removals where booking_id = ${untouched.id}`
      await sql`delete from bookings where id = ${progressed.id}`
    })
    const batch = (id: string) => ({
      id: `W2TEST-${id}`,
      source: 'w2test.csv',
      reportedBy: 'Tan Mei Ling',
      createdAt: '2026-09-18T09:00:00+08:00'
    })

    afterAll(async () => {
      await sql`delete from bookings where project = ${project}`
      await sql`delete from imports where id like 'W2TEST-%'`
    })

    test('numbers after every used BK-nnnn, records the batch, and undoes it', async () => {
      // Deleted bookings still reserve their numbers through the import trail.
      const used = await sql`select id from bookings union select unnest(booking_ids) as id from imports`
      const numbers = used
        .map((row: { id: string }) => row.id)
        .filter((id: string) => /^BK-[0-8][0-9]{3}$/.test(id))
        .map((id: string) => Number(id.slice(3)))
      const next = Math.max(140, ...numbers) + 1
      const bookings = await db.importBookings(batch('A'), [draft('T-01'), draft('T-02')], booked('A'))
      expect(bookings[0].createdAt).toBe(batch('A').createdAt)
      expect((await db.getBooking(bookings[0].id))?.createdAt).toBe(batch('A').createdAt)
      expect(bookings[0].bookingDate).not.toBe(bookings[0].createdAt?.slice(0, 10))
      expect(bookings.map((b) => b.id)).toEqual([next, next + 1].map((n) => `BK-${String(n).padStart(4, '0')}`))
      const events =
        await sql`select booking_id, kind, status from events where booking_id in ${sql(bookings.map((b) => b.id))}`
      expect(events).toHaveLength(2)

      const undoneAt = '2026-09-18T10:00:00+08:00'
      expect(await db.undoImport('W2TEST-A', 'Tan Mei Ling', undoneAt)).toEqual({ removed: bookings.map((b) => b.id) })
      expect(await db.getBooking(bookings[0].id)).toBeNull()
      // The import row stays as the record of the undo.
      const [record] = await sql`select undone_by, undone_at from imports where id = 'W2TEST-A'`
      expect(record.undone_by).toBe('Tan Mei Ling')
      expect(new Date(record.undone_at as string).toISOString()).toBe(new Date(undoneAt).toISOString())
      expect(await db.undoImport('W2TEST-A', 'Tan Mei Ling', undoneAt)).toBeNull()
    })

    test('undo never frees the booking number, and snapshots what it removed with no IC or phone', async () => {
      const [booking] = await db.importBookings(batch('F'), [draft('T-40')], booked('F'))
      await db.undoImport('W2TEST-F', 'Tan Mei Ling', '2026-09-18T10:05:00+08:00')

      const [importRow] = await sql`select removed from imports where id = 'W2TEST-F'`
      // jsonb comes back parsed for object writes but as raw text otherwise (see db/mappers.ts).
      const removed = (
        typeof importRow.removed === 'string' ? JSON.parse(importRow.removed) : importRow.removed
      ) as Array<Record<string, unknown>>
      expect(removed).toEqual([{ id: booking.id, unit: 'T-40', project, buyerName: 'Test Buyer', priceRm: 600000 }])
      const serialized = JSON.stringify(removed)
      expect(serialized).not.toContain('900514-00-0001') // IC
      expect(serialized).not.toContain('+60 00-000 0001') // phone

      // A later import numbers past the undone booking, never reusing it.
      const [again] = await db.importBookings(batch('G'), [draft('T-41')], booked('G'))
      const undoneNumber = Number(booking.id.slice(3))
      const laterNumber = Number(again.id.slice(3))
      expect(laterNumber).toBeGreaterThan(undoneNumber)
    })

    test('undoImport locks its bookings before checking whether they moved on, not just before the eventual delete', async () => {
      // A blind concurrent race (fire undoImport and a racing insert together
      // and hope to land inside the old window) is too fast and too flaky in
      // practice, `undoImport`'s final `delete from bookings` needs the same
      // kind of lock a racing insert's foreign key check does, so the two
      // block on each other eventually either way. What the fix changes is
      // *when* undo joins that queue: with the fix, undo queues immediately
      // (its own `select ... for update`), before its moved-on check runs; without
      // it, undo's moved-on check is a plain select that never waits, so undo
      // races straight through and only queues later, at the delete, giving
      // a racing insert every chance to land first, be cascade-deleted, and
      // still have already told its caller "200".
      //
      // This holds one booking row locked externally first (as a racing
      // insert's own FK check would), starts both undo and a real insert
      // referencing it while the hold is up, then releases: with the fix,
      // undo is already queued for the very same lock, so it and the insert
      // are strictly ordered: one wins outright, the other is refused or
      // fails cleanly, but never both "succeed" with the row now missing.
      const [booking] = await db.importBookings(batch('I'), [draft('T-60')], booked('I'))

      let releaseLock: (() => void) | undefined
      const locked = new Promise<void>((resolveLocked) => {
        void sql.begin(async (tx) => {
          await tx`select id from bookings where id = ${booking.id} for update`
          resolveLocked()
          await new Promise<void>((resolveHold) => (releaseLock = resolveHold))
        })
      })
      await locked

      const undoPromise = db.undoImport('W2TEST-I', 'Tan Mei Ling', '2026-09-18T10:20:00+08:00')
      const insertPromise = db.insertTask({
        id: 'W2TEST-TSK-I',
        bookingId: booking.id,
        action: 'call_buyer',
        title: 'Call',
        ownerRole: 'sales',
        ownerName: 'Nurul Aina',
        dueOn: '2026-09-19',
        status: 'open',
        origin: 'staff',
        createdAt: '2026-09-18T09:10:00+08:00',
        completedAt: null
      })
      // Give both a moment to reach Postgres and queue behind the held lock.
      await new Promise((r) => setTimeout(r, 200))
      releaseLock?.()

      const [undoResult, insertResult] = await Promise.allSettled([undoPromise, insertPromise])
      // The bug: both could "succeed", with the task cascade-deleted right
      // after its own caller already got a 200 for it.
      const bothSucceeded = undoResult.status === 'fulfilled' && insertResult.status === 'fulfilled'
      expect(bothSucceeded).toBe(false)
      if (insertResult.status === 'fulfilled') {
        expect(undoResult.status).toBe('rejected')
        expect((undoResult as PromiseRejectedResult).reason).toBeInstanceOf(ImportMovedOnError)
      }
    })

    test('refuses a held unit, even when two imports race for it', async () => {
      const results = await Promise.allSettled([
        db.importBookings(batch('B'), [draft('T-10')], booked('B')),
        db.importBookings(batch('C'), [draft('T-10')], booked('C'))
      ])
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
      const refused = results.find((r) => r.status === 'rejected') as PromiseRejectedResult
      expect(refused.reason).toBeInstanceOf(UnitHeldError)
      const rows = await sql`select id from bookings where project = ${project} and unit = 'T-10'`
      expect(rows).toHaveLength(1)
    })

    test('will not undo a batch whose booking has moved on', async () => {
      const [booking] = await db.importBookings(batch('D'), [draft('T-20')], booked('D'))
      await db.insertTask({
        id: 'W2TEST-TSK-D',
        bookingId: booking.id,
        action: 'call_buyer',
        title: 'Call',
        ownerRole: 'sales',
        ownerName: 'Nurul Aina',
        dueOn: '2026-09-19',
        status: 'open',
        origin: 'staff',
        createdAt: '2026-09-18T09:00:00+08:00',
        completedAt: null
      })
      // Settled by hand: `await expect(...).rejects` on this promise hangs Bun's
      // test runner (1.3.14) until the test times out, though the call returns.
      const outcome = await db.undoImport('W2TEST-D', 'Tan Mei Ling', '2026-09-18T10:00:00+08:00').then(
        () => 'resolved',
        (e: unknown) => (e instanceof ImportMovedOnError ? 'moved-on' : `other: ${String(e)}`)
      )
      expect(outcome).toBe('moved-on')
      expect(await db.getBooking(booking.id)).not.toBeNull()
    })

    test('will not undo a batch whose only activity since is a flow record', async () => {
      const [booking] = await db.importBookings(batch('H'), [draft('T-50')], booked('H'))
      await sql`insert into flow_records (id, booking_id, kind, data, created_at, created_by)
        values ('W2TEST-FLOW-H', ${booking.id}, 'bank_draft',
          ${JSON.stringify({ bank: 'Apex Bank', banker: 'Kelvin Teo', bankerEmail: null })}::text::jsonb,
          '2026-09-18T09:30:00+08:00', 'Tan Mei Ling')`
      const outcome = await db.undoImport('W2TEST-H', 'Tan Mei Ling', '2026-09-18T10:00:00+08:00').then(
        () => 'resolved',
        (e: unknown) => (e instanceof ImportMovedOnError ? 'moved-on' : `other: ${String(e)}`)
      )
      expect(outcome).toBe('moved-on')
      expect(await db.getBooking(booking.id)).not.toBeNull()
    })
  })

  describe('write rules', () => {
    // Rows of its own under `WRTEST-` (and the `WRTEST Project` for imports),
    // so parallel work on the shared database is never touched.
    const bookingId = 'WRTEST-BK'
    const messageId = 'WRTEST-MSG'
    const project = 'WRTEST Project'
    const buyer = {
      name: 'Test Buyer',
      ic: '900514-00-0001',
      phone: '+60 00-000 0001',
      age: 36,
      grossMonthlyIncomeRm: 8000,
      monthlyCommitmentsRm: 0,
      propertiesOwned: 0
    }
    const event = (id: string, extra: Partial<CaseEvent> = {}): CaseEvent => ({
      id,
      bookingId,
      applicationId: null,
      track: 'loan',
      kind: 'documents_received',
      occurredAt: '2026-09-17T21:05:00+08:00',
      recordedAt: '2026-09-17T21:10:00+08:00',
      reportedBy: 'Jev',
      verifiedBy: null,
      status: 'provisional',
      source: 'jev',
      messageId,
      document: 'payslip',
      note: '90% Probability',
      ...extra
    })
    const settle = (work: Promise<unknown>) =>
      work.then(
        () => 'stored',
        (e: unknown) => e
      )

    afterAll(async () => {
      await sql`delete from event_reviews where event_id like 'WRTEST-%'`
      await sql`delete from bookings where id = ${bookingId} or project = ${project}`
      await sql`delete from imports where id like 'WRTEST-%'`
    })

    test('sets up a booking with a message', async () => {
      await sql`insert into bookings (id, project, unit, price_rm, booking_date, buyer, sales_owner, loan_owner, legal_firm)
        values (${bookingId}, 'WRTEST Other', 'WR-01-01', 500000, '2026-09-01', ${buyer}, 'Sales', 'Loan', 'Firm')`
      await db.insertMessage({
        id: messageId,
        bookingId,
        senderRole: 'buyer',
        senderName: 'Test Buyer',
        language: 'en',
        sentAt: '2026-09-17T21:05:00+08:00',
        body: 'Payslip sent',
        origin: 'live'
      })
      expect(await db.getBooking(bookingId)).not.toBeNull()
    })

    test('two reviews at once: one lands and is kept, the other finds it settled', async () => {
      await db.insertEvent(event('WRTEST-EV-1'))
      const results = await Promise.all([
        settle(db.reviewEvent('WRTEST-EV-1', 'confirmed', 'Tan Mei Ling', '2026-09-18T09:00:00+08:00')),
        settle(db.reviewEvent('WRTEST-EV-1', 'superseded', 'Nurul Aina', '2026-09-18T09:00:01+08:00'))
      ])
      expect(results.filter((r) => r === 'stored')).toHaveLength(1)
      const refused = results.find((r) => r !== 'stored')
      expect(refused).toBeInstanceOf(EventSettledError)
      const reviews =
        await sql`select from_status, to_status, reviewer from event_reviews where event_id = 'WRTEST-EV-1'`
      expect(reviews).toHaveLength(1)
      expect(reviews[0].from_status).toBe('provisional')
      expect((await db.getEvent('WRTEST-EV-1'))?.status).toBe(reviews[0].to_status)
      expect((await db.getEvent('WRTEST-EV-1'))?.verifiedBy).toBe(reviews[0].reviewer)
    })

    test('a staff update is never reviewed, and a missing one is null', async () => {
      const cancelled = event('WRTEST-EV-2', {
        track: 'sales',
        kind: 'cancelled',
        reportedBy: 'Tan Mei Ling',
        verifiedBy: 'Tan Mei Ling',
        status: 'confirmed',
        source: 'staff',
        messageId: null,
        document: null,
        note: null
      })
      await db.insertEvent(cancelled)
      const outcome = await settle(
        db.reviewEvent('WRTEST-EV-2', 'superseded', 'Nurul Aina', '2026-09-18T09:00:00+08:00')
      )
      expect(outcome).toBeInstanceOf(EventSettledError)
      // Stored events also carry their storage `seq` (fx/order-clock).
      expect(await db.getEvent('WRTEST-EV-2')).toMatchObject(cancelled)
      expect(await sql`select 1 from event_reviews where event_id = 'WRTEST-EV-2'`).toHaveLength(0)
      expect(await db.reviewEvent('WRTEST-EV-NONE', 'confirmed', 'x', '2026-09-18T09:00:00+08:00')).toBeNull()
      await sql`delete from events where id = 'WRTEST-EV-2'`
    })

    test('background intake only proposes once, even after dismissal or confirmation', async () => {
      await sql`delete from events where message_id = ${messageId}`
      const propose = (id: string) => db.replaceProposal(messageId, event(id), 'if-empty')
      const results = await Promise.all([propose('WRTEST-A'), propose('WRTEST-B')])
      expect(results.filter(Boolean)).toHaveLength(1)
      for (const status of ['provisional', 'superseded', 'confirmed']) {
        await sql`update events set status = ${status} where message_id = ${messageId}`
        expect(await propose('WRTEST-C')).toBeNull()
        const rows = await sql`select status from events where message_id = ${messageId}`
        expect(rows).toHaveLength(1)
        expect(rows[0].status).toBe(status)
      }
    })

    test('re-reads at once leave one proposal standing', async () => {
      await sql`delete from events where message_id = ${messageId}`
      const stored = await Promise.all([1, 2, 3, 4].map((n) => db.replaceProposal(messageId, event(`WRTEST-EV-P${n}`))))
      expect(stored.every((e) => e !== null)).toBe(true)
      const standing = await sql`select id from events where message_id = ${messageId} and status = 'provisional'`
      expect(standing).toHaveLength(1)
      // Once one is confirmed, a re-read supersedes nothing confirmed and adds nothing.
      await sql`update events set status = 'confirmed' where id = ${String(standing[0].id)}`
      expect(await db.replaceProposal(messageId, event('WRTEST-EV-P5'))).toBeNull()
      expect(await db.getEvent('WRTEST-EV-P5')).toBeNull()
    })

    test('a retried submission to a bank still deciding is refused, even at once', async () => {
      const submit = (id: string, bank: string) =>
        settle(
          db.insertApplication(
            { id, bookingId, bank, banker: 'Lim Wei Jie' },
            event(`${id}-EV`, {
              applicationId: id,
              kind: 'loan_submitted',
              reportedBy: 'Tan Mei Ling',
              verifiedBy: 'Tan Mei Ling',
              status: 'confirmed',
              source: 'staff',
              messageId: null,
              document: null,
              note: null
            })
          )
        )
      const results = await Promise.all([
        submit('WRTEST-APP-1', 'Harbour Bank'),
        submit('WRTEST-APP-2', ' harbour BANK ')
      ])
      expect(results.filter((r) => r === 'stored')).toHaveLength(1)
      expect(results.find((r) => r !== 'stored')).toBeInstanceOf(OpenApplicationError)
      const apps = await sql`select id from loan_applications where booking_id = ${bookingId}`
      expect(apps).toHaveLength(1)

      // A rejection closes the first application; the bank can then be tried again.
      await db.insertEvent(
        event('WRTEST-EV-REJ', {
          applicationId: String(apps[0].id),
          kind: 'loan_rejected',
          status: 'confirmed',
          source: 'staff',
          messageId: null,
          document: null
        })
      )
      expect(await submit('WRTEST-APP-3', 'Harbour Bank')).toBe('stored')
    })

    test('undo counts a second booked event as the booking moving on', async () => {
      const booked = (booking: Booking, id: string): CaseEvent => ({
        ...event(id, { bookingId: booking.id }),
        track: 'sales',
        kind: 'booked',
        occurredAt: '2026-09-01T09:00:00+08:00',
        recordedAt: '2026-09-18T09:00:00+08:00',
        reportedBy: 'Tan Mei Ling',
        verifiedBy: 'Tan Mei Ling',
        status: 'confirmed',
        source: 'staff',
        messageId: null,
        document: null,
        note: 'Imported From WRTEST'
      })
      const [booking] = await db.importBookings(
        { id: 'WRTEST-IMP', source: 'wrtest.csv', reportedBy: 'Tan Mei Ling', createdAt: '2026-09-18T09:00:00+08:00' },
        [
          {
            project,
            unit: 'WR-01',
            priceRm: 600000,
            bookingDate: '2026-09-01',
            buyer,
            salesOwner: 'Unassigned',
            loanOwner: 'Tan Mei Ling',
            legalFirm: 'Unassigned'
          }
        ],
        (b) => booked(b, `WRTEST-EV-BOOKED-${b.id}`)
      )
      await db.insertEvent({ ...booked(booking, 'WRTEST-EV-BOOKED-AGAIN'), note: 'Booked again by hand' })
      const outcome = await settle(db.undoImport('WRTEST-IMP', 'Tan Mei Ling', '2026-09-18T10:00:00+08:00'))
      expect(outcome).toBeInstanceOf(ImportMovedOnError)
      expect(await db.getBooking(booking.id)).not.toBeNull()
    })
  })
})
