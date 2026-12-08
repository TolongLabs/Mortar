/**
 * AC-A30: the Manager's overdue rules follow the stall rules for withdrawals,
 * post-LO document requests, final rejections, valuation shortfalls and concerns.
 * Clocks: 2 working days expected, flagged from 3 (the 1.5x rule), counted from the
 * day of the confirming event. Reason strings are pinned in the brief check.
 * Calendar: 2026-09-14 is a Monday, so 16 Sep is 2 working days on and 17 Sep is 3.
 */
import { describe, expect, it } from 'vitest'
import { managerSuggestions } from './manager'
import { STORIES } from './fixtures/stories'
import { DEFAULT_ASSUMPTIONS } from './sim/assumptions'
import type { CaseEvent, LoanApplication, Snapshot } from './types'

const booking = { ...STORIES[0].booking, bookingDate: '2026-09-01' }
const APP1: LoanApplication = { id: 'APP-1', bookingId: booking.id, bank: 'Test Bank', banker: 'Demo' }
const APP2: LoanApplication = { id: 'APP-2', bookingId: booking.id, bank: 'Other Bank', banker: 'Demo' }

let seq = 0
function event(kind: CaseEvent['kind'], date: string, overrides: Partial<CaseEvent> = {}): CaseEvent {
  seq += 1
  return {
    id: `${kind}-${seq}`,
    bookingId: booking.id,
    applicationId: null,
    kind,
    track: 'sales',
    occurredAt: `${date}T09:00:00+08:00`,
    recordedAt: `${date}T09:00:00+08:00`,
    reportedBy: 'Test',
    verifiedBy: 'Test',
    status: 'confirmed',
    source: 'staff',
    messageId: null,
    document: null,
    note: null,
    ...overrides
  }
}
const loan = (kind: CaseEvent['kind'], date: string, applicationId: string, overrides: Partial<CaseEvent> = {}) =>
  event(kind, date, { applicationId, track: 'loan', ...overrides })

function snapshot(today: string, apps: LoanApplication[], extra: CaseEvent[]): Snapshot {
  return {
    meta: { seed: 1, referenceDate: today, resetAt: null },
    bookings: [booking],
    applications: apps,
    events: [event('booked', '2026-09-01'), ...extra],
    tasks: [],
    messages: [],
    playbooks: [],
    extractions: [],
    signals: [],
    nextActions: []
  }
}
// The plain no-update clock never decides these cases; the clocks under test do.
const assumptions = DEFAULT_ASSUMPTIONS.map((a) => (a.key === 'staleEvidenceDays' ? { ...a, value: 100 } : a))
const suggest = (data: Snapshot) => managerSuggestions(data, assumptions)
const reasons = (data: Snapshot) => suggest(data).map((s) => s.reason)
const SIGNING = ['Signing Appointment Needed', 'Signing Still Outstanding']

const approved = [loan('loan_submitted', '2026-09-02', 'APP-1'), loan('loan_approved', '2026-09-03', 'APP-1')]

describe('manager overdue: buyer withdrawal', () => {
  const withdrawn = [...approved, event('buyer_withdrew', '2026-09-14')]
  it('raises no signing alert for a withdrawn buyer with an approved loan', () => {
    for (const today of ['2026-09-16', '2026-09-17', '2026-09-30']) {
      for (const reason of SIGNING) expect(reasons(snapshot(today, [APP1], withdrawn))).not.toContain(reason)
    }
  })
  it('also holds when the signing appointment has been set but has no date', () => {
    const data = snapshot(
      '2026-09-30',
      [APP1],
      [...approved, event('spa_appointment_set', '2026-09-05'), withdrawn[2]!]
    )
    for (const reason of SIGNING) expect(reasons(data)).not.toContain(reason)
  })
  it('flags the unresolved withdrawal itself from 3 working days after it', () => {
    expect(suggest(snapshot('2026-09-16', [APP1], withdrawn))).toEqual([])
    expect(suggest(snapshot('2026-09-17', [APP1], withdrawn))[0]).toMatchObject({
      bookingId: booking.id,
      reason: 'Buyer Withdrawal Unresolved',
      elapsed: 3,
      expected: 2,
      unit: 'working days'
    })
  })
  it('stops the withdrawal clock when the buyer comes back with a new submission', () => {
    const back = [...withdrawn, loan('loan_submitted', '2026-09-15', 'APP-2')]
    expect(reasons(snapshot('2026-09-18', [APP1, APP2], back))).not.toContain('Buyer Withdrawal Unresolved')
  })
  it('never raises it for a closed booking', () => {
    expect(suggest(snapshot('2026-10-20', [APP1], [...withdrawn, event('cancelled', '2026-09-15')]))).toEqual([])
  })
})

