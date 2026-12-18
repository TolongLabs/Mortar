/**
 * Case history: the whole evidence log with every entry on view, narrowed to
 * one desk's track when asked. Opening History shows All Tracks; the journey's
 * bank detour opens it on Loan.
 */

import type { ReactNode } from 'react'
import type { CaseEvent, CaseSummary, Track } from '@mortar/core'
import { EvidenceLog } from './EvidenceLog'
import { Button } from '@/components/ui/button'

export type HistoryTrack = 'all' | Track

const TRACKS: readonly { value: HistoryTrack; label: string }[] = [
  { value: 'all', label: 'All Tracks' },
  { value: 'loan', label: 'Loan' },
  { value: 'legal', label: 'Legal' },
  { value: 'sales', label: 'Sales' }
]

export function CaseHistory({
  events,
  applications,
  track,
  onTrackChange,
  messages
}: {
  events: CaseEvent[]
  applications?: CaseSummary['applications']
  track: HistoryTrack
  onTrackChange: (track: HistoryTrack) => void
  /** Every message on the case, shown with All Tracks above the updates. */
  messages?: ReactNode
}) {
  const withMessages = track === 'all' && !!messages
  const count = (value: HistoryTrack) =>
    value === 'all' ? events.length : events.filter((e) => e.track === value).length
  const shown = track === 'all' ? events : events.filter((e) => e.track === track)
  const label = TRACKS.find((t) => t.value === track)?.label ?? 'All Tracks'
  return (
    <div className="flex min-h-0 min-w-0 flex-col gap-3">
      <div role="group" aria-label="Track" className="flex shrink-0 flex-wrap gap-2">
        {TRACKS.map((t) => (
          <Button
            key={t.value}
            type="button"
            size="sm"
            variant="chip"
            aria-pressed={track === t.value}
            onClick={() => onTrackChange(t.value)}
          >
            {t.label}
            <span className="tabular-nums">{count(t.value)}</span>
          </Button>
        ))}
      </div>
      {shown.length === 0 && !withMessages ? (
        <p className="text-sm text-v2-text-muted">{track === 'all' ? 'No Updates Yet.' : `No ${label} Updates Yet.`}</p>
      ) : (
        <div
          key={track}
          role="region"
          aria-label="History"
          tabIndex={0}
          className="min-h-0 overflow-y-auto rounded-v2-xs outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-v2-focus"
        >
          {withMessages && <div className="mb-6">{messages}</div>}
          {shown.length > 0 && <EvidenceLog events={shown} applications={applications} embedded />}
        </div>
      )}
    </div>
  )
}
