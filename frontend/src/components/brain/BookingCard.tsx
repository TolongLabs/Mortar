/** One booking, compact, opening its case. */
import { Link } from 'react-router-dom'
import type { Booking } from '@mortar/core'

export function BookingCard({ id, booking, line }: { id: string; booking?: Booking; line?: string }) {
  return (
    <Link
      to={`/bookings/${id}`}
      className="flex min-w-0 flex-col gap-0.5 rounded-v2-md border border-v2-hairline bg-v2-surface p-3 text-[14px] leading-5 text-v2-text no-underline outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus"
    >
      <span className="flex min-w-0 flex-wrap gap-x-2">
        <span className="font-v2-mono text-[13px] font-medium">{id}</span>
        {booking && (
          <span className="flex min-w-0 gap-x-1">
            <span className="truncate">{booking.buyer.name}</span>
            <span className="shrink-0">· {booking.unit}</span>
          </span>
        )}
      </span>
      {line && <span className="break-words text-[13px] leading-[18px] text-v2-text-secondary">{line}</span>}
    </Link>
  )
}
