import { ballInCourt } from './ball'
import { currentCaseAssignee } from './profiles'
import type { Assumption, Booking, CaseSummary, NextAction, Snapshot, StaffProfile, Task } from './types'
import { DEFAULT_ASSUMPTIONS, assumptionValue } from './sim/assumptions'
import { LIVE_OR_APPROVED, deriveCase } from './sim/cases'
import { SPA_MISSED_AFTER_WORK_DAYS } from './sim/constants'
import { diffDays, workDaysBetween } from './sim/dates'

export interface WaitingSuggestion {
  bookingId: string
  reason: string
  elapsed: number
  expected: number
  unit: 'days' | 'working days'
}

/** Uses the same confirmed-event clocks and expected waits as the stall rules. */
export function managerSuggestions(
  snapshot: Snapshot,
  assumptions: Assumption[] = DEFAULT_ASSUMPTIONS,
  minimumWaitRatio = 1.5
): WaitingSuggestion[] {
  const today = snapshot.meta.referenceDate
  const result: WaitingSuggestion[] = []
  for (const booking of snapshot.bookings) {
    const facts = deriveCase(
      booking,
      snapshot.applications.filter((a) => a.bookingId === booking.id),
      snapshot.events.filter((e) => e.bookingId === booking.id),
      today
    )
    if (!facts.open) continue
    const waits: WaitingSuggestion[] = []
    const against = (reason: string, elapsed: number, expected: number, unit: WaitingSuggestion['unit']) => {
      if (expected > 0 && elapsed >= expected * minimumWaitRatio)
        waits.push({ bookingId: booking.id, reason, elapsed, expected, unit })
    }
    const add = (reason: string, elapsed: number, key: string, unit: WaitingSuggestion['unit'] = 'days') =>
      against(reason, elapsed, assumptionValue(assumptions, key), unit)
    add('No Confirmed Update', facts.daysSinceEvidence, 'staleEvidenceDays')
    // A buyer who withdrew has no signing to schedule or miss, and an open
    // document request comes before the legal clock.
    if (facts.buyerWithdrew && facts.withdrewOn !== null)
      against('Buyer Withdrawal Unresolved', workDaysBetween(facts.withdrewOn, today), 2, 'working days')
    for (const document of facts.outstandingDocuments)
      add('Buyer Documents Outstanding', document.sinceDays, 'documentStallDays')
    if (facts.loIssuedOn !== null) {
      if (facts.spaAppointmentSetOn !== null) {
        // The appointment's own day, as Today counts it: a missed signing was
        // due to be noticed the next working day, and runs late from there.
        if (facts.spaAppointmentOn !== null) {
          if (!facts.buyerWithdrew)
            against(
              'SPA Appointment Missed',
              workDaysBetween(facts.spaAppointmentOn, today),
              SPA_MISSED_AFTER_WORK_DAYS,
              'working days'
            )
        } else if (!facts.buyerWithdrew && facts.outstandingDocuments.length === 0)
          add('Signing Still Outstanding', diffDays(facts.spaAppointmentSetOn, today), 'spaSigningStallDays')
      } else if (!facts.buyerWithdrew && facts.outstandingDocuments.length === 0)
        add('Signing Appointment Needed', diffDays(facts.loIssuedOn, today), 'spaSchedulingStallDays')
    } else {
      for (const application of facts.applications) {
        if (application.pendingSince !== null)
          add(
            'Bank Decision Outstanding',
            workDaysBetween(application.pendingSince, today),
            'undecidedStallWorkDays',
            'working days'
          )
      }
    }
    // Same-day crises the stall rules flag; each runs 2 working days from its confirming event.
    if (!facts.buyerWithdrew) {
      const clock = (reason: string, on: string | null) =>
        on !== null && against(reason, workDaysBetween(on, today), 2, 'working days')
      if (facts.buyerConcern) clock('Buyer Raised A Concern', facts.concernOn)
      const rejected = facts.applications.some((a) => a.status === 'rejected')
      const inPlay = facts.applications.some((a) => LIVE_OR_APPROVED.has(a.status))
      if (rejected && !inPlay) clock('Loan Rejected, No Bank Still Deciding', facts.rejectedOn)
      if (facts.valuationShortfall) clock('Valuation Shortfall Confirmed', facts.shortfallOn)
    }
    // One clear suggestion per booking, using its most overdue active clock.
    waits.sort((a, b) => b.elapsed / b.expected - a.elapsed / a.expected)
    if (waits[0]) result.push(waits[0])
  }
  return result.sort(
    (a, b) => b.elapsed / b.expected - a.elapsed / a.expected || a.bookingId.localeCompare(b.bookingId)
  )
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
export function standingFollowUp(
  snapshot: Snapshot,
  booking: Booking,
  match: { recipient: StaffProfile | null; action: NextAction } | null
): Task | null {
  const standing = snapshot.tasks.filter(
    (t) =>
      t.bookingId === booking.id &&
      !!t.managerFlaggedBy &&
      (!match || (t.ownerName === match.recipient?.name && t.action === match.action)) &&
      (t.status === 'open' ||
        (t.status === 'done' &&
          !snapshot.events.some(
            (e) =>
              e.bookingId === booking.id &&
              e.status === 'confirmed' &&
              e.recordedAt > (t.managerFlaggedAt ?? t.createdAt)
          )))
  )
  // Rows run oldest first: an open flag beats a closed one, then the newest wins.
  return standing.reverse().find((t) => t.status === 'open') ?? standing[0] ?? null
}

/** A case past its expected wait, the person its next move sits with and the Manager's standing follow-up on it. */
export interface OverdueCase {
  wait: WaitingSuggestion
  booking: Booking
  summary: CaseSummary
  recipient: StaffProfile | null
  followUp: Task | null
}

/** Every overdue case, most overdue first. The ones with no standing follow-up are the Manager's to decide. */
export function overdueCases(snapshot: Snapshot, cases: readonly CaseSummary[]): OverdueCase[] {
  const summaries = new Map(cases.map((c) => [c.bookingId, c]))
  const bookings = new Map(snapshot.bookings.map((b) => [b.id, b]))
  return managerSuggestions(snapshot).flatMap((wait) => {
    const booking = bookings.get(wait.bookingId)
    const summary = summaries.get(wait.bookingId)
    if (!booking || !summary) return []
    const recipient = currentCaseAssignee(booking, summary)
    const action = ballInCourt(summary).nextMove ?? 'wait'
    return [{ wait, booking, summary, recipient, followUp: standingFollowUp(snapshot, booking, { recipient, action }) }]
  })
}
