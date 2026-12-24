/**
 * The `@mortar/core` surface: the domain contract, the seeded simulation and
 * case rules, who holds the ball on a case, booking sheet intake, the Jev
 * helpers, the Ask question set, and the demo fixtures.
 * Resolves straight to source; there is no build step.
 */
export type * from './types'
export * from './profiles'
export * from './projectSettings'
export * from './units'
export * from './manager'
export * from './sim'
export { forecastInsights, weeklySignings } from './sim/insights'
export type { ForecastInsights, InsightBooking, WeeklySigning } from './sim/insights'
export { cohortResult, defaultCohortWindow } from './sim/cohort'
export {
  LIFT_POINTS,
  PER_BOOKINGS,
  SUMMARY_DAYS,
  bookedAgainstExpected,
  secondBankScenario,
  sensitivity,
  weeklySummary,
  weeklySummaryText
} from './sim/planning'
export type { BookedAgainstExpected, SecondBankScenario, SensitivityRow, WeeklySummary } from './sim/planning'
export type { CohortResult } from './sim/cohort'
export * from './ball'
export * from './bookingJourney'
export * from './passTo'
export * from './followUp'
export * from './usualPapers'
export * from './brief'
export * from './whatsappReply'
export * from './flow'
export * from './nextAction'
export * from './nearby'
export * from './forecastNearby'
export * from './analyses'
export * from './projection'
export * from './import'
export * from './numberInput'
export * from './jev'
export * from './brain'
export { STORIES, shiftDates, shiftStoryDates } from './fixtures/stories'
export { seededLoanReadiness } from './sim/loanReadiness'
export { PLAYBOOKS } from './fixtures/playbooks'
export * from './team'
export * from './caseRules'
export * from './messageBank'
export * from './documents'
export type * from './cad'
export { placeFurniture } from './cad/furniture'
export type { PackItem, Placed } from './cad/furniture'
export { interiorOffer } from './cad/renovation'
export { runWhatWorks } from './whatWorks'
export type {
  HiddenRule,
  NextStepTried,
  PastResult,
  SignedCount,
  TrialResult,
  WhatWorksResult,
  WhatWorksSample
} from './whatWorks'
