/**
 * PR 3 AC1: Mortar uses the real date in Malaysia for every live update. With the clock at
 * 2026-12-15 10:00 +08:00 an update is stamped 2026-12-15, `occurredOn: '2026-12-15'` is accepted and
 * `2026-12-16` is refused. Real database and routes, clock injected, no mocks. Skipped without
 * `TEST_DATABASE_URL` (the run.sh fails on a skip).
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { SQL } from 'bun'
import type { BookingDraft, CaseEvent, JevService } from '@mortar/core'
import { createApp } from '../../src/app'
import { createDatabase } from '../index'
import { applySchema } from '../reset'

setDefaultTimeout(60_000)
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
const PROJECT = 'RD1TEST Project'
const SOURCE = 'rd1test.csv'

const draft = (unit: string): BookingDraft => ({
  project: PROJECT,
  unit,
  priceRm: 600000,
  bookingDate: '2026-12-10',
  buyer: {
    name: 'Test Buyer',
    ic: '000000-00-0001',
    phone: '+60 00-000 0001',
    age: 36,
    grossMonthlyIncomeRm: 8000,
    monthlyCommitmentsRm: 0,
    propertiesOwned: 0
  },
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Unassigned'
})

describe.skipIf(!TEST_DATABASE_URL)('real dates: live updates use the Malaysia day (AC1)', () => {
  const sql = TEST_DATABASE_URL ? new SQL(TEST_DATABASE_URL) : (null as unknown as SQL)
  const clock = { now: new Date('2026-12-15T10:00:00+08:00') }
  const db = createDatabase(sql, () => clock.now)
  const app = createApp({ db, jev: {} as JevService, jevAvailable: false, now: () => clock.now })
  let cookie = ''
  let seq = 0

  const call = (path: string, init?: RequestInit) =>
    app.fetch(new Request(`http://test${path}`, { ...init, headers: { cookie, 'content-type': 'application/json' } }))
  const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) })

  const clean = async () => {
    await sql`delete from loan_applications where booking_id in (select id from bookings where project = ${PROJECT})`
    await sql`delete from events where booking_id in (select id from bookings where project = ${PROJECT})`
    await sql`delete from bookings where project = ${PROJECT}`
    await sql`delete from imports where source = ${SOURCE}`
  }

  const booking = async () => {
    const unit = `r1-01-${String(++seq).padStart(2, '0')}`
    const res = await call(
      '/api/bookings/import',
      post({ bookings: [draft(unit)], reportedBy: 'Nurul Aina', source: SOURCE })
    )
    expect(res?.status, res ? JSON.stringify(await res.clone().json()) : '').toBe(200)
    return ((await res!.json()) as { bookings: { id: string }[] }).bookings[0]!.id
  }
  const update = (bookingId: string, extra: Record<string, unknown> = {}) =>
    call(
      '/api/events',
      post({ bookingId, track: 'sales', kind: 'buyer_contacted', reportedBy: 'Nurul Aina', ...extra })
    )

  beforeAll(async () => {
    await applySchema(sql)
    await clean()
    const selected = await app.fetch(
      new Request('http://test/api/session', {
        method: 'POST',
        body: JSON.stringify({ profileId: 'sales-nurul-aina' })
      })
    )
    cookie = selected?.headers.get('set-cookie')?.split(';')[0] ?? ''
  })
  afterAll(async () => {
    await clean()
    await sql.end()
  })

  test('an update with no day is stamped with the clock, not September', async () => {
    const id = await booking()
    const res = await update(id)
    expect(res?.status).toBe(200)
    const event = (await res!.json()) as CaseEvent
    expect(event.recordedAt).toBe('2026-12-15T10:00:00+08:00')
    expect(event.occurredAt).toBe('2026-12-15T10:00:00+08:00')
    expect((await db.getEvent(event.id))?.recordedAt).toBe('2026-12-15T10:00:00+08:00')
  })

  test('occurredOn today is accepted and lands at the clock time', async () => {
    const id = await booking()
    const res = await update(id, { occurredOn: '2026-12-15' })
    expect(res?.status).toBe(200)
    expect(((await res!.json()) as CaseEvent).occurredAt).toBe('2026-12-15T10:00:00+08:00')
  })

  test('occurredOn tomorrow is refused, naming today', async () => {
    const id = await booking()
    const res = await update(id, { occurredOn: '2026-12-16' })
    expect(res?.status).toBe(400)
    expect(((await res!.json()) as { error: string }).error).toContain('after today (2026-12-15)')
  })

  test('a day before today is still accepted and lands at noon on that day', async () => {
    const id = await booking()
    const res = await update(id, { occurredOn: '2026-12-14' })
    expect(res?.status).toBe(200)
    expect(((await res!.json()) as CaseEvent).occurredAt).toBe('2026-12-14T12:00:00+08:00')
  })

  test('a bank submission follows the same rule', async () => {
    const id = await booking()
    const tomorrow = await call(
      '/api/applications',
      post({
        bookingId: id,
        bank: 'Apex Bank',
        banker: 'Kelvin Teo',
        reportedBy: 'Tan Mei Ling',
        occurredOn: '2026-12-16'
      })
    )
    expect(tomorrow?.status).toBe(400)
    const today = await call(
      '/api/applications',
      post({
        bookingId: id,
        bank: 'Apex Bank',
        banker: 'Kelvin Teo',
        reportedBy: 'Tan Mei Ling',
        occurredOn: '2026-12-15'
      })
    )
    expect(today?.status, today ? JSON.stringify(await today.clone().json()) : '').toBe(200)
    expect(JSON.stringify(await today!.json())).toContain('2026-12-15T10:00:00+08:00')
  })

  test('one minute after midnight in Malaysia the new day is today, and the old tomorrow is accepted', async () => {
    const id = await booking()
    clock.now = new Date('2026-12-16T00:01:00+08:00')
    try {
      const res = await update(id, { occurredOn: '2026-12-16' })
      expect(res?.status).toBe(200)
      expect(((await res!.json()) as CaseEvent).recordedAt).toBe('2026-12-16T00:01:00+08:00')
      const after = await update(id, { occurredOn: '2026-12-17' })
      expect(after?.status).toBe(400)
    } finally {
      clock.now = new Date('2026-12-15T10:00:00+08:00')
    }
  })
})
