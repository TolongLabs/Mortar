/**
 * Today's counts, shared by the page and the profile menu so the two can never
 * disagree. The page applies its filters on top; the menu reads the persona's
 * defaults.
 */

import { useMemo } from 'react'
import { SPA_APPOINTMENT_MISSED } from '@mortar/core'
import type { Booking, CaseSummary, OwnerRole, Snapshot, StaffProfile, Task } from '@mortar/core'
import { DESK_LABELS, DESK_OF_ROLE } from '@/components/people/RoleLabel'
import { nextStepFor, type NextStep } from '@/components/case/nextStep'
import { managerQueue } from '@/components/manager/managerQueue'
import { useCases, useSnapshot } from '@/lib/data'
import { PERSONA_DESK_ROLE, usePersona, type Persona } from '@/lib/persona'
import { NEXT_ACTION_LABELS, ownerName as resolveOwnerName } from './chase'

/**
 * The owner filter Today opens on. Sales Admin coordinates every booking to a
 * signed SPA, so their Today is the whole chase; Loan Admin and Legal Admin
 * open on their own desk.
 */
export function defaultOwnerFilter(persona: Persona): 'all' | OwnerRole {
  return persona === 'sales-admin' || persona === 'manager' ? 'all' : PERSONA_DESK_ROLE[persona]
}

/**
 * The lead line's count and the first figure, in the words a person would say.
 *
 * All desks count every stalled booking; one desk counts the cases waiting on
 * it. Either way the number is the size of the list on screen, so the sentence
 * and the queue can never describe different work. Every form reads correctly
 * in the singular: "1 Stalled Booking", "1 Booking Needs A Move From You".
 */
export function headlineFor(ownerFilter: 'all' | OwnerRole, ownDesk: OwnerRole, count: number) {
  if (ownerFilter === 'all') {
    return {
      count,
      sentence: `${count} ${count === 1 ? 'Stalled Booking' : 'Stalled Bookings'}`,
      label: 'Stalled Bookings',
      info: 'Every booking that has stopped moving at the chosen risk level, whichever desk holds it.'
    }
  }
  const from = ownerFilter === ownDesk ? 'You' : DESK_LABELS[DESK_OF_ROLE[ownerFilter]]
  return {
    count,
    sentence: `${count} ${count === 1 ? 'Booking Needs' : 'Bookings Need'} A Move From ${from}`,
    label: `${count === 1 ? 'Needs' : 'Need'} A Move From ${from}`,
    info: 'Stalled bookings whose next step is on this desk.'
  }
}

/** Open tasks assigned to this person in their own department. */
export function assignedTasksFor(openTasks: readonly Task[], profile: StaffProfile): Task[] {
  const desk = PERSONA_DESK_ROLE[profile.persona]
  return openTasks.filter(
    (t) =>
      t.ownerName === profile.name &&
      (t.ownerRole === desk ||
        (profile.persona === 'sales-admin' && (t.ownerRole === 'sales' || t.ownerRole === 'sales_admin')))
  )
}

/** Creation time is optional for old/imported rows. Booking dates are not a substitute. */
function createdWithinLastSevenDays(createdAt: string | null | undefined, referenceDate: string): boolean {
  if (!createdAt || !/^\d{4}-\d{2}-\d{2}(?:T|$)/.test(createdAt)) return false
  const createdDate = createdAt.slice(0, 10)
  const reference = new Date(`${referenceDate}T00:00:00Z`)
  const created = new Date(`${createdDate}T00:00:00Z`)
  if (Number.isNaN(reference.getTime()) || Number.isNaN(created.getTime())) return false
  const firstDate = new Date(reference)
  firstDate.setUTCDate(firstDate.getUTCDate() - 6)
  return created >= firstDate && created <= reference
}

/** The bookings added in the last seven days, newest first: Recent Bookings on All Actions and New Bookings on Overview. */
export function recentBookings(snapshot: Snapshot): Booking[] {
  return snapshot.bookings
    .filter((b) => createdWithinLastSevenDays(b.createdAt, snapshot.meta.referenceDate))
    .sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? '') || a.id.localeCompare(b.id))
}

/** Tasks due on or before the reference date. */
export function dueTodayCount(tasks: readonly Task[], referenceDate: string): number {
  return tasks.filter((t) => t.dueOn <= referenceDate).length
}

