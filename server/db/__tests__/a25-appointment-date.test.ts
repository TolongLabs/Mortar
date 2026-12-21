/**
 * #75 suggestion 25: confirming a Mortar AI `spa_appointment_set` proposal needs the
 * appointment date, sent as `appointmentOn` on `POST /api/events/:id/review`, and writes
 * `Appointment On YYYY-MM-DD` into the confirmed event's note (what the Legal queue and the
 * SPA Appointment Missed rule read). Real database and routes, no mocks. Skipped without
 * `TEST_DATABASE_URL`.
 */
import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { SQL } from 'bun'
import { summarizeCases, type BookingDraft, type CaseEvent, type JevService } from '@mortar/core'
import { createApp } from '../../src/app'
import { createDatabase } from '../index'
import { applySchema } from '../reset'

setDefaultTimeout(60_000)
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
const PROJECT = 'A25TEST Project'
const BOOKING_DATE = '2026-09-02'

const draft = (unit: string): BookingDraft => ({
  project: PROJECT,
  unit,
  priceRm: 600000,
  bookingDate: BOOKING_DATE,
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

describe.skipIf(!TEST_DATABASE_URL)('review of an SPA appointment proposal (A25)', () => {
  const sql = TEST_DATABASE_URL ? new SQL(TEST_DATABASE_URL) : (null as unknown as SQL)
  const db = createDatabase(sql)
  const app = createApp({ db, jev: {} as JevService, jevAvailable: false })
  let cookie = ''
  let seq = 0

  const call = (path: string, init?: RequestInit) =>
    app.fetch(new Request(`http://test${path}`, { ...init, headers: { cookie, 'content-type': 'application/json' } }))
  const post = (body: unknown) => ({ method: 'POST', body: JSON.stringify(body) })

  const clean = async () => {
    await sql`delete from event_reviews where event_id like 'A25TEST-%'`
    await sql`delete from loan_applications where booking_id in (select id from bookings where project = ${PROJECT})`
    await sql`delete from events where booking_id in (select id from bookings where project = ${PROJECT})`
    await sql`delete from bookings where project = ${PROJECT}`
    await sql`delete from imports where source = 'a25test.csv'`
  }

  /** A fresh booking with one provisional Mortar AI proposal of `kind`. */
  const proposal = async (kind: CaseEvent['kind'] = 'spa_appointment_set') => {
    const unit = `c-01-${String(++seq).padStart(2, '0')}`
    const imported = await call(
      '/api/bookings/import',
      post({ bookings: [draft(unit)], reportedBy: 'Nurul Aina', source: 'a25test.csv' })
    )
    expect(imported?.status, imported ? JSON.stringify(await imported.clone().json()) : '').toBe(200)
    const [{ id: bookingId }] = ((await imported!.json()) as { bookings: { id: string }[] }).bookings
    const event: CaseEvent = {
      id: `A25TEST-EV-${seq}`,
      bookingId,
      applicationId: null,
      track: kind === 'spa_appointment_set' ? 'legal' : 'loan',
      kind,
      occurredAt: '2026-09-17T21:05:00+08:00',
      recordedAt: '2026-09-17T21:05:00+08:00',
      reportedBy: 'Jev',
      verifiedBy: null,
      status: 'provisional',
      source: 'jev',
      messageId: null,
      document: kind === 'documents_requested' ? 'payslip' : null,
      note: '95% Probability'
    }
    await db.insertEvent(event)
    return event
  }
  /** The booking has an approved loan (letter of offer issued), the stage the missed-appointment rule applies to. */
  const approve = async (bookingId: string) => {
    const base = { bookingId, reportedBy: 'Tan Mei Ling', verifiedBy: 'Tan Mei Ling', status: 'confirmed' as const }
    const application = { id: `A25TEST-APP-${bookingId}`, bookingId, bank: 'Apex Bank', banker: 'Kelvin Teo' }
    const event = (kind: CaseEvent['kind'], day: string): CaseEvent => ({
      ...base,
      id: `A25TEST-${kind}-${bookingId}`,
      applicationId: application.id,
      track: 'loan',
      kind,
      occurredAt: `${day}T10:00:00+08:00`,
      recordedAt: `${day}T10:00:00+08:00`,
      source: 'staff',
      messageId: null,
      document: null,
      note: null
    })
    await db.insertApplication(application, event('loan_submitted', '2026-09-03'))
    await db.insertEvent(event('loan_approved', '2026-09-05'))
  }
  const review = (id: string, body: Record<string, unknown>) =>
    call(`/api/events/${id}/review`, post({ reviewer: 'Nurul Aina', ...body }))
  const stored = (id: string) => db.getEvent(id)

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

  test('confirming with appointmentOn writes Sent For Signing On YYYY-MM-DD into the note', async () => {
    const ev = await proposal()
    const res = await review(ev.id, { decision: 'confirm', appointmentOn: '2026-09-25' })
    expect(res?.status).toBe(200)
    const confirmed = (await res!.json()) as CaseEvent
    expect(confirmed.status).toBe('confirmed')
    expect(confirmed.note).toContain('Sent For Signing On 2026-09-25')
    expect((await stored(ev.id))?.note).toContain('Sent For Signing On 2026-09-25')
  })

  test('the confirmed date is the one the case rules read: a miss shows once the day has passed', async () => {
    const ev = await proposal()
    await approve(ev.bookingId)
    expect((await review(ev.id, { decision: 'confirm', appointmentOn: '2026-09-09' }))?.status).toBe(200)
    const data = await db.caseData()
    const summary = summarizeCases(data, '2026-09-18').find((s) => s.bookingId === ev.bookingId)
    expect(summary?.stallReasons.some((r) => r.startsWith('SPA Appointment Missed'))).toBe(true)
  })

  test('confirming without a date is refused with 400 and the proposal stays waiting', async () => {
    const ev = await proposal()
    for (const body of [{}, { appointmentOn: '' }, { appointmentOn: null }]) {
      const res = await review(ev.id, { decision: 'confirm', ...body })
      expect(res?.status).toBe(400)
      expect(((await res!.json()) as { error: string }).error.toLowerCase()).toContain('date')
    }
    expect((await stored(ev.id))?.status).toBe('provisional')
  })

  test.each([['not-a-date'], ['2026-13-45'], ['25/09/2026'], ['2026-09-01']])(
    'confirming with the date %s is refused with 400 (not a real day, or before the booking date)',
    async (appointmentOn) => {
      const ev = await proposal()
      const res = await review(ev.id, { decision: 'confirm', appointmentOn })
      expect(res?.status).toBe(400)
      expect((await stored(ev.id))?.status).toBe('provisional')
    }
  )

  test('the booking date itself is allowed', async () => {
    const ev = await proposal()
    const res = await review(ev.id, { decision: 'confirm', appointmentOn: BOOKING_DATE })
    expect(res?.status).toBe(200)
    expect(((await res!.json()) as CaseEvent).note).toContain(`Sent For Signing On ${BOOKING_DATE}`)
  })

  test.each([
    ['dispute', 'disputed'],
    ['dismiss', 'superseded']
  ])('%s needs no date', async (decision, status) => {
    const ev = await proposal()
    const res = await review(ev.id, { decision })
    expect(res?.status).toBe(200)
    expect((await stored(ev.id))?.status).toBe(status as CaseEvent['status'])
  })

  test('other proposal kinds confirm without a date and are untouched by one', async () => {
    const ev = await proposal('documents_requested')
    // documents_requested needs no bank, so it confirms.
    const res = await review(ev.id, { decision: 'confirm' })
    expect(res?.status).toBe(200)
    const confirmed = (await res!.json()) as CaseEvent
    expect(confirmed.note).toBe('95% Probability')
  })
})
