import type { Booking } from '@mortar/core'

/** Buyer and unit on one line. A long name is cut short before the unit is. */
export function ThreadName({ booking }: { booking: Booking }) {
  return (
    <span className="flex min-w-0 items-baseline whitespace-pre">
      <span className="min-w-0 truncate">{booking.buyer.name}</span>
      <span className="shrink-0"> · {booking.unit}</span>
    </span>
  )
}
