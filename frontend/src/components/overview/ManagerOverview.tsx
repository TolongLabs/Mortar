import { useMemo, type ComponentProps } from 'react'
import {
  cohortResult,
  forecastInsights,
  type CaseSummary,
  type Snapshot,
  type StaffProfile,
  type TeamSummary
} from '@mortar/core'
import { formatRm, formatRmCompact } from '@/components/case'
import { STALLED_VALUE_DEFINITION } from '@/components/chase/TodayRail'
import { datasetFor, defaultCohortDates } from '@/components/forecast/forecast'
import { firmLoad, legalQueue } from '@/components/legal/legal'
import { Overview, OverviewQueue } from './Overview'
import { PanelLoad, SpaRate, TeamLoad, expectedFigure } from './Widgets'

export function ManagerOverview({
  snapshot,
  cases,
  profile,
  items,
  team,
  awaiting,
  overdue,
  onInspect,
  onFollowUp,
  busy,
  ...layout
}: Pick<ComponentProps<typeof Overview>, 'loading' | 'failed' | 'refreshFailed' | 'onRetry' | 'suggested'> &
  ComponentProps<typeof OverviewQueue> & {
    snapshot: Snapshot | null
    cases: CaseSummary[]
    profile: StaffProfile
    team: TeamSummary | null
    awaiting: number
    overdue: number
  }) {
  const data = useMemo(() => {
    if (!snapshot) return null
    const dataset = datasetFor(snapshot)
    const asOf = snapshot.meta.referenceDate
    const { from, to } = defaultCohortDates(asOf)
    return {
      insights: forecastInsights(dataset, asOf, { model: snapshot.forecastModel }),
      firms: firmLoad(legalQueue(snapshot.bookings, cases, snapshot.events)),
      cohort: cohortResult(dataset, from, to, asOf)
    }
  }, [snapshot, cases])

  const stalledValueRm = team?.valueAtRisk ?? 0
  const forecast = data?.insights.forecast
  const median = data?.insights.turnaround.bookingToSigning.medianDays
  const first = profile.callName ?? profile.name.split(' ')[0]
  const detail = layout.failed
    ? 'Your queue could not load.'
    : `${items.length} ${items.length === 1 ? 'case waits' : 'cases wait'} on a decision from you today.`

  return (
    <Overview
      {...layout}
      meta={`Good morning, ${first}. ${detail}`}
      stats={[
        { label: 'overdue cases', value: overdue },
        { label: 'awaiting reply', value: awaiting },
        { label: 'decisions', value: items.length }
      ]}
      cells={[
        { label: 'Open Bookings', value: team?.openBookings ?? 0, tooltip: 'Across all desks.' },
        {
          label: 'Stalled Booking Value',
          value: formatRmCompact(stalledValueRm),
          tooltip: `${formatRm(stalledValueRm)}. Across all desks. ${STALLED_VALUE_DEFINITION}`
        },
        {
          label: 'Expected SPAs By Day 30',
          value: data ? expectedFigure(data.insights) : '·',
          tooltip:
            forecast?.support === 'supported'
              ? `${forecast.rangeLow} to ${forecast.rangeHigh} is the likely range.`
              : 'There aren’t enough past signings for an estimate.'
        },
        {
          label: 'Median Booking To Signing',
          value: median == null ? '·' : `${Math.round(median)} d`,
          tooltip: 'Across all desks.'
        }
      ]}
      empty={items.length === 0}
      widgets={
        data &&
        team && (
          <>
            <SpaRate result={data.cohort} />
            <TeamLoad team={team} />
            <PanelLoad firms={data.firms} />
          </>
        )
      }
      queue={<OverviewQueue items={items} onInspect={onInspect} onFollowUp={onFollowUp} busy={busy} />}
    />
  )
}
