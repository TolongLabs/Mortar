/** What needs the person today, as cards. */
import { Link } from 'react-router-dom'
import { useSnapshot } from '@/lib/data'
import { formatDate } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useQueue } from './useQueue'

/** Rows of each kind before View All takes over. */
const LIMIT = 4

export function QueueCards() {
  const { error, refresh } = useSnapshot()
  const queue = useQueue()

  if (!queue)
    return error ? (
      <div className="flex flex-wrap items-center gap-3 text-[14px]">
        <p className="text-v2-danger-fg">Could not load your bookings.</p>
        <Button type="button" size="sm" variant="outline" onClick={() => void refresh()}>
          Try Again
        </Button>
      </div>
    ) : (
      <Skeleton className="h-40 shrink-0 rounded-v2-lg bg-v2-hover" />
    )

  const { actions, tasks, bookings } = queue
  const rows = [
    ...actions.slice(0, LIMIT).map((a) => ({ key: a.bookingId, id: a.bookingId, line: a.line })),
    ...tasks
      .slice(0, LIMIT)
      .map((t) => ({ key: t.id, id: t.bookingId, line: `${t.title} · Due ${formatDate(t.dueOn)}` }))
  ]
  return (
    <section aria-labelledby="mortar-ai-queue" className="flex flex-col">
      <div className="flex items-baseline justify-between gap-3 px-1 pb-2">
        <h2 id="mortar-ai-queue" className="text-[14px] font-medium leading-5 text-v2-text-secondary">
          Needs You Today
        </h2>
        {(actions.length > LIMIT || tasks.length > LIMIT) && (
          <Link to="/chase" className="shrink-0 text-[13px] leading-[18px] text-v2-link">
            View All
          </Link>
        )}
      </div>
      {rows.length === 0 && (
        <p className="v2-body border-t border-v2-hairline px-1 py-3 text-v2-text-secondary">Nothing to act on today.</p>
      )}
      {rows.map((row) => {
        const booking = bookings.get(row.id)
        return (
          <Link
            key={row.key}
            to={`/bookings/${row.id}`}
            className="flex min-w-0 flex-col gap-0.5 border-t border-v2-hairline px-1 py-3 text-v2-text no-underline outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-v2-focus sm:flex-row sm:items-center sm:justify-between sm:gap-4"
          >
            <span className="break-words text-[14px] font-medium leading-5 sm:shrink-0">
              {booking ? `${booking.buyer.name} · ${booking.unit}` : row.id}
            </span>
            <span className="min-w-0 break-words text-[13px] leading-[18px] text-v2-text-secondary sm:text-right">
              {row.line}
            </span>
          </Link>
        )
      })}
    </section>
  )
}
