import { useId, useMemo, useState } from 'react'
import { cohortResult, type CohortResult, type Dataset, type ForecastInsights, type Stage } from '@mortar/core'
import { DateField } from '@/components/bookings/DateField'
import { STAGE_LABELS, formatDate, formatDays, formatPercent } from '@/components/case'
import { Label } from '@/components/ui/label'
import { useMediaQuery } from '@/hooks/useMediaQuery'
import { ChartBlock, HorizontalBars, StackedBar } from './ReportCharts'
import { FigureStrip, ReportBody, ReportPane, type ReportProps } from './ReportPane'
import { ReportTable, ReportTableTabs, unitColumn } from './ReportTable'
import { ASSIGNED_REACH_NOTE, defaultCohortDates, type HistoryReach } from './forecast'

const SIGNING_STAGES = new Set<Stage>(['booked', 'loan_applied', 'lo_issued'])
const MATURING_NOTE = 'Some bookings have not reached day 30, so this result is not final.'

function CohortMethod({ result, reach }: { result: CohortResult | null; reach: HistoryReach }) {
  if (reach === 'assigned') return <p>Not shown here. {ASSIGNED_REACH_NOTE}</p>
  if (!result) return null

  const { signedByDay30, enrolled, signedLater, exited, unsigned, maturing, asOf, rate } = result
  return (
    <>
      {reach === 'own' && enrolled > 0 ? (
        <p>
          {signedByDay30} of {enrolled} of your bookings signed by booking day 30 ({formatPercent(rate)}).
        </p>
      ) : null}
      <p>The day-30 share uses confirmed signings from the selected intake.</p>
      <ul className="space-y-1">
        <li>
          <strong>Enrolled.</strong> {enrolled} {enrolled === 1 ? 'booking' : 'bookings'} made in these dates.
        </li>
        <li>
          <strong>Signed By Day 30.</strong> {signedByDay30} confirmed SPA{' '}
          {signedByDay30 === 1 ? 'signing' : 'signings'} by booking day 30.
        </li>
        <li>
          <strong>Signed Later.</strong> {signedLater} {signedLater === 1 ? 'booking' : 'bookings'} signed after day 30,
          outside this rate.
        </li>
        <li>
          <strong>Exited.</strong> {exited} {exited === 1 ? 'cancellation or lapse' : 'cancellations and lapses'}, kept
          in the count.
        </li>
        <li>
          <strong>Still Unsigned.</strong> {unsigned} {unsigned === 1 ? 'booking' : 'bookings'}
          {maturing > 0 ? `, ${maturing} not yet 30 days from booking` : ''}.
        </li>
      </ul>
      <p>
        {enrolled > 0
          ? maturing > 0
            ? MATURING_NOTE
            : 'Every booking here has had its full 30 days, so this result is final.'
          : null}{' '}
        The result uses confirmed signings as of {formatDate(asOf)}, and the booking-day-30 estimate is not part of it.
      </p>
    </>
  )
}

function CohortOutcomes({ result }: { result: CohortResult }) {
  const title = `What Happened To ${result.enrolled} ${result.enrolled === 1 ? 'Booking' : 'Bookings'}`
  if (result.enrolled === 0) {
    return (
      <ChartBlock title={title}>
        <p className="text-[13px] text-muted-foreground">No bookings were made between these dates.</p>
      </ChartBlock>
    )
  }

  return (
    <div className="space-y-2.5">
      <StackedBar
        title={title}
        segments={[
          { label: 'Signed By Day 30', value: result.signedByDay30, fill: 'foreground' },
          { label: 'Signed Later', value: result.signedLater, fill: 'positive' },
          { label: 'Cancelled Or Lapsed', value: result.exited, fill: 'danger' },
          { label: 'Still Unsigned', value: result.unsigned, fill: 'muted' }
        ]}
      />
      {result.maturing > 0 ? <p className="text-[13px] text-muted-foreground">{MATURING_NOTE}</p> : null}
    </div>
  )
}

function SignedTable({ rows }: { rows: ForecastInsights['turnaround']['rows'] }) {
  return (
    <ReportTable
      rows={rows}
      columns={[
        unitColumn,
        { label: 'Booked', cell: ({ bookedOn }) => formatDate(bookedOn) },
        { label: 'Approved', cell: ({ approvedOn }) => formatDate(approvedOn) },
        { label: 'Signed', cell: ({ signedOn }) => formatDate(signedOn) },
        { label: 'To SPA', numeric: true, cell: ({ bookingToSigningDays }) => formatDays(bookingToSigningDays) },
        {
          label: 'From Approval',
          numeric: true,
          cell: ({ approvalToSigningDays }) => formatDays(approvalToSigningDays)
        }
      ]}
      empty="No accessible confirmed signed bookings have complete dates."
    />
  )
}

