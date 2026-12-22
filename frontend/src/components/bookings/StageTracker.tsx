/**
 * Compact stage tracker: five 10px × 4px bars for Booked, Documents,
 * Loan Submitted, Loan Approved and SPA Signed, beside the stage name in
 * table rows. Completed and current bars use --inverse; upcoming --input.
 * Cancelled and lapsed bookings freeze at the last confirmed milestone, so
 * callers pass the booking's confirmed event kinds when they have them.
 */

import { STAGE_PROGRESS, STAGE_SEGMENTS as SEGMENTS, progressFromKinds, type EventKind, type Stage } from '@mortar/core'
import { cn } from '@/lib/utils'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'

export { SEGMENTS, STAGE_PROGRESS, progressFromKinds }

export function StageTracker({
  stage,
  confirmedKinds,
  className
}: {
  stage: Stage
  /** Confirmed event kinds on the case; when given, exits freeze at the last milestone. */
  confirmedKinds?: ReadonlySet<EventKind>
  className?: string
}) {
  const progress = confirmedKinds ? progressFromKinds(confirmedKinds) : STAGE_PROGRESS[stage]
  return (
    <TooltipProvider delayDuration={300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            role="img"
            tabIndex={0}
            aria-label={`Stage ${progress} Of 5: ${SEGMENTS[Math.max(0, progress - 1)] ?? 'None'}`}
            className={cn('inline-flex cursor-default items-center gap-0.5', className)}
          >
            {SEGMENTS.map((label, i) => (
              <span
                key={label}
                className={cn('h-1 w-2.5 rounded-full', i < progress ? 'bg-v2-inverse' : 'bg-v2-strong')}
              />
            ))}
          </span>
        </TooltipTrigger>
        <TooltipContent side="top">{SEGMENTS.join(' · ')}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  )
}
