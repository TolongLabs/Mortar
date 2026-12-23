/** #838: what each desk's Overview draws. Made-up data only. */
import { describe, expect, it } from 'vitest'
import type { CaseEvent, CaseSummary } from '@mortar/core'
import { booking, REFERENCE_DATE, snapshot, stalledCase } from '@/pages/__tests__/mockSnapshot'
import {
  BANK_LIMIT_DAYS,
  bankQueues,
  financingReviews,
  newBookingDays,
  papersToChase,
  quietBuyers,
  signingBoard
} from '../desk'

const ids = (rows: { booking: { id: string } }[]) => rows.map((row) => row.booking.id)
const desk = (cases: CaseSummary[]) =>
  [cases, new Map(cases.map(({ bookingId }) => [bookingId, booking(bookingId)]))] as const
const sent = (bank: string, pendingWorkDays: number) =>
  ({ id: `${bank}-${pendingWorkDays}`, bank, status: 'submitted', pendingWorkDays }) as CaseSummary['applications'][0]

describe('quietBuyers', () => {
  it('starts at ten days, longest first, and leaves closed bookings out', () => {
    const [cases, bookings] = desk([
      stalledCase('BK-1', { daysSinceEvidence: 9 }),
      stalledCase('BK-2', { daysSinceEvidence: 10 }),
      stalledCase('BK-3', { daysSinceEvidence: 40, buyerConcern: true }),
      stalledCase('BK-4', { daysSinceEvidence: 90, stage: 'cancelled' })
    ])
    const quiet = quietBuyers(cases, bookings)
    expect(ids(quiet)).toEqual(['BK-3', 'BK-2'])
    expect(quiet.map(({ days, doubting }) => [days, doubting])).toEqual([
      [40, true],
      [10, false]
    ])
  })
})

describe('newBookingDays', () => {
  it('covers seven days ending today, and never uses the booking date for a missing creation time', () => {
    const days = newBookingDays(
      snapshot({
        bookings: [
          booking('BK-1', { createdAt: `${REFERENCE_DATE}T09:00:00+08:00` }),
          booking('BK-2', { createdAt: '2026-09-12T09:00:00+08:00' }),
          booking('BK-3', { createdAt: '2026-09-11T09:00:00+08:00' }),
          booking('BK-4', { bookingDate: REFERENCE_DATE })
        ]
      })
    )
    expect(days.map(({ date, bookings }) => [date, bookings.map(({ id }) => id)])).toEqual([
      ['2026-09-12', ['BK-2']],
      ['2026-09-13', []],
      ['2026-09-14', []],
      ['2026-09-15', []],
      ['2026-09-16', []],
      ['2026-09-17', []],
      [REFERENCE_DATE, ['BK-1']]
    ])
  })
})

describe('bankQueues', () => {
  it('puts the bank that has kept a loan longest first, and skips answers given and bookings the buyer holds', () => {
    const [cases, bookings] = desk([
      stalledCase('BK-1', { applications: [sent('Apex Bank', 3), sent('Bumi Bank', BANK_LIMIT_DAYS + 4)] }),
      stalledCase('BK-2', {
        applications: [sent('Apex Bank', 5), { ...sent('Cempaka Bank', 30), status: 'rejected' }]
      }),
      stalledCase('BK-3', { buyerConcern: true, applications: [sent('Apex Bank', 20)] })
    ])
    expect(bankQueues(cases, bookings).map(({ bank, longest, loans }) => [bank, longest, ids(loans)])).toEqual([
      ['Bumi Bank', BANK_LIMIT_DAYS + 4, ['BK-1']],
      ['Apex Bank', 5, ['BK-1', 'BK-2']]
    ])
  })
})

describe('papersToChase', () => {
  it('splits a paper into the ones missing and the ones a bank waits for', () => {
    const [cases, bookings] = desk([
      stalledCase('BK-1', { outstandingDocuments: ['payslip'] }),
      stalledCase('BK-2', { papersToSend: [{ document: 'payslip', bank: 'Apex Bank' }] } as Partial<CaseSummary>)
    ])
    const papers = papersToChase(cases, bookings, [])
    expect(papers[0]).toEqual({ document: 'payslip', missing: 1, toSend: 1 })
    expect(papers.slice(1).every(({ missing, toSend }) => missing + toSend === 0)).toBe(true)
  })
})

describe('financingReviews', () => {
  const answer = (bank: string, kind: CaseEvent['kind'], occurredAt: string, note: string) =>
    ({
      id: `EV-${bank}-${kind}`,
      bookingId: 'BK-1',
      applicationId: `${bank}-0`,
      kind,
      status: 'confirmed',
      occurredAt,
      note
    }) as CaseEvent
  const rejected = (bank: string) => ({ ...sent(bank, 0), status: 'rejected' }) as CaseSummary['applications'][0]
  const named = (change: Partial<CaseSummary>, events: CaseEvent[]) => {
    const [cases, bookings] = desk([
      stalledCase('BK-1', { applications: [rejected('Apex Bank'), rejected('Bumi Bank')], ...change }),
      stalledCase('BK-2', { applications: [rejected('Apex Bank'), sent('Bumi Bank', 2)] })
    ])
    return financingReviews(cases, bookings, events).map(({ booking, bank, reason }) => [booking.id, bank, reason])
  }

  it('names the last bank to reject and its reason, and leaves a loan still with a bank out', () => {
    const events = [
      answer('Apex Bank', 'loan_rejected', '2026-09-12', 'Credit History'),
      answer('Bumi Bank', 'loan_rejected', '2026-09-03', 'Income Below Requirement'),
      { ...answer('Bumi Bank', 'loan_rejected', '2026-09-14', 'Not Confirmed Yet'), status: 'provisional' as const }
    ]
    expect(named({}, events)).toEqual([['BK-1', 'Apex Bank', 'Credit History']])
  })

  it("gives a low valuation that bank's reason, not a later rejection's", () => {
    const events = [
      answer('Apex Bank', 'valuation_shortfall', '2026-09-03', 'Valuation RM 45,000 Below Price'),
      answer('Bumi Bank', 'loan_rejected', '2026-09-12', 'Credit History')
    ]
    expect(named({ valuationShortfall: true }, events)).toEqual([
      ['BK-1', 'Apex Bank', 'Valuation RM 45,000 Below Price']
    ])
  })
})

describe('signingBoard', () => {
  it('places every booking once, and never calls a date it cannot read this week', () => {
    const row = (id: string, appointmentNote: string | null) => ({
      booking: booking(id),
      summary: stalledCase(id, { daysSinceSpaSet: appointmentNote === null ? null : 2 }),
      appointmentNote
    })
    const rows = [
      row('BK-1', 'Appointment On 2026-09-17'),
      row('BK-2', `Appointment On ${REFERENCE_DATE}`),
      row('BK-3', 'Appointment On 2026-09-24'),
      row('BK-4', 'Appointment On 2026-09-25'),
      row('BK-5', 'Date to follow'),
      row('BK-6', null)
    ]
    const board = signingBoard(rows, REFERENCE_DATE)
    expect(ids(board.missed)).toEqual(['BK-1'])
    expect(board.days.map((day) => ids(day.rows))).toEqual([['BK-2'], [], [], [], [], [], ['BK-3']])
    expect(ids(board.later)).toEqual(['BK-4', 'BK-5'])
    expect(ids(board.noDate)).toEqual(['BK-6'])
  })
})
