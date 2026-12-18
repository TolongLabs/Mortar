/**
 * Today for the desk personas (Sales, Loan and Legal Admin), inside the Overview
 * shell: the Hero Card and the bento stay, the forecast widgets go. The most
 * urgent stalled case is the Do This Now card, opened by the hero's one Accent
 * button; the next cases follow in Next Up as ranked rows with a days-stalled
 * pill, as many as the card holds, and View All opens the rest.
 *
 * `rows` arrive in the queue's own urgency order. Not Now only moves Do This Now
 * on for this visit: it writes nothing and a reload starts again at the top.
 */

import { useState, type ComponentProps, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Booking, CaseSummary } from '@mortar/core'
import { formatRmCompact } from '@/components/case'
import type { NextStep } from '@/components/case/nextStep'
import { LearnedByMortar } from '@/components/case/LearnedByMortar'
import { ALL_ACTIONS, WidgetLink } from '@/components/overview/Overview'
import { OVERDUE_DAYS } from '@/components/overview/queue'
import { RoleOverview } from '@/components/overview/RoleOverview'
import { useFitRows } from '@/components/overview/useFitRows'
import { Button } from '@/components/ui/button'
import { StatusPill, WidgetCard } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { documentStepLabel } from './chase'
import { headlineBlocker } from './today'
import { daysTitle } from './worklist'

/** Rows Next Up shows at most. */
const NEXT_UP = 4

export type TodayRow = { booking: Booking; summary: CaseSummary; step: NextStep }

type OverviewProps = Pick<
  ComponentProps<typeof RoleOverview>,
  | 'snapshot'
  | 'cases'
  | 'profile'
  | 'stalled'
  | 'stalledValueRm'
  | 'deskCount'
  | 'due'
  | 'actions'
  | 'loading'
  | 'failed'
  | 'refreshFailed'
  | 'onRetry'
>

function AgePill({ days, className }: { days: number; className?: string }) {
  return (
    <StatusPill tone={days >= OVERDUE_DAYS ? 'danger' : 'warning'} className={className}>
      {daysTitle(days)}
    </StatusPill>
  )
}

export function TodayHome({
  rows,
  suggested,
  ...overview
}: OverviewProps & {
  rows: TodayRow[]
  /** Mortar AI's reading or suggestion, told which case Do This Now shows. */
  suggested: (heroBookingId: string | null) => ReactNode
}) {
  // The case on the card is held by booking, so a refresh that reorders the queue never swaps it for another;
  // once it leaves the queue the card goes back to the top.
  const [currentId, setCurrentId] = useState<string | null>(null)
  const hero = rows.find((row) => row.booking.id === currentId) ?? rows[0]
  const position = hero ? rows.indexOf(hero) + 1 : 0
  const valueRm = rows.reduce((sum, row) => sum + row.booking.priceRm, 0)
  const rest = rows.map((row, index) => ({ row, rank: index + 1 })).filter(({ row }) => row !== hero)
  // Not Now walks down the queue and starts again at the top after the last case.
  const notNow = () => setCurrentId(rows[position % rows.length].booking.id)
  const count = `${rows.length} ${rows.length === 1 ? 'case is' : 'cases are'} stalling.`

  return (
    <RoleOverview
      {...overview}
      items={[]}
      detail={
        rows.length > 0
          ? `${count} ${formatRmCompact(valueRm)} is waiting on ${rows.length === 1 ? 'it' : 'them'}.`
          : undefined
      }
      heroAction={hero ? { label: 'Open The Case', to: `/bookings/${hero.booking.id}` } : undefined}
      doNow={<DoThisNow hero={hero} position={position} total={rows.length} onNotNow={notNow} />}
      queue={<NextUp rest={rest} total={rows.length} />}
      suggested={suggested(hero?.booking.id ?? null)}
    />
  )
}

