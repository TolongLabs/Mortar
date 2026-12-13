/**
 * Case history: every event on the case, newest first: what happened, who
 * reported it, who verified it and where it stands. Provisional Jev proposals
 * become confirmed here when a reviewer accepts them. A note that is only Jev's
 * own confidence reads as the words a person uses for it, never as a
 * percentage. On the case page it is embedded in the History view, every entry
 * shown with notes in full; elsewhere the table waits behind "Show Full
 * History (N)".
 */

import { useState } from 'react'
import { byOccurred, type CaseEvent, type CaseSummary } from '@mortar/core'
import { EvidencePill } from '@/components/case/EvidencePill'
import { DOCUMENT_LABELS, EVENT_KIND_LABELS, formatDateTime } from './labels'
import { displayNote } from './MessagesPanel'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'

/** The AI's events were stored under its engine name; people see it as Mortar AI. */
const reporterName = (name: string) => (name === 'Jev' ? 'Mortar AI' : name)

const TRACK_LABELS: Record<CaseEvent['track'], string> = {
  sales: 'Sales',
  loan: 'Loan',
  legal: 'Legal'
}

/** The demo's own history and the story fixtures read the same to staff: Demo. */
const SOURCE_LABELS: Record<CaseEvent['source'], string> = {
  generator: 'Demo',
  story: 'Demo',
  staff: 'Staff',
  jev: 'Mortar AI',
  document: 'Document'
}

export function EvidenceLog({
  events,
  applications = [],
  embedded = false
}: {
  events: CaseEvent[]
  /** Resolves each event's application to its bank, named beside the event. */
  applications?: CaseSummary['applications']
  /** Inside the History view: no card or toggle, every entry shown, notes in full. */
  embedded?: boolean
}) {
  const [open, setOpen] = useState(false)
  // The case rules' order, reversed: equal times list the later entry first.
  const sorted = [...events].sort((a, b) => byOccurred(b, a))
  if (embedded) return <HistoryEntries events={sorted} applications={applications} />
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-4">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.08em] text-v2-text-muted">Case History</h2>
          {sorted.length > 0 && (
            <Button
              variant="ghost"
              size="sm"
              className="h-6 px-2 text-[13px] text-v2-text-muted"
              aria-expanded={open}
              aria-controls="case-history-table"
              onClick={() => setOpen((was) => !was)}
            >
              {open ? 'Hide Full History' : `Show Full History (${sorted.length})`}
            </Button>
          )}
        </div>
        {sorted.length === 0 ? (
          <p className="text-sm text-v2-text-muted">No Updates Yet.</p>
        ) : (
          open && <EvidenceTable events={sorted} applications={applications} />
        )}
      </CardContent>
    </Card>
  )
}

/**
 * The history table, newest first: when it happened and when Mortar learned of
 * it, track, event, note, reporter, verifier, source and status. Both dates
 * show because a month-end cut-off needs both: an SPA signed on the 30th but
 * recorded on the 3rd changes the earlier month after the fact.
 */
function EvidenceTable({ events, applications }: { events: CaseEvent[]; applications: CaseSummary['applications'] }) {
  const bankById = new Map(applications.map((a) => [a.id, a.bank]))
  return (
    <Table id="case-history-table">
      <TableHeader>
        <TableRow>
          <TableHead>Occurred On</TableHead>
          <TableHead>Recorded On</TableHead>
          <TableHead>Track</TableHead>
          <TableHead>Event</TableHead>
          <TableHead>Note</TableHead>
          <TableHead>Reported By</TableHead>
          <TableHead>Verified By</TableHead>
          <TableHead>Source</TableHead>
          <TableHead>Status</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {events.map((event) => (
          <TableRow key={event.id}>
            <TableCell className="whitespace-nowrap text-[13px] tabular-nums">
              {formatDateTime(event.occurredAt)}
            </TableCell>
            <TableCell className="whitespace-nowrap text-[13px] tabular-nums text-v2-text-muted">
              {formatDateTime(event.recordedAt)}
            </TableCell>
            <TableCell className="text-[13px]">{TRACK_LABELS[event.track]}</TableCell>
            <TableCell>
              {event.applicationId && bankById.has(event.applicationId) && (
                <span className="text-sm font-medium">{bankById.get(event.applicationId)} · </span>
              )}
              <span className="text-sm font-medium">{EVENT_KIND_LABELS[event.kind]}</span>
              {event.document && (
                <span className="text-[13px] text-v2-text-muted"> · {DOCUMENT_LABELS[event.document]}</span>
              )}
            </TableCell>
            <TableCell className="max-w-72 truncate text-[13px] text-v2-text-secondary">
              {event.note ? displayNote(event.note) : '—'}
            </TableCell>
            <TableCell className="text-[13px]">{reporterName(event.reportedBy)}</TableCell>
            <TableCell className="text-[13px]">{event.verifiedBy ?? '—'}</TableCell>
            <TableCell>
              <Badge variant="secondary">{SOURCE_LABELS[event.source]}</Badge>
            </TableCell>
            <TableCell>
              <EvidencePill status={event.status} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

const META = 'text-[12px] leading-4 text-v2-text-muted'
const LINE = 'text-[13px] leading-[18px]'
/** Under `sm` a row stacks; the roles keep it a table for a screen reader. */
const ROW =
  'grid gap-x-4 gap-y-2 border-b border-v2-hairline py-3 last:border-0 sm:grid-cols-[12rem_minmax(0,1fr)_10rem_6.5rem]'

/**
 * The History view, newest first. Every entry has one shape: when it happened
 * and when Mortar learned of it, what changed, who reported and confirmed it,
 * and where it stands. Notes are shown whole.
 */
function HistoryEntries({ events, applications }: { events: CaseEvent[]; applications: CaseSummary['applications'] }) {
  const bankById = new Map(applications.map((a) => [a.id, a.bank]))
  return (
    <table role="table" className="block w-full text-left">
      <thead role="rowgroup" className="sticky top-0 z-10 block bg-v2-surface max-sm:sr-only">
        <tr role="row" className={ROW + ' py-2'}>
          {['When', 'Update', 'Who', 'Status'].map((label) => (
            <th
              key={label}
              role="columnheader"
              scope="col"
              className="text-[12px] font-medium leading-4 text-v2-text-muted"
            >
              {label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="block">
        {events.map((event) => {
          const bank = event.applicationId ? bankById.get(event.applicationId) : undefined
          return (
            <tr role="row" key={event.id} className={ROW}>
              <td role="cell" className="min-w-0 tabular-nums">
                <p className={LINE + ' text-v2-text'}>{formatDateTime(event.occurredAt)}</p>
                <p className={META}>Recorded {formatDateTime(event.recordedAt)}</p>
              </td>
              <td role="cell" className="wrap-anywhere min-w-0">
                <p className="text-[14px] font-medium leading-5 text-v2-text">
                  {[bank, EVENT_KIND_LABELS[event.kind], event.document && DOCUMENT_LABELS[event.document]]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {event.note && <p className={LINE + ' text-v2-text-secondary'}>{displayNote(event.note)}</p>}
                <p className={META}>
                  {TRACK_LABELS[event.track]} · {SOURCE_LABELS[event.source]}
                </p>
              </td>
              <td role="cell" className="wrap-anywhere min-w-0">
                <p className={LINE + ' text-v2-text'}>{reporterName(event.reportedBy)}</p>
                <p className={META}>{event.verifiedBy ? `Verified By ${event.verifiedBy}` : 'Not Verified'}</p>
              </td>
              <td role="cell">
                <EvidencePill status={event.status} />
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
