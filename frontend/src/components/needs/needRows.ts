import { filterNeeds, needsFrom, type Need } from '@mortar/core'
import type { NeedsBooking } from '@/lib/api'

/** One eSPA form for every missing detail (Buyer and Witness together), in the place of the first group. */
export function mergeEspa(needs: Need[]): Need[] {
  const espa = needs.filter((need) => need.kind === 'fields' && need.fields?.[0] !== 'paidSen')
  if (espa.length < 2) return needs
  const merged = { ...espa[0], fields: espa.flatMap((need) => need.fields ?? []) } as Need
  return needs
    .filter((need) => !espa.includes(need) || need === espa[0])
    .map((need) => (need === espa[0] ? merged : need))
}

/** The needs of one booking this person may act on, one eSPA group at most. */
export const bookingNeeds = (entry: Pick<NeedsBooking, 'card' | 'actions'>) =>
  mergeEspa(filterNeeds(needsFrom(entry.card), entry.actions))

/** One row per need, with the eSPA details of a booking merged into one row. */
export const needRows = (bookings: NeedsBooking[]) =>
  bookings.flatMap((entry) => bookingNeeds(entry).map((need) => ({ entry, need })))
