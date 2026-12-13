import { describe, expect, it } from 'vitest'
import type { Booking, CaseSummary, LoanApplication } from '@mortar/core'
import { countMissingLoanInfo } from '@/components/import/missingLoanInfo'

function makeBooking(id: string, financing?: Booking['financing']): Booking {
  return {
    id,
    project: 'Aster Heights',
    unit: `A-01-0${id.slice(-1)}`,
    priceRm: 650000,
    bookingDate: '2026-09-02',
    buyer: {
      name: `SAMPLE BUYER ${id}`,
      ic: '000000-00-0001',
      phone: '+60 00-000 0001',
      age: 32,
      grossMonthlyIncomeRm: 8500,
      monthlyCommitmentsRm: 500,
      propertiesOwned: 0
    },
    salesOwner: 'Nurul Aina',
    loanOwner: 'Tan Mei Ling',
    legalFirm: 'Khor & Associates',
    ...(financing !== undefined ? { financing } : {})
  }
}

function makeSummary(bookingId: string, stage: CaseSummary['stage'], spaSigned = false): CaseSummary {
  return {
    bookingId,
    stage,
    spaSigned,
    unknown: false,
    bookingAgeDays: 5,
    daysSinceEvidence: 5,
    daysSinceLoIssued: null,
    daysSinceSpaSet: null,
    applications: [],
    outstandingDocuments: [],
    buyerWithdrew: false,
    buyerConcern: false,
    valuationShortfall: false,
    risk: {
      level: 'low',
      loanRm: 500000,
      instalmentRm: 2200,
      debtServiceRatio: 0.3,
      marginOfFinancing: 0.9,
      reasons: []
    },
    stallReasons: []
  }
}

describe('countMissingLoanInfo', () => {
  it('counts open bookings with neither a loan application nor a financing answer', () => {
    const bookings: Booking[] = [
      makeBooking('BK-9001'), // open, no app, no financing -> COUNTED
      makeBooking('BK-9002', null), // open, no app, null financing -> COUNTED
      makeBooking('BK-9003', 'cash'), // open, no app, has financing -> NOT counted
      makeBooking('BK-9004', 'not_sure'), // open, no app, has financing -> NOT counted
      makeBooking('BK-9005'), // open, has app, no financing -> NOT counted
      makeBooking('BK-9006'), // spa_signed -> NOT counted
      makeBooking('BK-9007') // exited -> NOT counted
    ]

    const applications: LoanApplication[] = [
      { id: 'APP-1', bookingId: 'BK-9005', bank: 'Panel Bank A', banker: 'Kelvin' }
    ]

    const summaries: CaseSummary[] = [
      makeSummary('BK-9001', 'booked', false),
      makeSummary('BK-9002', 'booked', false),
      makeSummary('BK-9003', 'booked', false),
      makeSummary('BK-9004', 'booked', false),
      makeSummary('BK-9005', 'loan_applied', false),
      makeSummary('BK-9006', 'spa_signed', true),
      makeSummary('BK-9007', 'exited', false)
    ]

    expect(countMissingLoanInfo(bookings, applications, summaries)).toBe(2)
  })
})
