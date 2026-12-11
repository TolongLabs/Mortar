/**
 * Team (`/team`, Manager only): who owns each booking's follow-up, desk by desk.
 *
 * The hero carries the open bookings and overdue cases figures and the way to
 * request a follow-up on a stalled booking. The desks table follows: one row
 * per staff profile, most overdue first, counting the open bookings whose next
 * move sits with that person by the same rule the Manager's follow-ups use
 * (`currentCaseAssignee`). A row opens Bookings narrowed to those bookings. It
 * replaces the old `/manager` page, which redirects here.
 *
 * Money beside a name is the full booking price of the stalled cases that
 * person follows up, never a loss: the definition sits beside the section
 * title, because the follow-up owner owns the chase, not the delay.
 */

import { useMemo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { teamSummary, type TeamRow } from '@mortar/core'
import { formatRmCompact } from '@/components/case'
import { DESK_OF_PERSONA, ProfileAvatar, RoleLabel } from '@/components/people/RoleLabel'
import { RefreshErrorBanner } from '@/components/ui/RefreshErrorBanner'
import { Skeleton } from '@/components/ui/skeleton'
import { CARD, SMALL_SECONDARY, StatusPill, WidgetCard } from '@/components/v2/Card'
import { HeroCard } from '@/components/v2/HeroCard'
import { useCases, useSnapshot } from '@/lib/data'
import { cn } from '@/lib/utils'

function longestWait(row: TeamRow): string {
  if (!row.longestWait) return '—'
  const { elapsed, unit } = row.longestWait
  return `${elapsed} ${unit === 'working days' ? 'Working Days' : elapsed === 1 ? 'Day' : 'Days'}`
}

const HEADER = 'px-4 py-3 text-[12px] font-medium leading-4 text-v2-text-muted'
const CELL = 'px-4 text-[15px] leading-[22px] text-v2-text'

export function TeamPage() {
  const { snapshot, loading, error, refresh } = useSnapshot()
  const cases = useCases()
  const navigate = useNavigate()
  const team = useMemo(() => (snapshot ? teamSummary(snapshot, cases) : null), [snapshot, cases])
  const failed = Boolean(error && !snapshot)

  return (
    <div className="flex min-w-0 flex-col gap-8 p-2 font-v2-sans text-v2-text">
      <div data-tour="team-header" className="shrink-0">
        <HeroCard
          image="team"
          numeral="02"
          title="Team"
          meta="Who Owns Each Follow-Up, Desk By Desk"
          stats={
            team
              ? [
                  { value: String(team.openBookings), label: 'open bookings' },
                  { value: String(team.overdue), label: 'overdue cases' }
                ]
              : []
          }
          action={team ? { label: 'Request Follow-Up', to: '/bookings?stalled=1' } : undefined}
          className="max-sm:[&_dl]:hidden max-sm:[&_h1]:text-[42px]"
        />
      </div>

      <section aria-label="Desk By Desk" className="flex flex-col gap-4 px-2 pb-10 lg:px-6">
        {failed ? (
          <WidgetCard title="Team" bodyClassName="flex flex-col items-center gap-3 pb-6 text-center">
            <StatusPill tone="danger">Could Not Load</StatusPill>
            <p className="text-[17px] font-medium text-v2-text">Could Not Load The Team</p>
            <p className="max-w-sm text-[15px] leading-[22px] text-v2-text-secondary">{error}</p>
            <button type="button" className={SMALL_SECONDARY} onClick={() => void refresh()}>
              Try Again
            </button>
          </WidgetCard>
        ) : !team ? (
          loading ? (
            <div aria-busy="true" className={cn(CARD, 'flex flex-col gap-3 p-4 sm:p-6')}>
              <span className="sr-only">Loading The Team</span>
              {[0, 1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-[72px] bg-v2-hover motion-reduce:animate-none" />
              ))}
            </div>
          ) : null
        ) : (
          <>
            {error ? <RefreshErrorBanner onRetry={() => void refresh()} /> : null}

            <div className="flex flex-wrap items-start justify-between gap-4">
              <h2 className="text-[34px] font-normal leading-10 tracking-[-0.04em] text-v2-text">Desk By Desk</h2>
              <p className="w-full max-w-[420px] text-[15px] leading-[22px] text-v2-text-secondary">
                The named person owns the chase, not necessarily the delay. Stalled value is the full booking price, not
                a loss estimate.
              </p>
            </div>

            {team.rows.length === 0 ? (
              <WidgetCard title="Desks" bodyClassName="flex flex-col items-center gap-3 pb-6 text-center">
                <p className="text-[17px] font-medium text-v2-text">No Desks To Show</p>
                <p className="max-w-sm text-[15px] leading-[22px] text-v2-text-secondary">
                  No Open Bookings Are Waiting On Anyone Right Now.
                </p>
              </WidgetCard>
            ) : (
              <div className={cn(CARD, 'overflow-x-auto p-4 sm:p-6')}>
                <table
                  className="w-full min-w-[820px] border-collapse font-v2-sans text-v2-text"
                  aria-label="Bookings each person follows up"
                >
                  <thead>
                    <tr className="border-b border-v2-hairline text-left">
                      <th scope="col" className={HEADER}>
                        Person
                      </th>
                      {['Stalled', 'Overdue', 'Longest Wait', 'Stalled Booking Value', 'Open Tasks'].map((h) => (
                        <th key={h} scope="col" className={cn(HEADER, 'text-right')}>
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {team.rows.map((row) => {
                      const to = `/bookings?waitingOn=${encodeURIComponent(row.profileId)}`
                      const desk = DESK_OF_PERSONA[row.persona]
                      return (
                        <tr
                          key={row.profileId}
                          data-testid={`team-row-${row.profileId}`}
                          onClick={() => navigate(to)}
                          className="h-[72px] cursor-pointer border-b border-v2-hairline transition-colors duration-[var(--motion-fast)] last:border-b-0 hover:bg-v2-hover motion-reduce:transition-none"
                        >
                          <td className={cn(CELL, 'py-3')}>
                            <span className="flex min-w-0 items-center gap-3">
                              <ProfileAvatar desk={desk} size={36} />
                              <span className="flex min-w-0 flex-col items-start gap-1">
                                <Link
                                  to={to}
                                  onClick={(e) => e.stopPropagation()}
                                  className="truncate rounded-v2-xs font-medium text-v2-text underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-v2-focus"
                                >
                                  {row.name}
                                </Link>
                                <RoleLabel desk={desk} />
                              </span>
                            </span>
                          </td>
                          <td className={cn(CELL, 'text-right tabular-nums')}>{row.stalled}</td>
                          <td className={cn(CELL, 'text-right tabular-nums')}>{row.overdue}</td>
                          <td className={cn(CELL, 'whitespace-nowrap text-right tabular-nums')}>{longestWait(row)}</td>
                          <td className={cn(CELL, 'text-right tabular-nums')}>{formatRmCompact(row.valueAtRisk)}</td>
                          <td className={cn(CELL, 'text-right tabular-nums')}>{row.openTasks}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {team.unassigned > 0 ? (
              <p className="text-[13px] leading-[18px] text-v2-text-muted">
                {team.unassigned} Other Open {team.unassigned === 1 ? 'Booking Has' : 'Bookings Have'} No Move Waiting
                On Anyone Right Now.
              </p>
            ) : null}
          </>
        )}
      </section>
    </div>
  )
}
