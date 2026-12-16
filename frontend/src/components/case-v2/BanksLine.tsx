import type { CaseSummary } from '@mortar/core'
import { StatusPill } from '@/components/v2/Card'

/** Which banks are still deciding, and any that approved or said no: what could change the next move. */
export function BanksLine({ summary }: { summary: CaseSummary }) {
  const named = (...statuses: CaseSummary['applications'][number]['status'][]) =>
    summary.applications
      .filter((entry) => statuses.includes(entry.status))
      .map((entry) => entry.bank)
      .join(', ')
  const deciding = named('submitted', 'documents_pending')
  const approved = named('approved')
  const rejected = named('rejected')
  if (!deciding && !approved && !rejected) return null
  return (
    <div aria-label="Banks" role="group" className="space-y-1.5 px-1 text-sm">
      {deciding && <p>{`Still Deciding: ${deciding}`}</p>}
      {approved && (
        <p className="flex flex-wrap items-center gap-2">
          <StatusPill tone="positive">Approved</StatusPill> {approved}
        </p>
      )}
      {rejected && (
        <p className="flex flex-wrap items-center gap-2">
          <StatusPill tone="danger">Rejected</StatusPill> {rejected}
        </p>
      )}
    </div>
  )
}
