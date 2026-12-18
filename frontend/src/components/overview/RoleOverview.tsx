import { useMemo, type ComponentProps, type ReactNode } from 'react'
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
import { firmLoad, isLegalStall, legalQueue } from '@/components/legal/legal'
import { Overview, OverviewQueue } from './Overview'
import { BookingHolders, ExpectedByStage, PanelLoad, SigningWeeks, SpaRate, TeamLoad, expectedFigure } from './Widgets'
import type { QueueItem } from './queue'

type LayoutProps = Pick<
  ComponentProps<typeof Overview>,
  'loading' | 'failed' | 'refreshFailed' | 'onRetry' | 'suggested'
>
type QueueProps = Partial<Pick<ComponentProps<typeof OverviewQueue>, 'onInspect' | 'onFollowUp' | 'busy'>>

const SIGNING_COUNTS = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']

export function RoleOverview({
  snapshot,
  cases,
  profile,
  items,
  stalled,
  stalledValueRm,
  deskCount,
  due,
  actions,
  team,
  awaiting,
  overdue,
  onInspect,
  onFollowUp,
  busy,
  detail: deskDetail,
  heroAction,
  doNow,
  queue,
  ...layout
}: LayoutProps &
  QueueProps & {
    snapshot: Snapshot | null
    cases: CaseSummary[]
    profile: StaffProfile
    items: QueueItem[]
    stalled: CaseSummary[]
    stalledValueRm: number
    deskCount: number
    due: number
    actions: number
    team?: TeamSummary | null
    awaiting?: number
    overdue?: number
    /** The desk personas' Today: the hero's line after the greeting, its one Accent action, and the
     * Do This Now and Next Up cards that take the forecast widgets' and My Queue's places. */
    detail?: string
    heroAction?: { label: string; to: string }
    doNow?: ReactNode
    queue?: ReactNode
  }) {
  const { persona } = profile
  const manager = persona === 'manager'
  const loan = persona === 'loan-admin'
  const legal = persona === 'legal-admin'
  const data = useMemo(() => {
    if (!snapshot) return null
    const dataset = datasetFor(snapshot)
    const asOf = snapshot.meta.referenceDate
    const insights = forecastInsights(dataset, asOf, { model: snapshot.forecastModel })
    const { from, to } = defaultCohortDates(asOf)
    const legalRows = legal || manager ? legalQueue(snapshot.bookings, cases, snapshot.events) : []
    return {
      insights,
      legalRows,
      firms: firmLoad(legalRows),
      cohort: manager ? cohortResult(dataset, from, to, asOf) : null
    }
  }, [snapshot, cases, legal, manager])

  const stalledValue = {
    label: loan || manager ? 'Stalled Booking Value' : 'Stalled Value',
    value: formatRmCompact(stalledValueRm),
    tooltip: `${formatRm(stalledValueRm)}. ${manager ? 'Across all desks.' : 'All accessible bookings.'} ${STALLED_VALUE_DEFINITION}`
  }
  const { insights, legalRows = [], firms = [], cohort } = data ?? {}
  const forecast = insights?.forecast
  const expected = {
    label: 'Expected SPAs By Day 30',
    value: insights ? expectedFigure(insights) : '·',
    tooltip:
      forecast?.support === 'supported'
        ? `${forecast.rangeLow} to ${forecast.rangeHigh} is the likely range.`
        : 'There aren’t enough past signings for an estimate.'
  }
  const median = insights?.turnaround.bookingToSigning.medianDays
  const longest = legalRows[0]
  const legalValue = firms.reduce((sum, firm) => sum + firm.valueRm, 0)
  const cells = manager
    ? [
        { label: 'Open Bookings', value: team?.openBookings ?? 0, tooltip: 'Across all desks.' },
        stalledValue,
        expected,
        {
          label: 'Median Booking To Signing',
          value: median == null ? '·' : `${Math.round(median)} d`,
          tooltip: 'Across all desks.'
        }
      ]
    : legal
      ? [
          {
            label: 'Awaiting SPA',
            value: legalRows.length,
            tooltip: `${legalRows.filter(({ summary }) => summary.daysSinceSpaSet === null).length} with no appointment yet.`
          },
          {
            label: 'Past The Threshold',
            value: legalRows.filter(({ summary }) => summary.stallReasons.some(isLegalStall)).length,
            tooltip: `${insights?.appointments.overdue.length ?? 0} signing appointments missed.`
          },
          {
            label: 'Longest Wait',
            value: longest ? `${longest.summary.daysSinceLoIssued} d` : '·',
            tooltip: longest ? `${longest.booking.id}. Days since the letter of offer.` : undefined
          },
          {
            label: 'Value Held',
            value: formatRmCompact(legalValue),
            tooltip: `${formatRm(legalValue)} across ${legalRows.length} bookings awaiting SPA.`
          }
        ]
      : loan
        ? [
            { label: 'Need A Move From You', value: deskCount, tooltip: `${due} tasks due or overdue.` },
            stalledValue,
            {
              label: 'With The Bank',
              value: insights?.waiting.groups.find((group) => group.holder === 'bank')?.count ?? 0,
              tooltip: `Of ${insights?.open.count ?? 0} unsigned bookings.`
            },
            ...(doNow
              ? [
                  {
                    label: 'No Update 10+ Days',
                    value: stalled.filter((summary) => summary.daysSinceEvidence >= 10).length
                  }
                ]
              : [expected])
          ]
        : [
            { label: 'Stalled Bookings', value: deskCount },
            stalledValue,
            { label: 'No Update 10+ Days', value: stalled.filter((summary) => summary.daysSinceEvidence >= 10).length },
            { label: 'Due Or Overdue', value: due }
          ]
  const stats = manager
    ? [
        { label: 'overdue cases', value: overdue },
        { label: 'awaiting reply', value: awaiting },
        { label: 'decisions', value: items.length }
      ]
    : [
        { label: legal ? 'need your move' : loan ? 'need a move' : 'stalled', value: deskCount },
        { label: 'due or overdue', value: due },
        legal
          ? { label: 'awaiting SPA', value: legalRows.length }
          : loan
            ? { label: 'stalled value', value: stalledValue.value }
            : { label: 'actions', value: actions }
      ]
  const oldest = items.reduce<QueueItem | undefined>(
    (oldest, item) => (!oldest || item.since > oldest.since ? item : oldest),
    undefined
  )
  const first = profile.callName ?? profile.name.split(' ')[0]
  let detail = 'Nothing is waiting on you today.'
  if (layout.failed) {
    detail = 'Your queue could not load.'
  } else if (manager) {
    detail = `${items.length} ${items.length === 1 ? 'case waits' : 'cases wait'} on a decision from you today.`
  } else if (legal) {
    detail = `${SIGNING_COUNTS[deskCount] ?? deskCount} SPA ${deskCount === 1 ? 'signing needs' : 'signings need'} a move from you today.`
  } else if (deskDetail) {
    detail = deskDetail
  } else if (oldest) {
    detail = `One booking has waited ${oldest.since} ${oldest.since === 1 ? 'day' : 'days'} for a decision.`
  }

  return (
    <Overview
      {...layout}
      persona={persona}
      meta={`Good morning, ${first}. ${detail}`}
      stats={stats}
      cells={cells}
      empty={items.length === 0}
      action={heroAction}
      today={!!doNow}
      widgets={
        doNow ? (
          <>
            {doNow}
            {insights &&
              (legal ? <PanelLoad firms={firms} count={legalRows.length} /> : <BookingHolders cases={cases} />)}
          </>
        ) : (
          insights &&
          (manager && cohort && team ? (
            <>
              <SpaRate result={cohort} />
              <TeamLoad team={team} />
              <PanelLoad firms={firms} count={legalRows.length} manager />
            </>
          ) : legal ? (
            <>
              <PanelLoad firms={firms} count={legalRows.length} />
              <SigningWeeks insights={insights} legal />
            </>
          ) : (
            <>
              <SigningWeeks insights={insights} compact={loan} />
              <BookingHolders cases={cases} />
              {loan && <ExpectedByStage insights={insights} />}
            </>
          ))
        )
      }
      queue={
        queue ??
        (onInspect && (
          <OverviewQueue items={items} onInspect={onInspect} onFollowUp={onFollowUp} busy={busy} loan={loan} />
        ))
      }
    />
  )
}
