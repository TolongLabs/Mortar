import { DEMO_PROFILES, HORIZON_DAYS, type CohortResult, type ForecastInsights, type TeamSummary } from '@mortar/core'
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
  return (
    <WidgetCard title="Expected By Stage" meta={expectedFigure(insights)} index={2} className="gap-2">
      {rows.length ? (
        <ul className="space-y-1.5 text-[12px]">
          {rows.slice(0, 4).map(([stage, expected], index) => (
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
      ) : (
        <WidgetNote>No signing estimate is available by stage.</WidgetNote>
      )}
    </WidgetCard>
  )
}

export function PanelLoad({ firms, count, manager = false }: { firms: FirmLoad[]; count: number; manager?: boolean }) {
  const peak = firms[0]?.awaiting ?? 0
  return (
    <WidgetCard
      title={manager ? 'Legal Panel Load' : 'Panel Load'}
      meta={manager ? 'Awaiting SPA' : count}
      index={manager ? 2 : 0}
      className="gap-1.5"
    >
      {firms.length === 0 ? (
        <WidgetNote>No firm is waiting on a signing.</WidgetNote>
      ) : (
        <ul className={cn('text-[12px] leading-4', manager ? 'space-y-1' : 'grid grid-cols-3 gap-2 xl:grid-cols-5')}>
          {firms.slice(0, 5).map((firm, index) => (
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
      )}
    </WidgetCard>
  )
}

export function TeamLoad({ team }: { team: TeamSummary }) {
  const rows = [...team.rows]
    .filter((row) => row.stalled > 0)
    .sort((a, b) => b.stalled - a.stalled)
    .slice(0, 4)
  const peak = rows[0]?.stalled ?? 0
  return (
    <WidgetCard
      title="Team Load"
      meta="Stalled"
      index={1}
      action={<WidgetLink to="/team">Open Team</WidgetLink>}
      className="gap-1.5"
    >
      {rows.length === 0 ? (
        <WidgetNote>No bookings are stalled across the desks.</WidgetNote>
      ) : (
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
      )}
    </WidgetCard>
  )
}

export function SpaRate({ result }: { result: CohortResult }) {
  return (
    <WidgetCard
      title="30-Day SPA Rate"
      index={0}
      action={<WidgetLink to="/forecast?report=conversion">Open Forecast</WidgetLink>}
      className="gap-1.5 bg-v2-tint-lavender"
    >
      <div className="flex items-center gap-4">
        <span className="shrink-0 text-[40px] leading-[44px] tracking-[-0.04em] tabular-nums">
          {result.rate === null ? EMPTY_FIGURE : `${Math.round(100 * result.rate)}%`}
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <p className="text-sm leading-5 font-medium">Verified signed by day 30</p>
          <p className="font-v2-serif text-[15px] leading-[22px] text-v2-text-secondary">
            {result.signedByDay30} of {result.enrolled} bookings made {shortDate(result.from)} to {shortDate(result.to)}
            .
          </p>
        </div>
      </div>
      <dl className="mt-2 flex gap-4 text-[12px] leading-4">
        {(
          [
            ['Signed Later', result.signedLater],
            ['Exited', result.exited],
            ['Still Unsigned', result.unsigned]
          ] as const
        ).map(([label, value]) => (
          <div key={label}>
            <dt className="text-v2-text-muted">{label}</dt>
            <dd className="text-[17px] tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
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
  return <p className="font-v2-serif text-[15px] leading-[22px] text-v2-text-secondary">{children}</p>
}
