import type { IsoDate } from '../types'

// shortcut: fixed-date national holidays only; movable ones (Hari Raya, Deepavali, Chinese New Year) are not listed, add them when dates are fed in.
export const FIXED_HOLIDAYS: readonly string[] = ['01-01', '02-01', '05-01', '08-31', '09-16', '12-25']

const DAY = 86_400_000
const parse = (d: IsoDate): number | null => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null
  const t = Date.parse(`${d}T00:00:00Z`)
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== d ? null : t
}
const iso = (t: number): IsoDate => new Date(t).toISOString().slice(0, 10)
const working = (t: number) => {
  const dow = new Date(t).getUTCDay()
  return dow !== 0 && dow !== 6 && !FIXED_HOLIDAYS.includes(iso(t).slice(5))
}

/** Not a Saturday, Sunday or fixed-date national holiday. An unreadable date is not a working day. */
export function isWorkingDay(d: IsoDate): boolean {
  const t = parse(d)
  return t !== null && working(t)
}

/** Four days before the accept-by date, moved back past weekends and holidays; `null` when missing or not after today. */
export function reminderDay(acceptBy: IsoDate | null, today: IsoDate): IsoDate | null {
  const t = acceptBy ? parse(acceptBy) : null
  if (t === null) return null
  let day = t - 4 * DAY
  while (!working(day)) day -= DAY
  return iso(day) > today ? iso(day) : null
}

/**
 * The reminder day for the earliest accept-by date across these offers, or null when that deadline leaves no
 * working day, so a person picks the date. A later offer never stands in for the one that expires first.
 */
export function earliestReminderDay(offers: readonly { acceptBy: IsoDate | null }[], today: IsoDate): IsoDate | null {
  const first = offers
    .map((offer) => offer.acceptBy)
    .filter((date): date is IsoDate => date !== null && parse(date) !== null)
    .sort()[0]
  return first ? reminderDay(first, today) : null
}

/** The working day before `date`, never earlier than today. */
export function workingDayBefore(date: IsoDate, today: IsoDate): IsoDate {
  const t = parse(date)
  if (t === null) return today
  let day = t - DAY
  while (!working(day)) day -= DAY
  return iso(day) < today ? today : iso(day)
}

/** Number of working days `d` with `from < d <= to`; 0 when `to <= from` or either date is invalid. */
export function workingDaysBetween(from: IsoDate, to: IsoDate): number {
  const start = parse(from)
  const end = parse(to)
  if (start === null || end === null || end <= start) return 0
  let count = 0
  for (let t = start + DAY; t <= end; t += DAY) {
    if (isWorkingDay(iso(t))) count += 1
  }
  return count
}

/** The date reached after `n` working days past `date`. */
export function addWorkingDays(date: IsoDate, n: number): IsoDate {
  let t = parse(date)
  if (t === null || !Number.isFinite(n) || n <= 0) return date
  let left = Math.floor(n)
  while (left > 0) {
    t += DAY
    if (working(t)) left -= 1
  }
  return iso(t)
}
