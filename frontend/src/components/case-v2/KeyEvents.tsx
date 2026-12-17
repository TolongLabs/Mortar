import { useEffect, useState, type ReactNode } from 'react'
import { byOccurred, type CaseEvent, type EventKind, type LoanApplication } from '@mortar/core'
import { CalendarDays, CheckCircle2, FileText, Lock, PenLine, Send, Bookmark, XCircle } from 'lucide-react'
import { displayNote } from '@/components/bookings/MessagesPanel'
import { DOCUMENT_LABELS } from '@/components/bookings/labels'
import { formatDate } from '@/components/case/format'
import type { V2Tone } from '@/components/v2/Card'
import { documentFileUrl, fetchBookingDocuments, type BookingDocument } from '@/lib/api'
import { cn } from '@/lib/utils'

/** The steps that moved a case. Everything else stays in the full history. */
type KeyKind =
  | 'booked'
  | 'documents_received'
  | 'loan_submitted'
  | 'loan_approved'
  | 'loan_rejected'
  | 'spa_appointment_set'
  | 'spa_signed'
  | 'closed'

const KEY: Record<
  KeyKind,
  { title: string; word: string; tone: V2Tone; text: string; bg: string; Icon: typeof Bookmark }
> = {
  booked: {
    title: 'Booked',
    word: 'Booked',
    tone: 'neutral',
    text: 'text-v2-neutral-fg',
    bg: 'bg-v2-neutral-bg',
    Icon: Bookmark
  },
  documents_received: {
    title: 'Documents Received',
    word: 'Papers',
    tone: 'info',
    text: 'text-v2-info-fg',
    bg: 'bg-v2-info-bg',
    Icon: FileText
  },
  loan_submitted: {
    title: 'Loan Application Sent To Bank',
    word: 'Sent To Bank',
    tone: 'info',
    text: 'text-v2-link',
    bg: 'bg-v2-tint-lavender',
    Icon: Send
  },
  loan_approved: {
    title: 'Loan Approved',
    word: 'Approved',
    tone: 'positive',
    text: 'text-v2-positive-fg',
    bg: 'bg-v2-positive-bg',
    Icon: CheckCircle2
  },
  loan_rejected: {
    title: 'Loan Rejected',
    word: 'Rejected',
    tone: 'danger',
    text: 'text-v2-danger-fg',
    bg: 'bg-v2-danger-bg',
    Icon: XCircle
  },
  spa_appointment_set: {
    title: 'SPA Appointment Set',
    word: 'SPA Appointment',
    tone: 'info',
    text: 'text-v2-info-fg',
    bg: 'bg-v2-info-bg',
    Icon: CalendarDays
  },
  spa_signed: {
    title: 'SPA Signed',
    word: 'SPA Signed',
    tone: 'positive',
    text: 'text-v2-positive-fg',
    bg: 'bg-v2-positive-bg',
    Icon: PenLine
  },
  closed: {
    title: 'Case Closed',
    word: 'Closed',
    tone: 'neutral',
    text: 'text-v2-neutral-fg',
    bg: 'bg-v2-neutral-bg',
    Icon: Lock
  }
}
const KEY_ORDER = Object.keys(KEY) as KeyKind[]

const KIND_OF: Partial<Record<EventKind, KeyKind>> = {
  booked: 'booked',
  documents_received: 'documents_received',
  loan_submitted: 'loan_submitted',
  loan_approved: 'loan_approved',
  loan_rejected: 'loan_rejected',
  spa_appointment_set: 'spa_appointment_set',
  spa_signed: 'spa_signed',
  cancelled: 'closed',
  lapsed: 'closed'
}

type Item = { id: string; kind: KeyKind; at: string; events: CaseEvent[] }

/** Only confirmed key events, newest first. Papers received are one row listing each paper. */
export function keyItems(events: CaseEvent[]): Item[] {
  const items: Item[] = []
  const papers: CaseEvent[] = []
  for (const event of events) {
    const kind = event.status === 'confirmed' ? KIND_OF[event.kind] : undefined
    if (!kind) continue
    if (kind === 'documents_received') papers.push(event)
    else items.push({ id: event.id, kind, at: event.occurredAt, events: [event] })
  }
  if (papers.length > 0) {
    const sorted = [...papers].sort((a, b) => byOccurred(b, a))
    items.push({ id: sorted[0].id, kind: 'documents_received', at: sorted[0].occurredAt, events: sorted })
  }
  return items.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id.localeCompare(a.id))
}

function KeyRow({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] leading-4 text-v2-text-secondary">{children}</span>
  )
}

/** The key: one quiet row of small icon and word pairs, no box. */
function Legend() {
  return (
    <ul aria-label="Key" className="flex flex-wrap gap-x-4 gap-y-1.5">
      {KEY_ORDER.map((kind) => {
        const { word, text, Icon } = KEY[kind]
        return (
          <li key={kind}>
            <KeyRow>
              <Icon aria-hidden="true" className={cn('size-3.5 shrink-0', text)} />
              {word}
            </KeyRow>
          </li>
        )
      })}
    </ul>
  )
}

