/**
 * What Happened: the booking's story as one joined line of icons, newest first. A row opens in place, one at a time,
 * and a row that arrived since this person last looked is lit for the whole visit. It shows as many whole rows as fit;
 * See All holds the rest.
 */
import { useEffect, useId, useState, type ReactNode } from 'react'
import {
  Bookmark,
  CalendarDays,
  CheckCircle2,
  FileText,
  Lock,
  Mail,
  MessageCircle,
  PenLine,
  Send,
  XCircle
} from 'lucide-react'
import type { LoanApplication } from '@mortar/core'
import { DOCUMENT_LABELS } from '@/components/bookings/labels'
import { displayNote } from '@/components/bookings/MessagesPanel'
import { formatDate } from '@/components/case/format'
import { useFitItems } from '@/components/overview/useFitRows'
import { Button } from '@/components/ui/button'
import { Fold, FoldChevron } from '@/components/ui/fold'
import { CARD } from '@/components/v2/Card'
import { documentFileUrl, fetchBookingDocuments, type BookingDocument } from '@/lib/api'
import { cn } from '@/lib/utils'
import type { HappenedItem, HappenedKind } from './happened'

const LOOK: Record<HappenedKind, { Icon: typeof Bookmark; tone: string }> = {
  booked: { Icon: Bookmark, tone: 'bg-v2-neutral-bg text-v2-neutral-fg' },
  papers: { Icon: FileText, tone: 'bg-v2-info-bg text-v2-info-fg' },
  requested: { Icon: FileText, tone: 'bg-v2-warning-bg text-v2-warning-fg' },
  sent: { Icon: Send, tone: 'bg-v2-info-bg text-v2-info-fg' },
  approved: { Icon: CheckCircle2, tone: 'bg-v2-positive-bg text-v2-positive-fg' },
  rejected: { Icon: XCircle, tone: 'bg-v2-danger-bg text-v2-danger-fg' },
  shortfall: { Icon: XCircle, tone: 'bg-v2-warning-bg text-v2-warning-fg' },
  appointment: { Icon: CalendarDays, tone: 'bg-v2-info-bg text-v2-info-fg' },
  signed: { Icon: PenLine, tone: 'bg-v2-signed-bg text-v2-signed-fg' },
  closed: { Icon: Lock, tone: 'bg-v2-neutral-bg text-v2-neutral-fg' },
  message: { Icon: MessageCircle, tone: 'bg-v2-info-bg text-v2-info-fg' }
}

const MONTH_DAY = (at: string) => formatDate(at.slice(0, 10)).replace(/ \d{4}$/, '')
const when = (at: string, today: string) => (at.slice(0, 10) === today ? `Today, ${at.slice(11, 16)}` : MONTH_DAY(at))

/** The files behind these steps, read once one of them can show a document. */
function useDocuments(bookingId: string, wanted: string) {
  const [read, setRead] = useState<{ key: string; documents: BookingDocument[] | null } | null>(null)
  const [retry, setRetry] = useState(0)
  const key = `${bookingId}|${wanted}`
  useEffect(() => {
    if (!wanted) return
    let current = true
    fetchBookingDocuments(bookingId)
      .then((r) => current && setRead({ key, documents: r.documents }))
      .catch(() => current && setRead({ key, documents: null }))
    return () => {
      current = false
    }
  }, [bookingId, wanted, key, retry])
  const mine = read?.key === key ? read : null
  return { documents: mine?.documents ?? [], failed: mine?.documents === null, retry: () => setRetry((n) => n + 1) }
}

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <dt className="w-20 shrink-0 text-v2-text-muted">{label}</dt>
      <dd className="min-w-0 font-medium wrap-anywhere">{children}</dd>
    </div>
  )
}

