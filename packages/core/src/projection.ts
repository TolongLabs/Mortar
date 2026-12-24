/**
 * The past pace carried on for some months: SPA signings, new bookings or their value. It is not the forecast.
 * `forecastInsights` weighs each booking already made by its own chance to sign by booking day 30; this only assumes
 * that what the records show so far goes on, and says how far off that has been.
 *
 * The pace is what happened over the days counted, so a month still under way counts for exactly the days it has had.
 * Past 30-day stretches say how much one month differs from another, and the range widens as the months ahead outrun
 * the months behind.
 */
import { count, rm } from './brain/helpers'
import { HORIZON_DAYS } from './sim/constants'
import { addDays, dateOf, diffDays } from './sim/dates'
import { evidenceBackedData } from './sim/insights'
import type { IsoDate, Snapshot } from './types'

export const PROJECTION_MEASURES = ['spa_signings', 'new_bookings', 'booking_value'] as const
export type ProjectionMeasure = (typeof PROJECTION_MEASURES)[number]
export const MAX_PROJECTION_MONTHS = 12
/** The most a what-if may change the pace, down and up, in percent. The server and the page's slider share them. */
export const WHAT_IF_LIMITS = { least: -90, most: 200 } as const

/** One stretch of history, long enough to compare with the next. */
const STRETCH_DAYS = 30
/** Older months say little about the pace now. */
const MAX_STRETCHES = 6
/** One stretch has nothing to differ from. */
const MIN_STRETCHES = 2
/** Fewer than this and one more or less changes the pace too much to carry on. */
const MIN_RECORDS = 10
/** A value is said to the nearest RM 100,000, so the months add up to the total as shown. */
const VALUE_STEP = 100_000

export interface PastMonth {
  /** `2026-11`. */
  month: string
  value: number
  /** The month the report date falls in: its days so far, not a whole month. */
  soFar: boolean
}

export interface ProjectedMonth {
  month: string
  expected: number
  low: number
  high: number
}

export interface Projection {
  measure: ProjectionMeasure
  /** Whole months of the days counted, oldest first, then the month under way. */
  past: PastMonth[]
  /** Whole months after the one under way. */
  months: ProjectedMonth[]
  /** The months added up: all at their low end, as expected, all at their high end. */
  total: { expected: number; low: number; high: number }
  takeaway: string
  basis: string
}

const NOUN: Record<ProjectionMeasure, { one: string; many: string }> = {
  spa_signings: { one: 'SPA signing', many: 'SPA signings' },
  new_bookings: { one: 'new booking', many: 'new bookings' },
  booking_value: { one: 'new booking', many: 'new bookings' }
}

const MONTH_NAME = new Intl.DateTimeFormat('en-GB', { month: 'short', year: 'numeric', timeZone: 'UTC' })
const DAY_NAME = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC'
})
/** Some locale data shortens September to "Sept"; the app writes three letters. */
const short = (text: string) => text.replace('Sept', 'Sep')

/** A count or a value with what it counts: `1 SPA signing`, `86 SPA signings`, `RM 12.3m of new bookings`. */
export const projectionCount = (measure: ProjectionMeasure, value: number): string =>
  measure === 'booking_value'
    ? `${projectionFigure(measure, value)} of ${NOUN[measure].many}`
    : count(value, NOUN[measure].one, NOUN[measure].many)

/** `Nov 2026` from `2026-11`. */
export const monthName = (month: string): string => short(MONTH_NAME.format(new Date(`${month}-01`)))
const dayName = (date: IsoDate) => short(DAY_NAME.format(new Date(date)))

const monthOf = (date: IsoDate) => date.slice(0, 7)
const nextMonth = (month: string) => monthOf(addDays(`${month}-01`, 31))
const daysIn = (month: string) => diffDays(`${month}-01`, `${nextMonth(month)}-01`)

/** A month's or a total's figure as it is written: `21`, or `RM 12.3m`. */
export const projectionFigure = (measure: ProjectionMeasure, value: number): string =>
  measure === 'booking_value' ? `RM ${(value / 1_000_000).toFixed(1)}m` : String(value)

/** To the measure's own step, and never below zero. */
const roundFigure = (measure: ProjectionMeasure, value: number) => {
  const step = measure === 'booking_value' ? VALUE_STEP : 1
  return Math.max(0, Math.round(value / step)) * step
}

/** The months added up as shown. */
const totalOf = (months: readonly ProjectedMonth[]): Projection['total'] => {
  const add = (pick: (m: ProjectedMonth) => number) => months.reduce((n, m) => n + pick(m), 0)
  return { expected: add((m) => m.expected), low: add((m) => m.low), high: add((m) => m.high) }
}

/**
 * The same projection at a pace `percent` faster, or slower below zero. It scales each month as already rounded and
 * rounds it again, so a month can be one step away from scaling the unrounded pace. That is accepted: the change is
 * worked out from the figures on screen, and the server and the page can never disagree.
 */
export function changePace(
  { measure, months }: Pick<Projection, 'measure' | 'months'>,
  percent: number
): Pick<Projection, 'months' | 'total'> {
  const scale = (value: number) => roundFigure(measure, (value * (100 + percent)) / 100)
  const changed = months.map((m) => ({
    month: m.month,
    expected: scale(m.expected),
    low: scale(m.low),
    high: scale(m.high)
  }))
  return { months: changed, total: totalOf(changed) }
}