describe('manager overdue: post-LO documents', () => {
  const request = loan('documents_requested', '2026-09-08', 'APP-1', { document: 'payslip' })
  it('puts the approving bank document request ahead of the signing clock', () => {
    const data = snapshot('2026-09-20', [APP1], [...approved, request])
    expect(suggest(data)[0]).toMatchObject({ reason: 'Buyer Documents Outstanding', elapsed: 12, expected: 5 })
    for (const reason of SIGNING) expect(reasons(data)).not.toContain(reason)
  })
  it('returns to the signing clock once the documents are received', () => {
    const received = loan('documents_received', '2026-09-15', 'APP-1', { document: 'payslip' })
    const data = snapshot('2026-09-20', [APP1], [...approved, request, received])
    expect(suggest(data)[0]).toMatchObject({ reason: 'Signing Appointment Needed', elapsed: 17, expected: 10 })
  })
  it('regression: an approved case with nothing outstanding still raises Signing Appointment Needed', () => {
    expect(suggest(snapshot('2026-09-20', [APP1], approved))[0]).toMatchObject({
      reason: 'Signing Appointment Needed',
      elapsed: 17,
      expected: 10,
      unit: 'days'
    })
  })
})

describe('manager overdue: financing crises', () => {
  it('flags a final rejection with no bank still deciding from 3 working days after it', () => {
    const rejected = [loan('loan_submitted', '2026-09-02', 'APP-1'), loan('loan_rejected', '2026-09-14', 'APP-1')]
    expect(suggest(snapshot('2026-09-16', [APP1], rejected))).toEqual([])
    expect(suggest(snapshot('2026-09-17', [APP1], rejected))[0]).toMatchObject({
      reason: 'Loan Rejected, No Bank Still Deciding',
      elapsed: 3,
      expected: 2,
      unit: 'working days'
    })
  })
  it('does not flag a rejection while another bank is still deciding', () => {
    const data = snapshot(
      '2026-09-17',
      [APP1, APP2],
      [
        loan('loan_submitted', '2026-09-02', 'APP-1'),
        loan('loan_submitted', '2026-09-10', 'APP-2'),
        loan('loan_rejected', '2026-09-14', 'APP-1')
      ]
    )
    expect(reasons(data)).not.toContain('Loan Rejected, No Bank Still Deciding')
  })
  it('flags a valuation shortfall from 3 working days after it', () => {
    const shortfall = [
      loan('loan_submitted', '2026-09-02', 'APP-1'),
      loan('valuation_shortfall', '2026-09-14', 'APP-1', { note: 'RM 40,000 short' })
    ]
    expect(suggest(snapshot('2026-09-16', [APP1], shortfall))).toEqual([])
    expect(suggest(snapshot('2026-09-17', [APP1], shortfall))[0]).toMatchObject({
      reason: 'Valuation Shortfall Confirmed',
      elapsed: 3,
      expected: 2,
      unit: 'working days'
    })
  })
  it('flags an unanswered buyer concern from 3 working days after it, and clears on a call outcome', () => {
    const concern = event('buyer_hesitant', '2026-09-14')
    expect(suggest(snapshot('2026-09-16', [], [concern]))).toEqual([])
    expect(suggest(snapshot('2026-09-17', [], [concern]))[0]).toMatchObject({
      reason: 'Buyer Raised A Concern',
      elapsed: 3,
      expected: 2,
      unit: 'working days'
    })
    expect(reasons(snapshot('2026-09-18', [], [concern, event('buyer_contacted', '2026-09-15')]))).not.toContain(
      'Buyer Raised A Concern'
    )
  })
  it('drops rejection, shortfall and concern clocks once the buyer withdrew, as the stall rules do', () => {
    const data = snapshot(
      '2026-09-18',
      [APP1],
      [
        loan('loan_submitted', '2026-09-02', 'APP-1'),
        loan('loan_rejected', '2026-09-14', 'APP-1'),
        event('buyer_hesitant', '2026-09-14'),
        event('buyer_withdrew', '2026-09-15')
      ]
    )
    expect(reasons(data)).toEqual(['Buyer Withdrawal Unresolved'])
  })
  it('only confirmed events start a clock', () => {
    const provisional = event('buyer_hesitant', '2026-09-14', { status: 'provisional' })
    expect(suggest(snapshot('2026-09-25', [], [provisional]))).toEqual([])
  })
})