/** The Your Tasks shortcut: the count includes overdue tasks, so it says so. */
export function dueOrOverduePhrase(count: number): string {
  return `${count} ${count === 1 ? 'Task' : 'Tasks'} Due Or Overdue`
}

const GENERIC_STALL = /^No Update For \d+ Days?$/

/** A stall reason saying an SPA appointment passed unsigned: Today leads with these. */
export function missedAppointment(reasons: readonly string[]): boolean {
  return reasons.some((reason) => reason.startsWith(SPA_APPOINTMENT_MISSED))
}

/**
 * The one blocker a worklist row leads with: the first specific reason, since
 * "No Update For N Days" is true of almost every stalled case and says least.
 * The generic reason leads only when it is the only one, and is marked so the
 * row can set it quietly. Every reason stays in the row's Details.
 */
export function headlineBlocker(reasons: readonly string[]): { text: string; generic: boolean } | null {
  const specific = reasons.find((reason) => !GENERIC_STALL.test(reason))
  if (specific) return { text: specific, generic: false }
  return reasons[0] ? { text: reasons[0], generic: true } : null
}

/** Stalled cases whose next step sits with the given desk ('all' for every desk). */
export function stalledFor(snapshot: Snapshot, cases: readonly CaseSummary[], owner: 'all' | OwnerRole): CaseSummary[] {
  const bookings = new Map(snapshot.bookings.map((b) => [b.id, b]))
  const suggestions = new Map(snapshot.nextActions.map((s) => [s.bookingId, s]))
  return cases.filter((c) => {
    if (c.stallReasons.length === 0) return false
    if (owner === 'all') return true
    const booking = bookings.get(c.bookingId)
    return (
      !!booking &&
      nextStepFor(booking, c, NEXT_ACTION_LABELS, suggestions.get(c.bookingId)).defaultStep.ownerRole === owner
    )
  })
}

export type TodayFigure = { label: string; value: number }

/**
 * The two figures that open the active persona's Today, as the profile menu
 * shows them: a desk's headline count and tasks due today, or the Manager's
 * overdue cases and follow-ups awaiting a reply.
 */
export function useTodayFigures(): [TodayFigure, TodayFigure] | null {
  const { snapshot } = useSnapshot()
  const cases = useCases()
  const { profile } = usePersona()
  return useMemo(() => {
    if (!snapshot) return null
    if (profile.persona === 'manager') {
      const { decisions, sent } = managerQueue(snapshot, cases)
      return [
        { label: 'Overdue Cases', value: decisions.length + sent.filter((c) => c.wait).length },
        { label: 'Awaiting Reply', value: sent.filter((c) => c.followUp?.status === 'open').length }
      ]
    }
    const owner = defaultOwnerFilter(profile.persona)
    const headline = headlineFor(owner, PERSONA_DESK_ROLE[profile.persona], stalledFor(snapshot, cases, owner).length)
    const openTasks = snapshot.tasks.filter((t) => t.status === 'open')
    return [
      { label: headline.label, value: headline.count },
      {
        label: 'Due Or Overdue',
        value: dueTodayCount(assignedTasksFor(openTasks, profile), snapshot.meta.referenceDate)
      }
    ]
  }, [snapshot, cases, profile])
}

/** Whether an open task is the very step (action and owner) the case now needs. */
export function matchesSuggestedTask(task: Task, booking: Booking, step: NextStep): boolean {
  const normalizeRole = (role: OwnerRole) => (role === 'sales' ? 'sales_admin' : role)
  return (
    task.bookingId === booking.id &&
    task.action === step.action &&
    task.ownerName === resolveOwnerName(step.ownerRole, booking) &&
    normalizeRole(task.ownerRole) === normalizeRole(step.ownerRole)
  )
}

/**
 * A booking's open tasks against its current step: the soonest-due task for
 * that step (which covers it) and how many open tasks are for something else.
 */
export function coverOfStep(tasks: readonly Task[], booking: Booking, step: NextStep) {
  let openTask: Task | null = null
  let otherOpen = 0
  for (const task of tasks) {
    if (!matchesSuggestedTask(task, booking, step)) otherOpen++
    else if (!openTask || task.dueOn < openTask.dueOn) openTask = task
  }
  return { openTask, otherOpen }
}
