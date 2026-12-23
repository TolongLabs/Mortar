/**
 * A message as it was sent, a line to what Mortar AI read in it, and a line to what that would change. It draws the
 * records as they are now, so a reading decided on any page says so here too.
 */
import { useEffect, useRef, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { ArrowDown, ArrowRight, Mail, MessageCircle, MessageSquare } from 'lucide-react'
import { ballInCourt, summarizeCases, type CaseEvent, type Snapshot } from '@mortar/core'
import {
  currentProposal,
  DAY_WORDS,
  dayInBody,
  ProposalDecision,
  ProposalReading,
  useMessageReview
} from '@/components/bookings/MessagesPanel'
import { formatDateTime, SENDER_ROLE_LABELS } from '@/components/bookings/labels'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusPill } from '@/components/v2/Card'
import type { ReadingBlock as ReadingBlockData } from '@/lib/api'
import { useSnapshot } from '@/lib/data'
import { usePersona } from '@/lib/persona'
import { BlockFooter, BlockFrame } from './DrawingBlock'

const CHANNELS = {
  email: { icon: Mail, label: 'Email' },
  whatsapp: { icon: MessageCircle, label: 'WhatsApp' },
  manual: { icon: MessageSquare, label: null }
}

/** Who has to move next on a booking, by the rules the dashboard reads. */
function waitsFor(snapshot: Snapshot, bookingId: string, events: CaseEvent[]): string {
  const [summary] = summarizeCases(
    {
      bookings: snapshot.bookings.filter((b) => b.id === bookingId),
      applications: snapshot.applications.filter((a) => a.bookingId === bookingId),
      tasks: snapshot.tasks.filter((t) => t.bookingId === bookingId),
      events
    },
    snapshot.meta.referenceDate
  )
  return ballInCourt(summary!).waitingFor
}

/** A short line between two parts, drawn downwards once. */
function Line({ draws, delay }: { draws: boolean; delay: number }) {
  return (
    <svg aria-hidden="true" width="10" height="22" className="ml-5 block shrink-0 text-v2-data-purple">
      <motion.path
        d="M5 0V16"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        initial={draws && { pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.2, delay, ease: 'easeOut' }}
      />
      <motion.circle
        cx="5"
        cy="18"
        r="3"
        fill="currentColor"
        initial={draws && { opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.12, delay: delay + 0.18 }}
      />
    </svg>
  )
}

/**
 * The words the records say were taken from a message: the bank its text named, and the day of an appointment. What
 * else Mortar AI went by is not recorded, so nothing else is marked.
 */
function wordsUsed(body: string, event: CaseEvent, bank?: string): string[] {
  const day = event.kind === 'spa_appointment_set' && dayInBody(body) ? DAY_WORDS.exec(body)![0] : undefined
  return [bank, day].filter((words) => words !== undefined)
}

function Message({ body, used }: { body: string; used: string[] }) {
  const words = used.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  // Split on a group, so every second part is one of the words.
  const parts = words ? body.split(new RegExp(`(${words})`, 'i')) : [body]
  return (
    <blockquote className="whitespace-pre-wrap rounded-v2-md bg-v2-surface-muted px-4 py-3 text-[15px] leading-6 [overflow-wrap:anywhere]">
      {parts.map((part, i) =>
        i % 2 ? (
          <mark key={i} className="rounded-v2-xs bg-v2-tint-lavender box-decoration-clone px-1 py-0.5 text-v2-link">
            {part}
          </mark>
        ) : (
          part
        )
      )}
    </blockquote>
  )
}

