import type { Booking } from '../types'
import type { FlowOffer, NameUnitCheck, SpaFields } from './types'

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .sort()
    .join(' ')
const unitOf = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .replace(/^0+(?=\d)/, '')

/** Compares what a paper says with the booking. one wrong field is `mismatch`; `match` needs both name and unit to agree, one alone stays `unverified`. */
export function nameUnitCheck(booking: Booking, read: { name?: string | null; unit?: string | null }): NameUnitCheck {
  const checks: boolean[] = []
  if (read.name && words(read.name)) checks.push(words(read.name) === words(booking.buyer.name))
  if (read.unit && unitOf(read.unit)) checks.push(unitOf(read.unit) === unitOf(booking.unit))
  if (checks.length === 0) return 'unverified'
  if (!checks.every(Boolean)) return 'mismatch'
  return checks.length === 2 ? 'match' : 'unverified'
}

/** The SPA draft fields, from confirmed data only, and what Legal must look at first. */
export function spaChecks(i: { booking: Booking; offer: FlowOffer }): {
  fields: SpaFields
  problems: ('name_unit' | 'amount_over_price')[]
} {
  const { booking, offer } = i
  const problems: ('name_unit' | 'amount_over_price')[] = []
  if (offer.nameUnit === 'mismatch') problems.push('name_unit')
  if (offer.amountRm !== null && offer.amountRm > booking.priceRm) problems.push('amount_over_price')
  return {
    fields: {
      bookingId: booking.id,
      buyerName: booking.buyer.name,
      unit: booking.unit,
      priceRm: booking.priceRm,
      bank: offer.bank,
      loanAmountRm: offer.amountRm ?? 0
    },
    problems
  }
}
