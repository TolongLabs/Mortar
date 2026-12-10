import { useEffect, useRef, useState, type ReactNode } from 'react'
import { byOccurred, type CaseEvent, type Extraction, type LoanApplication, type Message } from '@mortar/core'
import { FileText, Sparkles } from 'lucide-react'
import { currentProposal, displayNote, ProposalBlock, useMessageReview } from '@/components/bookings/MessagesPanel'
import {
  DOCUMENT_LABELS,
  EVENT_KIND_LABELS,
  EXTRACTED_EVENT_LABELS,
  SENDER_ROLE_LABELS
} from '@/components/bookings/labels'
import { formatDate } from '@/components/case/format'
import { SMALL_GHOST, SMALL_SECONDARY, StatusPill, WidgetCard } from '@/components/v2/Card'
import { cn } from '@/lib/utils'

type MessageEntry = {
  id: string
  at: string
  message: Message
  extraction: Extraction | null
  proposal: CaseEvent | null
  hasReading: boolean
}
type Entry =
  (MessageEntry & { kind: 'Message' | 'Mortar AI' }) | { id: string; at: string; kind: 'Update'; event: CaseEvent }

function TimelineEntry({
  at,
  who,
  kind,
  children
}: {
  at: string
  who: string
  kind: 'Message' | 'Update' | 'Mortar AI'
  children: ReactNode
}) {
  return (
    <li className="group grid grid-cols-[65px_8px_minmax(0,1fr)] gap-x-2.5 sm:grid-cols-[minmax(84px,23%)_8px_minmax(0,1fr)] sm:gap-x-4">
      <time dateTime={at} className="pt-0.5 text-[12px] leading-4 text-v2-text-muted tabular-nums">
        {formatDate(at.slice(0, 10))}
        <span className="block">{at.slice(11, 16)}</span>
      </time>
      <span aria-hidden="true" className="relative mt-1.5 flex justify-center">
        <span className="absolute top-1 bottom-[-6px] w-px bg-v2-hairline group-last:bottom-0" />
        <span
          className={cn(
            'relative size-2 rounded-full',
            kind === 'Mortar AI' ? 'bg-v2-data-purple' : 'bg-v2-data-lavender'
          )}
        />
      </span>
      <div className="min-w-0 space-y-1 pb-6 text-sm leading-5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] leading-[18px]">
          {kind === 'Mortar AI' && <Sparkles aria-hidden="true" className="size-4 text-v2-link" />}
          <span className="font-medium">{who}</span>
          <span className="text-v2-text-muted">{kind === 'Mortar AI' ? 'Suggestion' : kind}</span>
        </div>
        {children}
      </div>
    </li>
  )
}

type ReviewProps = {
  reviewer: string
  bookingDate: string
  referenceDate: string
  applications: LoanApplication[]
  onChanged: () => Promise<void>
}

function MessageRow({ entry, review }: { entry: MessageEntry; review: ReviewProps }) {
  const { message, extraction } = entry
  const { pending, asking, askAgain } = useMessageReview(message.id, review.reviewer, review.onChanged)
  return (
    <TimelineEntry
      at={entry.at}
      who={`${message.senderName} · ${SENDER_ROLE_LABELS[message.senderRole]}`}
      kind="Message"
    >
      <p className="wrap-anywhere whitespace-pre-wrap">{message.body}</p>
      <div className="flex flex-wrap items-center gap-x-2 text-[12px] text-v2-text-muted">
        {extraction?.event.value === 'no_update' && <span>No Case Update In This Message.</span>}
        {!extraction && <span>Mortar AI Has Not Checked This Message Yet.</span>}
        {!entry.hasReading && (
          <button type="button" className={cn(SMALL_GHOST, 'h-auto px-1 py-0.5')} disabled={pending} onClick={askAgain}>
            {asking ? 'Asking Mortar AI…' : extraction ? 'Ask Mortar AI Again' : 'Ask Mortar AI'}
          </button>
        )}
      </div>
    </TimelineEntry>
  )
}

function ReadingRow({
  entry,
  review,
  open,
  onToggle
}: {
  entry: MessageEntry
  review: ReviewProps
  open: boolean
  onToggle: () => void
}) {
  const { message, extraction, proposal } = entry
  const { pending, asking, askAgain, onReview } = useMessageReview(message.id, review.reviewer, review.onChanged)
  const readingId = `case-reading-${message.id}`
  const canReview = proposal?.status === 'provisional' || proposal?.status === 'disputed'

  if (!extraction) return null
  return (
    <TimelineEntry at={entry.at} who="Mortar AI" kind="Mortar AI">
      <p className="font-v2-serif text-[15px] leading-[22px]">
        {EXTRACTED_EVENT_LABELS[extraction.event.value]}
        {extraction.document.value !== 'none' ? ` · ${DOCUMENT_LABELS[extraction.document.value]}` : ''}
      </p>
      <button
        type="button"
        id={readingId}
        className={cn(SMALL_GHOST, 'h-7 px-2')}
        aria-expanded={open}
        aria-controls={`${readingId}-detail`}
        onClick={onToggle}
      >
        {canReview ? 'Review Reading' : 'Reading Details'}
      </button>
      <div id={`${readingId}-detail`} hidden={!open}>
        {open && (
          <>
            <blockquote className="mt-2 border-l-2 border-v2-hairline pl-2 text-[13px] text-v2-text-secondary">
              {message.body}
            </blockquote>
            <ProposalBlock
              key={proposal?.id ?? extraction.event.value}
              body={message.body}
              bookingDate={review.bookingDate}
              referenceDate={review.referenceDate}
              extraction={extraction}
              proposal={proposal}
              applications={review.applications}
              pending={pending}
              onReview={onReview}
            />
            <button type="button" className={SMALL_GHOST} disabled={pending} onClick={askAgain}>
              {asking ? 'Asking Mortar AI…' : 'Ask Mortar AI Again'}
            </button>
          </>
        )}
      </div>
    </TimelineEntry>
  )
}

