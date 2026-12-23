import { defaultCohortWindow } from '@mortar/core'
import type { Dataset, IsoDate, Snapshot } from '@mortar/core'

/** The case data the reports read, and the saved project layout Nearby Projects measures our own project by. */
export type ForecastDataset = Dataset & Pick<Snapshot, 'projectSettings'>

export function datasetFor(snapshot: Snapshot): ForecastDataset {
  const { bookings, applications, events, projectSettings } = snapshot
  return { bookings, applications, events, projectSettings }
}

/** `YYYY-MM-DD` `days` after `isoDate` (negative allowed). */
export function addDays(isoDate: string, days: number): IsoDate {
  const d = new Date(`${isoDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

export const REPORT_IDS = ['outlook', 'approved', 'waiting', 'conversion', 'lost'] as const
export type ReportId = (typeof REPORT_IDS)[number]

export function forecastReport(value: string | null): ReportId {
  return REPORT_IDS.find((id) => id === value) ?? 'outlook'
}

export function defaultCohortDates(asOf: IsoDate) {
  return defaultCohortWindow(asOf)
}

/** Loan and Legal lose access to bookings as they move on, including when they sign. */
export type HistoryReach = 'all' | 'own' | 'assigned'

export const ASSIGNED_REACH_NOTE =
  'This view keeps a booking only while it is yours to move, so signed bookings leave it. The Manager’s Forecast carries this check.'
