/**
 * Saved Today and booking threads (#757): uniqueness, access, withholding, scrubbing, retention, and
 * concurrency with booking/demo deletion. Real database and real routes. Skipped without `TEST_DATABASE_URL`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, spyOn, test } from 'bun:test'
import { SQL } from 'bun'
import type { BookingDraft, IsoDate, JevService } from '@mortar/core'
import { createApp } from '../../src/app'
import { createDatabase } from '../index'
import { applySchema, deleteDemoData, resetDemoData } from '../reset'
import type { ThreadTarget, TurnInput } from '../chats'

setDefaultTimeout(60_000)
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
const PROJECT = 'CHATTEST Project'
const OWNER = 'sales-nurul-aina'
const DAY = 86_400_000

interface ThreadSummary {
  id: string
  day?: string
  bookingId?: string
  createdAt: string
  updatedAt: string
  usedAt: string
  questionCount: number
  title?: unknown
}

interface ListBody {
  today: ThreadSummary | null
  earlierDays: ThreadSummary[]
  bookings: ThreadSummary[]
}

interface ThreadBody extends ThreadSummary {
  turns: (Record<string, unknown> & {
    id: string
    createdAt: string
    answer?: string
    withheld?: boolean
    actions?: { status: string }[]
  })[]
}

const draft = (unit: string, salesOwner = 'Nurul Aina', buyerName = 'Test Buyer'): BookingDraft => ({
  project: PROJECT,
  unit,
  priceRm: 600000,
  bookingDate: '2026-09-02',
  buyer: {
    name: buyerName,
    ic: '000000-00-0001',
    phone: '+60 00-000 0001',
    age: 36,
    grossMonthlyIncomeRm: 8000,
    monthlyCommitmentsRm: 0,
    propertiesOwned: 0
  },
  salesOwner,
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Unassigned'
})

const turn = (bookingIds: string[] = [], over: Partial<TurnInput> = {}): TurnInput => ({
  question: 'What is waiting?',
  answer: 'One thing is waiting.',
  status: 'complete',
  citations: [],
  bookingIds,
  actions: [],
  blocks: [],
  ...over
})

describe.skipIf(!TEST_DATABASE_URL)('saved threads', () => {
  const sql = TEST_DATABASE_URL ? new SQL(TEST_DATABASE_URL) : (null as unknown as SQL)
  const db = createDatabase(sql)
  const chats = db.chats!
  // 2026-12-15T16:30:00Z is 2026-12-16 00:30 in Malaysia (+08:00).
  const DEFAULT_CLOCK = new Date('2026-12-15T16:30:00Z')
  const TODAY_MY: IsoDate = '2026-12-16'
  const YESTERDAY_MY: IsoDate = '2026-12-15'
  let clock = new Date(DEFAULT_CLOCK)
  const app = createApp({ db, jev: {} as JevService, jevAvailable: false, now: () => clock })
  const cookies = new Map<string, string>()

  const signIn = async (profileId: string) => {
    let cookie = cookies.get(profileId)
    if (!cookie) {
      const res = await app.fetch(
        new Request('http://test/api/session', { method: 'POST', body: JSON.stringify({ profileId }) })
      )
      cookie = res?.headers.get('set-cookie')?.split(';')[0] ?? ''
      cookies.set(profileId, cookie)
    }
    return cookie
  }
  const call = async <T = unknown>(profileId: string, method: string, path: string, body?: unknown) => {
    const res = await app.fetch(
      new Request(`http://test${path}`, {
        method,
        headers: { cookie: await signIn(profileId), 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body)
      })
    )
    return { status: res!.status, body: (await res!.json()) as T }
  }
  const list = async (profileId = OWNER) => (await call<ListBody>(profileId, 'GET', '/api/assistant/chats')).body
  const open = (id: string, profileId = OWNER) => call<ThreadBody>(profileId, 'GET', `/api/assistant/chats/${id}`)
  const openJsonl = async (id: string, profileId = OWNER) => {
    const res = await app.fetch(
      new Request(`http://test/api/assistant/chats/${id}/jsonl`, {
        headers: { cookie: await signIn(profileId) }
      })
    )
    return { status: res!.status, headers: res!.headers, text: await res!.text() }
  }

  const ensureThread = async (target: ThreadTarget, profileId = OWNER, now = clock) => {
    const id = await chats.ensure(profileId, target, now)
    expect(id).not.toBeNull()
    return id!
  }
  const dayThread = (day: IsoDate = TODAY_MY, profileId = OWNER, now = clock) =>
    ensureThread({ kind: 'day', day }, profileId, now)
  const bookingThread = (bookingId: string, profileId = OWNER, now = clock) =>
    ensureThread({ kind: 'booking', bookingId }, profileId, now)

  let unit = 0
  const importBookings = async (count = 1, buyerName = 'Test Buyer') => {
    const res = await call<{ bookings: { id: string }[]; importId: string }>(
      'manager',
      'POST',
      '/api/bookings/import',
      {
        bookings: Array.from({ length: count }, () => draft(`C-${++unit}`, 'Nurul Aina', buyerName)),
        reportedBy: 'Robert Khoo',
        source: 'chattest.csv'
      }
    )
    expect(res.status).toBe(200)
    return { ids: res.body.bookings.map((b) => b.id), importId: res.body.importId }
  }
  const booking = async (buyerName = 'Test Buyer') => (await importBookings(1, buyerName)).ids[0]!
  const turnCount = async (chatId: string) =>
    Number((await sql`select count(*) as n from assistant_turns where chat_id = ${chatId}`)[0].n)

  const clean = async () => {
    await sql`delete from assistant_chats`
    await sql`delete from booking_removals where project = ${PROJECT}`
    await sql`delete from bookings where project = ${PROJECT}`
    await sql`delete from imports where source = 'chattest.csv'`
  }
  beforeAll(async () => {
    await applySchema(sql)
    await clean()
  })
  beforeEach(async () => {
    clock = new Date(DEFAULT_CLOCK)
    await sql`delete from assistant_chats`
  })
  afterAll(async () => {
    await clean()
    await sql.end()
  })

  test('one Today thread per profile and Malaysian day, one per profile and booking, with no titles or rename', async () => {
    const b1 = await booking()
    const [todayA, todayB] = await Promise.all([dayThread(TODAY_MY), dayThread(TODAY_MY)])
    expect(todayA).toBe(todayB)
    const earlier = await dayThread(YESTERDAY_MY)
    expect(earlier).not.toBe(todayA)
    const otherProfileDay = await dayThread(TODAY_MY, 'manager')
    expect(otherProfileDay).not.toBe(todayA)

    const [btA, btB] = await Promise.all([bookingThread(b1), bookingThread(b1)])
    expect(btA).toBe(btB)
    expect(await bookingThread(b1, 'manager')).not.toBe(btA)
    expect(await chats.ensure(OWNER, { kind: 'booking', bookingId: 'BK-999999' }, clock)).toBeNull()

    expect(await chats.saveTurn(OWNER, todayA, turn(), clock)).toBe(true)
    expect(await chats.saveTurn(OWNER, btA, turn([b1]), clock)).toBe(true)

    const cols = await sql`select column_name from information_schema.columns where table_name = 'assistant_chats'`
    expect(cols.map((c: { column_name: string }) => c.column_name)).not.toContain('title')

    const listed = await list()
    const iso = clock.toISOString()
    expect(listed).toEqual({
      today: { id: todayA, day: TODAY_MY, createdAt: iso, updatedAt: iso, usedAt: iso, questionCount: 1 },
      earlierDays: [{ id: earlier, day: YESTERDAY_MY, createdAt: iso, updatedAt: iso, usedAt: iso, questionCount: 0 }],
      bookings: [{ id: btA, bookingId: b1, createdAt: iso, updatedAt: iso, usedAt: iso, questionCount: 1 }]
    })

    const opened = await open(todayA)
    expect(opened.status).toBe(200)
    expect(opened.body.title).toBeUndefined()
    expect(opened.body.turns).toEqual([
      {
        id: expect.any(String),
        createdAt: iso,
        question: 'What is waiting?',
        answer: 'One thing is waiting.',
        status: 'complete',
        citations: [],
        actions: [],
        blocks: [],
        suggestions: []
      }
    ])

    // Rename route does not exist.
    expect((await call(OWNER, 'PATCH', `/api/assistant/chats/${todayA}`, { title: 'Monday' })).status).toBe(404)

    expect((await call(OWNER, 'DELETE', `/api/assistant/chats/${todayA}`)).status).toBe(200)
    expect((await open(todayA)).status).toBe(404)
    expect((await list()).today).toBeNull()
    expect(await turnCount(todayA)).toBe(0)
  })

  test('another profile, a Manager included, gets the 404 of a missing thread', async () => {
    const id = await dayThread()
    await chats.saveTurn(OWNER, id, turn(), clock)
    const missing = await open(crypto.randomUUID())
    expect(missing.status).toBe(404)

    for (const other of ['manager', 'sales-farah-izzati']) {
      expect(await list(other)).toEqual({ today: null, earlierDays: [], bookings: [] })
      expect(await open(id, other)).toEqual(missing)
      expect(await call(other, 'DELETE', `/api/assistant/chats/${id}`)).toEqual(missing)
      expect(await chats.saveTurn(other, id, turn(), clock)).toBe(false)
    }
    expect(await turnCount(id)).toBe(1)

    const anonymous = await app.fetch(new Request(`http://test/api/assistant/chats/${id}`))
    expect(anonymous!.status).toBe(401)
  })

  test('a booking thread closes when access is lost and reopens when access returns', async () => {
    const mine = await booking()
    const id = await bookingThread(mine)
    await chats.saveTurn(OWNER, id, turn([], { question: 'How is this booking?' }), clock)
    const missing = await open(crypto.randomUUID())
    expect((await open(id)).status).toBe(200)
    expect((await list()).bookings.map((b) => b.id)).toEqual([id])

    await sql`update bookings set sales_owner = 'Farah Izzati' where id = ${mine}`
    const later = new Date(clock.getTime() + DAY)
    clock = later
    expect(await open(id)).toEqual(missing)
    expect(await call(OWNER, 'DELETE', `/api/assistant/chats/${id}`)).toEqual(missing)
    expect((await list()).bookings).toEqual([])
    const [row] = await sql`select used_at from assistant_chats where id = ${id}`
    expect(new Date(row.used_at as string).toISOString()).toBe(DEFAULT_CLOCK.toISOString())

    await sql`update bookings set sales_owner = 'Nurul Aina' where id = ${mine}`
    expect((await list()).bookings.map((b) => b.id)).toEqual([id])
    expect((await open(id)).status).toBe(200)
  })

  test('a turn on a booking the person can no longer open is withheld: its ID and time only', async () => {
    const mine = await booking()
    const id = await dayThread()
    await chats.saveTurn(OWNER, id, turn(), clock)
    await chats.saveTurn(OWNER, id, turn([mine], { question: 'And this buyer?', answer: 'Waiting on papers.' }), clock)
    expect((await open(id)).body.turns[1]!.answer).toBe('Waiting on papers.')

    await sql`update bookings set sales_owner = 'Farah Izzati' where id = ${mine}`
    const opened = (await open(id)).body
    expect(opened.turns[0]!.answer).toBe('One thing is waiting.')
    expect(opened.turns[1]).toEqual({ id: expect.any(String), createdAt: clock.toISOString(), withheld: true })
    expect(JSON.stringify(opened)).not.toContain(mine)

    await sql`update bookings set sales_owner = 'Nurul Aina' where id = ${mine}`
    expect((await open(id)).body.turns[1]!.answer).toBe('Waiting on papers.')
  })

  test('a cited booking and a proposed booking count as dependencies', async () => {
    const [cited, proposed] = (await importBookings(2)).ids as [string, string]
    const id = await dayThread()
    const action = {
      id: 'A-1',
      bookingId: proposed,
      title: 'Call',
      summary: 'Add task',
      expiresAt: clock.toISOString()
    }
    await chats.saveTurn(OWNER, id, turn([], { citations: [cited] }), clock)
    await chats.saveTurn(OWNER, id, turn([], { actions: [action] }), clock)
    await sql`update bookings set sales_owner = 'Farah Izzati' where id in ${sql([cited, proposed])}`
    expect((await open(id)).body.turns.map((t) => t.withheld)).toEqual([true, true])
  })

  test('no IC, phone, email, account number, address or long unlabelled number is stored; names and amounts stay', async () => {
    const mine = await booking('Test Buyer')
    const id = await dayThread()
    const text =
      'Test Buyer RM 550,000, IC 000000-00-0009, phone +60 12-000 0000, buyer +60 00-000 0001, ' +
      'mail a@example.test, account no 000000000000, ref 514234567891.\n' +
      '12 Jalan Contoh, 50450 Kuala Lumpur, 987654321012\n' +
      'Jalan Ampang RM 620,000'
    const action = {
      id: 'A-9',
      bookingId: mine,
      title: 'Call +60 00-000 0001 ref 514234567891',
      summary: 'Call +60 00-000 0001 ref 514234567891',
      expiresAt: clock.toISOString()
    }
    expect(
      await chats.saveTurn(OWNER, id, turn([mine], { question: text, answer: text, actions: [action] }), clock)
    ).toBe(true)
    const [saved] = await sql`select question, answer, actions from assistant_turns where chat_id = ${id}`
    const stored = JSON.stringify(saved)
    for (const secret of [
      '000000-00-0009',
      '12-000 0000',
      '00-000 0001',
      'a@example.test',
      '000000000000',
      '514234567891',
      '987654321012',
      'Jalan Contoh',
      '50450 Kuala Lumpur',
      'Jalan Ampang',
      '[AMOUNT_',
      '[ADDR_',
      '[REF_',
      '[IC_',
      '[PHONE_',
      '[EMAIL_',
      '[ACCOUNT_'
    ]) {
      expect(stored).not.toContain(secret)
    }
    expect(stored).toContain('Test Buyer')
    expect(stored).toContain('RM 550,000')
    expect(stored).toContain('[hidden]')

    // A buyer name holding contact data is refused by mask-turn.ts restore.
    const badName = await booking('Farid 00-000 1234')
    expect(await chats.saveTurn(OWNER, id, turn([badName], { question: 'From Farid 00-000 1234' }), clock)).toBe(true)
    const [badRow] = await sql`select question from assistant_turns where chat_id = ${id} order by id desc limit 1`
    expect(String(badRow.question)).not.toContain('00-000 1234')
    expect(String(badRow.question)).toContain('[hidden]')
  })

  test.each([
    ['(012) 000 0000', '000 0000'],
    ['012.000.0000', '000.0000'],
    ['+60 00-000 0009', '000 0009'],
    ['(03) 0000 0000', '0000'],
    ['account: 123,456,789', '456'],
    ['5142.3456.7891', '3456'],
    ['RM514234567891', '514234567891'],
    ['12 Kampung Contoh, Ipoh', 'Contoh'],
    ['12 example road, testville', 'example road'],
    ['12 Example Rd, Ipoh', 'Example Rd'],
    ['012/345-6789', '6789'],
    ['000000/00/0009', '0009'],
    ['000000 / 00 / 0009', '0009'],
    ['012/3456/78901', '3456'],
    ['01/02/1990/0009', '0009'],
    ['Send it to 12 Example Rd. Buyer will sign.', 'Example Rd'],
    ['Deliver to 12 Example Road in Ipoh.', 'Example Road'],
    ['45 Contoh Tiga Kata Rd, JB', 'Contoh'],
    ['IC 000000\u201300\u20130009', '0009'],
    ['7000_0000_0009', '0009'],
    ['buyerx @ example.test', 'buyerx'],
    ['buy\u00e9r@ex\u00e4mple.test', 'mple.test'],
    ['Lot 000009, Jalan Contoh', '000009']
  ])('a private detail the masker does not know is not stored: %s', async (text, secret) => {
    const id = await dayThread()
    const action = { id: 'A-8', bookingId: await booking(), title: text, summary: text, owner: `Nurul ${text}` }
    const saved = { ...action, expiresAt: clock.toISOString() }
    await chats.saveTurn(OWNER, id, turn([], { question: text, answer: `Note ${text}`, actions: [saved] }), clock)
    const [row] =
      await sql`select question, answer, actions::text as actions from assistant_turns where chat_id = ${id}`
    expect(JSON.stringify(row)).not.toContain(secret)
  })

  test('ordinary words, dates, units and amounts are stored as written', async () => {
    const id = await dayThread()
    const answer = [
      'There are a lot of papers waiting on BK-9009, A-09-06, since 2026-12-19 and 23/12/2026.',
      '1. 2026-12-19: SPA signed (2026-12-20)',
      'RM 12,550,000, up from RM 612800; MYR 550,000.00. RM 12,550,000.50 and 22, 22, 13 and 3.',
      'We have 5 main road facing units left for BK-9009.',
      'This lot is overdue since 19.12.2026, or 2026/12/19.'
    ].join('\n')
    await chats.saveTurn(OWNER, id, turn([], { answer }), clock)
    const [row] = await sql`select answer from assistant_turns where chat_id = ${id}`
    expect(row.answer).toBe(answer)
  })

  test('a proposal opens with its real state, and without a card when its row is gone', async () => {
    const mine = await booking()
    const id = await dayThread()
    const later = new Date(clock.getTime() + 600_000).toISOString()
    const past = new Date(clock.getTime() - 1).toISOString()
    const states = ['approved', 'cancelled', 'failed', 'expired', 'pending', 'pending']
    const actions = []
    for (const [i, status] of states.entries()) {
      const actionId = crypto.randomUUID()
      await db.actions.insert({
        id: actionId,
        kind: 'propose_add_task',
        args: {},
        bookingId: mine,
        requestedBy: OWNER,
        channel: 'web',
        conversation: id,
        createdAt: clock
      })
      await sql`update assistant_actions set status = ${status} where id = ${actionId}`
      actions.push({
        id: actionId,
        bookingId: mine,
        title: `Card ${i}`,
        summary: `Card ${i}`,
        expiresAt: i === 5 ? past : later
      })
    }
    actions.push({ id: crypto.randomUUID(), bookingId: mine, title: 'Gone', summary: 'Gone', expiresAt: later })
    // Another person's proposal never shows its state here.
    const theirs = crypto.randomUUID()
    await db.actions.insert({
      id: theirs,
      kind: 'propose_add_task',
      args: {},
      bookingId: mine,
      requestedBy: 'manager',
      channel: 'web',
      conversation: theirs,
      createdAt: clock
    })
    actions.push({ id: theirs, bookingId: mine, title: 'Theirs', summary: 'Theirs', expiresAt: later })
    await chats.saveTurn(OWNER, id, turn([], { actions }), clock)
    const shown = (await open(id)).body.turns[0]!.actions!
    expect(shown).toHaveLength(states.length)
    expect(shown.map((a) => a.status)).toEqual(['approved', 'cancelled', 'failed', 'expired', 'pending', 'expired'])
  })

  test('a proposal opens with the due date it holds now, not the one saved with the turn', async () => {
    const mine = await booking()
    const id = await dayThread()
    const actionId = crypto.randomUUID()
    await db.actions.insert({
      id: actionId,
      kind: 'propose_add_task',
      args: { dueOn: '2026-12-18' },
      bookingId: mine,
      requestedBy: OWNER,
      channel: 'web',
      conversation: id,
      createdAt: clock
    })
    const expiresAt = new Date(clock.getTime() + 600_000).toISOString()
    const action = { id: actionId, bookingId: mine, title: 'Call', summary: 'Call', dueOn: '2026-12-18', expiresAt }
    await chats.saveTurn(OWNER, id, turn([], { actions: [action] }), clock)
    await db.actions.setDueOn(actionId, OWNER, '2026-12-22', new Date(clock.getTime() - 600_000))
    expect((await open(id)).body.turns[0]!.actions![0]).toMatchObject({ dueOn: '2026-12-22', status: 'pending' })
  })

  test('deleting a booking or undoing its import deletes its threads and every dependent turn', async () => {
    const single = await booking()
    const { ids, importId } = await importBookings(2)
    for (const [gone, remove] of [
      [single, () => call(OWNER, 'DELETE', `/api/bookings/${single}`, { reportedBy: 'Nurul Aina' })],
      [ids[1]!, () => call('manager', 'POST', `/api/imports/${importId}/undo`, { reportedBy: 'Robert Khoo' })]
    ] as const) {
      await sql`delete from assistant_chats`
      const dayId = await dayThread()
      const ownerBookThread = await bookingThread(gone, OWNER)
      const managerBookThread = await bookingThread(gone, 'manager')
      await chats.saveTurn(OWNER, dayId, turn([gone], { question: 'About Test Buyer?' }), clock)
      await chats.saveTurn(OWNER, dayId, turn(), clock)
      await chats.saveTurn(OWNER, ownerBookThread, turn([], { question: 'Thread note' }), clock)
      expect((await remove()).status).toBe(200)
      expect(await turnCount(dayId)).toBe(1)
      expect((await open(ownerBookThread)).status).toBe(404)
      expect((await open(managerBookThread, 'manager')).status).toBe(404)
      const opened = (await open(dayId)).body
      expect(JSON.stringify(opened)).not.toContain('Test Buyer')
      expect(await chats.saveTurn(OWNER, dayId, turn([gone]), clock)).toBe(false)
      expect(await turnCount(dayId)).toBe(1)
    }
  })

  test('Delete Demo Data clears every saved thread and keeps visitor bookings', async () => {
    const visitor = await booking()
    const mine = await dayThread()
    const theirs = await bookingThread(visitor, 'manager')
    await chats.saveTurn(OWNER, mine, turn([visitor]), clock)
    await chats.saveTurn('manager', theirs, turn(), clock)
    await deleteDemoData(sql)
    expect(Number((await sql`select count(*) as n from assistant_chats`)[0].n)).toBe(0)
    expect(Number((await sql`select count(*) as n from assistant_turns`)[0].n)).toBe(0)
    expect(await db.getBooking(visitor)).not.toBeNull()

    await dayThread()
    await resetDemoData(sql)
    expect(await list()).toEqual({ today: null, earlierDays: [], bookings: [] })
    await deleteDemoData(sql)
  })

  test('a thread unused for 90 days goes at list and server start, and opening an old one never revives it', async () => {
    const old = new Date(clock.getTime() - 91 * DAY)
    const recent = new Date(clock.getTime() - 89 * DAY)
    const count = async () => Number((await sql`select count(*) as n from assistant_chats`)[0].n)

    await dayThread('2026-09-01', OWNER, old)
    await dayThread('2026-09-01', 'manager', old)
    const kept = await dayThread(TODAY_MY, OWNER, recent)
    const oldOpen = await dayThread('2026-09-02', OWNER, old)
    // Opening an old thread answers 404 and leaves used_at alone.
    expect((await open(oldOpen)).status).toBe(404)
    expect(await count()).toBe(4)
    // Opening a recent thread refreshes its last use.
    expect((await open(kept)).status).toBe(200)
    expect((await open(kept)).body.usedAt).toBe(clock.toISOString())

    const listed = await list()
    expect([listed.today?.id, ...listed.earlierDays.map((c) => c.id)].filter(Boolean)).toEqual([kept])
    expect(await count()).toBe(1)

    await dayThread('2026-09-03', 'manager', old)
    await applySchema(sql)
    expect(await count()).toBe(1)
  })

  test('a save or a new question never brings an expired thread back', async () => {
    const mine = await booking()
    const old = new Date(clock.getTime() - 91 * DAY)
    const expired = await bookingThread(mine, OWNER, old)
    await chats.saveTurn(OWNER, expired, turn([mine]), old)
    expect(await chats.saveTurn(OWNER, expired, turn([mine]), clock)).toBe(false)
    const fresh = await bookingThread(mine)
    expect(fresh).not.toBe(expired)
    expect((await open(fresh)).body.turns).toEqual([])
  })

  test('saving a turn counts as use, and a purge does not wait for a thread in use', async () => {
    const id = await dayThread(TODAY_MY, OWNER, new Date(clock.getTime() - 89 * DAY))
    await chats.saveTurn(OWNER, id, turn(), clock)
    await chats.purgeUnused(new Date(clock.getTime() + 2 * DAY))
    expect((await open(id)).status).toBe(200)

    const old = await dayThread('2026-09-01', OWNER, new Date(clock.getTime() - 91 * DAY))
    await sql.begin(async (tx) => {
      await tx`select id from assistant_chats where id = ${old} for update`
      await chats.purgeUnused(clock)
    })
    await chats.purgeUnused(clock)
    expect(Number((await sql`select count(*) as n from assistant_chats where id = ${old}`)[0].n)).toBe(0)
  })

  test('100 threads for each profile, the least recently used one making room', async () => {
    const ids: string[] = []
    const baseDay = Date.parse('2026-01-01T00:00:00Z')
    const dayAt = (i: number) => new Date(baseDay + i * DAY).toISOString().slice(0, 10) as IsoDate
    for (let i = 0; i < 100; i++)
      ids.push(await dayThread(dayAt(i), OWNER, new Date(clock.getTime() - (200 - i) * 1000)))
    await dayThread(TODAY_MY, 'manager')
    await Promise.all([dayThread(dayAt(100)), dayThread(dayAt(101)), dayThread(dayAt(102))])
    const listed = await list()
    const kept = [listed.today?.id, ...listed.earlierDays.map((c) => c.id)].filter(Boolean)
    expect(kept).toHaveLength(100)
    for (const gone of ids.slice(0, 3)) expect(kept).not.toContain(gone)
    expect((await list('manager')).today).not.toBeNull()
  })

  test('100 turns for each thread, the oldest making room', async () => {
    const id = await dayThread()
    for (let i = 0; i < 99; i++) await chats.saveTurn(OWNER, id, turn([], { question: `Question ${i}` }), clock)
    const last = await Promise.all(Array.from({ length: 3 }, () => chats.saveTurn(OWNER, id, turn(), clock)))
    expect(last).toEqual([true, true, true])
    const kept = (await chats.get(OWNER, id, clock))!.turns
    expect(kept).toHaveLength(100)
    expect(kept[0]!.question).toBe('Question 2')
  })

  test('a failed save does not log the raw database error or question text', async () => {
    const id = await dayThread()
    const spy = spyOn(console, 'error').mockImplementation(() => {})
    try {
      await expect(
        chats.saveTurn(
          OWNER,
          id,
          turn([], { question: 'secret question text', status: 'invalid' as TurnInput['status'] }),
          clock
        )
      ).rejects.toThrow('chat save failed')
      expect(spy).toHaveBeenCalledTimes(1)
      const logged = JSON.stringify(spy.mock.calls[0])
      expect(logged).toContain('chats: save failed')
      expect(logged).toContain('23514')
      expect(logged).not.toContain('secret question text')
      expect(logged).not.toContain('assistant_turns_status_check')
    } finally {
      spy.mockRestore()
    }
  })

  test('saving, listing, opening and deleting threads leave the snapshot cache alone', async () => {
    const before = db.snapshotVersion!()
    const id = await dayThread()
    await chats.saveTurn(OWNER, id, turn(), clock)
    await call(OWNER, 'GET', '/api/assistant/chats')
    await call(OWNER, 'GET', `/api/assistant/chats/${id}`)
    await openJsonl(id)
    await call(OWNER, 'DELETE', `/api/assistant/chats/${id}`)
    expect(db.snapshotVersion!()).toBe(before)
  })

  test('jsonl exports a thread one turn per line oldest first with matching headers, access, masking and action states', async () => {
    const mine = await booking('Test Buyer')
    const hidden = await booking('Other Buyer')
    const dayId = await dayThread()
    const bookId = await bookingThread(mine)

    // Empty thread has no blank line.
    const empty = await openJsonl(bookId)
    expect(empty.status).toBe(200)
    expect(empty.headers.get('content-type')).toBe('application/x-ndjson; charset=utf-8')
    expect(empty.headers.get('content-disposition')).toBe(`attachment; filename="mortar-chat-${mine}.jsonl"`)
    expect(empty.text).toBe('')

    const actionId = crypto.randomUUID()
    const goneActionId = crypto.randomUUID()
    await db.actions.insert({
      id: actionId,
      kind: 'propose_add_task',
      args: { dueOn: '2026-12-18' },
      bookingId: mine,
      requestedBy: OWNER,
      channel: 'web',
      conversation: dayId,
      createdAt: clock
    })
    await db.actions.setDueOn(actionId, OWNER, '2026-12-22', new Date(clock.getTime() - 600_000))
    const expiresAt = new Date(clock.getTime() + 600_000).toISOString()

    await chats.saveTurn(
      OWNER,
      dayId,
      turn([mine], {
        question: 'First?\nSecond line 000000-00-0009 +60 00-000 0001',
        answer: 'Line 1\nLine 2 RM 550,000',
        actions: [
          { id: actionId, bookingId: mine, title: 'Call', summary: 'Call', dueOn: '2026-12-18', expiresAt },
          { id: goneActionId, bookingId: mine, title: 'Gone', summary: 'Gone', expiresAt }
        ]
      }),
      clock
    )
    await chats.saveTurn(OWNER, dayId, turn([hidden], { question: 'Hidden?', answer: 'Secret turn.' }), clock)

    await sql`update bookings set sales_owner = 'Farah Izzati' where id = ${hidden}`
    const res = await openJsonl(dayId)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('application/x-ndjson; charset=utf-8')
    expect(res.headers.get('content-disposition')).toBe(`attachment; filename="mortar-chat-${TODAY_MY}.jsonl"`)
    expect(res.text).not.toContain('000000-00-0009')
    expect(res.text).not.toContain('00-000 0001')
    expect(res.text).not.toContain('Secret turn.')
    expect(res.text).not.toContain(hidden)

    const lines = res.text.split('\n')
    expect(lines).toHaveLength(2)
    expect(lines.every((line) => line.length > 0)).toBe(true)
    const parsed = lines.map((line) => JSON.parse(line) as Record<string, unknown>)
    const fromGet = (await open(dayId)).body.turns
    expect(parsed).toEqual(fromGet)
    expect(parsed[0]!.actions).toMatchObject([{ id: actionId, dueOn: '2026-12-22', status: 'pending' }])
    expect(parsed[1]).toEqual({ id: expect.any(String), createdAt: clock.toISOString(), withheld: true })

    // Anonymous, other profiles (manager included), unknown ID, lost booking access, and expired thread.
    const anonymous = await app.fetch(new Request(`http://test/api/assistant/chats/${dayId}/jsonl`))
    expect(anonymous!.status).toBe(401)
    expect((await openJsonl(dayId, 'manager')).status).toBe(404)
    expect((await openJsonl(dayId, 'sales-farah-izzati')).status).toBe(404)
    expect((await openJsonl(crypto.randomUUID())).status).toBe(404)

    await sql`update bookings set sales_owner = 'Farah Izzati' where id = ${mine}`
    expect((await openJsonl(bookId)).status).toBe(404)

    const old = new Date(clock.getTime() - 91 * DAY)
    const expired = await dayThread('2026-09-02', OWNER, old)
    expect((await openJsonl(expired)).status).toBe(404)
  })

  describe('a save and a delete at the same time, in both orders', () => {
    const waiting = async (n: number) => {
      for (let i = 0; i < 500; i++) {
        const [row] = await sql`select count(*) as n from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock'`
        if (Number(row.n) >= n) return
        await Bun.sleep(10)
      }
      throw new Error(`never saw ${n} waiting`)
    }
    const race = async <A, B>(table: string, first: () => Promise<A>, second: () => Promise<B>) => {
      let release!: () => void
      const gate = new Promise<void>((resolve) => (release = resolve))
      let held!: () => void
      const locked = new Promise<void>((resolve) => (held = resolve))
      const holder = sql.begin(async (tx) => {
        await tx.unsafe(`lock table ${table} in share mode`)
        held()
        await gate
      })
      await locked
      let a!: Promise<A>
      let b!: Promise<B>
      try {
        a = first()
        await waiting(1)
        b = second()
        await waiting(2)
      } finally {
        release()
        await holder
      }
      return Promise.all([a, b])
    }

    type Case = {
      name: string
      pause: string
      setUp: () => Promise<{ bookingId: string; remove: (chat: string) => Promise<unknown> }>
    }
    const cases: Case[] = [
      {
        name: 'thread delete',
        pause: 'assistant_turns',
        setUp: async () => ({ bookingId: await booking(), remove: (chat) => chats.remove(OWNER, chat) })
      },
      {
        name: 'booking delete',
        pause: 'booking_removals',
        setUp: async () => {
          const bookingId = await booking()
          return { bookingId, remove: () => db.deleteBooking(bookingId, 'Nurul Aina', clock.toISOString()) }
        }
      },
      {
        name: 'import undo',
        pause: 'jev_answers',
        setUp: async () => {
          const { ids, importId } = await importBookings()
          return { bookingId: ids[0]!, remove: () => db.undoImport(importId, 'Robert Khoo', clock.toISOString()) }
        }
      },
      {
        name: 'demo delete',
        pause: 'jev_answers',
        setUp: async () => ({ bookingId: await booking(), remove: () => deleteDemoData(sql) })
      }
    ]

    for (const c of cases) {
      test(`${c.name} first: the save writes nothing`, async () => {
        const { bookingId, remove } = await c.setUp()
        const id = await dayThread()
        const [, saved] = await race(
          c.pause,
          () => remove(id),
          () => chats.saveTurn(OWNER, id, turn([bookingId]), clock)
        )
        expect(saved).toBe(false)
        expect(await turnCount(id)).toBe(0)
      })

      test(`save first, then ${c.name}: the turn goes with it`, async () => {
        const { bookingId, remove } = await c.setUp()
        const id = await dayThread()
        const [saved] = await race(
          'assistant_turns',
          () => chats.saveTurn(OWNER, id, turn([bookingId]), clock),
          () => remove(id)
        )
        expect(saved).toBe(true)
        expect(await turnCount(id)).toBe(0)
      })
    }

    test('Delete Demo Data waits for threads in ID order, so a purge cannot deadlock with it', async () => {
      const demo = await booking()
      await sql`update bookings set demo_seed = true where id = ${demo}`
      await sql`insert into assistant_chats (id, profile_id, day, booking_id, created_at, updated_at, used_at) values
        ('a-thread', ${OWNER}, ${TODAY_MY}, null, ${clock}, ${clock}, ${clock}),
        ('b-thread', ${OWNER}, null, ${demo}, ${clock}, ${clock}, ${clock})`
      let deletion: Promise<void> = Promise.resolve()
      // The purge holds the first thread and wants the second.
      await sql.begin(async (tx) => {
        await tx`select id from assistant_chats where id = 'a-thread' for update`
        deletion = deleteDemoData(sql)
        await Bun.sleep(300)
        await tx`select id from assistant_chats where id = 'b-thread' for update`
      })
      await deletion
      expect(Number((await sql`select count(*) as n from assistant_chats`)[0].n)).toBe(0)
    })

    test('purgeUnused and deleteBooking run together without deadlocking', async () => {
      const b1 = await booking()
      const old = new Date(clock.getTime() - 91 * DAY)
      const d1 = await dayThread('2026-09-01', OWNER, old)
      const d2 = await dayThread('2026-09-02', OWNER, old)
      await chats.saveTurn(OWNER, d1, turn([b1]), old)
      await chats.saveTurn(OWNER, d2, turn([b1]), old)
      const [, deleted] = await Promise.all([
        chats.purgeUnused(clock),
        db.deleteBooking(b1, 'Nurul Aina', clock.toISOString())
      ])
      expect(deleted).toBe(true)
      expect(Number((await sql`select count(*) as n from assistant_chats`)[0].n)).toBe(0)
    })
  })
})
