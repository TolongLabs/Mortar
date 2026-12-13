import type { CaseSummary, Stage } from '@mortar/core'
import { StatusPill } from '@/components/v2/Card'

const CLOSED_STAGES = new Set<Stage>(['disbursed', 'cancelled', 'lapsed'])

/** Alarm level for an open booking: Stuck when stallReasons is non-empty, Slow at 4+ waiting days. */
export function alarmLevel(summary: CaseSummary): 'stuck' | 'slow' | null {
  if (CLOSED_STAGES.has(summary.stage)) return null
  if (summary.stallReasons.length > 0) return 'stuck'
  if (summary.daysSinceEvidence >= 4) return 'slow'
  return null
}

/** Row alarm badge: Stuck (red) with first stall reason, Slow (amber) at 4+ days, or nothing. */
export function StuckAlarm({ summary }: { summary: CaseSummary }) {
  const level = alarmLevel(summary)
  if (!level) return null

  if (level === 'stuck') {
    return (
      <div className="flex flex-col items-start gap-1">
        <StatusPill tone="danger">Stuck</StatusPill>
        <span className="text-[12px] leading-4 text-v2-text-secondary">{summary.stallReasons[0]}</span>
      </div>
    )
  }

  return <StatusPill tone="warning">Slow</StatusPill>
}
