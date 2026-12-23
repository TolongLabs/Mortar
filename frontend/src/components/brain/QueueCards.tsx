/** What needs the person today, as cards. */
import { useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { Link } from 'react-router-dom'
import type { Booking, ReadyEmail } from '@mortar/core'
import { useSnapshot } from '@/lib/data'
import { currentProposal, readingsByBooking } from '@/components/bookings/MessagesPanel'
import { DOCUMENT_LABELS, EXTRACTED_EVENT_LABELS } from '@/components/bookings/labels'
import { formatDate } from '@/components/case/format'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { EmailFrame } from '@/components/flow/EmailFrame'
import { WidgetLink } from '@/components/overview/Overview'
import { CARD, WidgetCard } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import type { useBrief } from './useBrief'
import type { useQueue } from './useQueue'

/** Rows of each kind before View All takes over. */
const LIMIT = 4
/** Rows of the brief and of Ready To Send before Show All opens the rest. */
const BRIEF_LIMIT = 3

const ROW =
  '-mx-2 flex min-w-0 flex-col gap-0.5 rounded-v2-xs px-2 py-3 text-v2-text no-underline outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-v2-focus @md:flex-row @md:items-center @md:justify-between @md:gap-4'
/** A card's rows, parted by hairlines and level with its title and its foot. */
const ROWS = '-my-3 flex flex-col divide-y divide-v2-hairline'

/** The booking and its line, inside a row. */
function RowText({ id, booking, line }: { id: string; booking?: Booking; line: string }) {
  return (
    <>
      <span className="break-words text-[14px] font-medium leading-5 @md:shrink-0">
        {booking ? (
          <>
            {booking.buyer.name} · <span className="whitespace-nowrap">{booking.unit}</span>
          </>
        ) : (
          id
        )}
      </span>
      <span className="min-w-0 break-words text-pretty text-[13px] leading-[18px] text-v2-text-secondary @md:text-right">
        {line}
      </span>
    </>
  )
}

/** One booking and its line, linked to the case. */
function Row(props: { id: string; booking?: Booking; line: string }) {
  return (
    <div>
      <Link data-row="" to={`/bookings/${props.id}`} className={ROW}>
        <RowText {...props} />
      </Link>
    </div>
  )
}

/** Unconfirmed readings matched to bookings, such as a buyer message or banker email awaiting review. */
function WaitingReadingsCard({ bookings }: { bookings: Map<string, Booking> }) {
  const { snapshot } = useSnapshot()
  const waiting = readingsByBooking(snapshot)
  const extractions = new Map(snapshot?.extractions.map((extraction) => [extraction.messageId, extraction]))
  const items = [...(snapshot?.messages ?? [])]
    .sort((a, b) => b.sentAt.localeCompare(a.sentAt))
    .flatMap((message) => {
      const booking = bookings.get(message.bookingId)
      const extraction = extractions.get(message.id)
      if (!booking || !extraction || !waiting.has(message.bookingId)) return []
      const event = currentProposal(snapshot?.events ?? [], message.id, extraction)
      if (!event || (event.status !== 'provisional' && event.status !== 'disputed')) return []
      const document = event.document ? ` · ${DOCUMENT_LABELS[event.document]}` : ''
      const via = message.channel === 'email' ? ' · Email' : message.channel === 'whatsapp' ? ' · WhatsApp' : ''
      return [
        {
          id: event.id,
          booking,
          sender: `${message.senderName}${via}`,
          label: `${EXTRACTED_EVENT_LABELS[extraction.event.value]}${document}`
        }
      ]
    })
  if (items.length === 0) return null
  return (
    <CappedCard
      title="Waiting For Your Check"
      index={0}
      className="col-span-full"
      items={items}
      tour="ai-readings"
      row={({ id, booking, sender, label }) => (
        <div key={id} className="flex items-center justify-between gap-3 py-2.5">
          <div className="min-w-0">
            <p className="text-[14px] font-medium leading-5 text-v2-text">
              {booking.buyer.name} · <span className="whitespace-nowrap">{booking.unit}</span>
            </p>
            <p className="text-[13px] leading-[18px] text-v2-text-secondary">
              {sender} · {label}
            </p>
          </div>
          <Button asChild size="sm" variant="secondary" className="shrink-0">
            <Link
              data-row=""
              data-tour={id === items[0]?.id ? 'ai-review-reading' : undefined}
              to={`/bookings/${booking.id}?view=messages`}
            >
              Review Reading
            </Link>
          </Button>
        </div>
      )}
    />
  )
}

/** A card that shows its first rows, then the rest in place. Each row marks its control `data-row`. */
function CappedCard<T>({
  title,
  index,
  className,
  items,
  keep,
  tour,
  row
}: {
  title: string
  index: number
  className?: string
  items: T[]
  /** A row the person has open, shown even when newer ones push it past the limit. */
  keep?: (item: T) => boolean
  tour?: string
  row: (item: T) => ReactNode
}) {
  const [all, setAll] = useState(false)
  const list = useRef<HTMLDivElement>(null)
  // Show All goes away when pressed, so focus moves to the first row it opened.
  const showAll = () => {
    flushSync(() => setAll(true))
    list.current?.querySelectorAll<HTMLElement>('[data-row]')[BRIEF_LIMIT]?.focus()
  }
  const shown = all ? items : items.filter((item, i) => i < BRIEF_LIMIT || keep?.(item))
  return (
    <WidgetCard
      title={title}
      aria-label={title}
      meta={items.length}
      index={index}
      data-tour={tour}
      className={className}
      bodyClassName="@container"
      action={
        shown.length < items.length && (
          <Button type="button" size="sm" variant="link" className="-mr-1 h-8 shrink-0 px-1" onClick={showAll}>
            Show All
          </Button>
        )
      }
    >
      <div ref={list} className={ROWS}>
        {shown.map(row)}
      </div>
    </WidgetCard>
  )
}

/** The finished bank emails of bookings whose papers are all in. Nothing is sent or recorded from here. */
function ReadyRows({ ready, bookings }: { ready: ReadyEmail[]; bookings: Map<string, Booking> }) {
  // The first row starts open and stays the open one when a newer email arrives; `null` once the person closed it.
  const [picked, setPicked] = useState<string | null>(ready[0]?.bookingId ?? '')
  const gone = picked !== null && !ready.some((r) => r.bookingId === picked)
  const open = gone ? (ready[0]?.bookingId ?? '') : picked
  if (open !== picked) setPicked(open)
  if (ready.length === 0) return null
  return (
    <CappedCard
      title="Ready To Send"
      index={0}
      className="col-span-full"
      items={ready}
      keep={(r) => r.bookingId === open}
      row={({ bookingId, sentence, bank, banks, email, notAttached }) => {
        const shown = bookingId === open
        return (
          <div key={bookingId} className="flex flex-col">
            <button
              data-row=""
              type="button"
              aria-expanded={shown}
              onClick={() => setPicked(shown ? null : bookingId)}
              className={cn(ROW, 'text-left')}
            >
              <RowText
                id={bookingId}
                booking={bookings.get(bookingId)}
                line={!email ? sentence : banks > 1 ? `Goes to ${banks} banks` : `To ${bank}`}
              />
            </button>
            {shown && (
              <div className="flex flex-col items-start gap-3 pb-3">
                {email && (
                  <EmailFrame
                    draft={email}
                    notAttached={notAttached}
                    className="self-stretch"
                    bodyClassName="max-h-36 overflow-y-auto"
                  />
                )}
                <Button asChild size="sm" variant="outline">
                  <Link to={`/bookings/${bookingId}/flow?email=1`}>Check And Send</Link>
                </Button>
              </div>
            )}
          </div>
        )
      }}
    />
  )
}

/** What changed since the person last looked, the queue's most urgent first. */
function BriefCard({
  brief: { brief, failed, retry },
  queue
}: {
  brief: ReturnType<typeof useBrief>
  queue: NonNullable<ReturnType<typeof useQueue>>
}) {
  // A later read that failed keeps the brief already here; the next change reads it again.
  if (!brief)
    return failed ? (
      <div className={cn(CARD, 'flex flex-wrap content-start items-center gap-3 p-6 text-[14px]')}>
        <p className="text-v2-danger-fg">Could not load what changed.</p>
        <Button type="button" size="sm" variant="outline" onClick={retry}>
          Try Again
        </Button>
      </div>
    ) : (
      <Skeleton className="min-h-40 rounded-v2-lg" />
    )
  const urgency = new Map(queue.actions.map((a, i) => [a.bookingId, i]))
  const place = (id: string) => urgency.get(id) ?? urgency.size
  // The server sends newest first, and the sort keeps that order outside the queue.
  const rows = [...brief.rows].sort((a, b) => place(a.bookingId) - place(b.bookingId))
  return (
    <CappedCard
      title={brief.first ? 'Since Yesterday' : 'Since You Last Looked'}
      index={3}
      items={rows}
      row={(row) => (
        <Row key={row.bookingId} id={row.bookingId} booking={queue.bookings.get(row.bookingId)} line={row.line} />
      )}
    />
  )
}

/**
 * Today's cards: the bank emails ready to send, what changed and what needs the person. The last two sit side by side
 * where there is room, and the queue takes the whole width when nothing changed.
 */
export function QueueCards({
  brief,
  queue,
  queueFirst = false
}: {
  brief: ReturnType<typeof useBrief>
  queue: ReturnType<typeof useQueue>
  /** The panel is opened by the queue's own name, so it leads there. */
  queueFirst?: boolean
}) {
  const { error, refresh } = useSnapshot()

  if (!queue)
    return error ? (
      <div className={cn(CARD, 'flex flex-wrap items-center gap-3 p-6 text-[14px]')}>
        <p className="text-v2-danger-fg">Could not load your bookings.</p>
        <Button type="button" size="sm" variant="outline" onClick={() => void refresh()}>
          Try Again
        </Button>
      </div>
    ) : (
      <Skeleton className="h-40 shrink-0 rounded-v2-lg" />
    )

  const { actions, tasks, bookings } = queue
  const rows = [
    ...actions.slice(0, LIMIT).map((a) => ({ key: a.bookingId, id: a.bookingId, line: a.line })),
    ...tasks
      .slice(0, LIMIT)
      .map((t) => ({ key: t.id, id: t.bookingId, line: `${t.title} · Due ${formatDate(t.dueOn)}` }))
  ]
  const unchanged = brief.brief?.rows.length === 0
  const needsYou = (
    <WidgetCard
      title="Needs You Today"
      aria-label="Needs You Today"
      meta={actions.length + tasks.length}
      index={queueFirst ? 0 : 4}
      className={unchanged ? 'col-span-full' : undefined}
      bodyClassName="@container"
      action={(actions.length > LIMIT || tasks.length > LIMIT) && <WidgetLink to="/chase">View All</WidgetLink>}
    >
      {rows.length === 0 ? (
        <p className="v2-body text-v2-text-secondary">Nothing to act on today.</p>
      ) : (
        <div className={ROWS}>
          {rows.map((row) => (
            <Row key={row.key} id={row.id} booking={bookings.get(row.id)} line={row.line} />
          ))}
        </div>
      )}
    </WidgetCard>
  )
  return (
    <div className="@container" data-tour="ai-today-cards">
      <div className={cn('grid grid-cols-1 gap-4', !queueFirst && '@xl:grid-cols-2')}>
        {queueFirst && needsYou}
        <WaitingReadingsCard bookings={bookings} />
        <ReadyRows ready={brief.brief?.ready ?? []} bookings={bookings} />
        {!unchanged && <BriefCard brief={brief} queue={queue} />}
        {!queueFirst && needsYou}
      </div>
    </div>
  )
}
