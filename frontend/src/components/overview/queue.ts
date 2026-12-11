import {
  ballInCourt,
  currentCaseAssignee,
  type Booking,
  type CaseSummary,
  type StaffProfile,
  type Task
} from '@mortar/core'
import type { CaseNextStep } from '@/components/case/nextStep'
import { headlineBlocker } from '@/components/chase/today'
import { daysTitle } from '@/components/chase/worklist'
import type { V2Tone } from '@/components/v2/Card'
import { overdueBy, type OverdueCase } from '@/components/manager/managerQueue'

export type QueueItem = {
  id: string
  booking: Booking
  blocker: string
  status: string
  tone: V2Tone
  owner: StaffProfile | null
  overdue: number
  since: number
  release?: boolean
}

const DAY_MS = 86_400_000
/** Days without new evidence before a case reads as overdue, on Overview and in the full list. */
export const OVERDUE_DAYS = 10

export function personalQueue({
  actions,
  assignedTasks,
  bookings,
  cases,
  steps,
  readings,
  profile,
  referenceDate
}: {
  actions: readonly CaseSummary[]
  assignedTasks: readonly Task[]
  bookings: ReadonlyMap<string, Booking>
  cases: ReadonlyMap<string, CaseSummary>
  steps: ReadonlyMap<string, CaseNextStep>
  readings: ReadonlyMap<string, number>
  profile: StaffProfile
  referenceDate: string
}): QueueItem[] {
  const rows: QueueItem[] = []
  for (const summary of actions) {
    const booking = bookings.get(summary.bookingId)
    const next = steps.get(summary.bookingId)
    if (!booking || !next || next.waitingOnNobody || currentCaseAssignee(booking, summary)?.id !== profile.id) continue
    const overdue = summary.daysSinceEvidence >= OVERDUE_DAYS ? summary.daysSinceEvidence : 0
    const readingCount = readings.get(booking.id) ?? 0
    rows.push({
      id: booking.id,
      booking,
      blocker: headlineBlocker(summary.stallReasons)?.text ?? ballInCourt(summary).waitingFor,
      status: overdue
        ? `Overdue ${daysTitle(overdue)}`
        : readingCount
          ? `${readingCount} ${readingCount === 1 ? 'Reading' : 'Readings'} To Review`
          : 'Needs A Move',
      tone: overdue ? 'danger' : readingCount ? 'info' : 'neutral',
      owner: profile,
      overdue,
      since: summary.daysSinceEvidence,
      release: next.defaultStep.action === 'review_release'
    })
  }
  for (const task of assignedTasks) {
    const booking = bookings.get(task.bookingId)
    const summary = cases.get(task.bookingId)
    if (!booking || !summary) continue
    const overdue = Math.max(0, (Date.parse(referenceDate) - Date.parse(task.dueOn)) / DAY_MS)
    rows.push({
      id: task.id,
      booking,
      blocker: task.title,
      status: overdue ? `Overdue ${daysTitle(overdue)}` : task.dueOn === referenceDate ? 'Due Today' : 'Open Task',
      tone: overdue ? 'danger' : 'neutral',
      owner: profile,
      overdue,
      since: summary.daysSinceEvidence
    })
  }
  return rows.sort((a, b) => b.overdue - a.overdue || b.since - a.since)
}

export function decisionItem(item: OverdueCase): QueueItem {
  const overdue = overdueBy(item.wait)
  const unit =
    item.wait.unit === 'working days'
      ? overdue === 1
        ? 'Working Day'
        : 'Working Days'
      : overdue === 1
        ? 'Day'
        : 'Days'
  return {
    id: item.booking.id,
    booking: item.booking,
    blocker: headlineBlocker(item.summary.stallReasons)?.text ?? item.wait.reason,
    status: `Overdue ${overdue} ${unit}`,
    tone: 'warning',
    owner: item.recipient,
    overdue,
    since: item.summary.daysSinceEvidence
  }
}
