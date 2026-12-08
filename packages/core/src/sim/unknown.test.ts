import { describe, expect, it } from 'vitest'
import type { Booking, CaseEvent } from '../types'
import { REFERENCE_DATE, summarizeCases } from '../sim'

// A24 (#75 suggestion 24): `No Update 10+ Days` (`summary.unknown`) follows the open
// boundary of `stallReasons`, so a booking silent 10+ days stays flagged after day 30.
const at = (date: string) => `${date}T10:00:00+08:00`

const booking = (id: string, bookingDate: string): Booking => ({
  id,
  project: 'Test Project',
  unit: `A-01-${id.slice(-2)}`,
  priceRm: 500000,
  bookingDate,
  buyer: {
    name: 'Test Buyer',
    ic: '000000-00-9001',
    phone: '+60 00-000 9001',
    age: 40,
    grossMonthlyIncomeRm: 10000,
    monthlyCommitmentsRm: 500,
    propertiesOwned: 0
  },
  salesOwner: 'Test Agent',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Test Chambers'
})

let n = 0
const event = (bookingId: string, kind: CaseEvent['kind'], date: string): CaseEvent => ({
  id: `EV-U${String(++n).padStart(3, '0')}`,
  bookingId,
  applicationId: null,
  track: kind === 'spa_signed' ? 'legal' : 'sales',
  kind,
  occurredAt: at(date),
  recordedAt: at(date),
  reportedBy: 'Test Agent',
  verifiedBy: 'Nurul Aina',
  status: 'confirmed',
  source: 'story',
  messageId: null,
  document: null,
  note: null
})

/** Reference date is 2026-09-18: 2026-08-14 is 35 days old, 2026-08-01 is 48. */
const unknownOf = (b: Booking, ...events: CaseEvent[]) => {
  const [summary] = summarizeCases({ bookings: [b], applications: [], events, tasks: [] }, REFERENCE_DATE)
  return summary
}

describe('summary.unknown (No Update 10+ Days)', () => {
  it('flags an open booking silent 10+ days after it passes 30 days old', () => {
    const b = booking('BK-U01', '2026-08-14')
    const s = unknownOf(b, event(b.id, 'booked', '2026-08-14'))
    expect(s.bookingAgeDays).toBe(35)
    expect(s.daysSinceEvidence).toBeGreaterThanOrEqual(10)
    expect(s.unknown).toBe(true)
  })

  it('flags a 48-day-old booking whose last update was 12 days ago', () => {
    const b = booking('BK-U02', '2026-08-01')
    const s = unknownOf(b, event(b.id, 'booked', '2026-08-01'), event(b.id, 'buyer_contacted', '2026-09-06'))
    expect(s.bookingAgeDays).toBe(48)
    expect(s.daysSinceEvidence).toBe(12)
    expect(s.unknown).toBe(true)
  })

  it('does not flag an old booking that had an update inside the last 10 days', () => {
    const b = booking('BK-U03', '2026-08-01')
    const s = unknownOf(b, event(b.id, 'booked', '2026-08-01'), event(b.id, 'buyer_contacted', '2026-09-12'))
    expect(s.daysSinceEvidence).toBe(6)
    expect(s.unknown).toBe(false)
  })

  it('still flags a young silent booking (no regression for under 30 days)', () => {
    const b = booking('BK-U04', '2026-09-01')
    const s = unknownOf(b, event(b.id, 'booked', '2026-09-01'))
    expect(s.unknown).toBe(true)
  })

  it('never flags a closed booking, however long it has been silent', () => {
    const cancelled = booking('BK-U05', '2026-08-01')
    expect(
      unknownOf(cancelled, event(cancelled.id, 'booked', '2026-08-01'), event(cancelled.id, 'cancelled', '2026-08-05'))
        .unknown
    ).toBe(false)
    const lapsed = booking('BK-U06', '2026-08-01')
    expect(
      unknownOf(lapsed, event(lapsed.id, 'booked', '2026-08-01'), event(lapsed.id, 'lapsed', '2026-08-20')).unknown
    ).toBe(false)
  })

  it('never flags a booking whose SPA is signed', () => {
    const b = booking('BK-U07', '2026-08-01')
    const s = unknownOf(b, event(b.id, 'booked', '2026-08-01'), event(b.id, 'spa_signed', '2026-08-10'))
    expect(s.spaSigned).toBe(true)
    expect(s.unknown).toBe(false)
  })
})