/**
 * `reason` instead of a projection when the records cannot carry one. `bookingIds` is every booking the result, or the
 * reason, rests on. Reads confirmed events known by the report date only, in what the snapshot holds.
 */
export function projectPace(
  snapshot: Snapshot,
  measure: ProjectionMeasure,
  monthsAhead: number
): { projection: Projection; bookingIds: string[] } | { projection: null; reason: string; bookingIds: string[] } {
  const asOf = snapshot.meta.referenceDate
  // These desks lose a booking as it moves on, so their past months would read as slower than they were.
  if (snapshot.signedLeave) {
    return {
      projection: null,
      reason: 'Bookings leave this desk as they move on, so the past pace cannot be counted from what it can open.',
      bookingIds: []
    }
  }
  const { bookings, events } = evidenceBackedData(snapshot, asOf)
  const first = bookings.reduce<IsoDate | null>((d, b) => (d === null || b.bookingDate < d ? b.bookingDate : d), null)
  const signedOn = new Map<string, IsoDate>()
  for (const e of events)
    if (e.kind === 'spa_signed' && !signedOn.has(e.bookingId)) signedOn.set(e.bookingId, dateOf(e.occurredAt))
  const signings = measure === 'spa_signings'
  const records = bookings.flatMap((b) => {
    const on = signings ? signedOn.get(b.id) : b.bookingDate
    return on ? [{ id: b.id, on, amount: measure === 'booking_value' ? b.priceRm : 1 }] : []
  })

  // Nothing could sign before the first bookings had their 30 days, so those days would only slow the pace.
  const opened = first === null ? asOf : signings ? addDays(first, HORIZON_DAYS) : first
  const oldest = addDays(asOf, 1 - MAX_STRETCHES * STRETCH_DAYS)
  const from = opened > oldest ? opened : oldest
  const days = Math.max(0, diffDays(from, asOf) + 1)
  const stretches = Math.floor(days / STRETCH_DAYS)
  const counted = records.filter((r) => r.on >= from)
  const { one, many } = NOUN[measure]
  if (stretches < MIN_STRETCHES || counted.length < MIN_RECORDS) {
    return {
      projection: null,
      reason:
        `Too little history to project from: ${count(counted.length, one, many)} in ${count(days, 'day')} that can be counted. ` +
        `It takes at least ${MIN_RECORDS} over ${MIN_STRETCHES * STRETCH_DAYS} days.`,
      bookingIds: bookings.map((b) => b.id)
    }
  }

  const sum = (rows: typeof records) => rows.reduce((n, r) => n + r.amount, 0)
  const pace = sum(counted) / days
  // Stretches run back from the report date, so each one is whole.
  const totals = Array.from({ length: stretches }, (_, i) => {
    const end = addDays(asOf, -i * STRETCH_DAYS)
    const start = addDays(end, 1 - STRETCH_DAYS)
    return sum(counted.filter((r) => r.on >= start && r.on <= end))
  })
  const mean = totals.reduce((n, t) => n + t, 0) / stretches
  const differed = Math.sqrt(totals.reduce((n, t) => n + (t - mean) ** 2, 0) / (stretches - 1))
  // Stretches that happen to match do not make the next one certain: counts scatter by chance alone.
  const chance = Math.sqrt((counted.reduce((n, r) => n + r.amount ** 2, 0) / days) * STRETCH_DAYS)
  const spread = Math.max(differed, chance)

  const round = (value: number) => roundFigure(measure, value)
  const months: ProjectedMonth[] = []
  for (let month = nextMonth(monthOf(asOf)); months.length < monthsAhead; month = nextMonth(month)) {
    const expected = pace * daysIn(month)
    const off = spread * (daysIn(month) / STRETCH_DAYS) * Math.sqrt(1 + months.length / stretches)
    months.push({ month, expected: round(expected), low: round(expected - off), high: round(expected + off) })
  }
  const total = totalOf(months)

  const past: PastMonth[] = []
  // A month the count starts partway through is not whole, so it is left out.
  for (
    let month = from.endsWith('-01') ? monthOf(from) : nextMonth(monthOf(from));
    month <= monthOf(asOf);
    month = nextMonth(month)
  ) {
    past.push({
      month,
      value: sum(counted.filter((r) => monthOf(r.on) === month)),
      soFar: month === monthOf(asOf)
    })
  }

  const say = (value: number) => projectionFigure(measure, value)
  const start = monthName(months[0]!.month)
  const end = monthName(months[months.length - 1]!.month)
  const what = projectionCount(measure, total.expected)
  const paceText = say(round(pace * STRETCH_DAYS))
  const counts =
    measure === 'booking_value'
      ? `${rm(sum(counted))} across ${count(counted.length, one, many)}`
      : count(counted.length, one, many)
  const notSo = signings
    ? 'It is not the day-30 forecast, which weighs only bookings already made.'
    : 'Bookings that were later cancelled are counted.'
  return {
    projection: {
      measure,
      past,
      months,
      total,
      takeaway:
        `If the past pace holds, about ${what} ${months.length === 1 ? `in ${start}` : `from ${start} to ${end}`}, ` +
        `between ${say(total.low)} and ${say(total.high)}.`,
      basis:
        `From ${counts}${snapshot.partial ? ' on bookings you can open' : ''}, ${dayName(from)} to ${dayName(asOf)}: about ${paceText} every 30 days. ` +
        `The range is how much past months differed, and it widens with each month ahead. ${notSo}`
    },
    bookingIds: bookings.map((b) => b.id)
  }
}
