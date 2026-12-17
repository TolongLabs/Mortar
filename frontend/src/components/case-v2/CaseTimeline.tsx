import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  noBankReason,
  proposalFromExtraction,
  type CaseEvent,
  type CaseSummary,
  type Extraction,
  type LoanApplication,
  type Message
} from '@mortar/core'
import { Check, FileText, Sparkles } from 'lucide-react'
import {
  currentProposal,
  isLoanReading,
  isPaperToReview,
  NoBankLine,
  ProposalBlock,
  useMessageReview
} from '@/components/bookings/MessagesPanel'
import { DOCUMENT_LABELS, EVENT_KIND_LABELS, EXTRACTED_EVENT_LABELS } from '@/components/bookings/labels'
import { formatDate } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import { StatusPill, WidgetCard } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { KeyEvents, keyItems } from './KeyEvents'

type MessageEntry = {
  id: string
  at: string
  message: Message
  extraction: Extraction | null
  proposal: CaseEvent | null
  hasReading: boolean
  /** An update that still stands came from this message. */
  recorded: boolean
}
type Entry =
  | (MessageEntry & { kind: 'Message' | 'Mortar AI' })
  | { id: string; at: string; kind: 'Update'; event: CaseEvent }
  | { id: string; at: string; kind: 'Paper'; event: CaseEvent }

function TimelineEntry({
  at,
  who,
  kind,
  tour,
  children
}: {
  at: string
  who: string
  kind: 'Message' | 'Update' | 'Mortar AI'
  tour?: string
  children: ReactNode
}) {
  return (
    <li data-tour={tour} className="group grid grid-cols-[var(--dc,0px)_32px_minmax(0,1fr)] sm:[--dc:104px]">
      <time
        dateTime={at}
        className="col-start-1 row-span-2 row-start-1 hidden pr-3 pt-0.5 text-[12px] leading-4 text-v2-text-muted tabular-nums sm:block"
      >
        <b className="block text-[14px] leading-5 font-semibold text-v2-text">{formatDate(at.slice(0, 10))}</b>
        <span className="block">{at.slice(11, 16)}</span>
      </time>
      <span aria-hidden="true" className="relative col-start-2 row-span-2 row-start-1 mt-1.5 flex justify-center">
        <span className="absolute top-1 bottom-[-6px] w-px bg-v2-hairline group-last:bottom-0" />
        <span
          className={cn(
            'relative size-2 rounded-full',
            kind === 'Mortar AI' ? 'bg-v2-data-purple' : 'bg-v2-data-lavender'
          )}
        />
      </span>
      <div className="col-start-3 row-span-2 row-start-1 min-w-0 space-y-1 pb-6 pl-3 text-sm leading-5">
        <time dateTime={at} className="block text-[12px] leading-4 text-v2-text-muted tabular-nums sm:hidden">
          {formatDate(at.slice(0, 10))} · {at.slice(11, 16)}
        </time>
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
  summary: CaseSummary
  onChanged: () => Promise<void>
  onConfirmed?: (eventId: string) => void
}

function ReadingRow({
  entry,
  review,
  open,
  onToggle,
  onRecord
}: {
  onRecord?: (messageId?: string) => void
  entry: MessageEntry
  review: ReviewProps
  open: boolean
  onToggle: () => void
}) {
  const { message, extraction, proposal } = entry
  const { pending, asking, askAgain, onReview } = useMessageReview(
    message.id,
    review.reviewer,
    review.onChanged,
    review.onConfirmed
  )
  const readingId = `case-reading-${message.id}`
  // Read, but it goes to no bank as the case stands now. A message with any update on record was dealt with.
  const noBank =
    !entry.recorded &&
    !!extraction &&
    isLoanReading(extraction) &&
    proposalFromExtraction(extraction, message, review.summary, review.applications) === null
  const canReview = proposal?.status === 'provisional' || proposal?.status === 'disputed'

  if (!extraction) return null
  return (
    <TimelineEntry at={entry.at} who="Mortar AI" kind="Mortar AI">
      <p className="v2-body">
        {EXTRACTED_EVENT_LABELS[extraction.event.value]}
        {extraction.document.value !== 'none' ? ` · ${DOCUMENT_LABELS[extraction.document.value]}` : ''}
      </p>
      {noBank && onRecord && (
        <NoBankLine
          reason={noBankReason(message, review.applications, review.summary, extraction.event.value)}
          onRecord={() => onRecord(message.id)}
        />
      )}
      <Button
        type="button"
        id={readingId}
        data-tour={canReview ? 'case-review-reading' : undefined}
        variant="secondary"
        size="sm"
        aria-expanded={open}
        aria-controls={`${readingId}-detail`}
        onClick={onToggle}
      >
        {canReview ? 'Review Reading' : 'Reading Details'}
      </Button>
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
              accent
            />
            <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={askAgain}>
              {asking ? 'Asking Mortar AI…' : 'Ask Mortar AI Again'}
            </Button>
          </>
        )}
      </div>
    </TimelineEntry>
  )
}

