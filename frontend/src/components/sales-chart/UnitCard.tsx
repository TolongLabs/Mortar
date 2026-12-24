import { offersComparison, type UnitState } from '@mortar/core'
import { motion, useReducedMotion } from 'framer-motion'
import { Sparkles, X } from 'lucide-react'
import { askMortarAI } from '@/components/brain/askBus'
import type { BookingRow } from '@/components/bookings/BookingsTable'
import { PersonInitials, StaffAvatar } from '@/components/case-v2/AssignedTeam'
import { CompareNearbyDialog } from '@/components/case-v2/CompareNearbyDialog'
import { OWNER_ROLE_LABELS } from '@/components/case/OwnerBadge'
import { STAGE_LABELS } from '@/components/case/StagePill'
import { LearnedByMortar } from '@/components/case/LearnedByMortar'
import { nextStepFor } from '@/components/case/nextStep'
import { NEXT_ACTION_LABELS, ownerName } from '@/components/chase/chase'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { formatDate } from '@/components/case/format'
import { CARD, StatusPill, type V2Tone } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { STATE_LABELS } from './salesChart'
import type { UnitOverview } from './unitOverview'

const STATE_TONE: Record<UnitState, V2Tone> = {
  available: 'neutral',
  booked: 'info',
  loan_approved: 'positive',
  needs_action: 'warning',
  release_review: 'danger',
  signed: 'signed'
}

const MILESTONES = [
  ['booked', 'Booked'],
  ['documents_received', 'Documents Received'],
  ['loan_submitted', 'Loan Submitted'],
  ['loan_approved', 'Loan Approved'],
  ['spa_signed', 'SPA Signed']
] as const

function UnitStage({ row }: { row: BookingRow }) {
  const { stage, spaSigned, bookingAgeDays } = row.summary
  const closed = stage === 'cancelled' || stage === 'lapsed'
  const current =
    closed || spaSigned
      ? null
      : stage === 'lo_issued'
        ? 'loan_approved'
        : stage === 'loan_applied'
          ? 'loan_submitted'
          : row.confirmedKinds.has('documents_received')
            ? 'documents_received'
            : 'booked'
  const label =
    current === 'loan_submitted'
      ? 'Loan Submitted'
      : current === 'documents_received'
        ? 'Documents Received'
        : STAGE_LABELS[stage]
  return (
    <div>
      <TooltipProvider>
        <ol aria-label="Booking Stage" className="mb-1.5 grid grid-cols-5 gap-1">
          {MILESTONES.map(([id, name]) => {
            const reached = id === 'booked' || (id === 'spa_signed' ? spaSigned : row.confirmedKinds.has(id))
            const tip = `${name}, ${
              id === current
                ? 'Current Stage'
                : reached
                  ? id === 'booked'
                    ? formatDate(row.booking.bookingDate)
                    : 'Confirmed'
                  : 'Not Reached'
            }`
            return (
              <li key={id} aria-current={id === current ? 'step' : undefined}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span
                      tabIndex={0}
                      aria-label={tip}
                      className={cn(
                        'block h-1 w-full rounded-full outline-none focus-visible:ring-2 focus-visible:ring-v2-focus focus-visible:ring-offset-1',
                        id === current ? 'bg-v2-data-coral' : reached ? 'bg-v2-inverse' : 'bg-v2-surface-muted'
                      )}
                    >
                      <span className="sr-only">{name}</span>
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{tip}</TooltipContent>
                </Tooltip>
              </li>
            )
          })}
        </ol>
      </TooltipProvider>
      <p className="text-[12px] text-v2-text-secondary tabular-nums">
        {label} · {bookingAgeDays} {bookingAgeDays === 1 ? 'day' : 'days'} since booking
      </p>
    </div>
  )
}

