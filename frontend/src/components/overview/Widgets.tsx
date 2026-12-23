import { DEMO_PROFILES, type CohortResult, type ForecastInsights, type TeamSummary } from '@mortar/core'
import { Link } from 'react-router-dom'
import { formatDate, formatRm } from '@/components/case'
import type { FirmLoad } from '@/components/legal/legal'
import { AvatarPhoto } from '@/components/people/StaffIdentity'
import { STALLED_VALUE_DEFINITION } from '@/components/chase/TodayRail'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { ChartTip } from '@/components/v2/ChartTip'
import { WidgetCard } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { WidgetLink } from './Overview'
import { useFitRows } from './useFitRows'

const shortDate = (date: string) => formatDate(date).replace(/ \d{4}$/, '')
const EMPTY_FIGURE = '·'

/** The link a widget shows when it had to leave rows out. */
function viewAll(to: string, shown: number, total: number) {
  return shown < total ? <WidgetLink to={to}>View All {total}</WidgetLink> : undefined
}

export function expectedFigure({ forecast }: ForecastInsights) {
  return forecast.support === 'supported' ? Math.round(forecast.expectedSignings) : EMPTY_FIGURE
}

export function PanelLoad({ firms }: { firms: FirmLoad[] }) {
  const peak = firms[0]?.awaiting ?? 0
  const top = Math.min(firms.length, 5)
  const [fit, shown] = useFitRows(top, 16, 4)
  return (
    <WidgetCard
      title="Legal Panel Load"
      meta="Awaiting SPA"
      index={2}
      action={viewAll('/legal', shown, firms.length)}
      className="gap-1.5"
    >
      {firms.length === 0 ? (
        <WidgetNote>No firm is waiting on a signing.</WidgetNote>
      ) : (
        <div ref={fit} className="h-full min-h-0 overflow-hidden">
          <ul className="space-y-1 text-[12px] leading-4">
            {firms.slice(0, shown).map((firm, index) => (
              <li
                key={firm.firm}
                className="grid min-w-0 grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_1rem] items-center gap-2"
              >
                <span className="block truncate text-[11px]">{firm.firm}</span>
                <Bar
                  value={firm.awaiting}
                  max={peak}
                  highlight={index === 0}
                  tip={`${firm.firm}: ${firm.awaiting} awaiting SPA`}
                />
                <span className="text-right tabular-nums">{firm.awaiting}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </WidgetCard>
  )
}

export function TeamLoad({ team }: { team: TeamSummary }) {
  const stalled = team.rows.filter((row) => row.stalled > 0)
  const [fit, shown] = useFitRows(Math.min(stalled.length, 4), 24, 6)
  const rows = [...stalled].sort((a, b) => b.stalled - a.stalled).slice(0, shown)
  const peak = rows[0]?.stalled ?? 0
  return (
    <WidgetCard
      title="Team Load"
      meta="Stalled"
      index={1}
      action={<WidgetLink to="/team">{shown < stalled.length ? `View All ${stalled.length}` : 'Open Team'}</WidgetLink>}
      className="gap-1.5"
    >
      {rows.length === 0 ? (
        <WidgetNote>No bookings are stalled across the desks.</WidgetNote>
      ) : (
        <div ref={fit} className="h-full min-h-0 overflow-hidden">
          <ul className="space-y-1.5 text-[12px]">
            {rows.map((row, index) => {
              const staff = DEMO_PROFILES.find((profile) => profile.id === row.profileId)
              return (
                <li
                  key={row.profileId}
                  className="grid grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_1.5rem] items-center gap-2"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    {staff && <AvatarPhoto profile={staff} size={24} />}
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <Link
                            to="/team"
                            className="truncate rounded-v2-xs outline-none focus-visible:ring-2 focus-visible:ring-v2-focus"
                          >
                            {row.name}
                          </Link>
                        </TooltipTrigger>
                        <TooltipContent>
                          {formatRm(row.valueAtRisk)}. {STALLED_VALUE_DEFINITION}
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </span>
                  <Bar
                    value={row.stalled}
                    max={peak}
                    highlight={index === 0}
                    tip={`${row.name}: ${row.stalled} stalled`}
                  />
                  <span className="text-right tabular-nums">{row.stalled}</span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </WidgetCard>
  )
}

const OUTCOME_TONES = {
  'Signed Later': 'bg-v2-positive-bg text-v2-positive-fg',
  Exited: 'bg-v2-danger-bg text-v2-danger-fg',
  'Still Unsigned': 'bg-v2-warning-bg text-v2-warning-fg'
} as const

export function SpaRate({ result }: { result: CohortResult }) {
  const outcomes = [
    ['Signed Later', result.signedLater],
    ['Exited', result.exited],
    ['Still Unsigned', result.unsigned]
  ] as const
  return (
    <WidgetCard
      title="30-Day SPA Rate"
      index={0}
      action={<WidgetLink to="/forecast?report=conversion">Open Forecast</WidgetLink>}
      className="gap-1.5 bg-v2-tint-lavender"
      bodyClassName="@container overflow-hidden"
    >
      {/* By card width: under 300 px the outcomes stack beside the rate and the line is for screen readers;
          to 440 px the line sits under the rate; wider, the line follows the rate and the outcomes run in a row. */}
      <div className="grid h-full grid-cols-[auto_minmax(0,1fr)] content-center gap-x-2 gap-y-1 [grid-template-areas:'rate_dl'_'text_text'] @[300px]:gap-x-4 @[300px]:[grid-template-areas:'rate_dl'_'text_dl'] @[440px]:content-between @[440px]:gap-x-3 @[440px]:gap-y-2 @[440px]:[grid-template-areas:'rate_text'_'dl_dl']">
        <span className="self-center pr-1 text-[clamp(28px,12cqw,40px)] leading-none tracking-[-0.04em] tabular-nums [grid-area:rate] @[300px]:self-end">
          {result.rate === null ? EMPTY_FIGURE : `${Math.round(100 * result.rate)}%`}
        </span>
        <div className="flex w-0 min-w-full flex-col self-start [grid-area:text] @max-[299px]:sr-only @max-[299px]:min-w-0 @[440px]:self-center">
          <p className="text-[11px] leading-[14px] text-v2-text-secondary @[440px]:truncate @[440px]:text-[13px] @[440px]:leading-[18px] @[440px]:font-medium @[440px]:text-v2-text">
            Verified signed by day 30
          </p>
          <p className="truncate text-[12px] leading-4 text-v2-text-secondary @max-[439px]:sr-only">
            {result.signedByDay30} of {result.enrolled} bookings made {shortDate(result.from)} to {shortDate(result.to)}
            .
          </p>
        </div>
        <dl className="grid min-w-0 content-center gap-1 [grid-area:dl] @[440px]:grid-cols-3 @[440px]:gap-2">
          {outcomes.map(([label, value]) => (
            <div
              key={label}
              className={cn(
                'flex min-w-0 items-center justify-between gap-1.5 rounded-v2-xs px-2 py-0.5 @[300px]:rounded-v2-sm @[300px]:px-2.5 @[300px]:py-1 [@media(min-height:1000px)]:@[440px]:flex-col-reverse [@media(min-height:1000px)]:@[440px]:items-start [@media(min-height:1000px)]:@[440px]:gap-1 [@media(min-height:1000px)]:@[440px]:p-4',
                OUTCOME_TONES[label]
              )}
            >
              <dt className="min-w-0 truncate text-[11px] leading-4 @[300px]:text-[12px]">{label}</dt>
              <dd className="text-[13px] leading-4 font-medium tabular-nums @[300px]:text-[15px] @[300px]:leading-5 [@media(min-height:1000px)]:@[440px]:text-[30px] [@media(min-height:1000px)]:@[440px]:leading-[34px] [@media(min-height:1000px)]:@[440px]:font-normal [@media(min-height:1000px)]:@[440px]:tracking-[-0.04em]">
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </WidgetCard>
  )
}

function Bar({ value, max, highlight, tip }: { value: number; max: number; highlight: boolean; tip: string }) {
  return (
    <ChartTip tip={tip}>
      <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-v2-surface-muted">
        <div
          className={cn('h-full rounded-full', highlight ? 'bg-v2-data-coral' : 'bg-v2-data-lavender')}
          style={{ width: max ? `${(value / max) * 100}%` : 0 }}
        />
      </div>
    </ChartTip>
  )
}

function WidgetNote({ children }: { children: string }) {
  return <p className="v2-body text-v2-text-secondary">{children}</p>
}
