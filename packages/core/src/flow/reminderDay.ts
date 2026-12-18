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

/** The earliest reminder day that is still usable across these offers, or null when none is. */
export function earliestReminderDay(offers: readonly { acceptBy: IsoDate | null }[], today: IsoDate): IsoDate | null {
  const days = offers
    .map((offer) => reminderDay(offer.acceptBy, today))
    .filter((day): day is IsoDate => day !== null)
    .sort()
  return days[0] ?? null
}

/** The working day before `date`, never earlier than today. */
export function workingDayBefore(date: IsoDate, today: IsoDate): IsoDate {
  const t = parse(date)
  if (t === null) return today
  let day = t - DAY
  while (!working(day)) day -= DAY
  return iso(day) < today ? today : iso(day)
}
