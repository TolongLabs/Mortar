import { ballInCourt, type Booking, type CaseSummary, type NextAction, type TellAction } from '@mortar/core'
import type { CreateTaskPayload, NextStep } from '@/components/case/nextStep'
import { ownerName } from './chase'

/** The task action for what Today told the person to do: the rules' move, never a Mortar AI suggestion. */
export function taskActionFor(action: TellAction, summary: CaseSummary): NextAction {
  switch (action.kind) {
    case 'call':
    case 'whatsapp':
      return 'call_buyer'
    case 'documents':
      return action.whyKind === 'papers_missing' ? 'request_document' : 'send_documents'
    case 'bank':
      return 'chase_banker'
    case 'signing':
      return 'schedule_spa'
    default: {
      const move = ballInCourt(summary).nextMove
      return move === 'review_release' ? 'review_release' : 'review_financing'
    }
  }
}

/**
 * The "Snoozed: <reason>" task for a case on Today. Its action is the move Today showed; its owner is the
 * rules' owner of the case (`defaultStep`, so the assignee), never an unconfirmed Mortar AI step.
 */
export function snoozeTask(
  action: TellAction,
  booking: Booking,
  summary: CaseSummary,
  defaultStep: NextStep,
  reason: string,
  dueOn: string
): CreateTaskPayload {
  return {
    bookingId: booking.id,
    action: taskActionFor(action, summary),
    title: `Snoozed: ${reason}`,
    ownerRole: defaultStep.ownerRole,
    ownerName: ownerName(defaultStep.ownerRole, booking),
    dueOn,
    origin: 'staff'
  }
}
