import type { CaseSummary, Stage } from '@mortar/core'
import { StatusPill } from '@/components/v2/Card'
import { cn } from '@/lib/utils'

const CLOSED_STAGES = new Set<Stage>(['disbursed', 'cancelled', 'lapsed'])

/** Alarm level for an open booking: Stuck when stallReasons is non-empty, Slow at 4+ waiting days. */
export function alarmLevel(summary: CaseSummary): 'stuck' | 'slow' | null {
  if (summary.spaSigned) return null
  if (CLOSED_STAGES.has(summary.stage)) return null
  if (summary.stallReasons.length > 0) return 'stuck'
  if (summary.daysSinceEvidence >= 4) return 'slow'
  return null
}

/** Row alarm badge: Stuck (red) with first stall reason, Slow (amber) at 4+ days, or nothing. */
export function StuckAlarm({
  summary,
  compact = false,
  className
}: {
  summary: CaseSummary
  compact?: boolean
  className?: string
}) {
  const level = alarmLevel(summary)
  if (!level) return null

  if (level === 'stuck') {
    if (compact) {
      return (
        <StatusPill tone="danger" className={className}>
          Stuck
        </StatusPill>
      )
    }
    return (
      <div className={cn('flex flex-col items-start gap-1', className)}>
        <StatusPill tone="danger">Stuck</StatusPill>
        <span className="text-[12px] leading-4 text-v2-text-secondary">{summary.stallReasons[0]}</span>
      </div>
    )
  }

  return (
    <StatusPill tone="warning" className={className}>
      Slow
    </StatusPill>
  )
}
