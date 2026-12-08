/**
 * The Sales Chart's unit card: the selected unit's overview, inside the
 * viewport while the chart stays live behind it. Not a modal: nothing dims,
 * focus stays where it was, and clicking another unit swaps it.
 */
import type { UnitState } from '@mortar/core'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { StatusPill, type StatusPillTone } from '@/components/ui/status-pill'
import { STATE_LABELS } from './salesChart'
import type { UnitOverview } from './unitOverview'
import { UNIT_FILL } from './unitTone'

const STATE_TONE: Record<Exclude<UnitState, 'available'>, StatusPillTone> = {
  booked: 'info',
  loan_approved: 'positive',
  needs_action: 'warning',
  release_review: 'danger',
  signed: 'signed'
}

export function UnitCard({
  overview,
  onOpenCase,
  onClose,
  showClose
}: {
  overview: UnitOverview
  onOpenCase: () => void
  onClose: () => void
  showClose: boolean
}) {
  return (
    <section
      role="region"
      aria-label="Selected Unit"
      className="absolute right-3 top-3 z-[3] w-[272px] rounded-md border border-border bg-card/85 p-4 shadow-[var(--shadow-overlay)] backdrop-blur-md duration-[var(--motion-base)] animate-in fade-in-0"
    >
      <div className={cn('flex flex-wrap items-center gap-2', showClose && 'pr-8')}>
        <span className="font-mono text-[13px] font-medium text-foreground">{overview.code}</span>
        {overview.state === 'available' ? (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground">
            <span aria-hidden="true" className={cn('size-2.5 shrink-0 rounded-[2px]', UNIT_FILL.available)} />
            <span>{STATE_LABELS.available}</span>
          </span>
        ) : (
          <StatusPill tone={STATE_TONE[overview.state]}>{STATE_LABELS[overview.state]}</StatusPill>
        )}
      </div>

      {showClose ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3 size-7 text-muted-foreground hover:text-foreground"
        >
          <X aria-hidden="true" />
        </Button>
      ) : null}

      <p className="mt-1.5 text-[13px] leading-[18px] text-muted-foreground">{overview.location}</p>

      {overview.kind === 'case' ? (
        <>
          <dl className="mt-3 flex flex-col gap-2">
            <div>
              <dt className="text-xs text-muted-foreground">Buyer</dt>
              <dd className="text-sm text-pretty text-foreground">
                {overview.buyer} · {overview.bookingId}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Booking Price</dt>
              <dd className="text-sm tabular-nums text-pretty text-foreground">{overview.price}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Next Step</dt>
              <dd className="text-sm text-pretty text-foreground">{overview.nextStep ?? 'Nobody Owes A Move'}</dd>
            </div>
          </dl>
          <Button type="button" size="sm" className="mt-3 w-full" onClick={onOpenCase}>
            Open Case
          </Button>
        </>
      ) : overview.kind === 'held' ? (
        <p className="mt-3 text-sm text-muted-foreground">{`Held By ${overview.heldBy}’s Desk`}</p>
      ) : (
        <p className="mt-3 text-sm text-muted-foreground">Available · Not Booked</p>
      )}
    </section>
  )
}
