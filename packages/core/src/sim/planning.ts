import type { Assumption, Dataset, IsoDate } from '../types'
import { percent, rm } from '../brain/helpers'
import { DEFAULT_ASSUMPTIONS } from './assumptions'
import { summarizeCases } from './cases'
import { cohortResult, defaultCohortWindow, type CohortResult } from './cohort'
import { addDays } from './dates'
import { evidenceBackedData, type ForecastInsights, type InsightBooking } from './insights'

/**
 * The Manager Forecast's lead (#256): booked against expected, the one
 * planning scenario, and the weekly summary. Every figure here reads
 * `forecastInsights()` or `cohortResult()`, so it comes from confirmed events
 * recorded by `asOf`. Nothing here is cash, revenue or a recovered amount.
 */

/**
 * For the bookings already in the estimate: what they were booked at, and what
 * is expected to sign by each booking's day 30. `expectedRm` weights each price
 * by its signing chance; a booking with no chance yet (too little history)
 * counts in `bookedRm` and `noChance`, never in `expectedRm`. The gap between
 * the two includes bookings that will sign after day 30.
 */
export interface BookedAgainstExpected {
  bookings: number
  bookedRm: number
  expectedRm: number
  /** Bookings with no signing chance yet, left out of `expectedRm`. */
  noChance: number
  /** Expected signings by day 30, and the likely range the forecast already gives. */
  expectedUnits: number
  unitsLow: number
  unitsHigh: number
}

export function bookedAgainstExpected(insights: ForecastInsights): BookedAgainstExpected {
  let bookedRm = 0
  let expectedRm = 0
  let noChance = 0
  for (const row of insights.outlook) {
    bookedRm += row.priceRm
    if (row.probability === null) noChance += 1
    else expectedRm += row.priceRm * row.probability
  }
  return {
    bookings: insights.outlook.length,
    bookedRm,
    expectedRm,
    noChance,
    expectedUnits: insights.forecast.expectedSignings,
    unitsLow: insights.forecast.rangeLow,
    unitsHigh: insights.forecast.rangeHigh
  }
}

/** The lifts the sensitivity table shows, in percentage points of the signing rate. */
export const LIFT_POINTS = [5, 10, 20] as const

/** Bookings per row of the table's fixed column: "for every 20 eligible bookings". */
export const PER_BOOKINGS = 20

export interface SensitivityRow {
  /** The assumed lift, in percentage points. */
  points: (typeof LIFT_POINTS)[number]
  /** More SPAs by day 30 for every `PER_BOOKINGS` eligible bookings. */
  perTwenty: number
  /** More SPAs by day 30 for the live eligible count. */
  forEligible: number
}

/** More SPAs by day 30 if `eligible` bookings each gain `points` of signing chance: a planning assumption, not a measure. */
export function sensitivity(eligible: number): SensitivityRow[] {
  return LIFT_POINTS.map((points) => ({
    points,
    perTwenty: (PER_BOOKINGS * points) / 100,
    forEligible: (eligible * points) / 100
  }))
}

/**
 * What To Change: after a first rejection, the Loan Admin reviews each willing
 * buyer for a second bank. The observed half is `forecastInsights().secondBank`
 * (a later confirmed submission to a different bank, never a parallel
 * application, which `leakage()` would count). The eligible half is the live
 * bookings rejected with no later submission and no bank still deciding.
 */
export interface SecondBankScenario {
  /** Bookings that went to a different bank after a rejection. */
  attempted: number
  /** Of those, signed, resolved (signed, cancelled or lapsed) and still pending. */
  signed: number
  resolved: number
  pending: number
  /** Live bookings eligible for a second-bank review now. */
  eligible: InsightBooking[]
  sensitivity: SensitivityRow[]
}

export function secondBankScenario(insights: ForecastInsights): SecondBankScenario {
  const { secondBank } = insights
  return {
    attempted: secondBank.attemptedCount,
    signed: secondBank.signedCount,
    resolved: secondBank.resolvedCount,
    pending: secondBank.pendingCount,
    eligible: secondBank.followUp,
    sensitivity: sensitivity(secondBank.followUp.length)
  }
}

/** The days a weekly summary looks back over for new stalls. */
export const SUMMARY_DAYS = 7

/**
 * The weekly summary as data. The Forecast page renders it and copies it, and
 * the webhook (#263) formats the same object as text, so there is one
 * calculation.
 */
export interface WeeklySummary {
  asOf: IsoDate
  /** The 30-day verified SPA rate on the default intake window, as Conversion And Turnaround shows it. */
  rate: Pick<CohortResult, 'from' | 'to' | 'rate' | 'signedByDay30' | 'enrolled'>
  bookedRm: number
  expectedRm: number
  /** Bookings stalled at `asOf` that were not stalled `SUMMARY_DAYS` earlier, on the evidence `forecastInsights()` reads. */
  newStalls: number
  /** The booking IDs behind `newStalls`, sorted, so a message can name them. */
  newStallIds: string[]
}

function stalledIds(data: Dataset, asOf: IsoDate, assumptions: Assumption[]): Set<string> {
  return new Set(
    summarizeCases(evidenceBackedData(data, asOf), asOf, assumptions)
      .filter((summary) => summary.stallReasons.length > 0)
      .map((summary) => summary.bookingId)
  )
}

export function weeklySummary(
  data: Dataset,
  insights: ForecastInsights,
  assumptions: Assumption[] = DEFAULT_ASSUMPTIONS
): WeeklySummary {
  const { asOf } = insights
  const window = defaultCohortWindow(asOf)
  const cohort = cohortResult(data, window.from, window.to, asOf)
  const value = bookedAgainstExpected(insights)
  const before = stalledIds(data, addDays(asOf, -SUMMARY_DAYS), assumptions)
  const newStallIds = [...stalledIds(data, asOf, assumptions)].filter((id) => !before.has(id)).sort()
  return {
    asOf,
    rate: {
      from: cohort.from,
      to: cohort.to,
      rate: cohort.rate,
      signedByDay30: cohort.signedByDay30,
      enrolled: cohort.enrolled
    },
    bookedRm: value.bookedRm,
    expectedRm: value.expectedRm,
    newStalls: newStallIds.length,
    newStallIds
  }
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function dayMonthYear(value: IsoDate): string {
  const [year, month, day] = value.split('-')
  return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`
}

/**
 * The weekly summary as the one plain-text message that Copy Weekly Summary
 * puts on the clipboard and the server posts to the team channel.
 * `supported` is `forecastInsights().forecast.support === 'supported'`.
 */
export function weeklySummaryText(summary: WeeklySummary, supported: boolean): string {
  const { asOf, rate, bookedRm, expectedRm, newStalls, newStallIds } = summary
  const recorded = rate.rate === null ? 'No bookings in this window.' : percent(rate.rate)
  return [
    `Forecast Weekly Summary | Records To ${dayMonthYear(asOf)}`,
    `30-Day SPA Rate: ${recorded} (${rate.signedByDay30} of ${rate.enrolled} bookings, ${dayMonthYear(rate.from)} to ${dayMonthYear(rate.to)})`,
    `Booked Value: ${rm(bookedRm)}`,
    `Expected By Day 30: ${supported ? rm(expectedRm) : 'Not enough history for an estimate.'}`,
    `New Stalls In The Past Week: ${newStalls}`,
    `New Stalls: ${newStallIds.join(', ') || 'None'}`
  ].join('\n')
}
