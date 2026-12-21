/** What needs the person today, from the same selectors Today reads. */
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { fetchTellContext, type TellContext } from '@/lib/api'
import { useCases, useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import { formatDate } from '@/components/case/format'
import { assignedTasksFor, defaultOwnerFilter } from '@/components/chase/today'
import { managerQueue } from '@/components/manager/managerQueue'
import { decisionItem, queueRows, todayActions } from '@/components/overview/queue'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { BookingCard } from './BookingCard'

/** Cards of each kind before View All takes over. */
const LIMIT = 4

export function QueueCards() {
  const { snapshot, error, refresh } = useSnapshot()
  const cases = useCases()
  const { persona, profile } = usePersona()
  const manager = persona === 'manager'
  // Offers and bankers, as Today reads them; without them the other rules still work.
  const [tell, setTell] = useState<TellContext | null>(null)
  useEffect(() => {
    if (manager) return
    let current = true
    fetchTellContext()
      .then((context) => current && setTell(context))
      .catch(() => {})
    return () => {
      current = false
    }
  }, [manager, snapshot])

  const queue = useMemo(() => {
    if (!snapshot) return null
    const rows = queueRows({
      snapshot,
      cases,
      suggestions: new Map(snapshot.nextActions.map((s) => [s.bookingId, s])),
      riskFilter: 'all',
      ownerFilter: defaultOwnerFilter(persona)
    })
    const actions = manager
      ? managerQueue(snapshot, cases).decisions.map((d) => {
          const item = decisionItem(d)
          return { bookingId: item.booking.id, line: item.blocker }
        })
      : todayActions(rows, snapshot.meta.referenceDate, tell).map((a) => ({
          bookingId: a.bookingId,
          line: a.sentence
        }))
    // Newest first, so a task just approved is in sight.
    const tasks = [...assignedTasksFor(rows.openTasks, profile)].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    return { actions, tasks, bookings: rows.bookings }
  }, [snapshot, cases, persona, profile, manager, tell])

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
  return (
    <section aria-labelledby="mortar-ai-queue" className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="mortar-ai-queue" className="text-[17px] font-medium leading-6 text-v2-text">
          What Needs You Today
        </h2>
        {(actions.length > LIMIT || tasks.length > LIMIT) && (
          <Link to="/chase" className="shrink-0 text-[13px] text-v2-link">
            View All
          </Link>
        )}
      </div>
      {actions.length + tasks.length === 0 && (
        <p className="v2-body text-v2-text-secondary">Nothing to act on today.</p>
      )}
      {actions.slice(0, LIMIT).map((row) => (
        <BookingCard key={row.bookingId} id={row.bookingId} booking={bookings.get(row.bookingId)} line={row.line} />
      ))}
      {tasks.slice(0, LIMIT).map((task) => (
        <BookingCard
          key={task.id}
          id={task.bookingId}
          booking={bookings.get(task.bookingId)}
          line={`${task.title} · Due ${formatDate(task.dueOn)}`}
        />
      ))}
    </section>
  )
}
