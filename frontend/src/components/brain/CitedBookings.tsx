/** The bookings an answer named: under it in Ask, and in the side pane on the page. */
import { Link } from 'react-router-dom'
import type { Booking } from '@mortar/core'

/** Said with the answer whose bookings the side pane lists. */
export function NamedBookings({ ids, bookings }: { ids: string[]; bookings: Map<string, Booking> }) {
  if (ids.length === 0) return null
  const names = ids.map((id) => {
    const booking = bookings.get(id)
    return booking ? `${id}, ${booking.buyer.name}, ${booking.unit}` : id
  })
  return <p className="sr-only">Bookings Named: {names.join('; ')}</p>
}

/** One quiet list, each booking opening its case. */
export function CitedBookings({
  ids,
  bookings,
  onNavigate
}: {
  ids: string[]
  bookings: Map<string, Booking>
  onNavigate?: () => void
}) {
  if (ids.length === 0) return null
  return (
    <ul aria-label="Bookings Cited" className="flex flex-col divide-y divide-v2-hairline border-y border-v2-hairline">
      {ids.map((id) => {
        const booking = bookings.get(id)
        return (
          <li key={id}>
            <Link
              to={`/bookings/${id}`}
              onClick={onNavigate}
              className="flex min-w-0 items-baseline gap-3 px-1 py-2 text-[14px] leading-5 text-v2-text no-underline outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-v2-focus"
            >
              <span className="shrink-0 font-v2-mono text-[13px] font-medium">{id}</span>
              {booking && (
                <span className="min-w-0 truncate text-v2-text-secondary">
                  {booking.buyer.name} · {booking.unit}
                </span>
              )}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
