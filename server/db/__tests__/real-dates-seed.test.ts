/**
 * PR 3 AC5 and AC8: Add Demo Data seeds at today by default and at a given day when asked; the
 * eight stories keep their shape but move up by the same number of days; message MSG-9006-3 names
 * the moved weekday and date; a booking a person created is never moved; and seeding on seven days
 * in a row (a weekend included) never gives a case an age or a quiet time below zero or marks
 * every booking stuck. Real test database. Skipped without `TEST_DATABASE_URL`.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { SQL } from 'bun'
import {
  REFERENCE_DATE,
  STORIES,
  summarizeCases,
  todayInMalaysia,
  type BookingDraft,
  type CaseEvent,
  type JevService
} from '@mortar/core'
import { createApp } from '../../src/app'
import { createDatabase } from '../index'
import { addDemoData, applySchema, deleteDemoData, resetDemoData } from '../reset'

setDefaultTimeout(120_000)
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
const PROJECT = 'RD2TEST Project'
const SOURCE = 'rd2test.csv'
const DAY = 86_400_000
const plus = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10)
const between = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY)

describe.skipIf(!TEST_DATABASE_URL)('real dates: seeding the demo data at a day (AC5, AC8)', () => {
  const sql = TEST_DATABASE_URL ? new SQL(TEST_DATABASE_URL) : (null as unknown as SQL)
  const clock = { now: new Date('2026-12-14T10:00:00+08:00') }
  const db = createDatabase(sql, () => clock.now)
  const app = createApp({ db, jev: {} as JevService, jevAvailable: false, now: () => clock.now })
  let cookie = ''

  const clean = async () => {
    await sql`delete from events where booking_id in (select id from bookings where project = ${PROJECT})`
    await sql`delete from bookings where project = ${PROJECT}`
    await sql`delete from imports where source = ${SOURCE}`
  }
  const fresh = () => createDatabase(sql, () => clock.now)

  beforeAll(async () => {
    await applySchema(sql)
    await clean()
    await deleteDemoData(sql)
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
    await deleteDemoData(sql)
    await addDemoData(sql)
    await sql.end()
  })

  test('the seed day and its time of day come from one instant, a second before midnight', async () => {
    await deleteDemoData(sql)
    const meta = await addDemoData(sql, undefined, new Date('2026-12-14T23:59:59+08:00'))
    expect(meta.referenceDate).toBe('2026-12-14')
    expect(meta.resetAt).toBe('2026-12-14T23:59:59+08:00')
  })

  test('with no date it seeds at today in Malaysia', async () => {
    await deleteDemoData(sql)
    const before = todayInMalaysia()
    const meta = await addDemoData(sql)
    const after = todayInMalaysia()
    expect([before, after]).toContain(meta.referenceDate)
    expect([before, after]).toContain((await fresh().meta())!.referenceDate)
  })

  test('with a date it seeds at that day, and the stories move by the same number of days', async () => {
    await deleteDemoData(sql)
    const to = '2026-12-16'
    const n = between(REFERENCE_DATE, to)
    const meta = await addDemoData(sql, to)
    expect(meta.referenceDate).toBe(to)
    expect((await fresh().meta())!.referenceDate).toBe(to)
    const data = await fresh().caseData()
    for (const s of STORIES) {
      const stored = data.bookings.find((b) => b.id === s.booking.id)!
      expect(stored.bookingDate, s.booking.id).toBe(plus(s.booking.bookingDate, n))
      const days = data.events
        .filter((e) => e.bookingId === s.booking.id && e.source !== 'jev')
        .map((e) => e.occurredAt.slice(0, 10))
      for (const e of s.events) expect(days, `${s.booking.id} ${e.id}`).toContain(plus(e.occurredAt.slice(0, 10), n))
    }
    // The generated bookings are dated up to the seed day and not past it.
    expect(data.bookings.every((b) => b.bookingDate <= to)).toBe(true)
  })

  test('the dataset seeded at 2026-12-16 is the 2026-09-18 dataset with every date moved by 89 days', async () => {
    const n = between(REFERENCE_DATE, '2026-12-16')
    expect(n).toBe(89)
    const shiftDates = (text: string) => text.replace(/20\d\d-\d\d-\d\d/g, (d) => plus(d, n))
    const read = async () => {
      const data = await fresh().caseData()
      const messages = await sql`select id, booking_id, sent_at from messages order by id`
      return {
        // A proposal made at seed time carries a random id and the wall-clock time, so only its number is compared.
        bookings: data.bookings,
        applications: data.applications,
        // `seq` is the database's own counter and differs on every seed.
        events: data.events
          .filter((e) => e.source !== 'jev')
          .map((e: CaseEvent & { seq?: number }) => ({ ...e, seq: undefined }))
          .sort((a, b) => a.id.localeCompare(b.id)),
        proposals: data.events
          .filter((e) => e.source === 'jev')
          .map((e) => `${e.bookingId}|${e.kind}`)
          .sort(),
        messages: messages.map((m: { id: string; booking_id: string; sent_at: string | Date }) => ({
          id: m.id,
          booking: m.booking_id,
          sentAt: new Date(m.sent_at).toISOString()
        }))
      }
    }
    await deleteDemoData(sql)
    await addDemoData(sql, REFERENCE_DATE)
    const base = await read()
    await deleteDemoData(sql)
    await addDemoData(sql, '2026-12-16')
    const moved = await read()
    expect(moved.bookings.length).toBe(base.bookings.length)
    expect(moved.events.length).toBe(base.events.length)
    expect(moved.events.map((e) => e.kind)).toEqual(base.events.map((e) => e.kind))
    expect(moved.proposals).toEqual(base.proposals)
    // Instants are kept as written (+08:00), so the date part of each moves and the time stays.
    const expected = JSON.parse(shiftDates(JSON.stringify({ ...base, messages: [] })))
    expect({ ...moved, messages: [] }).toEqual(expected)
    expect(moved.messages.map((m: { id: string }) => m.id)).toEqual(base.messages.map((m: { id: string }) => m.id))
    expect(moved.messages.map((m: { sentAt: string }) => plus(m.sentAt.slice(0, 10), -n))).toEqual(
      base.messages.map((m: { sentAt: string }) => m.sentAt.slice(0, 10))
    )
  })

  test('MSG-9006-3 names the moved weekday and date, and stays the message the booking page reads', async () => {
    await deleteDemoData(sql)
    const to = '2026-12-16'
    await addDemoData(sql, to)
    const rows = await sql`select body, sent_at from messages where id = 'MSG-9006-3'`
    const day = new Date(Date.parse(`${plus('2026-09-25', between(REFERENCE_DATE, to))}T00:00:00Z`))
    const weekday = day.toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })
    const long = day.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    expect(String(rows[0]!.body)).toContain(`${weekday}, ${long}`)
    expect(String(rows[0]!.body)).not.toContain('25 September 2026')
    const sentOn = new Date(rows[0]!.sent_at as string | Date).toISOString().slice(0, 10)
    expect(sentOn <= to).toBe(true)
  })

  test('resetting takes the same optional date', async () => {
    const meta = await resetDemoData(sql, '2026-12-17')
    expect(meta.referenceDate).toBe('2026-12-17')
    expect((await fresh().meta())!.referenceDate).toBe('2026-12-17')
  })

  test('a booking a person created is never moved by a later seed', async () => {
    await deleteDemoData(sql)
    const draft: BookingDraft = {
      project: PROJECT,
      unit: 'r2-01-01',
      priceRm: 600000,
      bookingDate: '2026-12-10',
      buyer: {
        name: 'Test Buyer',
        ic: '000000-00-0002',
        phone: '+60 00-000 0002',
        age: 36,
        grossMonthlyIncomeRm: 8000,
        monthlyCommitmentsRm: 0,
        propertiesOwned: 0
      },
      salesOwner: 'Nurul Aina',
      loanOwner: 'Tan Mei Ling',
      legalFirm: 'Unassigned'
    }
    const res = await app.fetch(
      new Request('http://test/api/bookings/import', {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({ bookings: [draft], reportedBy: 'Nurul Aina', source: SOURCE })
      })
    )
    expect(res?.status, res ? JSON.stringify(await res.clone().json()) : '').toBe(200)
    const id = ((await res!.json()) as { bookings: { id: string }[] }).bookings[0]!.id
    const read = async () => {
      const data = await fresh().caseData()
      return {
        booking: data.bookings.find((b) => b.id === id)?.bookingDate,
        events: data.events.filter((e) => e.bookingId === id).map((e) => `${e.id}|${e.occurredAt}|${e.recordedAt}`)
      }
    }
    const before = await read()
    expect(before.booking).toBe('2026-12-10')
    for (const day of ['2026-12-14', '2026-12-19']) {
      await deleteDemoData(sql)
      await addDemoData(sql, day)
      expect(await read()).toEqual(before)
    }
  })

  test('seven days in a row: no negative ages or quiet times, and not every booking is stuck', async () => {
    const days = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20']
    for (const day of days) {
      await deleteDemoData(sql)
      await addDemoData(sql, day)
      const data = await fresh().caseData()
      const demo = new Set((await sql`select id from bookings where demo_seed`).map((r: { id: string }) => r.id))
      const summaries = summarizeCases(data, day).filter((s) => demo.has(s.bookingId))
      expect(summaries.length, day).toBeGreaterThan(100)
      expect(
        summaries.filter((s) => s.bookingAgeDays < 0 || s.daysSinceEvidence < 0),
        day
      ).toEqual([])
      const stuck = summaries.filter((s) => s.stallReasons.length > 0).length
      expect(stuck, `${day}: ${stuck} of ${summaries.length} stuck`).toBeLessThan(summaries.length)
    }
  })
})
