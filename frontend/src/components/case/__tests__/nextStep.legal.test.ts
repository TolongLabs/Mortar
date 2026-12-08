import { describe, expect, it } from 'vitest'
import { SPA_APPOINTMENT_MISSED } from '@mortar/core'
import type { Booking, CaseSummary } from '@mortar/core'
import { NEXT_ACTION_LABELS, taskTitle } from '@/components/chase/chase'
import { nextStepFor, stepToTask } from '../nextStep'

// A26 (#75 suggestion 26): the legal next step no longer tells Legal Admin to ask the
// solicitor for a date once a signing date is on the log (set, or missed).
const BOOKING: Booking = {
  id: 'BK-9006',
  project: 'Residensi Ujian',
  unit: 'B-15-08',
  priceRm: 750000,
  bookingDate: '2026-08-01',
  buyer: {
    name: 'Samantha Cheong',
    ic: '000000-00-0006',
    phone: '+60 00-000 0006',
    age: 34,
    grossMonthlyIncomeRm: 8500,
    monthlyCommitmentsRm: 1200
  },
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Teh & Partners'
}

function summary(overrides: Partial<CaseSummary> = {}): CaseSummary {
  return {
    bookingId: BOOKING.id,
    stage: 'lo_issued',
    spaSigned: false,
    unknown: false,
    bookingAgeDays: 40,
    daysSinceEvidence: 3,
    daysSinceLoIssued: 9,
    daysSinceSpaSet: null,
    applications: [{ id: 'APP-1', bank: 'Crestline Bank', status: 'approved' }],
    outstandingDocuments: [],
    buyerWithdrew: false,
    buyerConcern: false,
    valuationShortfall: false,
    risk: {
      level: 'low',
      loanRm: 675000,
      instalmentRm: 2900,
      debtServiceRatio: 0.34,
      marginOfFinancing: 0.9,
      reasons: []
    },
    stallReasons: [],
    openTasks: 0,
    ...overrides
  }
}

const step = (s: CaseSummary) => nextStepFor(BOOKING, s, NEXT_ACTION_LABELS).defaultStep

describe('legal next-step wording', () => {
  it('labels escalate_legal as following up on the signing, not asking for a date', () => {
    expect(NEXT_ACTION_LABELS.escalate_legal).toBe('Follow Up On SPA Signing')
    expect(NEXT_ACTION_LABELS.escalate_legal).not.toMatch(/For A Date/)
    expect(taskTitle('escalate_legal', BOOKING)).toBe(`Follow Up On SPA Signing For ${BOOKING.unit}`)
  })

  it('keeps Book The SPA Signing for a case with no appointment yet', () => {
    expect(NEXT_ACTION_LABELS.schedule_spa).toBe('Book The SPA Signing')
    expect(taskTitle('schedule_spa', BOOKING)).toBe(`Book The SPA Signing For ${BOOKING.unit}`)
    const s = step(summary({ daysSinceSpaSet: null }))
    expect(s.action).toBe('schedule_spa')
    expect(s.label).toBe('Book The SPA Signing')
  })

  it('says Follow Up On SPA Signing when an appointment is set and not missed', () => {
    const s = step(summary({ daysSinceSpaSet: 4 }))
    expect(s.action).toBe('escalate_legal')
    expect(s.label).toBe('Follow Up On SPA Signing')
  })

  it('says Reschedule Missed SPA Signing when the appointment was missed', () => {
    const s = step(summary({ daysSinceSpaSet: 6, stallReasons: [`${SPA_APPOINTMENT_MISSED} 2 Days Ago`] }))
    expect(s.action).toBe('escalate_legal')
    expect(s.label).toBe('Reschedule Missed SPA Signing')
  })

  it('does not call another stall on a set appointment a miss', () => {
    const s = step(summary({ daysSinceSpaSet: 6, stallReasons: ['SPA Set 6 Days Ago, Still Unsigned'] }))
    expect(s.label).toBe('Follow Up On SPA Signing')
  })

  it('keeps the NextAction contract: the raised task is still escalate_legal', () => {
    const missed = step(summary({ daysSinceSpaSet: 6, stallReasons: [`${SPA_APPOINTMENT_MISSED} 2 Days Ago`] }))
    const task = stepToTask(missed, BOOKING, '2026-09-18')
    expect(task.action).toBe('escalate_legal')
    expect(task.title).not.toMatch(/For A Date/)
  })
})