export function UnitCard({
  overview,
  row,
  onOpenCase,
  onClose,
  showClose,
  inDrawer = false
}: {
  overview: UnitOverview
  row?: BookingRow | null
  onOpenCase: () => void
  onClose: () => void
  showClose: boolean
  inDrawer?: boolean
}) {
  const reduce = useReducedMotion()
  const next = row ? nextStepFor(row.booking, row.summary, NEXT_ACTION_LABELS) : null
  const step = next && !next.waitingOnNobody ? next.defaultStep : null
  const owner = step && row ? ownerName(step.ownerRole, row.booking) : null

  return (
    <motion.section
      // It takes the figures' place; in the drawer it arrives with the drawer.
      initial={inDrawer ? false : { opacity: 0, y: reduce ? 0 : 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: reduce ? 0.12 : 0.2, ease: [0.2, 0.7, 0.3, 1] }}
      aria-label={inDrawer ? undefined : 'Selected Unit'}
      className={cn('relative flex shrink-0 flex-col gap-3 text-[13px] text-v2-text', !inDrawer && cn(CARD, 'p-5'))}
    >
      <div className={cn('flex flex-wrap items-center gap-2', showClose && 'pr-8')}>
        <h2 className="font-v2-mono text-[14px] font-medium">{overview.code}</h2>
        <StatusPill tone={STATE_TONE[overview.state]}>{STATE_LABELS[overview.state]}</StatusPill>
      </div>

      {showClose && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onClose}
          aria-label="Close"
          className="absolute right-3 top-3"
        >
          <X aria-hidden="true" className="size-4" />
        </Button>
      )}

      {(!inDrawer || overview.kind !== 'case') && <p className="text-[12px] text-v2-text-muted">{overview.location}</p>}

      {overview.kind === 'case' ? (
        <>
          <div className="flex items-center gap-2">
            <PersonInitials name={overview.buyer} />
            <div>
              <span className="sr-only">Buyer</span>
              <p className="font-medium">{overview.buyer}</p>
              <p className="font-v2-mono text-[12px] text-v2-text-muted">{overview.bookingId}</p>
            </div>
          </div>
          <dl className="grid grid-cols-2 gap-x-3">
            <div>
              <dt className="text-[12px] text-v2-text-muted">Booking Price</dt>
              <dd className="mt-1 text-[15px] tabular-nums">{overview.price}</dd>
            </div>
            {row && (
              <div>
                <dt className="text-[12px] text-v2-text-muted">Booking Owner</dt>
                <dd className="mt-1 flex items-center gap-1.5">
                  <StaffAvatar name={row.booking.salesOwner} desk="sales" size={24} />
                  {row.booking.salesOwner}
                </dd>
              </div>
            )}
          </dl>
          {row && <UnitStage row={row} />}
          <dl>
            <dt className="text-[12px] text-v2-text-muted">Next Step</dt>
            <dd className="mt-0.5">
              <p className="text-[15px]">
                {step?.label ?? (row ? 'Nobody Owes A Move' : (overview.nextStep ?? 'Nobody Owes A Move'))}
              </p>
              {step?.learned && <LearnedByMortar />}
              {step && owner && (
                <p className="mt-1 flex items-center gap-1.5 text-[12px] text-v2-text-secondary">
                  <PersonInitials name={owner} size={24} />
                  {OWNER_ROLE_LABELS[step.ownerRole]} · {owner}
                </p>
              )}
            </dd>
          </dl>
          <Button type="button" variant="secondary" size="sm" onClick={onOpenCase}>
            Open Case
          </Button>
          {row && offersComparison(row.summary) && <CompareNearbyDialog booking={row.booking} />}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() =>
              askMortarAI(`What should I know about unit ${overview.code}, booking ${overview.bookingId}?`)
            }
          >
            <Sparkles aria-hidden="true" className="size-4" />
            Ask Mortar AI About This Unit
          </Button>
        </>
      ) : overview.kind === 'held' ? (
        <p className="text-v2-text-secondary">{`Held By ${overview.heldBy}’s Desk`}</p>
      ) : null}
    </motion.section>
  )
}