/** What a row holds beyond its title, or null when there is nothing more to show, so it does not open. */
function detailOf(
  item: HappenedItem,
  applications: LoanApplication[],
  files: ReturnType<typeof useDocuments>
): ReactNode {
  const event = item.events[0]
  if (item.kind === 'booked') return null
  if (item.message)
    return (
      <figure className="grid gap-1">
        <blockquote className="text-[14px] leading-5 wrap-anywhere">{item.message.body}</blockquote>
        <figcaption className="text-[12px] leading-4 text-v2-text-secondary">
          {[item.message.senderName, event?.verifiedBy && `Confirmed by ${event.verifiedBy}`]
            .filter(Boolean)
            .join(' · ')}
        </figcaption>
      </figure>
    )
  if (!event) return null
  if (item.kind === 'papers')
    return (
      <ul className="grid grid-cols-1 gap-x-8 gap-y-1 @min-[520px]/happened:grid-cols-2">
        {item.events.map((e) => (
          <li key={e.id} className="flex justify-between gap-3">
            <span className="min-w-0">{e.document ? DOCUMENT_LABELS[e.document] : 'A paper'}</span>
            <time dateTime={e.occurredAt} className="shrink-0 text-v2-text-muted tabular-nums">
              {MONTH_DAY(e.occurredAt)}
            </time>
          </li>
        ))}
      </ul>
    )
  const application = applications.find((a) => a.id === event.applicationId)
  const note = event.note ? displayNote(event.note) : ''
  const file = files.documents.find((d) => d.eventId === event.id && d.canOpen && d.outcome !== 'removed')
  const document = item.kind === 'approved' || item.kind === 'signed'
  if (!application && !note && !file && !(document && files.failed)) return null
  return (
    <div className="grid gap-2">
      <dl className="grid gap-1">
        {application && <Line label="Bank">{application.bank}</Line>}
        {application?.banker && <Line label="Banker">{application.banker}</Line>}
        {note && <Line label="Note">{note}</Line>}
      </dl>
      {file ? (
        <a
          href={documentFileUrl(file.id)}
          target="_blank"
          rel="noreferrer"
          className="justify-self-start font-medium text-v2-link hover:underline"
        >
          View Document
        </a>
      ) : document && files.failed ? (
        <div className="flex flex-wrap items-center gap-x-3">
          <p className="text-v2-text-secondary">Could Not Load The Document.</p>
          <Button type="button" variant="ghost" size="sm" onClick={files.retry}>
            Try Again
          </Button>
        </div>
      ) : null}
    </div>
  )
}

