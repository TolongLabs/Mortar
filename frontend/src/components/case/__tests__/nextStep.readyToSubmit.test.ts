import { describe, expect, it } from 'vitest'
import { USUAL_PAPERS } from '@mortar/core'
import type { Booking, CaseSummary } from '@mortar/core'
import { NEXT_ACTION_LABELS } from '@/components/chase/chase'
import { nextStepFor } from '../nextStep'

const BOOKING: Booking = {
  id: 'BK-9001',
  project: 'Residensi Ujian',
  unit: 'B-15-08',
  priceRm: 750000,
  bookingDate: '2026-08-01',
  buyer: {
    name: 'SAMPLE BUYER',
    ic: '000000-00-XXXX',
    phone: '+60 00-000 XXXX',
    age: 34,
    grossMonthlyIncomeRm: 8500,
    monthlyCommitmentsRm: 1200
  },
  salesOwner: 'Nurul Aina',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Teh & Partners'
}

const base: CaseSummary = {
  bookingId: BOOKING.id,
  stage: 'booked',
  spaSigned: false,
  unknown: false,
  bookingAgeDays: 4,
  daysSinceEvidence: 1,
  daysSinceLoIssued: null,
  daysSinceSpaSet: null,
  applications: [],
  outstandingDocuments: [],
  buyerWithdrew: false,
  buyerConcern: false,
  valuationShortfall: false,
  risk: { level: 'low', loanRm: 0, instalmentRm: 0, debtServiceRatio: 0.2, marginOfFinancing: 0.9, reasons: [] },
  stallReasons: [],
  openTasks: 0
}

describe('the current page next step with all six papers on file and no bank (#629)', () => {
  it('is not "Ask For The Missing Document"', () => {
    const six = { ...base, papersOnFile: USUAL_PAPERS.map((document) => ({ document, receivedOn: '2026-12-01' })) }
    const step = nextStepFor(BOOKING, six, NEXT_ACTION_LABELS).defaultStep
    expect(step.action).toBe('send_documents')
    expect(step.label).toBe('Send The Papers To The Bank')
    expect(step.label).not.toBe('Ask For The Missing Document')
  })

  it('still asks for the missing document when no papers are on file', () => {
    expect(nextStepFor(BOOKING, base, NEXT_ACTION_LABELS).defaultStep.label).toBe('Ask For The Missing Document')
  })
})
