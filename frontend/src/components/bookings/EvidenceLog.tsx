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
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

/** The AI's events were stored under its engine name; people see it as Mortar AI. */
const reporterName = (name: string) => (name === 'Jev' ? 'Mortar AI' : name)

const TRACK_LABELS: Record<CaseEvent['track'], string> = {
  sales: 'Sales',
  loan: 'Loan',
  legal: 'Legal'
}

/** Who or what recorded an event. History that came with the booking names no source. */
const SOURCE_LABELS: Partial<Record<CaseEvent['source'], string>> = {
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
          open && <HistoryEntries events={sorted} applications={applications} />
        )}
      </CardContent>
    </Card>
  )
}

const META = 'text-[12px] leading-4 text-v2-text-muted'
const LINE = 'text-[13px] leading-[18px]'
/** Under `lg` a row stacks; the roles keep it a table for a screen reader. */
const ROW =
  'grid grid-cols-1 gap-x-3 gap-y-1 border-v2-hairline py-3 lg:grid-cols-[8.5rem_8.5rem_minmax(0,1fr)_7.5rem_7.5rem_6.5rem]'
/** A stacked row has no column heading over it, so the value carries its own. */
const CELL = 'wrap-anywhere min-w-0 ' + LINE

/**
 * The history, newest first. Every entry has one shape: when it happened and
 * when Mortar learned of it, what changed, who reported and confirmed it, and
 * where it stands. Both dates show because a month-end cut-off needs both: an
 * SPA signed on the 30th but recorded on the 3rd changes the earlier month
 * after the fact. Notes are shown whole.
 */
function HistoryEntries({ events, applications }: { events: CaseEvent[]; applications: CaseSummary['applications'] }) {
  const bankById = new Map(applications.map((a) => [a.id, a.bank]))
  return (
    <table id="case-history-table" role="table" className="block w-full text-left">
      <thead
        role="rowgroup"
        className="sticky top-0 z-10 block border-b border-v2-hairline bg-v2-surface max-lg:sr-only"
      >
        <tr role="row" className={ROW}>
          {['Occurred On', 'Recorded On', 'Update', 'Reported By', 'Verified By', 'Status'].map((label) => (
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
            <tr role="row" key={event.id} className={ROW + ' border-b last:border-0'}>
              <td role="cell" className={CELL + ' tabular-nums text-v2-text'}>
                {formatDateTime(event.occurredAt)}
              </td>
              <td
                role="cell"
                className={CELL + " tabular-nums text-v2-text-muted max-lg:before:content-['Recorded_On_']"}
              >
                {formatDateTime(event.recordedAt)}
              </td>
              <td role="cell" className="wrap-anywhere min-w-0">
                <p data-slot="title" className="text-[14px] font-medium leading-5 text-v2-text">
                  {[bank, EVENT_KIND_LABELS[event.kind], event.document && DOCUMENT_LABELS[event.document]]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
                {event.note && (
                  <p data-slot="note" className={LINE + ' text-v2-text-secondary'}>
                    {displayNote(event.note)}
                  </p>
                )}
                <p className={META}>
                  {TRACK_LABELS[event.track]}
                  {SOURCE_LABELS[event.source] && (
                    <>
                      {' · '}
                      <span data-slot="source">{SOURCE_LABELS[event.source]}</span>
                    </>
                  )}
                </p>
              </td>
              <td role="cell" className={CELL + " text-v2-text max-lg:before:content-['Reported_By_']"}>
                {reporterName(event.reportedBy)}
              </td>
              <td role="cell" className={CELL + " text-v2-text-secondary max-lg:before:content-['Verified_By_']"}>
                {event.verifiedBy ?? '—'}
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
