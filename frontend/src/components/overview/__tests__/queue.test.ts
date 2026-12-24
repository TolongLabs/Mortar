import { describe, expect, test } from 'vitest'
import { type Booking, type CaseSummary, type Snapshot } from '@mortar/core'
import { deskQueue, queueRows, shortReason } from '@/components/overview/queue'

const BOOKING: Booking = {
  id: 'BK-TEST-1',
  project: 'Test Heights',
  unit: 'T-01-01',
  priceRm: 500000,
  bookingDate: '2026-09-01',
  buyer: {
    name: 'Test Buyer',
    ic: '000000-00-0001',
    phone: '+60 00-000 0001',
    age: 30,
    grossMonthlyIncomeRm: 8000,
    monthlyCommitmentsRm: 1000
  },
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Test Legal LLP'
}

/** A fresh, healthy case: the bank is deciding, so no stall rule and no reading holds it. */
const PASSED_CASE: CaseSummary = {
  bookingId: BOOKING.id,
  stage: 'loan_applied',
  spaSigned: false,
  unknown: false,
  bookingAgeDays: 10,
  daysSinceEvidence: 2,
  daysSinceLoIssued: null,
  daysSinceSpaSet: null,
  applications: [{ id: 'APP-TEST-1', bank: 'Test Bank', status: 'submitted' }],
  outstandingDocuments: [],
  buyerWithdrew: false,
  passedTo: 'legal',
  buyerConcern: false,
  valuationShortfall: false,
  risk: {
    level: 'low',
    loanRm: 400000,
    instalmentRm: 2000,
    debtServiceRatio: 0.3,
    marginOfFinancing: 0.8,
    reasons: []
  },
  stallReasons: [],
  openTasks: 0
}

const snapshot: Snapshot = {
  meta: { seed: 1, referenceDate: '2026-09-18', resetAt: null },
  bookings: [BOOKING],
  applications: [],
  events: [],
  messages: [],
  playbooks: [],
  tasks: [],
  extractions: [],
  signals: [],
  nextActions: []
}

describe('queueRows with a standing pass', () => {
  test('a healthy passed case is in the full list of the receiving desk, uncovered, with why it is there', () => {
    const rows = queueRows({
      snapshot,
      cases: [PASSED_CASE],
      suggestions: new Map(),
      riskFilter: 'all',
      ownerFilter: 'legal'
    })
    expect(rows.stalled).toHaveLength(0)
    expect(rows.passed.map((c) => c.bookingId)).toEqual([BOOKING.id])
    expect(rows.actionRows.map((c) => c.bookingId)).toEqual([BOOKING.id])

    expect(rows.coverMap.get(BOOKING.id)).toEqual({ openTask: null, otherOpen: 0 })
    expect(shortReason(PASSED_CASE)).toBe('Passed To You')
  })

  test('a healthy passed case is not in the list of the sender, and adds no case to act on to either desk', () => {
    const rows = queueRows({
      snapshot,
      cases: [PASSED_CASE],
      suggestions: new Map(),
      riskFilter: 'all',
      ownerFilter: 'loan_admin'
    })
    expect(rows.actionRows).toHaveLength(0)
    for (const persona of ['loan-admin', 'legal-admin'] as const)
      expect(deskQueue({ snapshot, cases: [PASSED_CASE], persona, tell: null })).toHaveLength(0)
  })
})
