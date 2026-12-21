import type { CaseEvent, Extraction, Message } from '@mortar/core'
import { currentProposal, displayNote, useMessageReview } from '@/components/bookings/MessagesPanel'
import { EVENT_KIND_LABELS, SENDER_ROLE_LABELS } from '@/components/bookings/labels'
import { formatDate } from '@/components/case/format'
import { Button } from '@/components/ui/button'

type Review = { reviewer: string; onChanged: () => Promise<void> }

/**
 * Every message on the case, newest first, for Case History: Key Events shows only the steps that moved the case,
 * so this is where a message, what it led to, and Ask Mortar AI live.
 */
export function CaseMessages({
  messages,
  extractions,
  events,
  review
}: {
  messages: Message[]
  extractions: Map<string, Extraction>
  events: CaseEvent[]
  review: Review
}) {
  if (messages.length === 0) return null
  const sorted = [...messages].sort((a, b) => Date.parse(b.sentAt) - Date.parse(a.sentAt) || b.id.localeCompare(a.id))
  return (
    <section aria-labelledby="case-messages-title" data-tour="case-messages" className="grid gap-3">
      <h3 id="case-messages-title" className="text-[15px] font-medium leading-[22px]">
        Messages <span className="text-v2-text-muted tabular-nums">{messages.length}</span>
      </h3>
      <ol className="grid gap-4">
        {sorted.map((message) => (
          <MessageRow
            key={message.id}
            message={message}
            extraction={extractions.get(message.id) ?? null}
            events={events}
            review={review}
          />
        ))}
      </ol>
    </section>
  )
}

function MessageRow({
  message,
  extraction,
  events,
  review
}: {
  message: Message
  extraction: Extraction | null
  events: CaseEvent[]
  review: Review
}) {
  const { pending, asking, askAgain } = useMessageReview(
    message.id,
    review.reviewer,
    review.onChanged,
    undefined,
    message.bookingId
  )
  const proposal = currentProposal(events, message.id, extraction)
  // A reading still waiting for a person is reviewed in Key Events, so it offers no second ask here.
  const waiting = !!extraction && extraction.event.value !== 'no_update' && proposal?.status !== 'confirmed'
  const recorded = events.find((e) => e.messageId === message.id && e.status === 'confirmed')
  return (
    <li className="grid gap-1 border-b border-v2-hairline pb-4 text-sm leading-5 last:border-b-0 last:pb-0">
      <p className="flex flex-wrap items-baseline gap-x-2 text-[13px] leading-[18px]">
        <span className="font-medium">
          {message.senderName} · {SENDER_ROLE_LABELS[message.senderRole]}
          {message.channel === 'email' ? ' · Email' : message.channel === 'whatsapp' ? ' · WhatsApp' : ''}
        </span>
        <time dateTime={message.sentAt} className="text-v2-text-muted tabular-nums">
          {formatDate(message.sentAt.slice(0, 10))} {message.sentAt.slice(11, 16)}
        </time>
      </p>
      <p className="wrap-anywhere whitespace-pre-wrap">{message.body}</p>
      <div className="flex flex-wrap items-center gap-x-2 text-[12px] leading-4 text-v2-text-muted">
        {recorded ? (
          <span>
            Recorded As {EVENT_KIND_LABELS[recorded.kind]}
            {recorded.note ? ` · ${displayNote(recorded.note)}` : ''}
          </span>
        ) : extraction?.event.value === 'no_update' ? (
          <span>No Case Update In This Message.</span>
        ) : !extraction ? (
          <span>Mortar AI Has Not Checked This Message Yet.</span>
        ) : null}
        {!waiting && (
          <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={askAgain}>
            {asking ? 'Asking Mortar AI…' : extraction ? 'Ask Mortar AI Again' : 'Ask Mortar AI'}
          </Button>
        )}
      </div>
    </li>
  )
}
