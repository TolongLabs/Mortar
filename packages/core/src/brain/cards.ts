/** The question each Forecast card's Ask button sends, and its answer in words when Mortar AI cannot be reached. */
import type { AskContext, AskQuestion, AskReply } from '../types'
import { analyse, type AnalysisName } from '../analyses'
import { cohortResult, defaultCohortWindow } from '../sim/cohort'
import { bookedAgainstExpected } from '../sim/planning'
import { formatDay, insightsFor, report } from './forecast'
import { count, percent, rm } from './helpers'

/** The analyses are keyed by name, so the server draws the one its question asks for. */
export const FORECAST_CARD_QUESTIONS = {
  rate: 'How many bookings signed within 30 days, and what happened to the rest?',
  expected: 'How many SPAs do we expect by day 30, and what are they worth?',
  second_bank: 'Which rejected bookings have not gone to a second bank, and how did the others do?',
  nearby_projects: 'How do we compare with the nearby projects on price, units sold and time to SPA?',
  nearby_unit_types: 'Which unit types sell fastest nearby?',
  nearby_bumiputera: 'How many Bumiputera units have we sold compared with competitors within 5 km?',
  loans_by_bank: 'Which banks are our loans waiting on, and for how long?'
} as const satisfies Record<AnalysisName | 'rate' | 'expected', string>

function rateAnswer({ snapshot }: AskContext): AskReply {
  if (snapshot.signedLeave) {
    return report(
      'A booking leaves your list when it signs, so the 30-day SPA rate cannot be counted from the bookings you can open. Ask a Sales Admin or the Manager for it'
    )
  }
  const window = defaultCohortWindow(snapshot.meta.referenceDate)
  const cohort = cohortResult(snapshot, window.from, window.to, snapshot.meta.referenceDate)
  const made = `made from ${formatDay(cohort.from)} to ${formatDay(cohort.to)}`
  const reach = snapshot.partial ? ' you can open' : ''
  if (cohort.rate === null) return report(`No bookings${reach} were ${made}`)
  return report(
    `${cohort.signedByDay30} of ${count(cohort.enrolled, 'booking')}${reach} ${made} signed by day 30, which is ${percent(cohort.rate)}. Of the rest, ${cohort.signedLater} signed later, ${cohort.exited} cancelled or lapsed, and ${cohort.unsigned} have not signed`
  )
}

function expectedAnswer(context: AskContext): AskReply {
  const insights = insightsFor(context)
  const value = bookedAgainstExpected(insights)
  const reach = context.snapshot.partial ? ' you can open' : ''
  const open = `${count(value.bookings, 'unsigned booking')}${reach} made less than 30 days ago`
  return report(
    insights.forecast.support === 'supported'
      ? `${count(Math.round(value.expectedUnits), 'SPA')} ${Math.round(value.expectedUnits) === 1 ? 'is' : 'are'} expected by day 30, likely ${value.unitsLow} to ${value.unitsHigh}, worth ${rm(value.expectedRm)}. That is from ${open}, booked at ${rm(value.bookedRm)}, each counted by how often past bookings like it signed in time`
      : `There is not enough booking history for an estimate. ${open} add up to ${rm(value.bookedRm)}`,
    insights.outlook.map((row) => row.bookingId)
  )
}

function analysisAnswer(name: AnalysisName, { snapshot }: AskContext): AskReply {
  const { analysis } = analyse(name, snapshot)
  return report(
    `${analysis.takeaway} ${analysis.basis}`,
    analysis.table.rows.flatMap((row) => row.bookingId ?? [])
  )
}

export const CARD_ASK_QUESTIONS: AskQuestion[] = [
  {
    id: 'CARD-RATE',
    question: FORECAST_CARD_QUESTIONS.rate,
    tags: ['30-day SPA rate', 'signed within thirty days', 'signed later or cancelled'],
    desk: 'all',
    predicate: null,
    answer: rateAnswer
  },
  {
    id: 'CARD-EXPECTED',
    question: FORECAST_CARD_QUESTIONS.expected,
    tags: ['expected by day 30', 'expected SPA value', 'worth of expected signings'],
    desk: 'all',
    predicate: null,
    answer: expectedAnswer
  },
  {
    id: 'CARD-SECOND-BANK',
    question: FORECAST_CARD_QUESTIONS.second_bank,
    tags: ['second bank after a rejection', 'not sent to a second bank', 'rejected then another bank'],
    desk: 'all',
    predicate: null,
    answer: (context) => analysisAnswer('second_bank', context)
  },
  {
    id: 'CARD-NEARBY',
    question: FORECAST_CARD_QUESTIONS.nearby_projects,
    tags: ['nearby projects', 'compare with competitors', 'price a sq ft'],
    desk: 'all',
    predicate: null,
    answer: (context) => analysisAnswer('nearby_projects', context)
  },
  {
    id: 'CARD-UNIT-TYPES',
    question: FORECAST_CARD_QUESTIONS.nearby_unit_types,
    tags: ['unit types sell fastest', 'fastest selling unit type nearby', 'bedrooms nearby'],
    desk: 'all',
    predicate: null,
    answer: (context) => analysisAnswer('nearby_unit_types', context)
  },
  {
    id: 'CARD-BUMIPUTERA',
    question: FORECAST_CARD_QUESTIONS.nearby_bumiputera,
    tags: ['Bumiputera units sold', 'Bumiputera compared with competitors', 'within 5 km'],
    desk: 'all',
    predicate: null,
    answer: (context) => analysisAnswer('nearby_bumiputera', context)
  },
  {
    id: 'CARD-BANKS',
    question: FORECAST_CARD_QUESTIONS.loans_by_bank,
    tags: ['loans waiting on each bank', 'which banks hold our loans', 'loans by bank'],
    desk: 'all',
    predicate: null,
    answer: (context) => analysisAnswer('loans_by_bank', context)
  }
]
