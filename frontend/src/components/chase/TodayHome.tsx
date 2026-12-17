/**
 * Today for the desk personas (Sales, Loan and Legal Admin): the stalled queue
 * first, with no forecast. The most urgent case is a compact Do This Now strip
 * with one coral button; the next cases follow as ranked rows with a
 * days-stalled pill, and the rest fold under one button.
 *
 * `rows` arrive in the queue's own urgency order. Not Now only moves the strip
 * on for this visit: it writes nothing and a reload starts again at the top.
 */

import { useState, type ReactNode } from 'react'
import { ChevronDown, ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { Booking, CaseSummary } from '@mortar/core'
import { formatRmCompact } from '@/components/case'
import type { NextStep } from '@/components/case/nextStep'
import { LearnedByMortar } from '@/components/case/LearnedByMortar'
import { OVERDUE_DAYS } from '@/components/overview/queue'
import { Button } from '@/components/ui/button'
import { RefreshErrorBanner } from '@/components/ui/RefreshErrorBanner'
import { Skeleton } from '@/components/ui/skeleton'
import { CARD, StatusPill } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { documentStepLabel } from './chase'
import { headlineBlocker } from './today'
import { daysTitle } from './worklist'

export type TodayRow = { booking: Booking; summary: CaseSummary; step: NextStep }

/** Rows shown before the fold. */
const NEXT_UP = 4

function AgePill({ days, className }: { days: number; className?: string }) {
  return (
    <StatusPill tone={days >= OVERDUE_DAYS ? 'danger' : 'warning'} className={className}>
      {daysTitle(days)}
    </StatusPill>
  )
}

export function TodayHome({
  firstName,
  rows,
  loading,
  failed,
  refreshFailed,
  onRetry,
  allActionsTo,
  suggested
}: {
  firstName: string
  rows: TodayRow[]
  loading: boolean
  failed: boolean
  refreshFailed: boolean
  onRetry: () => void
  /** Where the full worklist lives. */
  allActionsTo: string
  /** Mortar AI's reading or suggestion; renders nothing when none waits. */
  suggested?: (heroBookingId: string | null) => ReactNode
}) {
  const [skipped, setSkipped] = useState(0)
  const [more, setMore] = useState(false)
  const valueRm = rows.reduce((sum, row) => sum + row.booking.priceRm, 0)
  // Not Now walks down the queue and wraps round after the last case.
  const current = rows.length > 0 ? skipped % rows.length : 0
  const hero = rows[current]
  // The generic "No Update For N Days" is the pill already; only a specific reason adds words.
  const blocker = hero ? headlineBlocker(hero.summary.stallReasons) : null
  const rest = rows.map((row, index) => ({ row, rank: index + 1 })).filter((_, index) => index !== current)
  const shown = rest.slice(0, NEXT_UP)
  const folded = rest.slice(NEXT_UP)

  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-4 px-2 pt-2 pb-12 font-v2-sans text-v2-text lg:px-6">
      <div data-tour="today-header" className="mt-2 flex flex-wrap items-baseline justify-between gap-x-4">
        <div>
          <h1 className="text-[32px] font-medium leading-10 tracking-[-0.02em]">Today</h1>
          <p className="text-[15px] leading-6 text-v2-text-secondary">Good morning, {firstName}.</p>
        </div>
        <Button asChild variant="link" size="sm">
          <Link to={allActionsTo}>All Actions</Link>
        </Button>
      </div>

      {failed ? (
        <div role="alert" className={cn(CARD, 'flex flex-col items-start gap-3 p-5')}>
          <p className="text-[15px]">Could not load your bookings. Try again.</p>
          <Button type="button" variant="secondary" onClick={onRetry}>
            Try Again
          </Button>
        </div>
      ) : loading ? (
        <div aria-label="Loading your queue" className="flex flex-col gap-3">
          <Skeleton className="h-24" />
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16" />
          ))}
        </div>
      ) : (
        <>
          {refreshFailed ? <RefreshErrorBanner onRetry={onRetry} /> : null}
          {!hero ? (
            <>
              <section aria-label="Do This Now" className={cn(CARD, 'p-5')}>
                <p className="text-[17px] font-medium leading-6">Nothing is stalling.</p>
                <p className="mt-1 text-[14px] text-v2-text-muted">Every case on your desk has a next step in hand.</p>
              </section>
              <div data-tour="overview-suggested" className="empty:hidden">
                {suggested?.(null)}
              </div>
            </>
          ) : (
            <>
              <p className="flex flex-wrap gap-x-5 text-[15px] text-v2-text-secondary">
                <span>
                  <b className="font-semibold text-v2-text tabular-nums">{rows.length}</b>{' '}
                  {rows.length === 1 ? 'case is' : 'cases are'} stalling
                </span>
                <span>
                  <b className="font-semibold text-v2-text">{formatRmCompact(valueRm)}</b> is waiting on{' '}
                  {rows.length === 1 ? 'it' : 'them'}
                </span>
              </p>
              <section
                aria-label="Do This Now"
                className={cn(
                  CARD,
                  'relative grid grid-cols-1 gap-x-5 gap-y-2 overflow-hidden py-4 pr-5 pl-6 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center',
                  'before:absolute before:inset-y-0 before:left-0 before:w-1.5 before:bg-v2-accent'
                )}
              >
                <p className="text-[12px] font-medium uppercase leading-4 tracking-[0.04em] text-v2-text-muted sm:col-span-2">
                  Do This Now · {current + 1} of {rows.length} stalling
                </p>
                <div className="min-w-0">
                  <h2 className="text-[21px] font-semibold leading-[1.25] tracking-[-0.015em] [overflow-wrap:anywhere]">
                    <span>{documentStepLabel(hero.step.label, hero.step.document)}</span> for {hero.booking.buyer.name}
                  </h2>
                  {hero.step.learned ? <LearnedByMortar /> : null}
                  <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[15px] text-v2-text-secondary">
                    <AgePill days={hero.summary.daysSinceEvidence} />
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <span className="font-v2-mono text-[14px]">{hero.booking.unit}</span>
                      {blocker && !blocker.generic ? <> · {blocker.text}</> : null}
                    </span>
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                  <Button asChild variant="accent" size="lg">
                    <Link to={`/bookings/${hero.booking.id}`}>Open The Case</Link>
                  </Button>
                  {rows.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="lg"
                      className="px-2 text-v2-text-secondary underline underline-offset-4 hover:bg-transparent hover:text-v2-text"
                      onClick={() => setSkipped((n) => n + 1)}
                    >
                      Not Now
                    </Button>
                  ) : null}
                </div>
              </section>

              <div data-tour="overview-suggested" className="empty:hidden">
                {suggested?.(hero.booking.id)}
              </div>

              {shown.length > 0 ? (
                <section aria-labelledby="next-up-heading" className="flex flex-col gap-2">
                  <div className="mt-4 flex items-baseline justify-between px-1">
                    <h2 id="next-up-heading" className="text-[20px] font-medium leading-7 tracking-[-0.01em]">
                      Next Up
                    </h2>
                    <span className="text-[14px] text-v2-text-muted">Most urgent first</span>
                  </div>
                  <ol className="flex flex-col gap-2">
                    {shown.map(({ row, rank }) => (
                      <QueueRow key={row.booking.id} row={row} rank={rank} />
                    ))}
                  </ol>
                  {folded.length > 0 ? (
                    <>
                      <Button
                        type="button"
                        variant="ghost"
                        className="w-fit"
                        aria-expanded={more}
                        aria-controls="more-stalling"
                        onClick={() => setMore((v) => !v)}
                      >
                        {more ? <ChevronDown aria-hidden="true" /> : <ChevronRight aria-hidden="true" />}
                        {folded.length} More Stalling {folded.length === 1 ? 'Case' : 'Cases'}
                      </Button>
                      {more ? (
                        <ol id="more-stalling" className="flex flex-col gap-2">
                          {folded.map(({ row, rank }) => (
                            <QueueRow key={row.booking.id} row={row} rank={rank} />
                          ))}
                        </ol>
                      ) : null}
                    </>
                  ) : null}
                </section>
              ) : null}
            </>
          )}
        </>
      )}
    </div>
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
          CARD,
          'flex min-h-16 items-center gap-3 px-3 py-3 outline-none transition-colors duration-[var(--motion-fast)] hover:bg-v2-hover focus-visible:ring-2 focus-visible:ring-v2-focus grid-cols-1 sm:grid sm:grid-cols-[28px_92px_minmax(0,1fr)_auto_16px] sm:px-4'
        )}
      >
        <span
          aria-hidden="true"
          className="flex size-7 shrink-0 items-center justify-center self-start rounded-full bg-v2-surface-muted text-[13px] font-semibold text-v2-text-secondary sm:self-center"
        >
          {rank}
        </span>
        <span className="min-w-0 flex-1 sm:contents">
          <span className="block font-v2-mono text-[13px] text-v2-text-secondary sm:text-[14px]">
            <span className="sr-only">Rank {rank}, unit </span>
            {booking.unit}
          </span>
          <span className="block min-w-0">
            <b className="block truncate font-semibold">{booking.buyer.name}</b>
            <span className="block text-[14px] text-v2-text-secondary">
              {documentStepLabel(step.label, step.document)}
            </span>
          </span>
        </span>
        <AgePill days={summary.daysSinceEvidence} className="self-start sm:self-center" />
        <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-v2-text-muted" />
      </Link>
    </li>
  )
}
