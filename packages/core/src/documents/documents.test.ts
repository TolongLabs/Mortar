import { describe, expect, it } from 'vitest'
import { summarizeCases, REFERENCE_DATE } from '../index'
import type { Booking, CaseEvent } from '../types'

const at = (date: string) => `${date}T10:00:00+08:00`
const booking: Booking = {
  id: 'BK-T001',
  project: 'Test Project',
  unit: 'A-01-01',
  priceRm: 500000,
  bookingDate: '2026-09-01',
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
}
const ev = (over: Partial<CaseEvent>): CaseEvent => ({
  id: 'EV-1',
  bookingId: booking.id,
  applicationId: null,
  track: 'sales',
  kind: 'booked',
  occurredAt: at('2026-09-01'),
  recordedAt: at('2026-09-01'),
  reportedBy: 'x',
  verifiedBy: 'x',
  status: 'confirmed',
  source: 'story',
  messageId: null,
  document: null,
  note: null,
  ...over
})

describe('a superseded document event', () => {
  it('no longer drives the booking status', () => {
    const doc = ev({ id: 'EV-2', track: 'legal', kind: 'spa_signed', occurredAt: at('2026-09-05'), source: 'document' })
    const stage = (events: CaseEvent[]) =>
      summarizeCases({ bookings: [booking], applications: [], events, tasks: [] }, REFERENCE_DATE)[0].stage
    expect(stage([ev({}), doc])).toBe('spa_signed')
    expect(stage([ev({}), { ...doc, status: 'superseded' }])).toBe('booked')
  })
})
