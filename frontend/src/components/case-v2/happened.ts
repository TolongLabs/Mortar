import type { CaseEvent, DocumentKind, EventKind, LoanApplication, Message } from '@mortar/core'
import { DOCUMENT_LABELS } from '@/components/bookings/labels'
import { isNew } from './caseVisits'

export type HappenedKind =
  | 'booked'
  | 'shortfall'
  | 'papers'
  | 'requested'
  | 'sent'
  | 'approved'
  | 'rejected'
  | 'appointment'
  | 'signed'
  | 'closed'
  | 'message'

export type HappenedItem = {
  id: string
  kind: HappenedKind
  title: string
  /** The quiet words beside the title: the bank, or how a message came. */
  detail: string
  /** When it happened, which orders the list. */
  at: string
  /** When Mortar got it, which decides whether it is new to this person. */
  arrivedAt: string
  events: CaseEvent[]
  /** The message itself, or the one a confirmed step was read from. */
  message?: Message
  isNew: boolean
}

const KIND_OF: Partial<Record<EventKind, HappenedKind>> = {
  booked: 'booked',
  documents_received: 'papers',
  documents_requested: 'requested',
  loan_submitted: 'sent',
  loan_approved: 'approved',
  loan_rejected: 'rejected',
  valuation_shortfall: 'shortfall',
  spa_appointment_set: 'appointment',
  spa_signed: 'signed',
  cancelled: 'closed',
  lapsed: 'closed'
}

const CHANNEL: Record<string, string> = { email: 'Email', whatsapp: 'WhatsApp' }
const paper = (document: DocumentKind | null | undefined) => (document ? DOCUMENT_LABELS[document] : 'Paper')

function titleOf(kind: HappenedKind, events: CaseEvent[], bank: string | undefined): string {
  switch (kind) {
    case 'papers':
      return events.length === 1 ? `${paper(events[0]!.document)} Received` : `${events.length} Papers Received`
    case 'requested':
      return `${paper(events[0]!.document)} Requested`
    case 'sent':
      return `Sent To ${bank ?? 'The Bank'}`
    case 'approved':
      return 'Loan Approved'
    case 'rejected':
      return 'Loan Rejected'
    case 'shortfall':
      return 'Bank Valued The Unit Too Low'
    case 'appointment':
      return 'Signing Date Set'
    case 'signed':
      return 'SPA Signed'
    case 'closed':
      return events[0]!.kind === 'lapsed' ? 'Booking Lapsed' : 'Booking Cancelled'
    default:
      return 'Booked'
  }
}

/**
 * The booking's story, newest first: the confirmed steps that moved it, with papers that arrived on one day as one
 * row, and an incoming message while it is new or waits for a check. After that the step it led to stands for it, and
 * Case History keeps every message.
 */
export function happened({
  events,
  messages,
  applications,
  waiting,
  since,
  firstLook = false,
  viewer
}: {
  events: CaseEvent[]
  messages: Message[]
  applications: LoanApplication[]
  /** Messages whose reading waits for a person. */
  waiting: ReadonlySet<string>
  since: string
  /** They never opened this booking before: only the latest step is lit, or a busy day would light every row. */
  firstLook?: boolean
  /** The person looking: what they did themselves is never news to them. */
  viewer: string
}): HappenedItem[] {
  const items: HappenedItem[] = []
  const papers = new Map<string, CaseEvent[]>()
  const settled = new Set(events.filter((e) => e.status === 'confirmed' && e.messageId).map((e) => e.messageId!))
  const byId = new Map(messages.map((message) => [message.id, message]))
  const news = (list: CaseEvent[]) =>
    list.some((e) => isNew(e.recordedAt, since) && (e.verifiedBy ?? e.reportedBy) !== viewer)
  const push = (kind: HappenedKind, list: CaseEvent[], id: string) => {
    const bank = applications.find((a) => a.id === list[0]!.applicationId)?.bank
    items.push({
      id,
      kind,
      title: titleOf(kind, list, bank),
      detail:
        kind === 'requested' || kind === 'approved' || kind === 'rejected' || kind === 'shortfall' ? (bank ?? '') : '',
      at: list[0]!.occurredAt,
      arrivedAt: list.map((e) => e.recordedAt).sort((a, b) => Date.parse(b) - Date.parse(a))[0]!,
      events: list,
      message: list.length === 1 && list[0]!.messageId ? byId.get(list[0]!.messageId) : undefined,
      isNew: news(list)
    })
  }
  for (const event of events) {
    const kind = event.status === 'confirmed' ? KIND_OF[event.kind] : undefined
    if (!kind) continue
    if (kind !== 'papers') push(kind, [event], event.id)
    else {
      const day = event.occurredAt.slice(0, 10)
      papers.set(day, [...(papers.get(day) ?? []), event])
    }
  }
  for (const [day, list] of papers)
    push(
      'papers',
      list.sort((a, b) => Date.parse(b.occurredAt) - Date.parse(a.occurredAt)),
      `papers-${day}`
    )
  for (const message of messages) {
    if (message.senderRole !== 'buyer' && message.senderRole !== 'banker' && message.senderRole !== 'solicitor')
      continue
    if (settled.has(message.id)) continue
    const lit = isNew(message.sentAt, since)
    if (!lit && !waiting.has(message.id)) continue
    const channel = CHANNEL[message.channel ?? '']
    items.push({
      id: message.id,
      kind: 'message',
      title: `${channel === 'Email' ? 'Email' : 'Message'} From ${message.senderName}`,
      detail: channel === 'WhatsApp' ? 'WhatsApp' : '',
      at: message.sentAt,
      arrivedAt: message.sentAt,
      events: [],
      message,
      isNew: lit
    })
  }
  // The booking is where the story starts, so a step recorded with the same time, or an earlier one, never sits below it.
  const start = (item: HappenedItem) => Number(item.kind === 'booked')
  items.sort(
    (a, b) =>
      start(a) - start(b) || Date.parse(b.at) - Date.parse(a.at) || Date.parse(b.arrivedAt) - Date.parse(a.arrivedAt)
  )
  return firstLook ? items.map((item, index) => (index === 0 ? item : { ...item, isNew: false })) : items
}
