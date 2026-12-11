import { DEMO_PROFILES, HORIZON_DAYS, type CohortResult, type ForecastInsights, type TeamSummary } from '@mortar/core'
import { useLayoutEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { formatDate, formatRm, formatRmCompact, STAGE_LABELS } from '@/components/case'
import { addDays } from '@/components/forecast/forecast'
import type { FirmLoad } from '@/components/legal/legal'
import { AvatarPhoto } from '@/components/people/StaffIdentity'
import { STALLED_VALUE_DEFINITION } from '@/components/chase/TodayRail'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { ChartTip } from '@/components/v2/ChartTip'
import { WidgetCard } from '@/components/v2/Card'
import { cn } from '@/lib/utils'
import { WidgetLink } from './Overview'

const shortDate = (date: string) => formatDate(date).replace(/ \d{4}$/, '')
const EMPTY_FIGURE = '·'

/**
 * How many list rows of `rowPx` (with `gapPx` between them) fit the box the
 * ref measures, so a widget on the never-scrolling Overview shows fewer rows
 * instead of spilling (#395). With `minColPx` it also counts tile columns.
 * Before layout, and where nothing is measured (jsdom), every row shows.
 */
function useFitRows(max: number, rowPx: number, gapPx: number, minColPx?: number) {
  const ref = useRef<HTMLDivElement>(null)
  const [count, setCount] = useState(max)
  useLayoutEffect(() => {
    const box = ref.current
    if (!box) return
    const fit = () => {
      if (!box.clientHeight) return setCount(max)
      const rows = Math.max(1, Math.floor((box.clientHeight + gapPx) / (rowPx + gapPx)))
      const cols = minColPx ? Math.max(1, Math.floor((box.clientWidth + gapPx) / (minColPx + gapPx))) : 1
      setCount(Math.min(max, rows * cols))
    }
    const observer = new ResizeObserver(fit)
    observer.observe(box)
    fit()
    return () => observer.disconnect()
  }, [max, rowPx, gapPx, minColPx])
  return [ref, count] as const
}

/** The link a widget shows when it had to leave rows out. */
function viewAll(to: string, shown: number, total: number) {
  return shown < total ? <WidgetLink to={to}>View All {total}</WidgetLink> : undefined
}

export function expectedFigure({ forecast }: ForecastInsights) {
  return forecast.support === 'supported' ? Math.round(forecast.expectedSignings) : EMPTY_FIGURE
}

export function SigningWeeks({
  insights,
  legal = false,
  compact = false
}: {
  insights: ForecastInsights
  legal?: boolean
  compact?: boolean
}) {
  const { asOf, outlook } = insights
  const weeks = [0, 7, 14, 21, HORIZON_DAYS].map((day) => ({ date: addDays(asOf, day), expected: 0 }))
  for (const row of outlook) {
    if (row.probability === null) continue
    const week = weeks.find((week) => row.deadline <= week.date)
    if (week) week.expected += row.probability
  }
  const peak = Math.max(...weeks.map((week) => week.expected))
  const total = expectedFigure(insights)
  return (
    <WidgetCard
      title={legal ? 'Signing Outlook' : 'Expected Signings By Week'}
      meta={`${outlook.length === 0 ? 0 : total}${compact ? '' : ' By Day 30'}`}
      index={legal ? 1 : 0}
      className="gap-2"
    >
      {outlook.length === 0 ? (
        <WidgetNote>No signings are expected before day 30.</WidgetNote>
      ) : insights.forecast.support !== 'supported' ? (
        <WidgetNote>There aren’t enough past signings for an estimate.</WidgetNote>
      ) : (
        <ul className="flex h-full min-h-0 items-stretch justify-around gap-2 text-center text-[12px] tabular-nums">
          {weeks.map(({ date, expected }) => (
            <li key={date} className="flex min-w-0 flex-1 flex-col items-center gap-1">
              <span className="font-medium">{expected.toFixed(1)}</span>
              <div className="flex min-h-0 flex-1 items-end" aria-hidden="true">
                <div
                  className={cn(
                    'min-h-0.5 w-[clamp(20px,3.4vw,48px)] rounded-v2-xs',
                    expected > 0 && expected === peak ? 'bg-v2-data-coral' : 'bg-v2-data-lavender'
                  )}
                  style={{ height: peak ? `${(expected / peak) * 100}%` : 0 }}
                />
              </div>
              <span className="whitespace-nowrap text-v2-text-muted">{shortDate(date)}</span>
            </li>
          ))}
        </ul>
      )}
    </WidgetCard>
  )
}

export function BookingHolders({ insights, signed }: { insights: ForecastInsights; signed: number }) {
  const count = (holder: ForecastInsights['waiting']['groups'][number]['holder']) =>
    insights.waiting.groups.find((group) => group.holder === holder)?.count ?? 0
  const holders = [
    { label: 'Buyer', count: count('buyer'), colour: 'bg-v2-data-lavender' },
    { label: 'Bank', count: count('bank'), colour: 'bg-v2-data-purple' },
    { label: 'Solicitor', count: count('solicitor'), colour: 'bg-v2-data-blue' },
    { label: 'Signed', count: signed, colour: 'bg-v2-data-lavender-soft' },
    { label: 'Us', count: count('developer'), colour: 'bg-v2-data-coral' }
  ]
  const total = holders.reduce((sum, holder) => sum + holder.count, 0)
  return (
    <WidgetCard title="Who Holds Each Booking" meta={total} index={1} className="gap-2">
      {total === 0 ? (
        <WidgetNote>No booking is held by anyone yet.</WidgetNote>
      ) : (
        <>
          <div aria-hidden="true" className="flex h-3 gap-0.5 overflow-hidden rounded-full">
            {holders
              .filter((holder) => holder.count > 0)
              .map((holder) => (
                <div key={holder.label} className={holder.colour} style={{ flex: holder.count }} />
              ))}
          </div>
          <ul className="mt-3 flex flex-wrap gap-x-2 gap-y-1 text-[12px] leading-4 text-v2-text-secondary">
            {holders.map((holder) => (
              <li key={holder.label} className="flex items-center gap-1">
                <span aria-hidden="true" className={cn('size-1.5 rounded-full', holder.colour)} />
                {holder.label} <span className="tabular-nums">{holder.count}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </WidgetCard>
  )
}

export function ExpectedByStage({ insights }: { insights: ForecastInsights }) {
  const byStage = new Map<ForecastInsights['outlook'][number]['stage'], number>()
  for (const row of insights.outlook) {
    if (row.probability !== null) byStage.set(row.stage, (byStage.get(row.stage) ?? 0) + row.probability)
  }
  const rows = [...byStage].sort((a, b) => b[1] - a[1])
  const peak = rows[0]?.[1] ?? 0
  const [fit, shown] = useFitRows(Math.min(rows.length, 4), 16, 6)
  return (
    <WidgetCard
      title="Expected By Stage"
      meta={expectedFigure(insights)}
      index={2}
      action={viewAll('/forecast', shown, rows.length)}
      className="gap-2"
    >
      {rows.length ? (
        <div ref={fit} className="h-full min-h-0 overflow-hidden">
          <ul className="space-y-1.5 text-[12px]">
            {rows.slice(0, shown).map(([stage, expected], index) => (
              <li key={stage} className="grid grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_2.25rem] items-center gap-2">
                <span className="truncate">
                  {STAGE_LABELS[stage]} · {insights.waiting.rows.filter((row) => row.stage === stage).length}
                </span>
                <Bar
                  value={expected}
                  max={peak}
                  highlight={index === 0}
                  tip={`${STAGE_LABELS[stage]}: ${expected.toFixed(1)} expected to sign`}
                />
                <span className="text-right tabular-nums">{expected.toFixed(1)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <WidgetNote>No signing estimate is available by stage.</WidgetNote>
      )}
    </WidgetCard>
  )
}

export function PanelLoad({ firms, count, manager = false }: { firms: FirmLoad[]; count: number; manager?: boolean }) {
  const peak = firms[0]?.awaiting ?? 0
  const top = Math.min(firms.length, 5)
  const [fit, shown] = useFitRows(top, manager ? 16 : 66, manager ? 4 : 8, manager ? undefined : 104)
  return (
    <WidgetCard
      title={manager ? 'Legal Panel Load' : 'Panel Load'}
      meta={manager ? 'Awaiting SPA' : count}
      index={manager ? 2 : 0}
      action={viewAll('/legal', shown, firms.length)}
      className="gap-1.5"
    >
      {firms.length === 0 ? (
        <WidgetNote>No firm is waiting on a signing.</WidgetNote>
      ) : (
        <div ref={fit} className="h-full min-h-0 overflow-hidden">
          <ul
            className={cn(
              'text-[12px] leading-4',
              manager ? 'space-y-1' : 'grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-2'
            )}
          >
            {firms.slice(0, shown).map((firm, index) => (
              <li
                key={firm.firm}
                className={cn(
                  'min-w-0',
                  manager ? 'grid grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)_1rem] items-center gap-2' : 'space-y-1'
                )}
              >
                <span className="block truncate text-[11px]">{firm.firm}</span>
                {!manager && <span className="block text-[17px] tabular-nums">{firm.awaiting}</span>}
                <Bar
                  value={firm.awaiting}
                  max={peak}
                  highlight={index === 0}
                  tip={`${firm.firm}: ${firm.awaiting} awaiting SPA`}
                />
                {manager ? (
                  <span className="text-right tabular-nums">{firm.awaiting}</span>
                ) : (
                  <span className="block whitespace-nowrap text-[11px] text-v2-text-muted">
                    {firm.medianDays} d · {formatRmCompact(firm.valueRm)}
                  </span>
                )}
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
        <div className="flex w-0 min-w-full flex-col self-start [grid-area:text] @max-[299px]:sr-only @[440px]:self-center">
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
