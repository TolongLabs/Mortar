import type { IsoDate } from '../types'
import type { FlowRecord } from './types'

type Of<K extends FlowRecord['kind']> = Extract<FlowRecord, { kind: K }>

/** The most the buyer may pay as the option deposit: 5% of the price, in whole sen. */
export const optionLimitSen = (priceRm: number): number => Math.floor((Math.round(priceRm * 100) * 5) / 100)

export const overOptionLimit = (paidSen: number, priceRm: number): boolean => paidSen > optionLimitSen(priceRm)

/** Latest by createdAt; a tie goes to the later record in the array. */
function latestOf<T extends { createdAt: string }>(rows: T[]): T | undefined {
  return rows.reduce<T | undefined>((a, r) => (a === undefined || r.createdAt >= a.createdAt ? r : a), undefined)
}

export const latestOption = (records: FlowRecord[]): Of<'option'> | undefined =>
  latestOf(records.filter((r): r is Of<'option'> => r.kind === 'option'))

/** Confirmed while the latest confirmation covers the latest option's amount. */
export function optionConfirmed(records: FlowRecord[]): boolean {
  const paid = latestOption(records)?.paidSen
  const c = latestOf(records.filter((r): r is Of<'option_confirmed'> => r.kind === 'option_confirmed'))
  return c !== undefined && paid !== null && paid !== undefined && c.paidSen === paid
}

/** Calendar days from today to the end date (negative after it); null without one. */
export function optionDaysLeft(endsOn: IsoDate | null, today: IsoDate): number | null {
  if (endsOn === null) return null
  const ms = Date.parse(`${endsOn}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)
  return Number.isNaN(ms) ? null : Math.round(ms / 86_400_000)
}

export function formatSen(sen: number): string {
  const rm = Math.floor(sen / 100)
  const cents = sen % 100
  const whole = rm.toLocaleString('en-US')
  return `RM ${whole}${cents === 0 ? '' : `.${String(cents).padStart(2, '0')}`}`
}
