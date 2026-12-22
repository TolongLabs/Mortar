/**
 * Saved chats (#757): who may open one, what a turn keeps, and that a deleted chat or booking never comes
 * back. Real database and real routes. Skipped without `TEST_DATABASE_URL`.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { SQL } from 'bun'
import type { BookingDraft, JevService } from '@mortar/core'
import { createApp } from '../../src/app'
import { createDatabase } from '../index'
import { applySchema, deleteDemoData, resetDemoData } from '../reset'
import type { TurnInput } from '../chats'

setDefaultTimeout(60_000)
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
const PROJECT = 'CHATTEST Project'
const OWNER = 'sales-nurul-aina'
const DAY = 86_400_000

/** The fields these tests read, whichever route answered; the rest of each row is left open. */
interface Body {
  chats: (Record<string, unknown> & { id: string; title: string | null })[]
  title: string | null
  turns: (Record<string, unknown> & { answer?: string; withheld?: boolean; actions?: { status: string }[] })[]
  bookings: { id: string }[]
  importId: string
}

const draft = (unit: string, salesOwner = 'Nurul Aina'): BookingDraft => ({
  project: PROJECT,
  unit,
  priceRm: 600000,
  bookingDate: '2026-09-02',
  buyer: {
    name: 'Test Buyer',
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
  ...over
})

describe.skipIf(!TEST_DATABASE_URL)('saved chats', () => {
  const sql = TEST_DATABASE_URL ? new SQL(TEST_DATABASE_URL) : (null as unknown as SQL)
  const db = createDatabase(sql)
  const chats = db.chats!
  let clock = new Date()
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
  const call = async (profileId: string, method: string, path: string, body?: unknown) => {
    const res = await app.fetch(
      new Request(`http://test${path}`, {
        method,
        headers: { cookie: await signIn(profileId), 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body)
      })
    )
    return { status: res!.status, body: (await res!.json()) as Body }
  }
  const list = async (profileId = OWNER) => (await call(profileId, 'GET', '/api/assistant/chats')).body.chats
  const open = (id: string, profileId = OWNER) => call(profileId, 'GET', `/api/assistant/chats/${id}`)

  const newChat = async (profileId = OWNER, now = clock) => {
    const id = crypto.randomUUID()
    expect(await chats.create(profileId, id, now)).toBe(true)
    return id
  }
  let unit = 0
  const importBookings = async (count = 1) => {
    const res = await call('manager', 'POST', '/api/bookings/import', {
      bookings: Array.from({ length: count }, () => draft(`C-${++unit}`)),
      reportedBy: 'Robert Khoo',
      source: 'chattest.csv'
    })
    expect(res.status).toBe(200)
    return {
      ids: res.body.bookings.map((b: { id: string }) => b.id) as string[],
      importId: res.body.importId as string
    }
  }
  const booking = async () => (await importBookings()).ids[0]!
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
    clock = new Date()
    await sql`delete from assistant_chats`
  })
  afterAll(async () => {
    await clean()
    await sql.end()
  })

  test('the owner lists, opens, renames and deletes a chat', async () => {
    const id = await newChat()
    expect(await chats.saveTurn(OWNER, id, turn(), clock)).toBe(true)

    expect(await list()).toEqual([
      { id, title: 'What is waiting?', createdAt: clock.toISOString(), updatedAt: clock.toISOString() }
    ])
    const opened = await open(id)
    expect(opened.status).toBe(200)
    expect(opened.body.title).toBe('What is waiting?')
    expect(opened.body.turns).toEqual([
      {
        id: expect.any(String),
        createdAt: clock.toISOString(),
        question: 'What is waiting?',
        answer: 'One thing is waiting.',
        status: 'complete',
        citations: [],
        actions: []
      }
    ])

    expect((await call(OWNER, 'PATCH', `/api/assistant/chats/${id}`, { title: '  Monday  ' })).status).toBe(200)
    expect((await open(id)).body.title).toBe('Monday')

    expect((await call(OWNER, 'DELETE', `/api/assistant/chats/${id}`)).status).toBe(200)
    expect((await open(id)).status).toBe(404)
    expect(await list()).toEqual([])
    expect(await turnCount(id)).toBe(0)
  })

  test('another profile, a Manager included, gets the 404 of a chat that does not exist', async () => {
    const id = await newChat()
    await chats.saveTurn(OWNER, id, turn(), clock)
    const missing = await open(crypto.randomUUID())
    expect(missing.status).toBe(404)

    for (const other of ['manager', 'sales-farah-izzati']) {
      expect(await list(other)).toEqual([])
      expect(await open(id, other)).toEqual(missing)
      expect(await call(other, 'PATCH', `/api/assistant/chats/${id}`, { title: 'Mine' })).toEqual(missing)
      expect(await call(other, 'DELETE', `/api/assistant/chats/${id}`)).toEqual(missing)
      // Nor can the other profile take the id or write into the chat.
      expect(await chats.create(other, id, clock)).toBe(false)
      expect(await chats.saveTurn(other, id, turn(), clock)).toBe(false)
    }
    expect((await open(id)).body.title).toBe('What is waiting?')
    expect(await turnCount(id)).toBe(1)
    expect(await chats.create(OWNER, id, clock)).toBe(true)

    const anonymous = await app.fetch(new Request(`http://test/api/assistant/chats/${id}`))
    expect(anonymous!.status).toBe(401)
  })

  test('a title is at most 80 characters and no saved text holds an IC, phone, email or account number', async () => {
    const id = await newChat()
    const secret = 'IC 000000-00-0009, phone +60 12-000 0000, mail a@example.test, account no 000000000000'
    // The buyer's made-up number has a shape no pattern knows; the turn's booking names it.
    const buyers = `${secret}, buyer +60 00-000 0001`
    const mine = await booking()
    await chats.saveTurn(OWNER, id, turn([mine], { question: buyers, answer: buyers }), clock)
    const stored = JSON.stringify([
      await sql`select title from assistant_chats`,
      await sql`select question, answer from assistant_turns`
    ])
    for (const value of ['000000-00-0009', '12-000 0000', '00-000 0001', 'a@example.test', '000000000000'])
      expect(stored).not.toContain(value)
    expect(stored).toContain('[hidden]')

    const rename = (title: unknown) => call(OWNER, 'PATCH', `/api/assistant/chats/${id}`, { title })
    expect((await rename('x'.repeat(81))).status).toBe(400)
    expect((await rename('   ')).status).toBe(400)
    expect((await rename(7)).status).toBe(400)
    expect((await rename('call +60 12-000 0000')).status).toBe(200)
    expect((await open(id)).body.title).toBe('call [hidden]')

    const long = await newChat()
    await chats.saveTurn(OWNER, long, turn([], { question: 'y'.repeat(200) }), clock)
    expect((await open(long)).body.title).toBe('y'.repeat(80))
  })

  test('a turn on a booking the person can no longer open is withheld, and the title with it', async () => {
    const mine = await booking()
    const id = await newChat()
    await chats.saveTurn(OWNER, id, turn(), clock)
    await chats.saveTurn(OWNER, id, turn([mine], { question: 'And this buyer?', answer: 'Waiting on papers.' }), clock)
    expect((await open(id)).body.turns[1].answer).toBe('Waiting on papers.')

    await sql`update bookings set sales_owner = 'Farah Izzati' where id = ${mine}`
    const opened = (await open(id)).body
    expect(opened.title).toBeNull()
    expect(opened.turns[0].answer).toBe('One thing is waiting.')
    expect(opened.turns[1]).toEqual({ id: expect.any(String), createdAt: clock.toISOString(), withheld: true })
    expect(JSON.stringify(opened)).not.toContain(mine)
    expect((await list())[0].title).toBeNull()

    await sql`update bookings set sales_owner = 'Nurul Aina' where id = ${mine}`
    expect((await list())[0].title).toBe('What is waiting?')
  })

  test('a cited booking and a proposed booking count as dependencies', async () => {
    const [cited, proposed] = (await importBookings(2)).ids as [string, string]
    const id = await newChat()
    const action = { id: 'A-1', bookingId: proposed, summary: 'Add task', expiresAt: clock.toISOString() }
    await chats.saveTurn(OWNER, id, turn([], { citations: [cited] }), clock)
    await chats.saveTurn(OWNER, id, turn([], { actions: [action] }), clock)
    await sql`update bookings set sales_owner = 'Farah Izzati' where id in ${sql([cited, proposed])}`
    expect((await open(id)).body.turns.map((t: { withheld?: boolean }) => t.withheld)).toEqual([true, true])
  })

  test('a proposal opens with its real state, and without a card when its row is gone', async () => {
    const mine = await booking()
    const id = await newChat()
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
      actions.push({ id: actionId, bookingId: mine, summary: `Card ${i}`, expiresAt: i === 5 ? past : later })
    }
    actions.push({ id: crypto.randomUUID(), bookingId: mine, summary: 'Gone', expiresAt: later })
    await chats.saveTurn(OWNER, id, turn([], { actions }), clock)
    const shown = (await open(id)).body.turns[0]!.actions!
    expect(shown).toHaveLength(states.length)
    expect(shown.map((a: { status: string }) => a.status)).toEqual([
      'approved',
      'cancelled',
      'failed',
      'expired',
      'pending',
      'expired'
    ])
  })

  test('deleting a booking or undoing its import deletes the turns that depend on it, and the title', async () => {
    const single = await booking()
    const { ids, importId } = await importBookings(2)
    for (const [gone, remove] of [
      [single, () => call(OWNER, 'DELETE', `/api/bookings/${single}`, { reportedBy: 'Nurul Aina' })],
      [ids[1]!, () => call('manager', 'POST', `/api/imports/${importId}/undo`, { reportedBy: 'Robert Khoo' })]
    ] as const) {
      const id = await newChat()
      await chats.saveTurn(OWNER, id, turn([gone], { question: 'About Test Buyer?' }), clock)
      await chats.saveTurn(OWNER, id, turn(), clock)
      expect((await remove()).status).toBe(200)
      expect(await turnCount(id)).toBe(1)
      const opened = (await open(id)).body
      expect(opened.title).toBeNull()
      expect(JSON.stringify(opened)).not.toContain('Test Buyer')
      expect(await chats.saveTurn(OWNER, id, turn([gone]), clock)).toBe(false)
      expect(await turnCount(id)).toBe(1)
      // Only an empty chat takes a title from a turn, or the remaining turns' chat would be named again.
      expect(await chats.saveTurn(OWNER, id, turn(), clock)).toBe(true)
      expect((await open(id)).body.title).toBeNull()
    }
  })

  test('Delete Demo Data clears every saved chat and keeps visitor bookings', async () => {
    const visitor = await booking()
    const mine = await newChat()
    const theirs = await newChat('manager')
    await chats.saveTurn(OWNER, mine, turn([visitor]), clock)
    await chats.saveTurn('manager', theirs, turn(), clock)
    await deleteDemoData(sql)
    expect(Number((await sql`select count(*) as n from assistant_chats`)[0].n)).toBe(0)
    expect(Number((await sql`select count(*) as n from assistant_turns`)[0].n)).toBe(0)
    expect(await db.getBooking(visitor)).not.toBeNull()

    await newChat()
    await resetDemoData(sql)
    expect(await list()).toEqual([])
    await deleteDemoData(sql)
  })

  test('a chat unused for 90 days goes for every profile when the list opens and at server start', async () => {
    const old = new Date(clock.getTime() - 91 * DAY)
    const recent = new Date(clock.getTime() - 89 * DAY)
    const count = async () => Number((await sql`select count(*) as n from assistant_chats`)[0].n)

    await newChat(OWNER, old)
    await newChat('manager', old)
    const kept = await newChat(OWNER, recent)
    const reopened = await newChat(OWNER, old)
    expect((await open(reopened)).status).toBe(200)
    expect(await count()).toBe(4)
    expect((await list()).map((c: { id: string }) => c.id).sort()).toEqual([kept, reopened].sort())
    expect(await count()).toBe(2)

    await newChat('manager', old)
    await applySchema(sql)
    expect(await count()).toBe(2)
  })

  test('100 chats for each profile, the least recently used one making room', async () => {
    const ids: string[] = []
    for (let i = 0; i < 100; i++) ids.push(await newChat(OWNER, new Date(clock.getTime() - (200 - i) * 1000)))
    await newChat('manager')
    await Promise.all(Array.from({ length: 3 }, () => newChat()))
    const kept = (await list()).map((c: { id: string }) => c.id)
    expect(kept).toHaveLength(100)
    for (const gone of ids.slice(0, 3)) expect(kept).not.toContain(gone)
    expect(await list('manager')).toHaveLength(1)
  })

  test('100 turns for each chat, and no more', async () => {
    const id = await newChat()
    for (let i = 0; i < 99; i++) await chats.saveTurn(OWNER, id, turn(), clock)
    const last = await Promise.all(Array.from({ length: 3 }, () => chats.saveTurn(OWNER, id, turn(), clock)))
    expect(last.filter(Boolean)).toHaveLength(1)
    expect(await turnCount(id)).toBe(100)
  })

  test('saving, renaming and deleting a chat leave the snapshot cache alone', async () => {
    const before = db.snapshotVersion!()
    const id = await newChat()
    await chats.saveTurn(OWNER, id, turn(), clock)
    await call(OWNER, 'GET', '/api/assistant/chats')
    await call(OWNER, 'PATCH', `/api/assistant/chats/${id}`, { title: 'Kept' })
    await call(OWNER, 'DELETE', `/api/assistant/chats/${id}`)
    expect(db.snapshotVersion!()).toBe(before)
  })

  describe('a save and a delete at the same time, in both orders', () => {
    /** Resolves once `n` backends of this database wait on a lock. */
    const waiting = async (n: number) => {
      for (let i = 0; i < 500; i++) {
        const [row] = await sql`select count(*) as n from pg_stat_activity
          where datname = current_database() and wait_event_type = 'Lock'`
        if (Number(row.n) >= n) return
        await Bun.sleep(10)
      }
      throw new Error(`never saw ${n} waiting`)
    }
    /**
     * Runs `first` until it blocks on `table`, which this test holds, then starts `second`, which must block
     * behind `first`'s own locks, then lets go.
     */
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
        name: 'chat delete',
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
        const id = await newChat()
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
        const id = await newChat()
        const [saved] = await race(
          'assistant_turns',
          () => chats.saveTurn(OWNER, id, turn([bookingId]), clock),
          () => remove(id)
        )
        expect(saved).toBe(true)
        expect(await turnCount(id)).toBe(0)
      })
    }
  })
})
