import { ballInCourt } from './ball'
import { summarizeCases, type CaseData } from './sim'
import { DEFAULT_PROJECT_SETTINGS } from './projectSettings'
import { heldUnits } from './units'
import type { Booking, CaseSummary, IsoDate, OwnerRole, Persona, Snapshot, StaffProfile, Task } from './types'

export interface AssignmentAccessContext {
  summaries: CaseSummary[]
  tasks: Task[]
}

/** Build access facts from confirmed case evidence and persisted tasks. */
export function createAssignmentAccessContext(data: CaseData, asOf: IsoDate): AssignmentAccessContext {
  return { summaries: summarizeCases(data, asOf), tasks: data.tasks }
}

/** Named identities offered by the public synthetic demo. */
export const DEMO_PROFILES: StaffProfile[] = [
  { id: 'sales-nurul-aina', name: 'Nurul Aina', persona: 'sales-admin' },
  { id: 'sales-farah-izzati', name: 'Farah Izzati', persona: 'sales-admin' },
  { id: 'loan-tan-mei-ling', name: 'Tan Mei Ling', callName: 'Mei Ling', persona: 'loan-admin' },
  { id: 'legal-admin', name: 'Arvind Raj', persona: 'legal-admin' },
  { id: 'manager', name: 'Robert Khoo', persona: 'manager' }
]

export function profileFor(id: string): StaffProfile | null {
  return DEMO_PROFILES.find((profile) => profile.id === id) ?? null
}

export function profileForPersona(persona: Persona): StaffProfile {
  return DEMO_PROFILES.find((profile) => profile.persona === persona) ?? DEMO_PROFILES[0]!
}

export function defaultProfileForPersona(persona: Persona): StaffProfile {
  return profileForPersona(persona)
}

/** The staff name a suggested owner role resolves to on this booking. */
export function ownerName(role: OwnerRole, booking: Booking): string {
  switch (role) {
    case 'sales':
      return booking.salesOwner
    case 'sales_admin':
      return booking.salesOwner
    case 'loan_admin':
      return booking.loanOwner
    case 'legal':
      return profileForPersona('legal-admin').name
  }
}

/**
 * Resolve the internal assignee implied by the currently confirmed case state:
 * the person who makes the next move. Calling the buyer is always the sales
 * desk's and a financing review always the loan desk's, whoever holds the case;
 * otherwise the holder decides.
 */
export function currentCaseAssignee(booking: Booking, summary: CaseSummary): StaffProfile | null {
  const { holder, nextMove } = ballInCourt(summary)
  const loanAdmin = () =>
    DEMO_PROFILES.find((profile) => profile.persona === 'loan-admin' && profile.name === booking.loanOwner) ?? null
  const salesAdmin = () =>
    DEMO_PROFILES.find((profile) => profile.persona === 'sales-admin' && profile.name === booking.salesOwner) ?? null
  // A confirmed pass names the desk that works the case now.
  if (summary.passedTo === 'sales_admin') return salesAdmin()
  if (summary.passedTo === 'loan_admin') return loanAdmin()
  if (summary.passedTo === 'legal') return profileFor('legal-admin')
  if (nextMove === 'call_buyer') return salesAdmin()
  if (nextMove === 'review_financing' || nextMove === 'send_documents') return loanAdmin()
  if (holder === 'buyer' || holder === 'bank') return loanAdmin()
  if (holder === 'solicitor') return profileFor('legal-admin')
  if (holder === 'developer') return salesAdmin()
  return null
}

/** Central booking boundary used by snapshots, direct-id routes, and Ask MortarAI tools. */
export function canAccessBooking(booking: Booking, profile: StaffProfile, context?: AssignmentAccessContext): boolean {
  switch (profile.persona) {
    case 'manager':
      return true
    case 'sales-admin':
      return booking.salesOwner === profile.name
    case 'loan-admin':
    case 'legal-admin': {
      if (!context) return false
      const summary = context.summaries.find((candidate) => candidate.bookingId === booking.id)
      // A buyer's concern or a valuation shortfall hands the next move to a
      // desk, but the bank or solicitor work carries on alongside it, so the
      // desk that holds the case without them keeps it too.
      const assignees = summary
        ? [
            currentCaseAssignee(booking, summary),
            currentCaseAssignee(booking, { ...summary, buyerConcern: false, valuationShortfall: false })
          ]
        : []
      if (assignees.some((assignee) => assignee?.id === profile.id && assignee.persona === profile.persona)) return true

      const expectedRole = profile.persona === 'loan-admin' ? 'loan_admin' : 'legal'
      return context.tasks.some(
        (task) =>
          task.bookingId === booking.id &&
          task.status === 'open' &&
          task.ownerRole === expectedRole &&
          task.ownerName === profile.name
      )
    }
  }
}

/** Whether a profile may change the status of a task already on an accessible booking. */
export function canManageTaskStatus(task: Task, profile: StaffProfile): boolean {
  if (profile.persona === 'manager') return true

  const roleMatches =
    (profile.persona === 'sales-admin' && (task.ownerRole === 'sales' || task.ownerRole === 'sales_admin')) ||
    (profile.persona === 'loan-admin' && task.ownerRole === 'loan_admin') ||
    (profile.persona === 'legal-admin' && task.ownerRole === 'legal')

  return roleMatches && task.ownerName === profile.name
}

/** Filter all booking-linked snapshot collections as one consistent scope. */
export function scopeSnapshot(snapshot: Snapshot, profile: StaffProfile): Snapshot {
  const context = createAssignmentAccessContext(
    {
      bookings: snapshot.bookings,
      applications: snapshot.applications,
      events: snapshot.events,
      tasks: snapshot.tasks
    },
    snapshot.meta.referenceDate
  )
  const bookingIds = new Set(
    snapshot.bookings.filter((booking) => canAccessBooking(booking, profile, context)).map((b) => b.id)
  )
  const messageIds = new Set(
    snapshot.messages.filter((message) => bookingIds.has(message.bookingId)).map((message) => message.id)
  )
  // The whole project's units, so every desk sees the same tower; a booking id
  // only where the viewer may open the case.
  const units = heldUnits(
    snapshot.projectSettings ?? DEFAULT_PROJECT_SETTINGS,
    snapshot.bookings,
    context.summaries
  ).map((unit) => (unit.bookingId && !bookingIds.has(unit.bookingId) ? { ...unit, bookingId: null } : unit))
  return {
    ...snapshot,
    units,
    ...(bookingIds.size < snapshot.bookings.length && { partial: true }),
    ...((profile.persona === 'loan-admin' || profile.persona === 'legal-admin') && { signedLeave: true }),
    bookings: snapshot.bookings.filter((b) => bookingIds.has(b.id)),
    applications: snapshot.applications.filter((a) => bookingIds.has(a.bookingId)),
    events: snapshot.events.filter((e) => bookingIds.has(e.bookingId)),
    messages: snapshot.messages.filter((m) => bookingIds.has(m.bookingId)),
    tasks: snapshot.tasks.filter((t) => bookingIds.has(t.bookingId)),
    extractions: snapshot.extractions.filter((e) => messageIds.has(e.messageId)),
    signals: snapshot.signals.filter((v) => bookingIds.has(v.bookingId)),
    nextActions: snapshot.nextActions.filter((a) => bookingIds.has(a.bookingId))
  }
}
