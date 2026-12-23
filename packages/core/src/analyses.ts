/**
 * The two analyses Mortar AI draws inside an answer, from the figures Forecast shows: our project beside the nearby
 * ones (`projectFigures`), and a second bank after a rejection (`secondBankScenario`). A figure these records do not
 * hold reads No Data: never a zero, and never a bar.
 */
import { count, days, rm } from './brain/helpers'
import { nearbyTakeaway, projectFigures, soldBookings } from './forecastNearby'
import { forecastInsights } from './sim/insights'
import { secondBankScenario, type SecondBankScenario } from './sim/planning'
import type { Snapshot } from './types'

export const ANALYSIS_NAMES = ['nearby_projects', 'second_bank'] as const
export type AnalysisName = (typeof ANALYSIS_NAMES)[number]

export interface Analysis {
  name: AnalysisName
  takeaway: string
  /** `values` are the columns after the first, which holds the name. */
  table: {
    columns: string[]
    rows: { name: string; note?: string; bookingId?: string; values: string[]; ours?: boolean }[]
  }
  /** `of` is what a full bar stands for. A `null` value has no bar. */
  bars: {
    title: string
    of: number
    rows: { label: string; value: number | null; display: string; ours?: boolean }[]
  }
  basis: string
}

export const NO_DATA = 'No Data'
/** The longest waits a table has room for. */
const SHOWN = 5

function nearbyProjects(snapshot: Snapshot): { analysis: Analysis; bookingIds: string[] } {
  const rows = projectFigures(snapshot)
  const sold = soldBookings(snapshot.bookings, snapshot.events)
  const share = (soldPct: number | null) => (soldPct === null ? NO_DATA : `${soldPct}%`)
  return {
    analysis: {
      name: 'nearby_projects',
      takeaway: nearbyTakeaway(rows),
      table: {
        columns: ['Project', 'Price A Sq Ft', 'Sold', 'Time To SPA'],
        rows: rows.map(({ name, ours, distanceKm, perSqftRm, soldPct, daysToSpa }) => ({
          name,
          ...(ours ? { ours } : { note: `${distanceKm} km away` }),
          values: [
            perSqftRm === null ? NO_DATA : rm(perSqftRm),
            share(soldPct),
            daysToSpa === null ? NO_DATA : days(daysToSpa)
          ]
        }))
      },
      bars: {
        title: 'Share Of Units Sold',
        of: 100,
        rows: rows.map(({ name, ours, soldPct }) => ({
          label: name,
          value: soldPct,
          display: share(soldPct),
          ...(ours && { ours })
        }))
      },
      basis: `From ${count(sold.length, 'signed booking')}${snapshot.partial ? ' you can open' : ''} and ${count(rows.length - 1, 'nearby project')}.`
    },
    bookingIds: sold.map((b) => b.id)
  }
}

function secondBank(snapshot: Snapshot): { analysis: Analysis; bookingIds: string[] } {
  const insights = forecastInsights(snapshot, snapshot.meta.referenceDate, { model: snapshot.forecastModel })
  const scenario = secondBankScenario(insights)
  const { attempted, signed, resolved, pending, eligible } = scenario
  // A Loan or Legal view drops a booking as it signs, so none finished there does not mean that none signed.
  const finished = (label: string, value: number) =>
    resolved === 0 ? { label, value: null, display: NO_DATA } : { label, value, display: String(value) }
  return {
    analysis: {
      name: 'second_bank',
      takeaway: secondBankTakeaway(scenario),
      table: {
        columns: [
          eligible.length > SHOWN ? `Not Sent Yet, ${SHOWN} Of ${eligible.length}` : 'Not Sent Yet',
          'Waiting',
          'Value'
        ],
        rows: eligible.slice(0, SHOWN).map(({ unit, bookingId, daysInStage, priceRm }) => ({
          name: unit,
          bookingId,
          values: [daysInStage === null ? NO_DATA : days(daysInStage), rm(priceRm)]
        }))
      },
      bars: {
        title: 'After A Second Bank',
        of: attempted,
        rows:
          attempted === 0
            ? []
            : [
                finished('Signed', signed),
                finished('Cancelled Or Lapsed', resolved - signed),
                { label: 'Still Open', value: pending, display: String(pending) }
              ]
      },
      basis: snapshot.partial
        ? `From the bookings you can open: ${attempted} sent to a second bank and ${eligible.length} not sent.`
        : `From ${count(attempted, 'booking')} sent to a second bank and ${eligible.length} not sent.`
    },
    bookingIds: [...insights.secondBank.rows, ...eligible].map((row) => row.bookingId)
  }
}

/** What happened to the bookings already sent, then how many could be: counts only, never a promised rate. */
function secondBankTakeaway({ signed, resolved, eligible }: SecondBankScenario): string {
  const past =
    resolved === 0
      ? 'There is no finished second-bank booking to go by yet.'
      : `Of ${count(resolved, 'finished booking')} that went to a second bank, ${signed} signed.`
  const waiting = eligible.length
  const now =
    waiting === 0
      ? 'No rejected booking is waiting to go to one now.'
      : `${count(waiting, 'rejected booking')} ${waiting === 1 ? 'has' : 'have'} not been sent to one.`
  return `${past} ${now}`
}

/** One analysis, and every booking behind a figure in it. */
export const analyse = (name: AnalysisName, snapshot: Snapshot): { analysis: Analysis; bookingIds: string[] } =>
  name === 'nearby_projects' ? nearbyProjects(snapshot) : secondBank(snapshot)
