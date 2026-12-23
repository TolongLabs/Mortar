/**
 * Messages panel: the case's message log, each message with Jev's proposal
 * on one line: what Jev suggests, the document and who it lands on, and how
 * sure Jev is in words, with the Needs Review marker under the 0.6 threshold,
 * the JevTag source line, and Confirm, Dispute and Dismiss actions on the
 * pending proposal event. A loan proposal names the bank it will update (or
 * No Bank) beside Confirm. A `no_update` read collapses to one muted line; the
 * full panel is reserved for proposals that need a decision. Ask Jev Again
 * re-reads any message live and supersedes the old proposal. A review the
 * server refuses, because someone settled the proposal first, shows its
 * reason and re-reads the case.
 */

import { useState, type ReactNode } from 'react'
import { Check, Sparkles } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { CaseEvent, EventKind, Extraction, ExtractedEvent, LoanApplication, Message, Snapshot } from '@mortar/core'
import { MESSAGE_LOAN_KINDS, JEV_REVIEW_THRESHOLD } from '@mortar/core'
import { JevTag } from '@/components/case/JevTag'
import { EvidencePill } from '@/components/case/EvidencePill'
import { DOCUMENT_LABELS, EXTRACTED_EVENT_LABELS, SENDER_ROLE_LABELS, formatDateTime } from './labels'
import { OWNER_ROLE_LABELS } from '@/components/case/OwnerBadge'
import { ApiError, extractMessage, reviewEvent } from '@/lib/api'
import { notify } from '@/components/ui/toastConfig'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { StatusPill } from '@/components/ui/status-pill'
import { DateField } from './DateField'

type Decision = 'confirm' | 'dispute' | 'dismiss'

export const DECISION_TOASTS: Record<Decision, string> = {
  confirm: 'Proposal confirmed.',
  dispute: 'Proposal marked as disputed.',
  dismiss: 'Proposal dismissed.'
}

/** How sure Jev is, in the words a reader uses rather than a probability. */
export function certainty(confidence: number): string {
  if (confidence >= 0.9) return 'Mortar AI Is Sure'
  if (confidence >= 0.7) return 'Mortar AI Is Fairly Sure'
  return 'Mortar AI Is Not Sure'
}

/**
 * Jev stores how sure it was as a note like `100% Probability`, which reads as
 * a score rather than a person. Where a note is nothing but that, show the
 * same words the messages panel uses; anything else is staff prose and reads
 * as written.
 */
const PROBABILITY_NOTE = /^\d+% Probability$/

export function displayNote(note: string): string {
  const match = PROBABILITY_NOTE.exec(note)
  return match ? certainty(Number.parseInt(match[0], 10) / 100) : note
}

/** The event kind an extraction records, mirroring `proposalFromExtraction`; `no_update` records nothing. */
const EXTRACTED_EVENT_KIND: Partial<Record<ExtractedEvent, EventKind>> = {
  loan_approved: 'loan_approved',
  loan_rejected: 'loan_rejected',
  documents_requested: 'documents_requested',
  documents_received: 'documents_received',
  valuation_shortfall: 'valuation_shortfall',
  buyer_hesitant: 'buyer_hesitant',
  buyer_withdrawing: 'buyer_withdrew',
  spa_appointment: 'spa_appointment_set',
  spa_signed: 'spa_signed'
}

/**
 * The proposal event attached to a message: the newest one still standing that
 * records Jev's extraction. An event linked to the message but recording a
 * different claim, say a story `booked`, never passes for its proposal, so
 * the extraction is not dressed in another event's status.
 */
export function currentProposal(
  events: CaseEvent[],
  messageId: string,
  extraction: Extraction | null
): CaseEvent | null {
  const kind = extraction && EXTRACTED_EVENT_KIND[extraction.event.value]
  if (!extraction || !kind) return null
  const document = extraction.document.value === 'none' ? null : extraction.document.value
  const linked = events
    .filter((e) => e.messageId === messageId && e.kind === kind && e.document === document)
    .sort((a, b) => b.recordedAt.localeCompare(a.recordedAt) || b.id.localeCompare(a.id))
  return linked.find((e) => e.status !== 'superseded') ?? linked[0] ?? null
}

/** An uploaded paper's update that waits for a person: no message behind it, not yet confirmed or dismissed. */
export const isPaperToReview = (e: CaseEvent): boolean =>
  e.source === 'document' && e.messageId === null && (e.status === 'provisional' || e.status === 'disputed')