/** A paper kept from earlier or read from an upload: shows the file and what it would record, for Confirm or Dismiss. */
function PaperRow({ event, review }: { event: CaseEvent; review: ReviewProps }) {
  const { pending, onReview } = useMessageReview(event.id, review.reviewer, review.onChanged)
  const file = /^Read from (.+?)\.?$/.exec(event.note ?? '')?.[1] ?? 'An Uploaded File'
  const bank = review.applications.find((a) => a.id === event.applicationId)?.bank
  return (
    <TimelineEntry at={event.recordedAt} who="Mortar AI" kind="Mortar AI" tour="case-paper">
      <p className="flex items-center gap-1.5 wrap-anywhere">
        <FileText aria-hidden="true" className="size-4 shrink-0 text-v2-text-muted" />
        <span>{file}</span>
      </p>
      <p className="v2-body">Would Record: {[EVENT_KIND_LABELS[event.kind], bank].filter(Boolean).join(' · ')}</p>
      <p className="text-[13px] text-v2-text-secondary">
        A person must check this paper before it changes the booking.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          id={`case-reading-${event.id}`}
          data-tour="case-confirm"
          size="sm"
          variant="secondary"
          disabled={pending}
          onClick={() => onReview(event.id, 'confirm')}
        >
          <Check className="size-4" />
          Confirm
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={pending}
          onClick={() => onReview(event.id, 'dismiss')}
        >
          Dismiss
        </Button>
      </div>
    </TimelineEntry>
  )
}

