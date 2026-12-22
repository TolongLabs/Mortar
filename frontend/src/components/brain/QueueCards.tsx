/** What needs the person today, as cards. */
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { Link } from 'react-router-dom'
import type { Booking } from '@mortar/core'
import { useSnapshot } from '@/lib/data'
import { formatDate } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { useBrief } from './useBrief'
import { useQueue } from './useQueue'

/** Rows of each kind before View All takes over. */
const LIMIT = 4
/** Rows of the brief before Show All opens the rest. */
const BRIEF_LIMIT = 3

/** One booking and its line, linked to the case. */
function Row({ id, booking, line }: { id: string; booking?: Booking; line: string }) {
  return (
    <Link
      to={`/bookings/${id}`}
      className="flex min-w-0 flex-col gap-0.5 border-t border-v2-hairline px-1 py-3 text-v2-text no-underline outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-v2-focus sm:flex-row sm:items-center sm:justify-between sm:gap-4"
    >
      <span className="break-words text-[14px] font-medium leading-5 sm:shrink-0">
        {booking ? `${booking.buyer.name} · ${booking.unit}` : id}
      </span>
      <span className="min-w-0 break-words text-[13px] leading-[18px] text-v2-text-secondary sm:text-right">
        {line}
      </span>
    </Link>
  )
}

/** What changed since the person last looked, the queue's most urgent first. Nothing changed shows nothing. */
function BriefRows({
  brief: { brief, failed, retry },
  queue
}: {
  brief: ReturnType<typeof useBrief>
  queue: NonNullable<ReturnType<typeof useQueue>>
}) {
  const [all, setAll] = useState(false)
  const section = useRef<HTMLElement>(null)
  // A later read that failed keeps the brief already here; the next change reads it again.
  if (failed && !brief)
    return (
      <div className="flex flex-wrap items-center gap-3 text-[14px]">
        <p className="text-v2-danger-fg">Could not load what changed.</p>
        <Button type="button" size="sm" variant="outline" onClick={retry}>
          Try Again
        </Button>
      </div>
    )
  if (!brief || brief.rows.length === 0) return null
  const urgency = new Map(queue.actions.map((a, i) => [a.bookingId, i]))
  const place = (id: string) => urgency.get(id) ?? urgency.size
  // The server sends newest first, and the sort keeps that order outside the queue.
  const rows = [...brief.rows].sort((a, b) => place(a.bookingId) - place(b.bookingId))
  // Show All goes away when pressed, so focus moves to the first row it opened.
  const showAll = () => {
    flushSync(() => setAll(true))
    section.current?.querySelectorAll('a')[BRIEF_LIMIT]?.focus()
  }
  return (
    <section ref={section} aria-labelledby="mortar-ai-brief" className="flex flex-col">
      <h2 id="mortar-ai-brief" className="px-1 pb-2 text-[14px] font-medium leading-5 text-v2-text-secondary">
        {brief.first ? 'Since Yesterday' : 'Since You Last Looked'}
      </h2>
      {rows.slice(0, all ? rows.length : BRIEF_LIMIT).map((row) => (
        <Row key={row.bookingId} id={row.bookingId} booking={queue.bookings.get(row.bookingId)} line={row.line} />
      ))}
      {!all && rows.length > BRIEF_LIMIT && (
        <Button type="button" size="sm" variant="outline" className="mt-1 self-start" onClick={showAll}>
          Show All
        </Button>
      )}
    </section>
  )
}

export function QueueCards({ brief }: { brief: ReturnType<typeof useBrief> }) {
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
    <>
      <BriefRows brief={brief} queue={queue} />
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
          <p className="v2-body border-t border-v2-hairline px-1 py-3 text-v2-text-secondary">
            Nothing to act on today.
          </p>
        )}
        {rows.map((row) => (
          <Row key={row.key} id={row.id} booking={bookings.get(row.id)} line={row.line} />
        ))}
      </section>
    </>
  )
}