/** How many messages and uploaded papers carry a reading still waiting for Confirm, Dispute or Dismiss. */
export function readingsToReview(
  messages: readonly Message[],
  extractions: ReadonlyMap<string, Extraction>,
  events: CaseEvent[]
): number {
  return (
    messages.filter((m) => {
      const proposal = currentProposal(events, m.id, extractions.get(m.id) ?? null)
      return proposal?.status === 'provisional' || proposal?.status === 'disputed'
    }).length + events.filter(isPaperToReview).length
  )
}

/** Readings waiting for review per booking, for the bookings that have any. */
export function readingsByBooking(snapshot: Snapshot | null): Map<string, number> {
  const out = new Map<string, number>()
  if (!snapshot) return out
  const extractions = new Map(snapshot.extractions.map((e) => [e.messageId, e]))
  for (const booking of snapshot.bookings) {
    const n = readingsToReview(
      snapshot.messages.filter((m) => m.bookingId === booking.id),
      extractions,
      snapshot.events.filter((e) => e.bookingId === booking.id)
    )
    if (n > 0) out.set(booking.id, n)
  }
  return out
}

/** Every message whose reading still waits for a person, with the update it proposes and what to call it. */
export function waitingReadings(snapshot: Snapshot | null) {
  const extractions = new Map(snapshot?.extractions.map((extraction) => [extraction.messageId, extraction]))
  return (snapshot?.messages ?? []).flatMap((message) => {
    const extraction = extractions.get(message.id)
    const event = extraction && currentProposal(snapshot?.events ?? [], message.id, extraction)
    if (!event || (event.status !== 'provisional' && event.status !== 'disputed')) return []
    const document = event.document ? ` · ${DOCUMENT_LABELS[event.document]}` : ''
    return [{ message, event, label: `${EXTRACTED_EVENT_LABELS[extraction.event.value]}${document}` }]
  })
}

/** Status button on Today and in the case panel: jumps to the case's Messages tab. */
export function ReadingsToReviewLink({ bookingId, count }: { bookingId: string; count?: number }) {
  if (!count || count <= 0) return null
  return (
    <Button variant="outline" size="sm" className="h-7" asChild>
      <Link to={`/bookings/${bookingId}?view=messages`}>
        {count} {count === 1 ? 'Reading' : 'Readings'} To Review
      </Link>
    </Button>
  )
}

/**
 * The bank a loan proposal will update once confirmed, named before Confirm:
 * with two banks deciding, a hurried Confirm could otherwise mark the wrong
 * one. `null` for a proposal tied to no bank; `undefined` off the loan track,
 * where no bank is involved.
 */
function proposalBank(proposal: CaseEvent, applications: readonly LoanApplication[]): string | null | undefined {
  if (proposal.track !== 'loan') return undefined
  return applications.find((a) => a.id === proposal.applicationId)?.bank ?? null
}

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december'
]

/** A `25 September 2026` style day, as a message writes it. */
export const DAY_WORDS =
  /\b(\d{1,2}) (january|february|march|april|may|june|july|august|september|october|november|december) (\d{4})\b/i

/** The first such day a message names, as `YYYY-MM-DD`; '' when none is a real day. */
export function dayInBody(body: string): string {
  const m = DAY_WORDS.exec(body)
  if (!m) return ''
  const [day, month, year] = [Number(m[1]), MONTHS.indexOf(m[2].toLowerCase()), Number(m[3])]
  const d = new Date(Date.UTC(year, month, day))
  if (d.getUTCMonth() !== month || d.getUTCDate() !== day) return ''
  return d.toISOString().slice(0, 10)
}

/**
 * A loan update Mortar AI read but proposed for no bank, because the bank is
 * unclear or no longer deciding: the reason, and the way to record it by hand.
 */
export function NoBankLine({ reason, onRecord }: { reason: string; onRecord?: () => void }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <p className="text-[13px] text-v2-text-secondary">{reason}</p>
      {onRecord && (
        <Button type="button" variant="secondary" size="sm" onClick={onRecord} aria-haspopup="dialog">
          Record An Update
        </Button>
      )}
    </div>
  )
}

/** True when a reading is about a bank's decision or papers, which always belong to one bank. */
export const isLoanReading = (extraction: Extraction): boolean => MESSAGE_LOAN_KINDS.has(extraction.event.value)

type ProposalProps = {
  body: string
  bookingDate?: string
  referenceDate?: string
  extraction: Extraction
  proposal: CaseEvent | null
  applications: readonly LoanApplication[]
  pending: boolean
  onReview: (eventId: string, decision: Decision, appointmentOn?: string) => void
  /** Confirm is the page's one coral button. */
  accent?: boolean
}

