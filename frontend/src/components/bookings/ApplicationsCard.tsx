/**
 * Applications card — the booking's bank applications with their derived
 * status (submitted, documents pending, approved, rejected, withdrawn).
 */

import type { ApplicationStatus, CaseSummary, LoanApplication } from '@mortar/core'
import { APPLICATION_STATUS_LABELS, DOCUMENT_LABELS } from './labels'
import { Card, CardContent } from '@/components/ui/card'
import { StatusPill, type StatusPillTone } from '@/components/ui/status-pill'

const STATUS_TONES: Record<ApplicationStatus, StatusPillTone> = {
  submitted: 'info',
  documents_pending: 'warning',
  approved: 'positive',
  rejected: 'danger',
  withdrawn: 'neutral'
}

/** Working days a bank can sit before the case is stalled on it. */
const LATE_WORK_DAYS = 9

export function ApplicationsCard({ applications, summary }: { applications: LoanApplication[]; summary: CaseSummary }) {
  const statusById = new Map(summary.applications.map((a) => [a.id, a.status]))
  const factsById = new Map(summary.applications.map((a) => [a.id, a]))
  // Live attempts first: the bank still deciding is the one to chase.
  const closed = (id: string) => ['rejected', 'withdrawn'].includes(statusById.get(id) ?? '')
  const ordered = [...applications.filter((a) => !closed(a.id)), ...applications.filter((a) => closed(a.id))]
  return (
    <Card>
      <CardContent className="flex flex-col gap-3 p-4 md:p-6">
        <h2 className="text-base font-semibold leading-6 tracking-[-0.01em]">Bank Applications</h2>
        {applications.length === 0 ? (
          <p className="text-sm text-muted-foreground">No Applications Yet.</p>
        ) : (
          <ul className="flex flex-col gap-2.5">
            {ordered.map((app) => {
              const status = statusById.get(app.id) ?? 'submitted'
              const facts = factsById.get(app.id)
              const wait = facts?.pendingWorkDays ?? null
              const docs = facts?.outstandingDocuments ?? []
              return (
                <li key={app.id} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{app.bank}</p>
                      <p className="truncate text-[13px] text-muted-foreground">{app.banker}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {wait !== null && (
                        <StatusPill tone={wait >= LATE_WORK_DAYS ? 'danger' : 'neutral'}>
                          {wait} {wait === 1 ? 'Working Day' : 'Working Days'}
                        </StatusPill>
                      )}
                      <StatusPill tone={STATUS_TONES[status]}>{APPLICATION_STATUS_LABELS[status]}</StatusPill>
                    </div>
                  </div>
                  {docs.length > 0 && (
                    <p className="text-[13px] text-muted-foreground">
                      Open: {docs.map((d) => DOCUMENT_LABELS[d]).join(', ')}
                    </p>
                  )}
                  {facts?.note && <p className="text-[13px] text-muted-foreground">Note: {facts.note}</p>}
                </li>
              )
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