function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3 text-[13px] leading-5">
      <dt className="w-20 shrink-0 text-v2-text-muted">{label}</dt>
      <dd className="min-w-0 font-medium wrap-anywhere">{children}</dd>
    </div>
  )
}

function Row({
  item,
  applications,
  documents
}: {
  item: Item
  applications: LoanApplication[]
  documents: BookingDocument[]
}) {
  const { title, word, bg, text, Icon } = KEY[item.kind]
  const event = item.events[0]
  const bank = applications.find((a) => a.id === event.applicationId)?.bank
  const note = event.note ? displayNote(event.note) : ''
  const letter =
    item.kind === 'loan_approved'
      ? documents.find((d) => d.eventId === event.id && d.canOpen && d.outcome !== 'removed')
      : undefined
  const fold = item.kind === 'documents_received' || item.kind === 'loan_approved'
  const summary = (
    <>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <strong className="text-[15px] leading-5 font-semibold">{title}</strong>
        <span className="sr-only">{word}</span>
      </span>
      <span className="block text-[13px] leading-5 text-v2-text-secondary">
        {item.kind === 'documents_received'
          ? `${item.events.length} ${item.events.length === 1 ? 'paper' : 'papers'}`
          : (bank ?? (item.kind === 'booked' ? '' : note))}
      </span>
    </>
  )
  return (
    <li className="group grid grid-cols-[var(--dc,0px)_32px_minmax(0,1fr)] sm:[--dc:104px]">
      <time
        dateTime={item.at}
        className="col-start-1 row-span-2 row-start-1 hidden pr-3 pt-0.5 text-[12px] leading-4 text-v2-text-muted tabular-nums sm:block"
      >
        <b className="block text-[14px] leading-5 font-semibold text-v2-text">{formatDate(item.at.slice(0, 10))}</b>
        {item.at.slice(11, 16)}
      </time>
      <span aria-hidden="true" className="relative col-start-2 row-span-2 row-start-1 flex justify-center">
        <span className="absolute top-8 bottom-[-4px] w-px bg-v2-hairline group-last:hidden" />
        <span className={cn('relative grid size-8 place-items-center rounded-full', bg, text)}>
          <Icon className="size-4" />
        </span>
      </span>
      <div className="col-start-3 row-span-2 row-start-1 min-w-0 pb-5 pl-3">
        <time
          dateTime={item.at}
          className="block pb-0.5 text-[12px] leading-4 text-v2-text-muted tabular-nums sm:hidden"
        >
          {formatDate(item.at.slice(0, 10))} · {item.at.slice(11, 16)}
        </time>
        {fold ? (
          <details className="group/fold">
            <summary className="flex min-h-8 cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
              <span className="min-w-0">{summary}</span>
              <span
                aria-hidden="true"
                className="mr-1 size-2 shrink-0 rotate-45 border-r-2 border-b-2 border-v2-text-secondary transition-transform group-open/fold:-rotate-[135deg]"
              />
            </summary>
            <div className="mt-2 grid gap-2 rounded-v2-md bg-v2-surface-muted p-3">
              {item.kind === 'documents_received' ? (
                <ul className="grid gap-1 text-[13px] leading-5">
                  {item.events.map((e) => (
                    <li key={e.id} className="flex justify-between gap-3">
                      <span>{e.document ? DOCUMENT_LABELS[e.document] : 'A paper'}</span>
                      <time dateTime={e.occurredAt} className="text-v2-text-muted tabular-nums">
                        {formatDate(e.occurredAt.slice(0, 10))}
                      </time>
                    </li>
                  ))}
                </ul>
              ) : (
                <dl className="grid gap-1">
                  <Detail label="Bank">{bank ?? 'Not recorded'}</Detail>
                  <Detail label="Approved">{formatDate(event.occurredAt.slice(0, 10))}</Detail>
                  {note && <Detail label="Note">{note}</Detail>}
                </dl>
              )}
              {letter && (
                <a
                  href={documentFileUrl(letter.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="justify-self-start text-sm font-medium text-v2-link hover:underline"
                >
                  View Document
                </a>
              )}
            </div>
          </details>
        ) : (
          <div className="min-h-8">{summary}</div>
        )}
      </div>
    </li>
  )
}

export function KeyEvents({
  bookingId,
  items,
  applications
}: {
  bookingId: string
  items: Item[]
  applications: LoanApplication[]
}) {
  const [loaded, setLoaded] = useState<{ id: string; documents: BookingDocument[] } | null>(null)
  const wants = items.some((i) => i.kind === 'loan_approved')
  useEffect(() => {
    if (!wants) return
    let current = true
    fetchBookingDocuments(bookingId)
      .then((r) => current && setLoaded({ id: bookingId, documents: r.documents }))
      .catch(() => undefined)
    return () => {
      current = false
    }
  }, [bookingId, wants, items.length])
  const documents = loaded?.id === bookingId ? loaded.documents : []
  return (
    <div className="grid gap-4">
      <Legend />
      <ol aria-label="Key Events">
        {items.map((item) => (
          <Row key={item.id} item={item} applications={applications} documents={documents} />
        ))}
      </ol>
    </div>
  )
}
