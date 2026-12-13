import { describe, expect, test } from 'vitest'
import {
  canAccessBooking,
  createAssignmentAccessContext,
  currentCaseAssignee,
  profileFor,
  scopeSnapshot,
  STORIES
} from './index'
import type { CaseEvent, Snapshot } from './types'

const DESK_FOR_LABEL: Record<string, 'sales_admin' | 'loan_admin' | 'legal'> = {
  'Sales Admin': 'sales_admin',
  'Loan Admin': 'loan_admin',
  'Legal Admin': 'legal'
}

function passedToEvent(
  id: string,
  bookingId: string,
  occurredAt: string,
  fromLabel: string,
  toLabel: string,
  note: string,
  status: CaseEvent['status'] = 'confirmed'
): CaseEvent {
  return {
    id,
    bookingId,
    applicationId: null,
    track: 'sales',
    kind: 'passed_to',
    occurredAt,
    recordedAt: occurredAt,
    reportedBy: 'Nurul Aina',
    verifiedBy: status === 'confirmed' ? 'Nurul Aina' : null,
    status,
    source: 'staff',
    messageId: null,
    document: null,
    // The desk travels in its own field; the note is display text only.
    targetDesk: DESK_FOR_LABEL[toLabel],
    note: `${fromLabel} passed this to ${toLabel}: ${note}`
  }
}

describe('passed_to handoff in currentCaseAssignee and scopeSnapshot', () => {
  const story = STORIES[0]!
  const sales = profileFor('sales-nurul-aina')!
  const loan = profileFor('loan-tan-mei-ling')!
  const legal = profileFor('legal-admin')!

  const baseSnapshot: Snapshot = {
    meta: { seed: 1, referenceDate: '2026-09-18', resetAt: null },
    bookings: [story.booking],
    applications: story.applications,
    events: story.events,
    messages: [],
    playbooks: [],
    tasks: [],
    extractions: [],
    signals: [],
    nextActions: []
  }

  test('moves currentCaseAssignee and scopeSnapshot access to the receiving desk after a confirmed passed_to event', () => {
    const events = [
      ...story.events,
      passedToEvent(
        'EV-PASS-1',
        story.booking.id,
        '2026-09-18T10:00:00+08:00',
        'Loan Admin',
        'Legal Admin',
        'Check SPA readiness'
      )
    ]
    const context = createAssignmentAccessContext(
      { bookings: [story.booking], applications: story.applications, events, tasks: [] },
      '2026-09-18'
    )
    const summary = context.summaries.find((c) => c.bookingId === story.booking.id)!

    expect(currentCaseAssignee(story.booking, summary)?.id).toBe(legal.id)
    expect(canAccessBooking(story.booking, legal, context)).toBe(true)
    expect(canAccessBooking(story.booking, loan, context)).toBe(false)

    const legalScoped = scopeSnapshot({ ...baseSnapshot, events }, legal)
    const loanScoped = scopeSnapshot({ ...baseSnapshot, events }, loan)
    expect(legalScoped.bookings.map((b) => b.id)).toEqual([story.booking.id])
    expect(loanScoped.bookings).toHaveLength(0)
  })

  test('uses the latest confirmed passed_to event when a case is passed multiple times', () => {
    const events = [
      ...story.events,
      passedToEvent(
        'EV-PASS-1',
        story.booking.id,
        '2026-09-17T10:00:00+08:00',
        'Loan Admin',
        'Legal Admin',
        'First pass'
      ),
      passedToEvent(
        'EV-PASS-2',
        story.booking.id,
        '2026-09-18T11:00:00+08:00',
        'Legal Admin',
        'Sales Admin',
        'Need buyer follow up'
      )
    ]
    const context = createAssignmentAccessContext(
      { bookings: [story.booking], applications: story.applications, events, tasks: [] },
      '2026-09-18'
    )
    const summary = context.summaries.find((c) => c.bookingId === story.booking.id)!

    expect(currentCaseAssignee(story.booking, summary)?.id).toBe(sales.id)
    expect(canAccessBooking(story.booking, legal, context)).toBe(false)
    expect(canAccessBooking(story.booking, sales, context)).toBe(true)
  })

  test('ignores provisional passed_to events so unconfirmed data never widens access', () => {
    const events = [
      ...story.events,
      passedToEvent(
        'EV-PASS-PROV',
        story.booking.id,
        '2026-09-18T10:00:00+08:00',
        'Loan Admin',
        'Legal Admin',
        'Unconfirmed handoff',
        'provisional'
      )
    ]
    const context = createAssignmentAccessContext(
      { bookings: [story.booking], applications: story.applications, events, tasks: [] },
      '2026-09-18'
    )
    const summary = context.summaries.find((c) => c.bookingId === story.booking.id)!

    expect(currentCaseAssignee(story.booking, summary)?.id).toBe(loan.id)
    expect(canAccessBooking(story.booking, legal, context)).toBe(false)
    expect(scopeSnapshot({ ...baseSnapshot, events }, legal).bookings).toHaveLength(0)
  })
})
