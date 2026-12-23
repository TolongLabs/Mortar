import { useEffect, useMemo, useState } from 'react'
import { fetchTellContext, type TellContext } from '@/lib/api'
import { useCases, useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import { assignedTasksFor, defaultOwnerFilter } from '@/components/chase/today'
import { managerQueue } from '@/components/manager/managerQueue'
import { decisionItem, queueRows, shortReason, todayActions } from '@/components/overview/queue'

/** The bookings and tasks that need the person today, from Today's own selectors. `null` until the records load. */
export function useQueue() {
  const { snapshot } = useSnapshot()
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
          return { bookingId: item.booking.id, reason: item.status, line: item.blocker }
        })
      : todayActions(rows, snapshot.meta.referenceDate, tell).map((a) => ({
          bookingId: a.bookingId,
          reason: a.why,
          line: shortReason(rows.caseMap.get(a.bookingId)!)
        }))
    // Newest first, so a task just approved is in sight.
    const tasks = [...assignedTasksFor(rows.openTasks, profile)].sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    return { actions, tasks, bookings: rows.bookings }
  }, [snapshot, cases, persona, profile, manager, tell])

  return queue
}