export function ProposalBlock(props: ProposalProps) {
  const { event, meta } = props.extraction
  if (event.value === 'no_update') {
    return (
      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-v2-text-secondary">
        <JevTag meta={meta} />
        <span>No Case Update In This Message.</span>
        {event.confidence < JEV_REVIEW_THRESHOLD && <StatusPill tone="warning">Needs Review</StatusPill>}
      </p>
    )
  }
  return (
    <div data-tour="case-ai-suggests" className="mt-2 rounded-v2-md bg-v2-tint-lavender p-4 font-v2-sans">
      <ProposalReading extraction={props.extraction} />
      <ProposalDecision {...props} />
    </div>
  )
}

/**
 * What Mortar AI read, in reading order: the update, the document, who it lands on, then how sure it is. No
 * probability bar and no percentage (DESIGN.md Plain Language).
 */
export function ProposalReading({ extraction }: { extraction: Extraction }) {
  const { event, document, owner, meta } = extraction
  const reading = [
    EXTRACTED_EVENT_LABELS[event.value],
    document.value !== 'none' ? DOCUMENT_LABELS[document.value] : null,
    owner.value !== 'none' ? OWNER_ROLE_LABELS[owner.value] : null
  ].filter(Boolean)
  return (
    <>
      <span className="flex items-center gap-1.5 text-[12px] font-medium leading-4 text-v2-link">
        <Sparkles aria-hidden="true" className="size-4" />
        Mortar AI Suggests
      </span>
      <p className="mt-3 v2-body text-v2-text">{reading.join(' · ')}</p>
      <p className="mt-1 text-[12px] font-medium leading-4 text-v2-text-secondary">{certainty(event.confidence)}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <JevTag meta={meta} />
        {event.confidence < JEV_REVIEW_THRESHOLD && <StatusPill tone="warning">Needs Review</StatusPill>}
      </div>
    </>
  )
}

/** Confirm, Dispute and Dismiss for a proposal that waits, with the bank it will update; its outcome once decided. */
export function ProposalDecision({
  body,
  bookingDate,
  referenceDate,
  proposal,
  applications,
  pending,
  onReview,
  accent = false
}: Omit<ProposalProps, 'extraction'>) {
  const [appointmentOn, setAppointmentOn] = useState(() => dayInBody(body))
  if (!proposal) return null
  if (proposal.status !== 'provisional' && proposal.status !== 'disputed') {
    return (
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <EvidencePill status={proposal.status} />
      </div>
    )
  }
  const bank = proposalBank(proposal, applications)
  // A bank added a moment ago may not be on this screen yet; nobody confirms a bank they cannot see.
  const bankUnseen = bank === null && !!proposal.applicationId
  const askDate = proposal.kind === 'spa_appointment_set'
  return (
    <>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {proposal.status === 'disputed' && <EvidencePill status="disputed" />}
        {bank !== undefined ? (
          <span className="text-[13px]">
            <span className="text-v2-text-muted">Updates </span>
            <span className="font-medium">{bank ?? (bankUnseen ? 'A Bank Still Loading' : 'No Bank')}</span>
          </span>
        ) : null}
        {askDate && (
          <div className="w-44">
            <DateField
              id={`appointment-${proposal.id}`}
              label="Appointment Date"
              value={appointmentOn}
              onChange={setAppointmentOn}
              min={bookingDate}
              today={referenceDate ?? bookingDate ?? appointmentOn}
            />
          </div>
        )}
        <Button
          size="sm"
          data-tour="case-confirm"
          variant={accent ? 'accent' : 'secondary'}
          disabled={pending || bankUnseen || (askDate && !appointmentOn)}
          onClick={() => onReview(proposal.id, 'confirm', askDate ? appointmentOn : undefined)}
        >
          <Check className="size-4" />
          Confirm
        </Button>
        {proposal.status === 'provisional' && (
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => onReview(proposal.id, 'dispute')}>
            Dispute
          </Button>
        )}
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => onReview(proposal.id, 'dismiss')}>
          Dismiss
        </Button>
      </div>
      <p className="mt-1.5 text-[13px] text-v2-text-secondary">
        {bank !== undefined ? 'Wrong Reading Or Bank?' : 'Wrong Reading?'} Dismiss It, Then Record An Update.
      </p>
    </>
  )
}

