/** The booking search behind Find A Booking and the new-thread picker. */
import type { Booking } from '@mortar/core'

export const MAX_RESULTS = 8

/**
 * Bookings matching the words by unit, booking ID or buyer, eight at most. Those in `first`
 * lead, in that order.
 */
export function searchBookings(bookings: readonly Booking[], query: string, first: readonly string[] = []): Booking[] {
  const words = query.trim().toLowerCase()
  const hits = words
    ? bookings.filter((b) => [b.unit, b.id, b.buyer.name].some((field) => field.toLowerCase().includes(words)))
    : bookings
  // An exact unit or booking ID comes first, so `A-12-03` is not beaten by `A-12-03A`.
  const exact = (b: Booking) => b.unit.toLowerCase() === words || b.id.toLowerCase() === words
  const place = (b: Booking) => (first.includes(b.id) ? first.indexOf(b.id) : first.length)
  return [...hits].sort((a, b) => Number(exact(b)) - Number(exact(a)) || place(a) - place(b)).slice(0, MAX_RESULTS)
}
