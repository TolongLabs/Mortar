import { describe, expect, it } from 'vitest'
import type { Booking, CaseEvent, EventKind, IsoDate } from '../types'
import { DEFAULT_SEED, REFERENCE_DATE, generate } from '../sim'
import { cohortResult, defaultCohortWindow } from './cohort'
import { evidenceBackedData, forecastInsights, type ForecastInsights } from './insights'
import {
  bookedAgainstExpected,
  secondBankScenario,
  sensitivity,
  weeklySummary,
  weeklySummaryText,
  type WeeklySummary
} from './planning'

const DEMO = generate({ seed: DEFAULT_SEED, referenceDate: REFERENCE_DATE, bookings: 148 })
const INSIGHTS = forecastInsights(DEMO, REFERENCE_DATE)

/** A bare insights object around a fixed outlook, so the sums can be checked by hand. */
function withOutlook(rows: { priceRm: number; probability: number | null }[]): ForecastInsights {
  return {
    ...INSIGHTS,
    outlook: rows.map((row, i) => ({ ...INSIGHTS.outlook[0]!, bookingId: `BK-${i}`, ...row })),
    forecast: { ...INSIGHTS.forecast, expectedSignings: 1.3, rangeLow: 0, rangeHigh: 3 }
  }
}

describe('bookedAgainstExpected', () => {
  it('sums prices for booked and price times chance for expected, on a fixed outlook', () => {
    const value = bookedAgainstExpected(
      withOutlook([
        { priceRm: 500000, probability: 0.5 },
        { priceRm: 400000, probability: 0.25 },
        { priceRm: 600000, probability: null }
      ])
    )
    expect(value.bookings).toBe(3)
    expect(value.bookedRm).toBe(1500000)
    expect(value.expectedRm).toBe(350000)
    expect(value.noChance).toBe(1)
    expect([value.expectedUnits, value.unitsLow, value.unitsHigh]).toEqual([1.3, 0, 3])
  })

  it('never expects more than was booked on the demo data', () => {
    const value = bookedAgainstExpected(INSIGHTS)
    expect(value.bookedRm).toBe(INSIGHTS.outlook.reduce((sum, row) => sum + row.priceRm, 0))
    expect(value.expectedRm).toBeGreaterThan(0)
    expect(value.expectedRm).toBeLessThan(value.bookedRm)
  })
})

describe('sensitivity', () => {
  it('gives 1, 2 and 4 more SPAs per 20 eligible bookings for 5, 10 and 20 points', () => {
    expect(sensitivity(20).map((row) => [row.points, row.perTwenty, row.forEligible])).toEqual([
      [5, 1, 1],
      [10, 2, 2],
      [20, 4, 4]
    ])
  })

  it('scales the live column to the eligible count, and gives nothing for none', () => {
    expect(sensitivity(7).map((row) => row.forEligible)).toEqual([0.35, 0.7, 1.4])
    expect(sensitivity(0).map((row) => row.forEligible)).toEqual([0, 0, 0])
    expect(sensitivity(0).map((row) => row.perTwenty)).toEqual([1, 2, 4])
  })
})

describe('secondBankScenario', () => {
  it('reads the observed counts and the eligible list from forecastInsights', () => {
    const scenario = secondBankScenario(INSIGHTS)
    expect(scenario.attempted).toBe(INSIGHTS.secondBank.attemptedCount)
    expect(scenario.signed + (scenario.resolved - scenario.signed) + scenario.pending).toBe(scenario.attempted)
    expect(scenario.eligible.map((row) => row.bookingId)).toEqual(
      INSIGHTS.secondBank.followUp.map((row) => row.bookingId)
    )
    expect(scenario.sensitivity[0]!.forEligible).toBe((scenario.eligible.length * 5) / 100)
  })
})

const booking = (id: string, bookingDate: IsoDate): Booking => ({
  id,
  project: 'Test Project',
  unit: `A-01-${id.slice(-2)}`,
  priceRm: 500000,
  bookingDate,
  buyer: {
    name: 'Test Buyer',
    ic: '000000-00-0000',
    phone: '+60 00-000 0000',
    age: 30,
    grossMonthlyIncomeRm: 10000,
    monthlyCommitmentsRm: 0,
    propertiesOwned: 0
  },
  salesOwner: 'Test Agent',
  loanOwner: 'Tan Mei Ling',
  legalFirm: 'Test Chambers'
})

