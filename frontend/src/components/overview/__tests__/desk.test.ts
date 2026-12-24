/** #838: what each desk's Overview draws. Made-up data only. */
import { describe, expect, it } from 'vitest'
import { bankQueues, nextAction, type CaseEvent, type CaseSummary } from '@mortar/core'
import { recentBookings } from '@/components/chase/today'
import { booking, REFERENCE_DATE, snapshot, stalledCase } from '@/pages/__tests__/mockSnapshot'
import {
  BANK_LIMIT_DAYS,
  caseWords,
  financingReviews,
  loansByWait,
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

describe('new this week', () => {
  it('covers seven days ending today, and never uses the booking date for a missing creation time', () => {
    const recent = recentBookings(
      snapshot({
        bookings: [
          booking('BK-1', { createdAt: `${REFERENCE_DATE}T09:00:00+08:00` }),
          booking('BK-2', { createdAt: '2026-09-12T09:00:00+08:00' }),
          booking('BK-3', { createdAt: '2026-09-11T09:00:00+08:00' }),
          booking('BK-4', { bookingDate: REFERENCE_DATE })
        ]
      })
    )
    expect(recent.map(({ id }) => id)).toEqual(['BK-1', 'BK-2'])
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

describe('loansByWait', () => {
  it('stands every loan in one column, longer waits in the last, and counts the late ones from the limit', () => {
    const [cases, bookings] = desk([
      stalledCase('BK-1', { applications: [sent('Apex Bank', 0), sent('Bumi Bank', BANK_LIMIT_DAYS)] }),
      stalledCase('BK-2', { applications: [sent('Apex Bank', BANK_LIMIT_DAYS - 1)] }),
      stalledCase('BK-3', { applications: [sent('Apex Bank', 40)] })
    ])
    const { total, late, columns } = loansByWait(bankQueues(cases, bookings))
    expect([total, late]).toEqual([4, 2])
    expect(columns.filter(({ loans }) => loans.length).map(({ label, loans }) => [label, ids(loans)])).toEqual([
      ['0', ['BK-1']],
      [String(BANK_LIMIT_DAYS - 1), ['BK-2']],
      [String(BANK_LIMIT_DAYS), ['BK-1']],
      [`${BANK_LIMIT_DAYS + 4}+`, ['BK-3']]
    ])
  })
})

describe('caseWords', () => {
  const words = (change: Partial<CaseSummary>, facts = {}) => {
    const summary = stalledCase('BK-1', { daysSinceEvidence: 12, applications: [], ...change })
    const owner = booking('BK-1')
    return caseWords({ booking: owner, summary, action: nextAction(summary, owner, REFERENCE_DATE, facts) })
  }

  it('heads a silent bank with the banker and counts working days, as the rule does', () => {
    const silent = { applications: [sent('Apex Bank', 3), sent('Bumi Bank', 13)] }
    expect(words(silent, { bankers: { 'Bumi Bank': 'Sample Banker' } })).toMatchObject({
      who: 'Sample Banker',
      where: 'Bumi Bank',
      line: 'No answer on Raymond Tan Wei Hong for 13 working days.',
      bank: 'Bumi Bank',
      wait: '13 working days'
    })
    // No banker on record: the bank heads it and is not named twice.
    expect(words(silent)).toMatchObject({ who: 'Bumi Bank', where: null })
  })

  it('heads the other cases with the buyer and the unit', () => {
    expect(words({ buyerConcern: true })).toMatchObject({
      who: 'Raymond Tan Wei Hong',
      where: 'A-12-03',
      line: 'Buyer is doubting. No update for 12 days.',
      wait: '12 days'
    })
    expect(words({ buyerConcern: true, daysSinceEvidence: 0 })).toMatchObject({
      line: 'Buyer is doubting. Updated today.',
      wait: 'today'
    })
  })

  it('counts a signing from the loan approval, and an offer by its own deadline alone', () => {
    const approved = { applications: [{ ...sent('Apex Bank', 0), status: 'approved' as const }] }
    expect(words({ ...approved, stage: 'lo_issued', daysSinceLoIssued: 1 })).toMatchObject({
      line: 'Loan approved 1 day ago. No signing date yet.',
      wait: '1 day'
    })
    expect(words({}, { offerAcceptBy: REFERENCE_DATE, offerBank: 'Apex Bank' })).toMatchObject({
      line: 'Loan offer ends today.',
      wait: null
    })
  })

  it("names the desk's own move, not what the unit is worth", () => {
    const rejected = { applications: [{ ...sent('Apex Bank', 0), status: 'rejected' as const }] }
    expect(words(rejected)).toMatchObject({ short: 'Financing to review' })
  })
})
