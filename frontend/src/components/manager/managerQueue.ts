/**
 * The Manager's queue: every overdue case (a wait at or beyond 150% of its
 * expected time), split into the ones still waiting on a decision and the ones
 * already followed up. The two lists never overlap, so a case shows once — in
 * Decisions For You on Today, or in Follow-Ups You Sent in its rail.
 */

import {
  ballInCourt,
  currentCaseAssignee,
  managerSuggestions,
  type Booking,
  type CaseSummary,
  type OwnerRole,
  type Snapshot,
  type StaffProfile,
  type Task,
  type WaitingSuggestion
} from '@mortar/core'
import { nextStepFor, type NextStep } from '@/components/case/nextStep'
import { NEXT_ACTION_LABELS } from '@/components/chase/chase'

export type ManagerCase = {
  booking: Booking
  summary: CaseSummary
  /** The case's most overdue clock; null for a flagged case that is not overdue yet. */
  wait: WaitingSuggestion | null
  /** The person the next move sits with, or null when no profile holds it. */
  recipient: StaffProfile | null
  /** The owner role a follow-up to the recipient is raised under. */
  ownerRole: OwnerRole
  step: NextStep
  /** The Manager's follow-up on this case, while it still stands. */
  followUp: Task | null
}

/** A case past its expected wait: it always carries its clock. */
export type OverdueCase = ManagerCase & { wait: WaitingSuggestion }

/** The owner role a follow-up to this person is raised under. */
export function recipientRole(recipient: StaffProfile | null): OwnerRole {
  return recipient?.persona === 'legal-admin'
    ? 'legal'
    : recipient?.persona === 'loan-admin'
      ? 'loan_admin'
      : 'sales_admin'
}

/**
 * A follow-up stands while its task is open, or done with no confirmed update
 * recorded since the Manager sent it: finishing the task without new evidence
 * does not take the case back off the Manager's hands. An update recorded just
 * before the close-out (Recorded An Update) answers it as well as one after.
 * A flag can reuse an older open task, so it counts from `managerFlaggedAt`;
 * tasks flagged before that column existed fall back to `createdAt`. With no
 * `match`, any flag on the case counts (a case not yet overdue).
 */
function standingFollowUp(
  snapshot: Snapshot,
  booking: Booking,
  match: { recipient: StaffProfile | null; step: NextStep } | null
) {
  return (
    snapshot.tasks.find(
      (t) =>
        t.bookingId === booking.id &&
        !!t.managerFlaggedBy &&
        (!match || (t.ownerName === match.recipient?.name && t.action === match.step.action)) &&
        (t.status === 'open' ||
          (t.status === 'done' &&
            !snapshot.events.some(
              (e) =>
                e.bookingId === booking.id &&
                e.status === 'confirmed' &&
                e.recordedAt > (t.managerFlaggedAt ?? t.createdAt)
            )))
    ) ?? null
  )
}

/**
 * Overdue cases, most overdue first, split by whether a follow-up stands. A case
 * the Manager flagged before it ran overdue also lists under `sent`, without a
 * clock, after the overdue ones.
 */
export function managerQueue(
  snapshot: Snapshot,
  cases: readonly CaseSummary[]
): { decisions: OverdueCase[]; sent: ManagerCase[] } {
  const summaries = new Map(cases.map((c) => [c.bookingId, c]))
  const bookings = new Map(snapshot.bookings.map((b) => [b.id, b]))
  const decisions: OverdueCase[] = []
  const sent: ManagerCase[] = []
  for (const wait of managerSuggestions(snapshot)) {
    const booking = bookings.get(wait.bookingId)
    const summary = summaries.get(wait.bookingId)
    if (!booking || !summary) continue
    const recipient = currentCaseAssignee(booking, summary)
    const step = nextStepFor(booking, summary, NEXT_ACTION_LABELS).defaultStep
    const followUp = standingFollowUp(snapshot, booking, { recipient, step })
    const item = { booking, summary, wait, recipient, ownerRole: recipientRole(recipient), step, followUp }
    if (followUp) sent.push(item)
    else decisions.push(item)
  }
  const overdueIds = new Set([...decisions, ...sent].map((c) => c.booking.id))
  for (const booking of snapshot.bookings) {
    const summary = summaries.get(booking.id)
    if (!summary || overdueIds.has(booking.id) || ballInCourt(summary).holder === null) continue
    const recipient = currentCaseAssignee(booking, summary)
    const step = nextStepFor(booking, summary, NEXT_ACTION_LABELS).defaultStep
    const followUp = standingFollowUp(snapshot, booking, null)
    if (followUp)
      sent.push({ booking, summary, wait: null, recipient, ownerRole: recipientRole(recipient), step, followUp })
  }
  return { decisions, sent }
}

/** How far past its expected wait a case is, in the rule's own unit. */
export function overdueBy(wait: WaitingSuggestion): number {
  return Math.max(0, wait.elapsed - wait.expected)
}