export function useMessageReview(
  messageId: string,
  reviewer: string,
  onChanged: () => Promise<void>,
  /** Runs with the event's ID once a person has confirmed a reading. */
  onConfirmed?: (eventId: string) => void,
  /** The booking the message is on; the notification opens it. */
  bookingId?: string
) {
  // Which action is running, not just whether one is: Confirm/Dispute/Dismiss
  // share this busy state with Ask Jev so only one can run on a message at
  // once, but the Ask Jev label must say so only when it is the one running.
  const [pendingAction, setPendingAction] = useState<'jev' | 'review' | null>(null)
  const pending = pendingAction !== null

  const run = async (
    action: 'jev' | 'review',
    work: () => Promise<unknown>,
    toast: string,
    refreshOnFailure = false,
    onDone?: () => void
  ) => {
    setPendingAction(action)
    try {
      await work()
      notify.success(toast, { href: bookingId ? `/bookings/${bookingId}` : null })
      await onChanged()
      onDone?.()
    } catch (e) {
      // The server's own words for a refusal it wants read (4xx); a plain sentence
      // for anything else, never a raw status or technical wording (DESIGN.md).
      notify.error(e instanceof ApiError ? e.message : 'Something Went Wrong. Try Again.')
      // A refused review means someone moved the proposal first ("This update
      // was already reviewed…"): re-read, so the panel shows where it stands.
      if (refreshOnFailure) await onChanged().catch(() => {})
    } finally {
      setPendingAction(null)
    }
  }

  return {
    pending,
    asking: pendingAction === 'jev',
    askAgain: () => void run('jev', () => extractMessage(messageId), 'Mortar AI checked this message again.'),
    onReview: (eventId: string, decision: Decision, appointmentOn?: string) =>
      void run(
        'review',
        () => reviewEvent(eventId, { decision, reviewer, appointmentOn }),
        DECISION_TOASTS[decision],
        true,
        decision === 'confirm' ? () => onConfirmed?.(eventId) : undefined
      )
  }
}

function MessageItem({
  message,
  extraction,
  proposal,
  applications,
  reviewer,
  bookingDate,
  referenceDate,
  onChanged
}: {
  bookingDate?: string
  referenceDate?: string
  message: Message
  extraction: Extraction | null
  proposal: CaseEvent | null
  applications: readonly LoanApplication[]
  reviewer: string
  onChanged: () => Promise<void>
}) {
  const { pending, asking, askAgain, onReview } = useMessageReview(
    message.id,
    reviewer,
    onChanged,
    undefined,
    message.bookingId
  )

  return (
    <li className="group py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-sm font-medium">{message.senderName}</span>
        <Badge variant="secondary">{SENDER_ROLE_LABELS[message.senderRole]}</Badge>
        <span className="text-[13px] text-v2-text-muted tabular-nums">{formatDateTime(message.sentAt)}</span>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto h-7 px-2 text-xs text-v2-text-muted transition-opacity duration-[var(--motion-fast)] group-focus-within:opacity-100 group-hover:opacity-100 sm:opacity-0"
          disabled={pending}
          onClick={askAgain}
        >
          {asking ? 'Asking Mortar AI…' : extraction ? 'Ask Mortar AI Again' : 'Ask Mortar AI'}
        </Button>
      </div>
      <p className="mt-1.5 max-w-3xl text-sm">{message.body}</p>
      {extraction ? (
        <ProposalBlock
          body={message.body}
          bookingDate={bookingDate}
          referenceDate={referenceDate}
          extraction={extraction}
          proposal={proposal}
          applications={applications}
          pending={pending}
          onReview={onReview}
        />
      ) : (
        <p className="mt-2 text-[13px] text-v2-text-secondary">Mortar AI Has Not Checked This Message Yet.</p>
      )}
    </li>
  )
}

export function MessagesPanel({
  messages,
  extractions,
  events,
  applications,
  reviewer,
  bookingDate,
  referenceDate,
  onChanged,
  footer
}: {
  /** Earliest day an appointment can be set for, and the desks' today; both optional. */
  bookingDate?: string
  referenceDate?: string
  messages: Message[]
  extractions: Map<string, Extraction>
  events: CaseEvent[]
  /** The case's bank applications, so a loan proposal names the bank it will update. */
  applications: readonly LoanApplication[]
  reviewer: string
  onChanged: () => Promise<void>
  /** Rendered under the list: the Add Message form. */
  footer?: ReactNode
}) {
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-4">
        <h2 className="text-[11px] font-medium uppercase tracking-[0.08em] text-v2-text-muted">
          Messages · {messages.length}
        </h2>
        {messages.length === 0 ? (
          <p className="text-sm text-v2-text-muted">No Messages Yet.</p>
        ) : (
          <ul className="divide-y divide-v2-hairline">
            {[...messages]
              .sort((a, b) => b.sentAt.localeCompare(a.sentAt) || b.id.localeCompare(a.id))
              .map((message) => {
                const extraction = extractions.get(message.id) ?? null
                return (
                  <MessageItem
                    key={message.id}
                    message={message}
                    extraction={extraction}
                    proposal={currentProposal(events, message.id, extraction)}
                    applications={applications}
                    reviewer={reviewer}
                    bookingDate={bookingDate}
                    referenceDate={referenceDate}
                    onChanged={onChanged}
                  />
                )
              })}
          </ul>
        )}
        {footer}
      </CardContent>
    </Card>
  )
}