export function CaseTimeline({
  bookingId,
  messages,
  events,
  extractions,
  review,
  reviewRequest,
  onReviewing,
  onHistory,
  onRecord,
  onPaste,
  unavailable = false,
  onRetry
}: {
  bookingId: string
  messages: Message[]
  events: CaseEvent[]
  extractions: Map<string, Extraction>
  review: ReviewProps
  reviewRequest: number
  /** Told whether a reading is open and still waits for this person. */
  onReviewing?: (reviewing: boolean) => void
  onHistory: () => void
  onRecord?: (messageId?: string) => void
  onPaste: () => void
  unavailable?: boolean
  onRetry: () => void
}) {
  const [selected, setSelected] = useState<string | null>(null)
  const timeline = useRef<HTMLElement>(null)
  // Only what still waits for a person is listed beside the key events: a paper to check or a reading to review.
  // Messages and settled suggestions stay in the full history.
  const entries: Entry[] = messages.flatMap((message): Entry[] => {
    const extraction = extractions.get(message.id) ?? null
    const proposal = currentProposal(events, message.id, extraction)
    const hasReading = !!extraction && extraction.event.value !== 'no_update' && proposal?.status !== 'confirmed'
    const waits = proposal?.status === 'provisional' || proposal?.status === 'disputed'
    const recorded = events.some((e) => e.messageId === message.id && e.status !== 'superseded')
    // A loan reading that goes to no bank still offers Record An Update, so it stays until someone deals with it.
    const noBank =
      !recorded &&
      !!extraction &&
      isLoanReading(extraction) &&
      proposalFromExtraction(extraction, message, review.summary, review.applications) === null
    if (!hasReading || (!waits && !noBank)) return []
    return [
      {
        id: message.id,
        message,
        extraction,
        proposal,
        hasReading,
        recorded,
        kind: 'Mortar AI' as const,
        at: proposal?.recordedAt ?? message.sentAt
      }
    ]
  })
  for (const event of events)
    if (isPaperToReview(event)) entries.push({ id: event.id, kind: 'Paper', at: event.recordedAt, event })
  entries.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id.localeCompare(a.id))
  const items = keyItems(events)
  const waiting = entries.find(
    (entry) =>
      entry.kind === 'Paper' ||
      (entry.kind === 'Mortar AI' &&
        (entry.proposal?.status === 'provisional' || entry.proposal?.status === 'disputed'))
  )
  const waitingId = waiting?.id
  const reviewing = entries.some(
    (entry) =>
      entry.kind === 'Mortar AI' &&
      entry.id === selected &&
      (entry.proposal?.status === 'provisional' || entry.proposal?.status === 'disputed')
  )
  useEffect(() => onReviewing?.(reviewing), [onReviewing, reviewing])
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
      data-tour="case-timeline"
      ref={(node) => {
        timeline.current = node
      }}
      tabIndex={-1}
      className="min-w-0 outline-none"
    >
      <WidgetCard title="Key Events" meta={unavailable ? undefined : items.length} index={3}>
        {items.length > 0 || entries.length > 0 || messages.length > 0 || events.length > 0 ? (
          <div className="grid gap-5">
            {entries.length > 0 && (
              <section aria-label="Needs Your Check">
                <p className="mb-2 text-[13px] font-medium text-v2-text-secondary">Needs Your Check</p>
                <ol>
                  {entries.map((entry) =>
                    entry.kind === 'Paper' ? (
                      <PaperRow key={entry.id} event={entry.event} review={review} />
                    ) : entry.kind === 'Mortar AI' ? (
                      <ReadingRow
                        key={`reading-${entry.id}`}
                        entry={entry}
                        review={review}
                        onRecord={onRecord}
                        open={selected === entry.id}
                        onToggle={() => setSelected(selected === entry.id ? null : entry.id)}
                      />
                    ) : null
                  )}
                </ol>
              </section>
            )}
            {items.length === 0 && entries.length === 0 && (
              <p className="v2-body text-v2-text-secondary">No key events yet.</p>
            )}
            {items.length > 0 && <KeyEvents bookingId={bookingId} items={items} applications={review.applications} />}
            {(events.length > 0 || messages.length > 0) && (
              <div className="border-t border-v2-hairline pt-2">
                <Button type="button" variant="ghost" size="sm" onClick={onHistory} aria-haspopup="dialog">
                  See All Messages And Updates
                </Button>
              </div>
            )}
          </div>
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
            <p className="v2-body text-v2-text-secondary">
              {unavailable
                ? 'Messages and updates did not arrive. You can try again.'
                : 'Record an update or paste a message to start the timeline.'}
            </p>
            {unavailable ? (
              <Button type="button" variant="secondary" size="sm" onClick={onRetry}>
                Try Again
              </Button>
            ) : (
              <div className="flex flex-wrap justify-center gap-2">
                {onRecord && (
                  <Button type="button" variant="secondary" size="sm" onClick={() => onRecord()}>
                    Record An Update
                  </Button>
                )}
                <Button type="button" variant="ghost" size="sm" onClick={onPaste}>
                  Paste A Message
                </Button>
              </div>
            )}
          </div>
        )}
      </WidgetCard>
    </div>
  )
}