function Row({
  item,
  today,
  open,
  hidden,
  onToggle,
  children
}: {
  item: HappenedItem
  today: string
  open: boolean
  hidden: boolean
  onToggle: () => void
  children: ReactNode
}) {
  const id = useId()
  const { tone, Icon: Base } = LOOK[item.kind]
  const Icon = item.kind === 'message' && item.message?.channel === 'email' ? Mail : Base
  const opens = children !== null
  const line = (
    <>
      <span
        aria-hidden="true"
        className={cn(
          'relative z-10 grid size-7 shrink-0 place-items-center rounded-full',
          item.isNew ? 'bg-v2-data-purple text-v2-surface' : tone
        )}
      >
        <Icon className="size-3.5" />
      </span>
      <span className="flex min-w-0 flex-1 items-baseline gap-x-3">
        <span className="truncate text-[14px] leading-5 font-medium">{item.title}</span>
        {item.detail && (
          <span className="hidden min-w-0 truncate text-[13px] text-v2-text-secondary @min-[440px]/happened:block">
            {item.detail}
          </span>
        )}
      </span>
      {item.isNew && (
        <span className="shrink-0 rounded-full bg-v2-surface px-2.5 py-1 text-[12px] leading-4 font-medium text-v2-link">
          New
        </span>
      )}
      <time dateTime={item.at} className="shrink-0 text-[13px] text-v2-text-secondary tabular-nums">
        {when(item.at, today)}
      </time>
      {opens ? (
        <FoldChevron open={open} className="size-3.5 text-v2-text-muted" />
      ) : (
        <span aria-hidden="true" className="size-3.5 shrink-0" />
      )}
    </>
  )
  const row = cn(
    'flex min-h-11 w-full items-center gap-3 rounded-v2-md px-3 py-1.5 text-left',
    item.isNew && 'bg-v2-tint-lavender'
  )
  return (
    <li hidden={hidden} data-new={item.isNew || undefined} className="group relative">
      {/* The joining line, behind the icons: it stretches past an open row to the next step. */}
      <span
        aria-hidden="true"
        className="absolute top-0 bottom-0 left-[25px] z-[1] w-px bg-v2-strong group-first:top-1/2 group-last:bottom-1/2 group-only:hidden"
      />
      {opens ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={onToggle}
          className={cn(
            row,
            'outline-none transition-colors duration-[var(--motion-fast)] focus-visible:ring-2 focus-visible:ring-v2-focus focus-visible:ring-inset',
            !item.isNew && 'hover:bg-v2-hover'
          )}
        >
          {line}
        </button>
      ) : (
        <div className={row}>{line}</div>
      )}
      {opens && (
        <Fold open={open} id={id}>
          <div className="pt-1 pr-3 pb-2.5 pl-[52px]">
            <div className="rounded-v2-md bg-v2-surface-muted px-4 py-3 text-[13px] leading-5">{children}</div>
          </div>
        </Fold>
      )}
    </li>
  )
}

export function WhatHappened({
  bookingId,
  items,
  applications,
  today,
  onAll,
  add,
  className
}: {
  bookingId: string
  items: HappenedItem[]
  applications: LoanApplication[]
  today: string
  /** Opens Case History, which holds every message and update. */
  onAll?: () => void
  /** The Add Update menu, absent on a finished booking. */
  add?: ReactNode
  className?: string
}) {
  const [open, setOpen] = useState<string | null>(null)
  const files = useDocuments(
    bookingId,
    items
      .filter((item) => item.kind === 'approved' || item.kind === 'signed')
      .map((item) => item.id)
      .join(',')
  )
  const {
    list: { ref: listRef },
    shown
  } = useFitItems<HTMLOListElement>(items.length)
  const opened = items.some((item) => item.id === open)
  return (
    <section
      aria-label="What Happened"
      data-tour="case-timeline"
      className={cn(
        CARD,
        '@container/happened flex min-h-0 min-w-0 flex-col px-3 pt-4 pb-3 @max-[440px]:px-1',
        className
      )}
    >
      <header className="flex shrink-0 items-center justify-between gap-2 px-3 pb-2">
        <h2 className="case-list-title min-w-0 truncate text-[17px] leading-6 font-medium tracking-[-0.01em]">
          What Happened
        </h2>
        <div className="flex shrink-0 items-center gap-2">
          {onAll && (
            <Button type="button" variant="secondary" size="sm" data-tour="case-see-all" onClick={onAll}>
              See All
            </Button>
          )}
          {add}
        </div>
      </header>
      {/* With a row open the list may be taller than its card, and scrolls inside it. */}
      <div className={cn('relative min-h-0 flex-1', opened ? 'case-rows overflow-y-auto' : 'overflow-hidden')}>
        {items.length === 0 ? (
          <p className="px-3 text-[15px] text-v2-text-secondary">Nothing has happened yet.</p>
        ) : (
          <ol ref={listRef} aria-label="What Happened" className="relative">
            {items.map((item, index) => (
              <Row
                key={item.id}
                item={item}
                today={today}
                hidden={!opened && index >= Math.max(1, shown)}
                open={open === item.id}
                onToggle={() => setOpen(open === item.id ? null : item.id)}
              >
                {detailOf(item, applications, files)}
              </Row>
            ))}
          </ol>
        )}
      </div>
    </section>
  )
}