function DoThisNow({
  hero,
  position,
  total,
  onNotNow
}: {
  hero: TodayRow | undefined
  position: number
  total: number
  onNotNow: () => void
}) {
  // The generic "No Update For N Days" is the pill already; only a specific reason adds words.
  const blocker = hero ? headlineBlocker(hero.summary.stallReasons) : null
  return (
    <WidgetCard
      title="Do This Now"
      meta={hero ? `${position} of ${total}` : undefined}
      index={0}
      role="region"
      aria-label="Do This Now"
      action={
        total > 1 ? (
          <Button type="button" variant="ghost" size="sm" onClick={onNotNow}>
            Not Now
          </Button>
        ) : undefined
      }
      className="gap-3"
    >
      {hero ? (
        <div className="flex h-full min-h-0 flex-col justify-center gap-2">
          <p className="text-[19px] leading-[27px] tracking-[-0.01em] [overflow-wrap:anywhere]">
            <span className="font-medium">{documentStepLabel(hero.step.label, hero.step.document)}</span> for{' '}
            {hero.booking.buyer.name}
          </p>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] leading-[18px] text-v2-text-secondary">
            <AgePill days={hero.summary.daysSinceEvidence} />
            <span className="min-w-0 [overflow-wrap:anywhere]">
              <span className="font-v2-mono text-v2-text">{hero.booking.unit}</span>
              {blocker && !blocker.generic ? <> · {blocker.text}</> : null}
            </span>
          </p>
          {hero.step.learned ? <LearnedByMortar /> : null}
        </div>
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
          <p className="text-[17px] font-medium">Nothing Is Stalling</p>
          <p className="v2-body text-v2-text-secondary">Every case on your desk has a next step in hand.</p>
        </div>
      )}
    </WidgetCard>
  )
}

function NextUp({ rest, total }: { rest: { row: TodayRow; rank: number }[]; total: number }) {
  // Up to four rows, and only as many as the card holds: the Overview never scrolls, and View All opens the rest.
  const [fit, shown] = useFitRows(Math.min(rest.length, NEXT_UP), 56, 0)
  return (
    <WidgetCard
      id="overview-queue"
      tabIndex={-1}
      title="Next Up"
      meta={rest.length}
      index={3}
      action={<WidgetLink to={ALL_ACTIONS}>View All{total > 0 ? ` ${total}` : ''}</WidgetLink>}
      data-tour="open-tasks"
      className="gap-3 outline-none focus-visible:ring-2 focus-visible:ring-v2-focus [@media(max-height:679px)]:p-3"
    >
      {rest.length === 0 ? (
        <p className="v2-body text-v2-text-secondary">No other case is stalling.</p>
      ) : (
        <div className="flex h-full min-h-0 flex-col">
          <div ref={fit} className="min-h-0 flex-1 overflow-hidden">
            <ol className="divide-y divide-v2-hairline">
              {rest.slice(0, shown).map(({ row, rank }) => (
                <QueueRow key={row.booking.id} row={row} rank={rank} />
              ))}
            </ol>
          </div>
        </div>
      )}
    </WidgetCard>
  )
}

function QueueRow({ row, rank }: { row: TodayRow; rank: number }) {
  const { booking, summary, step } = row
  return (
    <li>
      <Link
        to={`/bookings/${booking.id}`}
        data-testid={`today-row-${booking.id}`}
        className={cn(
          'grid min-h-14 grid-cols-[24px_minmax(0,1fr)_auto_16px] items-center gap-3 rounded-v2-sm px-1 py-2 outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus focus-visible:ring-inset',
          'sm:grid-cols-[24px_88px_minmax(0,1fr)_auto_16px]'
        )}
      >
        <span className="text-[13px] font-medium text-v2-text-muted tabular-nums">
          <span aria-hidden="true">{rank}</span>
          <span className="sr-only">
            Rank {rank}, unit {booking.unit}
          </span>
        </span>
        <span aria-hidden="true" className="hidden font-v2-mono text-[13px] text-v2-text-secondary sm:block">
          {booking.unit}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[14px] font-medium leading-5">{booking.buyer.name}</span>
          <span className="block truncate text-[13px] leading-[18px] text-v2-text-secondary">
            {documentStepLabel(step.label, step.document)}
          </span>
        </span>
        <AgePill days={summary.daysSinceEvidence} />
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-v2-text-muted" />
      </Link>
    </li>
  )
}
