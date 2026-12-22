/** The brief Today opens with: what changed on the person's own bookings since they last looked. */
import { byOccurred, DOCUMENT_LABELS } from './sim/cases'
import { summarizeCases, todayInMalaysia } from './sim'
import { listOf } from './nextAction'
import { PASS_DESK_LABELS } from './passTo'
import { usualPapers } from './usualPapers'
import type { CaseEvent, DocumentKind, EventKind, IsoDateTime, Snapshot } from './types'

export const EVENT_KIND_LABELS: Record<EventKind, string> = {
  booked: 'Booked',
  buyer_contacted: 'Buyer Contacted',
  buyer_hesitant: 'Buyer Hesitant',
  buyer_withdrew: 'Buyer Withdrew',
  cancelled: 'Cancelled',
  lapsed: 'Lapsed',
  loan_submitted: 'Loan Submitted',
  documents_requested: 'Documents Requested',
  documents_received: 'Documents Received',
  valuation_shortfall: 'Valuation Shortfall',
  loan_approved: 'Loan Approved',
  loan_rejected: 'Loan Rejected',
  loan_agreement_signed: 'Loan Agreement Signed',
  disbursed: 'Disbursed',
  spa_appointment_set: 'SPA Appointment Set',
  spa_signed: 'SPA Signed',
  passed_to: 'Passed To'
}

export interface BriefRow {
  bookingId: string
  line: string
  /** When the newest change on the booking was recorded. */
  at: IsoDateTime
}

export interface Brief {
  /** The person's first visit, so the brief reaches back to yesterday. */
  first: boolean
  rows: BriefRow[]
}

export function startOfYesterday(now: Date): Date {
  return new Date(Date.parse(`${todayInMalaysia(now)}T00:00:00+08:00`) - 86_400_000)
}

/**
 * One row for each booking with a confirmed event recorded after `since`, newest first. The caller
 * passes the snapshot already scoped to the person.
 */
export function briefRows(snapshot: Snapshot, since: Date, now: Date): BriefRow[] {
  const changed = new Map<string, CaseEvent[]>()
  for (const e of [...snapshot.events].sort(byOccurred)) {
    const recorded = Date.parse(e.recordedAt)
    if (e.status !== 'confirmed' || recorded <= since.getTime()) continue
    // Demo data holds events stamped later the same day: they have not happened yet.
    if (recorded > now.getTime() || Date.parse(e.occurredAt) > now.getTime()) continue
    changed.set(e.bookingId, [...(changed.get(e.bookingId) ?? []), e])
  }
  const summaries = new Map(summarizeCases(snapshot, snapshot.meta.referenceDate).map((s) => [s.bookingId, s]))
  return snapshot.bookings
    .flatMap((booking): BriefRow[] => {
      const events = changed.get(booking.id)
      if (!events) return []
      // What is missing is read as the booking's own page reads it, so the two never disagree.
      const papers = usualPapers(
        booking,
        summaries.get(booking.id)!,
        snapshot.events.filter((e) => e.bookingId === booking.id)
      )
      const needed = papers.filter((p) => p.state === 'needed').map((p) => p.document)
      const received = new Set<DocumentKind>()
      const requested = new Set<DocumentKind>()
      const labels = new Set<string>()
      for (const e of events) {
        // Oldest first, so the last word on a paper stands: one asked for again is not in.
        if (e.kind === 'documents_received' && e.document) {
          requested.delete(e.document)
          received.add(e.document)
        } else if (e.kind === 'documents_requested' && e.document) {
          received.delete(e.document)
          requested.add(e.document)
        } else if (e.kind === 'passed_to' && e.targetDesk)
          labels.add(`${EVENT_KIND_LABELS[e.kind]} ${PASS_DESK_LABELS[e.targetDesk]}`)
        else labels.add(EVENT_KIND_LABELS[e.kind])
      }
      // Named papers say it already.
      if (received.size > 0) labels.delete(EVENT_KIND_LABELS.documents_received)
      if (requested.size > 0) labels.delete(EVENT_KIND_LABELS.documents_requested)
      const names = (documents: Iterable<DocumentKind>) => listOf([...documents].map((d) => DOCUMENT_LABELS[d]))
      if (received.size > 0) labels.add(`${names(received)} received`)
      if (requested.size > 0) labels.add(`${names(requested)} requested`)
      const rest = needed.filter((d) => !requested.has(d) && !received.has(d))
      const missing = received.size > 0 && rest.length > 0 ? ` ${names(rest)} still missing.` : ''
      const at = events.map((e) => e.recordedAt).reduce((a, b) => (Date.parse(b) > Date.parse(a) ? b : a))
      return [{ bookingId: booking.id, line: `${[...labels].join('; ')}.${missing}`, at }]
    })
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.bookingId.localeCompare(b.bookingId))
}
