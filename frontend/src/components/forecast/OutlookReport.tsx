import { useMemo, type ReactNode } from 'react'
import {
  HORIZON_DAYS,
  backtest,
  type Backtest,
  type Dataset,
  type ForecastInsights,
  type InsightBooking
} from '@mortar/core'
import { STAGE_LABELS, formatDate, formatPercent } from '@/components/case'
import { StatusPill } from '@/components/ui/status-pill'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { BarTrack, HorizontalBars, ValueRows, VerticalBars } from './ReportCharts'
import { FigureStrip, ReportBody, ReportPane } from './ReportPane'
import { ReportTable, ReportTableTabs, assignedToColumn, unitColumn } from './ReportTable'
import { ASSIGNED_REACH_NOTE, addDays, type HistoryReach } from './forecast'

/** Bands where the method promised at least this much more than happened: where it was over-confident. */
const OVER_CONFIDENT_BY = 0.1

/**
 * The accuracy check: the same method run at a past cut-off, from what was
 * recorded by then, against the signings that followed. One sentence, the
 * bands with their case counts, and where it promised more than happened.
 */
function AccuracyCheck({ accuracy, reach }: { accuracy: Backtest | null; reach: HistoryReach }) {
  if (reach === 'assigned') return <p>Accuracy check: not shown here. {ASSIGNED_REACH_NOTE}</p>
  if (!accuracy) return null
  const on = reach === 'own' ? ' on your bookings' : ''
  if (accuracy.support !== 'validated') {
    return (
      <p>
        Accuracy check{on}: not enough history before {formatDate(accuracy.cutoff)} to run the method then.
      </p>
    )
  }
  const bands = accuracy.calibration.filter((band) => band.n > 0)
  const overConfident = bands.filter((band) => band.predicted - band.observed >= OVER_CONFIDENT_BY)
  return (
    <div className="space-y-2">
      <p>
        Accuracy check{on}: at {formatDate(accuracy.cutoff)}, the method expected {accuracy.predicted.toFixed(1)}{' '}
        signings by booking day 30; {accuracy.observed} happened.
        {overConfident.length > 0
          ? ` It was over-confident in the ${overConfident
              .map(
                (band) =>
                  `${band.bucket} band (${formatPercent(band.predicted)} expected, ${formatPercent(band.observed)} happened, ${band.n} booking${band.n === 1 ? '' : 's'})`
              )
              .join(' and the ')}.`
          : ''}
      </p>
      <Table className="[&_td]:px-2 [&_th]:px-2">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead>Signing Chance</TableHead>
            <TableHead className="text-right">Bookings</TableHead>
            <TableHead className="text-right">Expected</TableHead>
            <TableHead className="text-right">Happened</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {accuracy.calibration.map((band) => (
            <TableRow key={band.bucket}>
              <TableCell>{band.bucket}</TableCell>
              <TableCell className="text-right tabular-nums">{band.n}</TableCell>
              <TableCell className="text-right tabular-nums">
                {band.n === 0 ? '\u2014' : formatPercent(band.predicted)}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {band.n === 0 ? '\u2014' : formatPercent(band.observed)}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      <p className="text-[13px]">Not measured on real bookings.</p>
    </div>
  )
}

function shortDate(date: string) {
  return formatDate(date).slice(0, -5)
}

function weeklySignings({ asOf, outlook }: ForecastInsights) {
  return Array.from({ length: 5 }, (_, index) => {
    const start = addDays(asOf, index * 7)
    const end = addDays(start, 7)
    const value = outlook
      .filter(({ deadline }) => deadline >= start && deadline < end)
      .reduce((expected, { probability }) => expected + (probability ?? 0), 0)
    return { label: shortDate(start), value }
  })
}

function stageSignings(outlook: ForecastInsights['outlook']) {
  const stages = new Map<ForecastInsights['outlook'][number]['stage'], { count: number; expected: number }>()

  for (const { stage, probability } of outlook) {
    const group = stages.get(stage) ?? { count: 0, expected: 0 }
    group.count += 1
    group.expected += probability ?? 0
    stages.set(stage, group)
  }

  return [...stages.entries()]
    .sort(([, a], [, b]) => b.expected - a.expected)
    .map(([stage, { count, expected }]) => ({
      label: `${STAGE_LABELS[stage]} · ${count} ${count === 1 ? 'Booking' : 'Bookings'}`,
      value: expected
    }))
}

function OutlookTables({ outlook, appointments }: Pick<ForecastInsights, 'outlook' | 'appointments'>) {
  const appointmentRows = [
    ...appointments.overdue.map((row) => ({ ...row, overdue: true })),
    ...appointments.upcoming.map((row) => ({ ...row, overdue: false }))
  ]
  const stageColumn = {
    label: 'Stage',
    cell: ({ stage }: Pick<InsightBooking, 'stage'>) => STAGE_LABELS[stage]
  }
  return (
    <ReportTableTabs
      tabs={[
        {
          id: 'bookings',
          label: 'Bookings',
          count: outlook.length,
          sort: 'Highest Chance First',
          content: (
            <ReportTable
              rows={outlook}
              columns={[
                unitColumn,
                stageColumn,
                {
                  label: 'Signing Chance',
                  numeric: true,
                  cell: ({ probability }) =>
                    probability === null ? (
                      'No Estimate'
                    ) : (
                      <span className="flex items-center justify-between gap-2">
                        {/* The bar gives way below 1400 px so every column fits the card at 1280. */}
                        <span className="hidden w-16 shrink-0 min-[1400px]:block">
                          <BarTrack share={probability} />
                        </span>
                        {formatPercent(probability)}
                      </span>
                    )
                },
                { label: 'Day-30 Deadline', numeric: true, cell: ({ deadline }) => formatDate(deadline) }
              ]}
              empty="No unsigned, unclosed bookings are under 30 days from booking."
            />
          )
        },
        {
          id: 'appointments',
          label: 'Sent For Signing',
          count: appointmentRows.length,
          sort: 'Overdue First',
          content: (
            <ReportTable
              rows={appointmentRows}
              columns={[
                unitColumn,
                stageColumn,
                {
                  label: 'Sent For Signing',
                  cell: ({ appointmentOn, overdue }) => (
                    <span className="inline-flex items-center gap-2 tabular-nums">
                      {formatDate(appointmentOn)}
                      {overdue ? <StatusPill tone="warning">Overdue</StatusPill> : null}
                    </span>
                  )
                },
                assignedToColumn
              ]}
              empty={`No confirmed sent-for-signing dates fall within ${formatDate(appointments.from)} Through ${formatDate(appointments.to)}.`}
            />
          )
        }
      ]}
    />
  )
}

function OutlookMethod({
  insights,
  accuracy,
  reach
}: {
  insights: ForecastInsights
  accuracy: Backtest | null
  reach: HistoryReach
}) {
  const { appointments, forecast, history, open } = insights
  const historyScope = history.scope === 'project' ? 'project-wide history' : 'your accessible history'

  return (
    <>
      <p>
        Each chance is the observed share of resolved bookings at a similar stage and booking age that signed by day 30.
        When a stage-and-age comparison has fewer than 8 resolved cases, the estimate falls back to the wider stage
        history when it has 8 cases, then to overall history.
      </p>
      {forecast.support === 'supported' ? (
        <p>
          The estimate is {forecast.expectedSignings.toFixed(1)} expected SPA signings across {forecast.liveBookings}{' '}
          eligible bookings.
        </p>
      ) : null}
      <p>
        History sample: {history.resolved} resolved bookings, {history.signed} signed by booking day 30, as of{' '}
        {formatDate(history.asOf)} in {historyScope}.
      </p>
      <p>
        Signed bookings, closed bookings, and bookings aged 30 days or older are outside the estimate but remain in the
        reports. A buyer withdrawal without recorded closure stays in the estimate and does not establish current
        willingness to proceed.
      </p>
      {open.olderCount > 0 ? (
        <p>
          {open.olderCount} unsigned booking{open.olderCount === 1 ? '' : 's'} aged 30 days or older{' '}
          {open.olderCount === 1 ? 'is' : 'are'} outside this estimate and still in the reports.
        </p>
      ) : null}
      <p>
        The range assumes independent booking outcomes with fixed historical chances. It does not capture all
        uncertainty.
      </p>
      <p>
        Sent-for-signing dates run from {formatDate(appointments.from)} through {formatDate(appointments.to)}. Overdue
        dates belong to unsigned bookings. The record does not say why a signing is still open.
        {appointments.undatedCount > 0
          ? ` ${appointments.undatedCount} sent-for-signing record${appointments.undatedCount === 1 ? ' has' : 's have'} a missing date.`
          : ''}
      </p>
      <AccuracyCheck accuracy={accuracy} reach={reach} />
    </>
  )
}

export function OutlookReport({
  title,
  summary,
  insights,
  dataset,
  reach,
  scope
}: {
  title: string
  summary: string
  insights: ForecastInsights
  dataset: Dataset | null
  reach: HistoryReach
  scope: ReactNode
}) {
  const { asOf, forecast, appointments, outlook } = insights
  const shortWindow = useMediaQuery('(max-height: 899px)')
  const supported = forecast.support === 'supported'
  const accuracy = useMemo(
    () => (dataset && reach !== 'assigned' ? backtest(dataset, addDays(asOf, -HORIZON_DAYS)) : null),
    [asOf, dataset, reach]
  )

  const lastCheck =
    accuracy?.support === 'validated' ? (
      <ValueRows
        title={`Last Check, ${shortDate(accuracy.cutoff)}`}
        rows={[
          { label: 'Expected', value: accuracy.predicted.toFixed(1) },
          { label: 'Signed By Day 30', value: accuracy.observed }
        ]}
      />
    ) : null
  const byStage = supported ? <HorizontalBars title="Expected By Stage" rows={stageSignings(outlook)} /> : null

  return (
    <ReportPane
      title={title}
      summary={summary}
      method={
        <>
          <OutlookMethod insights={insights} accuracy={accuracy} reach={reach} />
          {scope}
          {shortWindow ? (lastCheck ?? byStage) : null}
        </>
      }
    >
      {!supported ? (
        <p role="status" className="px-6 pb-3 text-[13px] text-v2-text-muted">
          The signing estimate needs more resolved booking history.
        </p>
      ) : null}
      <FigureStrip
        figures={[
          {
            label: 'Expected SPAs By Day 30',
            value: supported ? Math.round(forecast.expectedSignings) : '\u2014'
          },
          {
            label: 'Likely Range',
            value: supported ? `${forecast.rangeLow} – ${forecast.rangeHigh}` : '\u2014'
          },
          { label: 'Bookings In The Estimate', value: forecast.liveBookings },
          {
            label: 'Sent For Signing, Next 30 Days',
            value: appointments.upcoming.length,
            pill:
              appointments.overdue.length > 0 ? (
                <StatusPill tone="warning">{appointments.overdue.length} Overdue</StatusPill>
              ) : null
          }
        ]}
      />
      <ReportBody
        charts={
          <>
            {supported ? (
              <VerticalBars
                title="By Day-30 Deadline Week"
                label="Expected SPAs grouped by the week of each booking’s day-30 deadline"
                rows={weeklySignings(insights)}
              />
            ) : null}
            {!shortWindow || lastCheck ? byStage : null}
            {shortWindow ? null : lastCheck}
          </>
        }
      >
        <OutlookTables outlook={outlook} appointments={appointments} />
      </ReportBody>
    </ReportPane>
  )
}
