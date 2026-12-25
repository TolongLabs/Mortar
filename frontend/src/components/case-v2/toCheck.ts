import { JEV_REVIEW_THRESHOLD, type CaseEvent, type EventKind, type Extraction, type Message } from '@mortar/core'
import { currentProposal, isPaperToReview } from '@/components/bookings/MessagesPanel'
import type { ToCheck } from './CheckStep'

/** Everything on a booking that waits for a person's check, newest first. */
export function itemsToCheck({
  messages,
  events,
  extractions
}: {
  messages: Message[]
  events: CaseEvent[]
  extractions: ReadonlyMap<string, Extraction>
}): ToCheck[] {
  const items: ToCheck[] = messages.flatMap((message): ToCheck[] => {
    const proposal = currentProposal(events, message.id, extractions.get(message.id) ?? null)
    return proposal?.status === 'provisional' || proposal?.status === 'disputed'
      ? [
          {
            kind: 'reading',
            unsure: (extractions.get(message.id)?.event.confidence ?? 1) < JEV_REVIEW_THRESHOLD,
            id: message.id,
            at: proposal.recordedAt,
            message,
            proposal
          }
        ]
      : []
  })
  for (const event of events)
    if (isPaperToReview(event)) items.push({ kind: 'paper', id: event.id, at: event.recordedAt, event })
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id.localeCompare(a.id))
}

export const kindOf = (item: ToCheck): EventKind => (item.kind === 'reading' ? item.proposal.kind : item.event.kind)

/** A paper this person added themselves: they are waiting for it, so it shows at once. */
export const isOwn = (item: ToCheck, viewer: string) => item.kind === 'paper' && item.event.reportedBy === viewer

export const stripWords = (item: ToCheck) =>
  item.kind === 'paper'
    ? 'A New Paper Is In'
    : `New ${item.message.channel === 'email' ? 'Email' : 'Message'} From ${item.message.senderName}`
