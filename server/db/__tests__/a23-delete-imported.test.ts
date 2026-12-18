/**
 * #75 suggestion 23: an untouched booking created through `POST /api/bookings/import`
 * deletes through `DELETE /api/bookings/:id`. The import route always writes
 * `Imported From ...` on the `booked` event, which `deleteBooking` used to read as
 * progression data. Real database and real routes; no mocks (a separate file from
 * `app.test.ts`, whose `mock.module` must not reach this one). Skipped without
 * `TEST_DATABASE_URL`.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { SQL } from 'bun'
import type { BookingDraft, JevService } from '@mortar/core'
import { createApp } from '../../src/app'
import { createDatabase } from '../index'
import { applySchema } from '../reset'

setDefaultTimeout(60_000)
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
const PROJECT = 'A23TEST Project'

const draft = (unit: string): BookingDraft => ({
  project: PROJECT,
  unit,
  priceRm: 600000,
  bookingDate: '2026-09-02',
  buyer: {
    name: 'Test Buyer',
    ic: '900514-00-0001',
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

describe.skipIf(!TEST_DATABASE_URL)('DELETE /api/bookings/:id on an imported booking (A23)', () => {
  const sql = TEST_DATABASE_URL ? new SQL(TEST_DATABASE_URL) : (null as unknown as SQL)
  const db = createDatabase(sql)
  const app = createApp({ db, jev: {} as JevService, jevAvailable: false })
  let cookie = ''

  const call = (path: string, init?: RequestInit) =>
    app.fetch(new Request(`http://test${path}`, { ...init, headers: { cookie, 'content-type': 'application/json' } }))
  const json = (method: string, body: unknown) => ({ method, body: JSON.stringify(body) })

  const clean = async () => {
    await sql`delete from booking_removals where project = ${PROJECT}`
    await sql`delete from events where booking_id in (select id from bookings where project = ${PROJECT})`
    await sql`delete from bookings where project = ${PROJECT}`
    await sql`delete from imports where source = 'a23test.csv'`
  }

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

  const importOne = async (unit: string) => {
    const res = await call(
      '/api/bookings/import',
      json('POST', { bookings: [draft(unit)], reportedBy: 'Nurul Aina', source: 'a23test.csv' })
    )
    expect(res?.status).toBe(200)
    const out = (await res!.json()) as { bookings: { id: string }[] }
    return out.bookings[0].id
  }

  test('an untouched imported booking deletes, leaves a trace, and frees its unit', async () => {
    const id = await importOne('b-01-01')
    const del = await call(`/api/bookings/${id}`, json('DELETE', { reportedBy: 'Nurul Aina' }))
    expect(del?.status).toBe(200)
    expect(await del!.json()).toEqual({ removed: id })
    expect(await db.getBooking(id)).toBeNull()
    const [trace] = await sql`select removed_by from booking_removals where booking_id = ${id}`
    expect(trace.removed_by).toBe('Nurul Aina')
    // The unit is back on sale: importing it again is not refused as held.
    const again = await call(
      '/api/bookings/import',
      json('POST', { bookings: [draft('b-01-01')], reportedBy: 'Nurul Aina', source: 'a23test.csv' })
    )
    expect(again?.status).toBe(200)
  })

  test('an imported booking that has progressed still refuses with 409', async () => {
    const id = await importOne('b-01-02')
    const ev = await call(
      '/api/events',
      json('POST', {
        bookingId: id,
        track: 'sales',
        kind: 'buyer_contacted',
        occurredOn: '2026-09-03',
        reportedBy: 'Nurul Aina'
      })
    )
    expect(ev?.status).toBeLessThan(300)
    const del = await call(`/api/bookings/${id}`, json('DELETE', { reportedBy: 'Nurul Aina' }))
    expect(del?.status).toBe(409)
    expect(await db.getBooking(id)).not.toBeNull()
  })

  test('an imported booking whose only activity is a flow record still refuses with 409', async () => {
    const id = await importOne('b-01-03')
    await sql`insert into flow_records (id, booking_id, kind, data, created_at, created_by)
      values ('FL-A23TEST-1', ${id}, 'bank_draft',
        ${JSON.stringify({ bank: 'Apex Bank', banker: 'Kelvin Teo', bankerEmail: null })}::text::jsonb,
        '2026-09-18T12:00:00+08:00', 'Nurul Aina')`
    const del = await call(`/api/bookings/${id}`, json('DELETE', { reportedBy: 'Nurul Aina' }))
    expect(del?.status).toBe(409)
    expect(await db.getBooking(id)).not.toBeNull()
  })
})