export function ConversionReport({
  title,
  summary,
  insights,
  scope,
  dataset,
  reach
}: ReportProps & { dataset: Dataset | null; reach: HistoryReach }) {
  const {
    asOf,
    forecast,
    history,
    turnaround: { bookingToSigning, approvalToSigning, rows }
  } = insights
  const shortWindow = useMediaQuery('(max-height: 899px)')
  const fromId = useId()
  const toId = useId()
  const [{ from, to }, setDates] = useState(() => defaultCohortDates(asOf))
  const result = useMemo(
    () => (dataset && reach !== 'assigned' ? cohortResult(dataset, from, to, asOf) : null),
    [dataset, reach, from, to, asOf]
  )
  const rates = forecast.stageRates.filter(({ stage }) => SIGNING_STAGES.has(stage))
  const stageRates =
    rates.length > 0 ? (
      <HorizontalBars
        title="Signed By Day 30, By Stage"
        scale={1}
        rows={rates.map(({ stage, rate, resolved }) => ({
          label: STAGE_LABELS[stage],
          value: resolved === 0 ? 0 : rate,
          display: formatPercent(resolved === 0 ? null : rate)
        }))}
      />
    ) : (
      <ChartBlock title="Signed By Day 30, By Stage">
        <p className="text-[13px] text-muted-foreground">
          No pre-signing stage outcomes are available in this history.
        </p>
      </ChartBlock>
    )
  const ownBookings = reach === 'own' && result && result.enrolled > 0 ? ' Of Your Bookings' : ''
  const signedLabel = result
    ? `Signed By Day 30, ${result.signedByDay30} Of ${result.enrolled}${ownBookings}`
    : 'Signed By Day 30'

  return (
    <ReportPane
      title={title}
      summary={summary}
      method={
        <>
          <CohortMethod result={result} reach={reach} />
          <p>
            Among bookings that reached each stage and have a known 30-day outcome, the rate shows how many signed by
            day 30. It is not the chance of reaching the next stage.
          </p>
          <p>
            Historical rates use {history.scope === 'project' ? 'project-wide history' : 'your accessible history'} as
            of {formatDate(history.asOf)}.
          </p>
          {rates.some(({ resolved }) => resolved > 0) ? (
            <ul className="space-y-1">
              {rates
                .filter(({ resolved }) => resolved > 0)
                .map(({ stage, signed, resolved, low, high }) => (
                  <li key={stage}>
                    {STAGE_LABELS[stage]} · {signed} of {resolved} signed · {formatPercent(low)} to{' '}
                    {formatPercent(high)}
                  </li>
                ))}
            </ul>
          ) : null}
          <p>
            Turnaround times use accessible confirmed completed bookings with recorded dates. They do not use
            project-wide rates or the ages of bookings still open. {approvalToSigning.sample} signed booking
            {approvalToSigning.sample === 1 ? '' : 's'} had a measured time from approval.
          </p>
          {scope}
          {shortWindow ? stageRates : null}
        </>
      }
    >
      <FigureStrip
        figures={[
          { label: reach === 'assigned' ? 'Not Shown Here' : signedLabel, value: formatPercent(result?.rate) },
          { label: 'Median Booking To SPA', value: formatDays(bookingToSigning.medianDays) },
          { label: 'Median Approval To SPA', value: formatDays(approvalToSigning.medianDays) },
          { label: 'Signed Bookings Measured', value: bookingToSigning.sample }
        ]}
      />
      <ReportBody
        charts={
          <>
            {result ? (
              <>
                <ChartBlock title="Intake">
                  <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <Label htmlFor={fromId}>Booked From</Label>
                      <DateField
                        id={fromId}
                        label="Booked From"
                        value={from}
                        onChange={(value) => setDates({ from: value, to })}
                        max={to}
                        today={asOf}
                      />
                    </div>
                    <div className="flex min-w-0 flex-col gap-1.5">
                      <Label htmlFor={toId}>Booked To</Label>
                      <DateField
                        id={toId}
                        label="Booked To"
                        value={to}
                        onChange={(value) => setDates({ from, to: value })}
                        min={from}
                        max={asOf}
                        today={asOf}
                      />
                    </div>
                  </div>
                </ChartBlock>
                <CohortOutcomes result={result} />
              </>
            ) : null}
            {shortWindow ? null : stageRates}
          </>
        }
      >
        <ReportTableTabs
          tabs={[
            {
              id: 'signed',
              label: 'Signed Bookings',
              count: rows.length,
              sort: 'Most Recent First',
              content: <SignedTable rows={rows} />
            }
          ]}
        />
      </ReportBody>
    </ReportPane>
  )
}