export function ReadingBlock({
  block,
  live,
  onNavigate
}: {
  block: ReadingBlockData
  /** The answer is being written, so the drawing arrives now rather than being read back. */
  live?: boolean
  onNavigate?: () => void
}) {
  const { snapshot, refresh } = useSnapshot()
  const { profile } = usePersona()
  const { bookingId, messageId } = block
  const { pending, asking, askAgain, onReview } = useMessageReview(
    messageId,
    profile.name,
    refresh,
    undefined,
    bookingId
  )
  const reduce = useReducedMotion()
  const [draws] = useState(!!live && !reduce)
  const rise = (delay: number) => ({
    initial: draws && { opacity: 0, y: 4 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.2, delay, ease: [0.2, 0.7, 0.3, 1] as const }
  })

  const booking = snapshot?.bookings.find((b) => b.id === bookingId)
  const message = snapshot?.messages.find((m) => m.id === messageId)
  const extraction = snapshot?.extractions.find((e) => e.messageId === messageId)
  const events = (snapshot?.events ?? []).filter((e) => e.bookingId === bookingId)
  const asked = events.find((e) => e.id === block.eventId)
  // Mortar AI was asked again, so its newer reading of the same message is the one that waits.
  const replaced = asked?.status === 'superseded' && !asked.verifiedBy
  const event = (replaced && currentProposal(events, messageId, extraction ?? null)) || asked
  const waiting = event?.status === 'provisional' || event?.status === 'disputed'

  // The button pressed goes away, so the keyboard lands on the outcome.
  const outcome = useRef<HTMLParagraphElement>(null)
  const decided = useRef(false)
  useEffect(() => {
    if (waiting || !decided.current) return
    decided.current = false
    outcome.current?.focus()
  }, [waiting])

  const label = `Reading For ${bookingId}`
  if (!snapshot)
    return (
      <BlockFrame kind="reading" label={label}>
        <Skeleton className="h-40 rounded-v2-md" />
      </BlockFrame>
    )
  const channel = message && CHANNELS[message.channel ?? 'manual']
  const Channel = channel?.icon
  const bank = snapshot.applications.find((a) => a.id === event?.applicationId)?.bank
  const now = waitsFor(snapshot, bookingId, events)
  const after =
    waiting &&
    waitsFor(
      snapshot,
      bookingId,
      events.map((e) => (e === event ? { ...e, status: 'confirmed' } : e))
    )
  return (
    <BlockFrame kind="reading" label={label} tour="ai-reading">
      {!booking || !message || !extraction || !event ? (
        <p className="text-[14px] leading-5 text-v2-text-secondary">This message is no longer on the booking.</p>
      ) : (
        <div>
          <motion.div {...rise(0)}>
            <p className="mb-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[13px] leading-[18px] text-v2-text-secondary">
              {Channel && <Channel aria-hidden="true" className="size-4 text-v2-text-muted" />}
              <span className="font-medium text-v2-text">{message.senderName}</span>
              <span>{[SENDER_ROLE_LABELS[message.senderRole], channel?.label].filter(Boolean).join(' · ')}</span>
              <time dateTime={message.sentAt} className="tabular-nums sm:ml-auto">
                {formatDateTime(message.sentAt)}
              </time>
            </p>
            <Message body={message.body} used={wordsUsed(message.body, event, bank)} />
          </motion.div>
          <Line draws={draws} delay={0.15} />
          <motion.div
            {...rise(0.3)}
            data-tour="case-ai-suggests"
            className={
              // Lavender says a person is still being waited for.
              waiting ? 'rounded-v2-md bg-v2-tint-lavender p-4' : 'rounded-v2-md border border-v2-hairline p-4'
            }
          >
            <ProposalReading extraction={extraction} />
            <Line draws={draws} delay={0.45} />
            {waiting ? (
              <>
                <motion.dl
                  {...rise(0.6)}
                  aria-label="What This Booking Waits For"
                  className="grid grid-cols-1 items-stretch gap-1.5 rounded-v2-md bg-v2-surface p-3 text-[14px] leading-5 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:gap-3"
                >
                  <div>
                    <dt className="text-[12px] leading-4 text-v2-text-secondary">Waits Now For</dt>
                    <dd className="mt-0.5">{now}</dd>
                  </div>
                  <ArrowRight aria-hidden="true" className="hidden size-4 self-center text-v2-data-purple sm:block" />
                  <ArrowDown aria-hidden="true" className="size-4 text-v2-data-purple sm:hidden" />
                  <div>
                    <dt className="text-[12px] leading-4 text-v2-text-secondary">If You Confirm</dt>
                    <dd className="mt-0.5 font-medium">{after}</dd>
                  </div>
                </motion.dl>
                <ProposalDecision
                  key={event.id}
                  body={message.body}
                  bookingDate={booking.bookingDate}
                  referenceDate={snapshot.meta.referenceDate}
                  proposal={event}
                  applications={snapshot.applications.filter((a) => a.bookingId === bookingId)}
                  pending={pending}
                  onReview={(...review) => {
                    decided.current = true
                    onReview(...review)
                  }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="-ml-3 mt-1"
                  disabled={pending}
                  onClick={askAgain}
                >
                  {asking ? 'Asking Mortar AI…' : 'Ask Mortar AI Again'}
                </Button>
              </>
            ) : (
              <div className="grid gap-2 text-[14px] leading-5">
                <p
                  ref={outcome}
                  tabIndex={-1}
                  className="flex flex-wrap items-center gap-2 rounded-v2-xs outline-none focus-visible:ring-2 focus-visible:ring-v2-focus"
                >
                  <StatusPill tone={event.status === 'confirmed' ? 'positive' : 'neutral'}>
                    {event.status === 'confirmed' ? 'Confirmed' : replaced ? 'Replaced' : 'Dismissed'}
                  </StatusPill>
                  {event.verifiedBy && `By ${event.verifiedBy}`}
                </p>
                <p className="text-v2-text-secondary">
                  Waits Now For: <span className="text-v2-text">{now}</span>
                </p>
              </div>
            )}
          </motion.div>
        </div>
      )}
      <BlockFooter
        to={`/bookings/${encodeURIComponent(bookingId)}?view=messages`}
        linkLabel="Open Booking"
        onNavigate={onNavigate}
      />
    </BlockFrame>
  )
}