const event = (bookingId: string, kind: EventKind, on: IsoDate): CaseEvent =>
  ({
    id: `EV-${bookingId}-${kind}`,
    bookingId,
    applicationId: null,
    track: 'sales',
    kind,
    occurredAt: `${on}T12:00:00+08:00`,
    recordedAt: `${on}T18:00:00+08:00`,
    reportedBy: 'Test',
    verifiedBy: 'Test',
    status: 'confirmed',
    source: 'staff',
    messageId: null
  }) as CaseEvent

describe('weeklySummary', () => {
  it('carries the rate Conversion And Turnaround shows, and the booked and expected values', () => {
    const summary = weeklySummary(DEMO, INSIGHTS)
    const window = defaultCohortWindow(REFERENCE_DATE)
    const cohort = cohortResult(DEMO, window.from, window.to, REFERENCE_DATE)
    expect(summary.rate).toEqual({
      from: cohort.from,
      to: cohort.to,
      rate: cohort.rate,
      signedByDay30: cohort.signedByDay30,
      enrolled: cohort.enrolled
    })
    expect(summary.newStallIds).toHaveLength(summary.newStalls)
    expect(summary.newStallIds).toEqual([...summary.newStallIds].sort())
    expect(summary.bookedRm).toBe(bookedAgainstExpected(INSIGHTS).bookedRm)
    expect(summary.expectedRm).toBe(bookedAgainstExpected(INSIGHTS).expectedRm)
  })

  it('counts a booking as a new stall only when it was not stalled a week earlier', () => {
    const asOf = REFERENCE_DATE
    // Booked 40 days ago, last update 20 days ago: stalled now and a week ago.
    const old = booking('BK-01', '2026-08-09')
    // Booked 12 days ago, last update 11 days ago: stalled now, too young to be stalled a week ago.
    const fresh = booking('BK-02', '2026-09-06')
    const data = {
      bookings: [old, fresh],
      applications: [],
      events: [event('BK-01', 'documents_received', '2026-08-29'), event('BK-02', 'documents_received', '2026-09-07')]
    }
    const insights = forecastInsights(data, asOf)
    const summary = weeklySummary(data, insights)
    expect(summary.newStalls).toBe(1)
    expect(summary.newStallIds).toEqual(['BK-02'])
  })
})

describe('evidenceBackedData', () => {
  it('keeps only the applications a confirmed event stands behind', () => {
    const b = booking('BK-03', '2026-09-01')
    const application = (id: string) => ({ ...DEMO.applications[0]!, id, bookingId: 'BK-03' })
    const backed = { ...event('BK-03', 'loan_submitted', '2026-09-02'), applicationId: 'APP-BACKED' }
    const data = evidenceBackedData(
      { bookings: [b], applications: [application('APP-BACKED'), application('APP-RAW')], events: [backed] },
      REFERENCE_DATE
    )
    expect(data.applications.map((a) => a.id)).toEqual(['APP-BACKED'])
  })
})

describe('weeklySummaryText', () => {
  const summary: WeeklySummary = {
    asOf: '2026-09-18',
    rate: { from: '2026-07-23', to: '2026-08-19', rate: 0.44, signedByDay30: 11, enrolled: 25 },
    bookedRm: 1_234_500,
    expectedRm: 600_000,
    newStalls: 2,
    newStallIds: ['BK-0003', 'BK-0044']
  }

  it('names the new stalls and gives the estimate when the forecast is supported', () => {
    const lines = weeklySummaryText(summary, true).split('\n')
    expect(lines).toContain('Expected By Day 30: RM 600,000')
    expect(lines[lines.length - 1]).toBe('New Stalls: BK-0003, BK-0044')
  })

  it('withholds the estimate on thin history and says None when nothing stalled', () => {
    const lines = weeklySummaryText({ ...summary, newStalls: 0, newStallIds: [] }, false).split('\n')
    expect(lines).toContain('Expected By Day 30: Not enough history for an estimate.')
    expect(lines[lines.length - 1]).toBe('New Stalls: None')
  })
})