export function CaseTimeline({
  messages,
  events,
  extractions,
  review,
  reviewRequest,
  onHistory,
  onRecord,
  onPaste,
  unavailable = false,
  onRetry
}: {
  messages: Message[]
  events: CaseEvent[]
  extractions: Map<string, Extraction>
  review: ReviewProps
  reviewRequest: number
  onHistory: () => void
  onRecord?: () => void
  onPaste: () => void
  unavailable?: boolean
  onRetry: () => void
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const timeline = useRef<HTMLElement>(null)
  const entries: Entry[] = messages.flatMap((message): Entry[] => {
    const extraction = extractions.get(message.id) ?? null
    const proposal = currentProposal(events, message.id, extraction)
    const hasReading = !!extraction && extraction.event.value !== 'no_update' && proposal?.status !== 'confirmed'
    const original = {
      id: message.id,
      message,
      extraction,
      proposal,
      hasReading,
      kind: 'Message' as const,
      at: message.sentAt
    }
    if (!hasReading) return [original]
    return [original, { ...original, kind: 'Mortar AI', at: proposal?.recordedAt ?? message.sentAt }]
  })
  for (const event of events) {
    if (event.status === 'confirmed') entries.push({ id: event.id, kind: 'Update', at: event.occurredAt, event })
  }
  entries.sort(
    (a, b) =>
      Date.parse(b.at) - Date.parse(a.at) ||
      (a.kind === 'Update' && b.kind === 'Update'
        ? byOccurred(b.event, a.event)
        : Number(a.kind === 'Mortar AI') - Number(b.kind === 'Mortar AI') || b.id.localeCompare(a.id))
  )
  const waiting = entries.find(
    (entry) =>
      entry.kind === 'Mortar AI' && (entry.proposal?.status === 'provisional' || entry.proposal?.status === 'disputed')
  )
  const waitingId = waiting?.id
  const [handled, setHandled] = useState(0)
  const requested = reviewRequest > handled
  if (requested) {
    setHandled(reviewRequest)
    if (waitingId) setSelected(waitingId)
  }

  useEffect(() => {
    if (!reviewRequest) return
    const trigger = waitingId ? document.getElementById(`case-reading-${waitingId}`) : timeline.current
    trigger?.focus({ preventScroll: true })
    trigger?.scrollIntoView?.({ block: 'center' })
  }, [reviewRequest, waitingId])

  return (
    <div
      ref={(node) => {
        timeline.current = node
      }}
      tabIndex={-1}
      className="min-w-0 outline-none"
    >
      <WidgetCard
        title="Timeline"
        meta={unavailable ? undefined : entries.length}
        index={3}
        action={
          events.length > 0 && (
            <button type="button" className={SMALL_GHOST} onClick={onHistory} aria-haspopup="dialog">
              View History
            </button>
          )
        }
      >
        {entries.length > 0 ? (
          <ol aria-label="Timeline">
            {entries.map((entry) => {
              if (entry.kind === 'Update') {
                const event = entry.event
                const bank = review.applications.find((application) => application.id === event.applicationId)?.bank
                const who = event.verifiedBy ?? (event.reportedBy === 'Jev' ? 'Mortar AI' : event.reportedBy)
                return (
                  <TimelineEntry key={entry.id} at={entry.at} who={who} kind="Update">
                    <p>
                      {[EVENT_KIND_LABELS[event.kind], bank, event.document && DOCUMENT_LABELS[event.document]]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                    {event.note && (
                      <p className="wrap-anywhere whitespace-pre-wrap text-v2-text-secondary">
                        {displayNote(event.note)}
                      </p>
                    )}
                  </TimelineEntry>
                )
              }
              return entry.kind === 'Message' ? (
                <MessageRow key={entry.id} entry={entry} review={review} />
              ) : (
                <ReadingRow
                  key={`reading-${entry.id}`}
                  entry={entry}
                  review={review}
                  open={selected === entry.id}
                  onToggle={() => setSelected(selected === entry.id ? null : entry.id)}
                />
              )
            })}
          </ol>
        ) : (
          <div className="flex min-h-56 flex-col items-center justify-center gap-3 rounded-v2-lg text-center">
            {unavailable ? (
              <StatusPill tone="danger">Could Not Load</StatusPill>
            ) : (
              <span
                aria-hidden="true"
                className="grid size-16 place-items-center rounded-v2-md bg-v2-tint-warm text-v2-text-muted"
              >
                <FileText className="size-7" />
              </span>
            )}
            <p className="font-medium">{unavailable ? 'Could Not Load The Timeline' : 'No Updates Yet'}</p>
            <p className="font-v2-serif text-[15px] text-v2-text-secondary">
              {unavailable
                ? 'Messages and updates did not arrive. You can try again.'
                : 'Record an update or paste a message to start the timeline.'}
            </p>
            {unavailable ? (
              <button type="button" className={SMALL_SECONDARY} onClick={onRetry}>
                Try Again
              </button>
            ) : (
              <div className="flex flex-wrap justify-center gap-2">
                {onRecord && (
                  <button type="button" className={SMALL_SECONDARY} onClick={onRecord}>
                    Record An Update
                  </button>
                )}
                <button type="button" className={SMALL_GHOST} onClick={onPaste}>
                  Paste A Message
                </button>
              </div>
            )}
          </div>
        )}
      </WidgetCard>
    </div>
  )
}
